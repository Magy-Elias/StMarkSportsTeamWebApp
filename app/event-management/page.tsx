'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import EventDetailsTable, { EVENT_DETAILS_COLUMNS, type EventDetails } from '@/components/EventDetailsTable';
import { useIsAdmin, useViewer } from '@/components/ViewerProvider';
import { DAY_PLAN_COLUMNS, emptyDayPlan, leadsDay, MAX_CO_LEADERS, MAX_LEADERS, names, parseDayPlans, type DayPlan } from '@/lib/dayPlans';
import { CONFERENCE_COLUMNS, conferenceOf, formatConferenceDates, type Conference } from '@/lib/conferences';
import { parseSchedule, subEventName, type ScheduleSlot } from '@/lib/schedule';
import TimeSlotList from '@/components/TimeSlotList';
import { CheckIcon, EditIcon, FileIcon, MailIcon, TrashIcon } from '@/components/icons';
import { sendAssignmentEmails, sendGamesChangedEmail, type AssignmentEmailsResult } from '@/lib/notify';
import GameCard from '@/components/GameCard';
import type { EventGame } from '@/lib/types';
import { isWebLink, uploadGamePdf } from '@/lib/gameFiles';
import { deleteChange, gameKey, saveChange, type GameChange } from '@/lib/gameChanges';

// Flow:
//   1. The admin (or, for Conference events, the conference leader) assigns
//      each sub event's leader and any number of co-leaders (from the team list).
//   2. Those leaders / co-leaders (or the admin / conference leader) add the
//      games: game
//      leader, name, description and tools.
// Everyone else sees the plan read-only. The database enforces the same rules
// (assign_day_leaders / save_day_games in the roles migration).

/** `saved` is UI-only: a saved game shows as a card, an unsaved one as its form. */
type GameForm = {
  /** The game's id in the database ('' until first saved). */
  id: string;
  /** Marked done by the games reviewer: shown green, can't be edited or deleted. */
  done: boolean;
  leader: string;
  name: string;
  description: string;
  tools: string;
  /** Attached PDF ('' = none) and its file name. */
  pdf_url: string;
  pdf_name: string;
  /** Link to an image or video. */
  media_url: string;
  saved: boolean;
  /** gameKey() as last saved; null = new game (never saved). For the games email. */
  original: string | null;
};
type Member = { id: string; name: string; role: string };
/** Dropdown choices for a day (team member ids, '' = not picked yet). */
type Picks = { leaders: string[]; co_leaders: string[] };
const GROUPS = [
  { key: 'leaders', label: 'Leader', plural: 'Leader', max: MAX_LEADERS, hint: 'one per sub event' },
  { key: 'co_leaders', label: 'Co-Leader', plural: 'Co-Leaders', max: MAX_CO_LEADERS, hint: 'optional, as many as needed' },
] as const;
const savedPicks = (p: DayPlan): Picks => ({
  leaders: p.leader_ids.length ? [...p.leader_ids] : [''],
  co_leaders: p.co_leader_ids.length ? [...p.co_leader_ids] : [''],
});
const picked = (list: string[]) => list.filter(Boolean);

const emptyGame = (): GameForm => ({ id: '', done: false, leader: '', name: '', description: '', tools: '', pdf_url: '', pdf_name: '', media_url: '', saved: false, original: null });
const isEmptyGame = (g: GameForm) =>
  [g.leader, g.name, g.description, g.tools, g.pdf_url, g.media_url].every((v) => v.trim() === '');
const clean = (v: string) => (v.trim() === '' ? null : v.trim());

/** Saved games -> form games (at least one, when the day can be edited). */
const toGameForms = (p: DayPlan | undefined, editable: boolean): GameForm[] => {
  const games = (p?.games ?? []).map((g) => ({
    id: g.id ?? '',
    done: g.done === true,
    leader: g.leader ?? '',
    name: g.name ?? '',
    description: g.description ?? '',
    tools: g.tools ?? '',
    pdf_url: g.pdf_url ?? '',
    pdf_name: g.pdf_name ?? '',
    media_url: g.media_url ?? '',
    saved: true,
    original: null as string | null,
  })).map((g) => ({ ...g, original: gameKey(g) }));
  return games.length || !editable ? games : [emptyGame()];
};

/** The forms that get saved: marked saved and not empty (same order as toSave). */
const formsToSave = (games: GameForm[]) => games.filter((g) => g.saved && !isEmptyGame(g));

/**
 * Form games -> games to save. The id tells the database which saved game
 * this is (done games are kept as they were saved, whatever is sent).
 */
const toSave = (games: GameForm[]) =>
  formsToSave(games).map((g) => ({
    id: g.id || null,
    leader: clean(g.leader),
    name: clean(g.name),
    description: clean(g.description),
    tools: clean(g.tools),
    pdf_url: clean(g.pdf_url),
    pdf_name: clean(g.pdf_name),
    media_url: clean(g.media_url),
  }));

const enDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** "Sub event 2 · Station 1 · Reflection 2 · Tue, 15 Dec 2026" (the time slots are listed under it). */
const dayHeading = (i: number, d?: ScheduleSlot) =>
  [`Sub event ${i + 1}`, subEventName(d), d && enDate(d.date)].filter(Boolean).join(' · ');

/** "Email sent to …" / "Email not sent: …" under Save leaders. */
function AssignEmailNote({ result, sending = 'Sending emails to the leaders…' }: { result: AssignmentEmailsResult | 'sending'; sending?: string }) {
  if (result === 'sending') {
    return <p className="email-note leaders-legacy" role="status"><MailIcon size={16} /> {sending}</p>;
  }
  if (!result.ok) {
    return <p className="email-note is-failed leaders-legacy" role="status"><MailIcon size={16} /> Email not sent: {result.error}</p>;
  }
  return (
    <>
      {result.sent.length > 0 && (
        <p className="email-note is-sent leaders-legacy" role="status">
          <MailIcon size={16} /> Email sent to <span dir="ltr">{result.sent.join(', ')}</span>
        </p>
      )}
      {result.failed.map((f) => (
        <p key={f.email} className="email-note is-failed leaders-legacy" role="status">
          <MailIcon size={16} /> Email to <span dir="ltr">{f.email}</span> not sent: {f.error}
        </p>
      ))}
    </>
  );
}

type EventOption = { id: string; title: string; event_date: string; day_plans?: unknown; category?: string | null; schedule?: unknown };

function EventManagementContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const viewer = useViewer();
  const admin = useIsAdmin();
  const eventId = searchParams.get('event') ?? '';
  const [events, setEvents] = useState<EventOption[]>([]);
  // Saved plan per day (who is assigned), and the games being edited per day.
  const [saved, setSaved] = useState<DayPlan[]>([]);
  const [games, setGames] = useState<GameForm[][]>([]);
  // Admin: leader / co-leader picked in the dropdowns, per day (not saved yet).
  const [picks, setPicks] = useState<Picks[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [conferences, setConferences] = useState<Conference[]>([]);
  // Can assign leaders and edit every day's games: the admin, or the leader of
  // the selected event's conference (checked by the database).
  const [manage, setManage] = useState(false);
  // Admin: result of the "you've been assigned" emails, per day.
  const [assignEmails, setAssignEmails] = useState<Record<number, AssignmentEmailsResult | 'sending'>>({});
  /** Per sub event: the "games changed" email after the last save. */
  const [gamesEmails, setGamesEmails] = useState<Record<number, AssignmentEmailsResult | 'sending'>>({});
  // The selected event's Event Registration details, shown read-only above the plan.
  const [details, setDetails] = useState<EventDetails | null>(null);
  /** Whether I'm the games reviewer (the only one who can mark games done). */
  const [reviewer, setReviewer] = useState(false);
  /** Which game's done mark is being saved ("day-game"), if any. */
  const [marking, setMarking] = useState<string | null>(null);
  /** Which game is uploading a PDF right now ("day-game"), if any. */
  const [uploading, setUploading] = useState<string | null>(null);
  const [status, setStatus] = useState<{ state: 'idle' | 'saving' | 'error' | 'saved'; message: string | null }>({
    state: 'idle',
    message: null,
  });

  useEffect(() => {
    supabase
      .from('events')
      .select('id, title, event_date, day_plans, category, schedule')
      .order('event_date', { ascending: false })
      .then(({ data, error }) => {
        if (error) setStatus({ state: 'error', message: error.message });
        else setEvents(data);
      });
  }, []);

  useEffect(() => {
    if (!viewer?.id) return setReviewer(false);
    void supabase.rpc('is_games_reviewer').then(({ data }) => setReviewer(data === true));
  }, [viewer?.id]);

  // Conferences (who leads which), and the team list for the leader dropdowns.
  useEffect(() => {
    supabase
      .from('conferences')
      .select(CONFERENCE_COLUMNS)
      .then(({ data }) => setConferences((data ?? []) as Conference[]));
    supabase
      .from('users')
      .select('id, full_name, email, role')
      .order('full_name')
      .then(({ data }) =>
        setMembers((data ?? []).map((p) => ({ id: p.id, name: p.full_name || p.email, role: p.role }))),
      );
  }, []);

  const load = (id: string) =>
    supabase
      .from('events')
      .select(`${DAY_PLAN_COLUMNS}, ${EVENT_DETAILS_COLUMNS}`)
      .eq('id', id)
      .maybeSingle()
      .then(async ({ data, error }) => {
        if (error) return setStatus({ state: 'error', message: error.message });
        if (!data) return setStatus({ state: 'error', message: 'Event not found.' });
        const { data: canManage } = await supabase.rpc('can_manage_event', { p_event_id: id });
        const managing = admin || canManage === true;
        setManage(managing);
        setDetails(data);
        const plans = parseDayPlans(data);
        const dayCount = Math.max(parseSchedule(data.schedule).length, 1);
        const days = Array.from({ length: dayCount }, (_, i) => plans[i] ?? emptyDayPlan());
        setSaved(days);
        setGames(days.map((p) => toGameForms(p, managing || leadsDay(p, viewer?.id))));
        setPicks(days.map(savedPicks));
      });

  useEffect(() => {
    setDetails(null);
    setManage(false);
    setSaved([]);
    setGames([]);
    if (eventId) void load(eventId);
  }, [eventId, admin, viewer?.id]);

  const days = parseSchedule(details?.schedule);
  const canEdit = (d: number) => manage || leadsDay(saved[d], viewer?.id);
  const selected = events.find((ev) => ev.id === eventId);
  const conference = selected ? conferenceOf(selected, conferences) : undefined;
  const conferenceLeader = conference ? members.find((m) => m.id === conference.leader_id)?.name : undefined;
  const editableDays = saved.map((_, d) => d).filter(canEdit);

  const setGameField = (d: number, i: number, key: keyof GameForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setGames((all) => all.map((list, j) => (j === d ? list.map((g, k) => (k === i ? { ...g, [key]: e.target.value } : g)) : list)));

  const setDayGames = (d: number, list: GameForm[]) => setGames((all) => all.map((x, j) => (j === d ? list : x)));

  /**
   * Saves one day's games (only those marked saved), then emails the games
   * inbox about `changes` (added / edited / deleted games), if any.
   */
  const persistDay = async (d: number, list: GameForm[], changes: GameChange[] = []) => {
    setDayGames(d, list);
    setStatus({ state: 'saving', message: null });
    const { data, error } = await supabase.rpc('save_day_games', { p_event_id: eventId, p_day: d, p_games: toSave(list) });
    if (error) {
      setStatus({ state: 'error', message: error.message });
      return false;
    }
    // The database returns the saved games in the same order: take their ids
    // (new games get one) and done marks. Saved games now match the database.
    // A done game is kept as it was saved, so show the database's version (in
    // case it was marked done while someone still had its form open).
    const stored = (Array.isArray(data) ? data : []) as EventGame[];
    const fromDb = new Map(formsToSave(list).map((g, k) => [g, stored[k]]));
    setGames((all) =>
      all.map((x, j) =>
        j === d
          ? x.map((g) => {
              if (!g.saved) return g;
              const row = fromDb.get(g);
              if (row?.done) {
                const [kept] = toGameForms({ ...emptyDayPlan(), games: [row] }, false);
                return kept;
              }
              return { ...g, id: row?.id ?? g.id, done: false, original: gameKey(g) };
            })
          : x,
      ),
    );
    setStatus({ state: 'saved', message: null });
    if (changes.length) {
      setGamesEmails((all) => ({ ...all, [d]: 'sending' }));
      void sendGamesChangedEmail(eventId, d, changes).then((result) => setGamesEmails((all) => ({ ...all, [d]: result })));
    }
    return true;
  };

  /** Games reviewer: mark a saved game done (locks it, card turns green) or not done. */
  const toggleDone = async (d: number, i: number) => {
    const g = games[d][i];
    if (!g.id) return;
    setMarking(`${d}-${i}`);
    setStatus({ state: 'idle', message: null });
    const { error } = await supabase.rpc('set_game_done', { p_event_id: eventId, p_day: d, p_game_id: g.id, p_done: !g.done });
    setMarking(null);
    if (error) return setStatus({ state: 'error', message: error.message });
    setGames((all) => all.map((x, j) => (j === d ? x.map((y) => (y.id === g.id ? { ...y, done: !g.done } : y)) : x)));
  };

  /** Change one game's form fields directly (PDF upload). */
  const patchGame = (d: number, i: number, patch: Partial<GameForm>) =>
    setGames((all) => all.map((list, j) => (j === d ? list.map((g, k) => (k === i ? { ...g, ...patch } : g)) : list)));

  /** Attach a PDF to a game (uploaded now; saved with the game). */
  const attachPdf = async (d: number, i: number, file: File | undefined) => {
    if (!file) return;
    setUploading(`${d}-${i}`);
    setStatus({ state: 'idle', message: null });
    const result = await uploadGamePdf(eventId, file);
    setUploading(null);
    if ('error' in result) return setStatus({ state: 'error', message: result.error });
    patchGame(d, i, { pdf_url: result.url, pdf_name: result.name });
  };

  /** Save one game: it turns into a card and the day's games are stored. */
  const saveGame = (d: number, i: number) => {
    const g = games[d][i];
    if (!g.name.trim() && !g.leader.trim()) {
      return setStatus({ state: 'error', message: 'Enter at least the game name or the game leader.' });
    }
    if (g.media_url.trim() && !isWebLink(g.media_url)) {
      return setStatus({ state: 'error', message: 'The image / video link must start with http:// or https://' });
    }
    const change = saveChange(g, i);
    void persistDay(d, games[d].map((x, j) => (j === i ? { ...x, saved: true } : x)), change ? [change] : []);
  };

  const editGame = (d: number, i: number) => setDayGames(d, games[d].map((g, j) => (j === i ? { ...g, saved: false } : g)));

  const removeGame = (d: number, i: number) => {
    const g = games[d][i];
    // A new game that was never saved: just drop the form.
    if (g.original === null) return setDayGames(d, games[d].filter((_, j) => j !== i));
    if (!confirm(`Delete game "${g.name || `Game ${i + 1}`}"?`)) return;
    const change = deleteChange(g, i);
    void persistDay(d, games[d].filter((_, j) => j !== i), change ? [change] : []);
  };

  /** Change one day's dropdowns. */
  const updatePicks = (d: number, change: (p: Picks) => Picks) => setPicks((all) => all.map((p, j) => (j === d ? change(p) : p)));

  /** Admin / conference leader: save the sub event's leader and co-leaders. */
  const saveLeaders = async (d: number) => {
    const leaders = picked(picks[d].leaders);
    const coLeaders = picked(picks[d].co_leaders);
    if (!leaders.length) return setStatus({ state: 'error', message: 'Choose a leader.' });
    if (leaders.length > MAX_LEADERS) {
      return setStatus({ state: 'error', message: 'A sub event has one leader. Remove the extra one (or make them a co-leader).' });
    }
    const everyone = [...leaders, ...coLeaders];
    if (new Set(everyone).size !== everyone.length) {
      return setStatus({ state: 'error', message: 'Each person can only be chosen once.' });
    }
    setStatus({ state: 'saving', message: null });
    const { error } = await supabase.rpc('assign_day_leaders', {
      p_event_id: eventId,
      p_day: d,
      p_leaders: leaders,
      p_co_leaders: coLeaders,
    });
    if (error) return setStatus({ state: 'error', message: error.message });
    // Email whoever is new in a role (not people who kept the same role).
    const before = saved[d];
    const newlyAssigned = [
      ...leaders.filter((id) => !before.leader_ids.includes(id)),
      ...coLeaders.filter((id) => !before.co_leader_ids.includes(id)),
    ];
    if (newlyAssigned.length) {
      setAssignEmails((all) => ({ ...all, [d]: 'sending' }));
      void sendAssignmentEmails(eventId, d, newlyAssigned).then((result) =>
        setAssignEmails((all) => ({ ...all, [d]: result })),
      );
    }
    const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? '';
    setSaved((all) =>
      all.map((p, j) =>
        j === d
          ? { ...p, leader_ids: leaders, co_leader_ids: coLeaders, leaders: leaders.map(nameOf), co_leaders: coLeaders.map(nameOf) }
          : p,
      ),
    );
    setPicks((all) => all.map((p, j) => (j === d ? { leaders, co_leaders: coLeaders.length ? coLeaders : [''] } : p)));
    setStatus({ state: 'saved', message: null });
  };

  // The main Save button saves every filled-in game form on the days you can edit.
  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    for (const d of editableDays) {
      const changes = games[d]
        .map((g, i) => (!g.saved && !isEmptyGame(g) ? saveChange(g, i) : null))
        .filter((c): c is GameChange => c !== null);
      const list = games[d].map((g) => (isEmptyGame(g) ? g : { ...g, saved: true }));
      if (!(await persistDay(d, list, changes))) return;
    }
  };

  const updateSearchParams = (updates: Record<string, string>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v) params.set(k, v);
      else params.delete(k);
    }
    router.push(`/event-management?${params.toString()}`);
  };

  const leadsEvent = (ev: EventOption) => parseDayPlans(ev).some((p) => leadsDay(p, viewer?.id));
  const myConferenceEvent = (ev: EventOption) => Boolean(viewer?.id && conferenceOf(ev, conferences)?.leader_id === viewer.id);
  const eventMark = (ev: EventOption) =>
    admin ? '' : myConferenceEvent(ev) ? ' ★ (your conference)' : leadsEvent(ev) ? ' ★ (you lead)' : '';

  return (
    <section className="card card-wide">
      <h1>One 99 Event Management</h1>
      <p className="muted em-intro">
        {admin
          ? 'Assign each sub event’s leaders and co-leaders. They (and you) can then add the games.'
          : 'You can add games on the sub events where you are a leader or co-leader, and on every event of a conference you lead.'}
      </p>
      {reviewer && (
        <p className="field-hint">
          You’re the games reviewer: use <strong>Mark done</strong> on a game once it’s final. It turns green and nobody can
          edit or delete it until you un-mark it.
        </p>
      )}
      <form onSubmit={onSubmit} className="form">
        <label>
          <span>Event</span>
          <select
            value={eventId}
            onChange={(e) => {
              setStatus({ state: 'idle' as const, message: null });
              updateSearchParams(e.target.value ? { event: e.target.value } : {});
            }}
          >
            <option value="">Select an event…</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.event_date} · {ev.title}{eventMark(ev)}
              </option>
            ))}
          </select>
        </label>

        {eventId && details && (
          <>
            <EventDetailsTable event={details} />
            {selected?.category === 'conference' && (
              <p className="conference-note">
                <strong>Conference</strong>
                {conference ? (
                  <>
                    {' '}· <Link href="/conferences">{conference.name}</Link> ({formatConferenceDates(conference)}) · Conference leader:{' '}
                    <strong>{conferenceLeader ?? 'Not assigned'}</strong>
                  </>
                ) : (
                  <span className="muted"> · not inside any conference’s dates yet</span>
                )}
              </p>
            )}
            {saved.map((plan, d) => {
              const editable = canEdit(d);
              const list = games[d] ?? [];
              const pick = picks[d] ?? savedPicks(plan);
              const leadersChanged =
                picked(pick.leaders).join() !== plan.leader_ids.join() || picked(pick.co_leaders).join() !== plan.co_leader_ids.join();
              const chosen = [...pick.leaders, ...pick.co_leaders];
              return (
                <section key={d} className="day-plan">
                  {saved.length > 1 && (
                    <div className="day-plan-head">
                      <h2 className="day-plan-title">{dayHeading(d, days[d])}</h2>
                      {days[d] && <TimeSlotList times={days[d].times} icons className="day-plan-times" />}
                    </div>
                  )}

                  {manage ? (
                    <div className="leaders-assign">
                      {GROUPS.map(({ key, label, plural, max, hint }) => (
                        <fieldset key={key} className="leaders-group">
                          <legend>
                            {plural} <small className="optional">({hint})</small>
                          </legend>
                          {pick[key].map((id, k) => (
                            <div key={k} className="leaders-pick">
                              <select
                                aria-label={`${label} ${k + 1}`}
                                value={id}
                                onChange={(e) =>
                                  updatePicks(d, (p) => ({ ...p, [key]: p[key].map((x, m) => (m === k ? e.target.value : x)) }))
                                }
                              >
                                <option value="">{key === 'leaders' ? (pick.leaders.length > 1 ? `Choose leader ${k + 1}…` : 'Choose leader…') : 'No co-leader'}</option>
                                {/* Leaders come from the team list (user role); people already chosen for this day are left out. */}
                                {members
                                  .filter((m) => m.role === 'user' && (m.id === id || !chosen.includes(m.id)))
                                  .map((m) => (
                                    <option key={m.id} value={m.id}>{m.name}</option>
                                  ))}
                              </select>
                              {pick[key].length > 1 && (
                                <button
                                  type="button"
                                  className="icon-btn danger"
                                  onClick={() => updatePicks(d, (p) => ({ ...p, [key]: p[key].filter((_, m) => m !== k) }))}
                                  aria-label={`Remove ${label.toLowerCase()} ${k + 1}`}
                                  title="Remove"
                                >
                                  <TrashIcon size={18} />
                                </button>
                              )}
                            </div>
                          ))}
                          {pick[key].length < max &&
                            pick[key].every(Boolean) &&
                            members.some((m) => m.role === 'user' && !chosen.includes(m.id)) && (
                            <button
                              type="button"
                              className="link leaders-add"
                              onClick={() => updatePicks(d, (p) => ({ ...p, [key]: [...p[key], ''] }))}
                            >
                              + Add {label.toLowerCase()}
                            </button>
                          )}
                        </fieldset>
                      ))}
                      <button
                        type="button"
                        className="leaders-save"
                        onClick={() => void saveLeaders(d)}
                        disabled={!leadersChanged || picked(pick.leaders).length !== MAX_LEADERS || status.state === 'saving'}
                      >
                        Save leaders
                      </button>
                      {picked(pick.leaders).length > MAX_LEADERS && (
                        <p className="field-hint leaders-legacy" role="note">
                          A sub event now has one leader. Remove one (you can add them as a co-leader), then save.
                        </p>
                      )}
                      {/* Older events: names typed in before leaders were accounts. */}
                      {((plan.leaders.length > 0 && !plan.leader_ids.length) || (plan.co_leaders.length > 0 && !plan.co_leader_ids.length)) && (
                        <p className="field-hint leaders-legacy">
                          Previously written:{' '}
                          {[
                            !plan.leader_ids.length && plan.leaders.length > 0 && `Leader ${names(plan.leaders)}`,
                            !plan.co_leader_ids.length && plan.co_leaders.length > 0 && `Co-Leader ${names(plan.co_leaders)}`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                          . Pick their accounts above.
                        </p>
                      )}
                      {assignEmails[d] && <AssignEmailNote result={assignEmails[d]} />}
                      {!members.some((m) => m.role === 'user') && (
                        <p className="field-hint leaders-legacy">
                          No team members yet. Add them to the <code>users</code> table in Supabase.
                        </p>
                      )}
                    </div>
                  ) : (
                    <dl className="leaders-view">
                      <div>
                        <dt>{plan.leaders.length > 1 ? 'Leaders' : 'Leader'}</dt>
                        <dd>{names(plan.leaders) || <span className="muted">Not assigned yet</span>}</dd>
                      </div>
                      <div>
                        <dt>{plan.co_leaders.length > 1 ? 'Co-Leaders' : 'Co-Leader'}</dt>
                        <dd>{names(plan.co_leaders) || <span className="muted">None</span>}</dd>
                      </div>
                    </dl>
                  )}

                  {!editable && (
                    <p className="field-hint">Only this sub event’s leaders and co-leaders (or the admin / conference leader) can add or change its games.</p>
                  )}

                  <div className="games-grid">
                    {list.length === 0 && !editable && <p className="muted">No games yet.</p>}
                    {list.map((g, i) =>
                      g.saved ? (
                        <GameCard
                          key={i}
                          index={i}
                          game={g}
                          doneControl={
                            reviewer && g.id ? (
                              <button
                                type="button"
                                className="game-done-toggle"
                                aria-pressed={g.done}
                                disabled={marking !== null}
                                onClick={() => void toggleDone(d, i)}
                                title={g.done ? 'Done. Click to un-mark (unlocks editing)' : 'Mark as done (locks the game)'}
                              >
                                <CheckIcon size={16} /> {marking === `${d}-${i}` ? 'Saving…' : g.done ? 'Done' : 'Mark done'}
                              </button>
                            ) : undefined
                          }
                          actions={
                            editable && !g.done && (
                              <>
                                <button type="button" className="icon-btn" onClick={() => editGame(d, i)} aria-label={`Edit game ${i + 1}`} title="Edit">
                                  <EditIcon size={20} />
                                </button>
                                <button type="button" className="icon-btn danger" onClick={() => removeGame(d, i)} aria-label={`Delete game ${i + 1}`} title="Delete">
                                  <TrashIcon size={20} />
                                </button>
                              </>
                            )
                          }
                        />
                      ) : (
                        <fieldset key={i} className="game-edit">
                          <legend>Game {i + 1}</legend>
                          <label>
                            <span>Game Leader</span>
                            <input value={g.leader} onChange={setGameField(d, i, 'leader')} />
                          </label>
                          <label>
                            <span>Game Name</span>
                            <input value={g.name} onChange={setGameField(d, i, 'name')} />
                          </label>
                          <label>
                            <span>Game Description <small className="optional">(optional)</small></span>
                            <textarea rows={3} value={g.description} onChange={setGameField(d, i, 'description')} />
                          </label>
                          <label>
                            <span>Game Tools / Material <small className="optional">(optional)</small></span>
                            <textarea rows={2} value={g.tools} onChange={setGameField(d, i, 'tools')} />
                          </label>
                          <div className="game-file">
                            <span className="game-file-label">PDF <small className="optional">(optional, up to 10 MB)</small></span>
                            {g.pdf_url ? (
                              <div className="game-file-attached">
                                <a href={g.pdf_url} target="_blank" rel="noopener noreferrer" dir="auto">
                                  <FileIcon size={18} /> {g.pdf_name || 'Attached PDF'}
                                </a>
                                <button type="button" className="link" onClick={() => patchGame(d, i, { pdf_url: '', pdf_name: '' })}>
                                  Remove PDF
                                </button>
                              </div>
                            ) : (
                              <label className="secondary game-file-pick">
                                <FileIcon size={18} />
                                {uploading === `${d}-${i}` ? 'Uploading…' : 'Attach PDF'}
                                <input
                                  type="file"
                                  accept="application/pdf,.pdf"
                                  className="sr-only"
                                  disabled={uploading !== null}
                                  aria-label={`Attach PDF to game ${i + 1}`}
                                  onChange={(e) => {
                                    void attachPdf(d, i, e.target.files?.[0]);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            )}
                          </div>
                          <label>
                            <span>Image / Video link <small className="optional">(optional)</small></span>
                            <input
                              type="url"
                              inputMode="url"
                              dir="ltr"
                              placeholder="https://…"
                              value={g.media_url}
                              onChange={setGameField(d, i, 'media_url')}
                              aria-invalid={Boolean(g.media_url.trim()) && !isWebLink(g.media_url)}
                            />
                          </label>
                          <div className="game-edit-actions">
                            <button type="button" onClick={() => saveGame(d, i)} disabled={status.state === 'saving' || uploading === `${d}-${i}`}>
                              {status.state === 'saving' ? 'Saving…' : 'Save game'}
                            </button>
                            {(list.length > 1 || g.saved) && (
                              <button type="button" className="link" onClick={() => removeGame(d, i)}>Remove game</button>
                            )}
                          </div>
                        </fieldset>
                      ),
                    )}
                    {editable && (
                      <button type="button" className="secondary games-add" onClick={() => setDayGames(d, [...list, emptyGame()])}>
                        + Add another game
                      </button>
                    )}
                  </div>
                  {gamesEmails[d] && <AssignEmailNote result={gamesEmails[d]} sending="Emailing the games update…" />}
                </section>
              );
            })}

            {editableDays.length > 0 && (
              <button type="submit" disabled={status.state === 'saving'}>
                {status.state === 'saving' ? 'Saving…' : 'Save games'}
              </button>
            )}
          </>
        )}
      </form>
      {status.state === 'saved' && (
        <p className="success">Saved! <Link href={`/events/${eventId}`}>View event</Link></p>
      )}
      {status.state === 'error' && <p className="error">Could not save: {status.message}</p>}
    </section>
  );
}

export default function EventManagementPage() {
  return (
    <Suspense fallback={<div className="card">Loading events…</div>}>
      <EventManagementContent />
    </Suspense>
  );
}
