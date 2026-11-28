'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import EventDetailsTable, { EVENT_DETAILS_COLUMNS, type EventDetails } from '@/components/EventDetailsTable';
import { useIsAdmin, useViewer } from '@/components/ViewerProvider';
import { coLeaders, DAY_PLAN_COLUMNS, leadsDay, parseDayPlans, type DayPlan } from '@/lib/dayPlans';
import { formatRange, parseSchedule, type ScheduleSlot } from '@/lib/schedule';
import { EditIcon, MailIcon, TrashIcon } from '@/components/icons';
import { sendAssignmentEmails, type AssignmentEmailsResult } from '@/lib/notify';
import GameCard from '@/components/GameCard';

// Flow:
//   1. The admin assigns each day's Leader and Co-Leader (from the team list).
//   2. That day's leader / co-leader (or the admin) adds the games: game
//      leader, name, description and tools.
// Everyone else sees the plan read-only. The database enforces the same rules
// (assign_day_leaders / save_day_games in the roles migration).

/** `saved` is UI-only: a saved game shows as a card, an unsaved one as its form. */
type GameForm = { leader: string; name: string; description: string; tools: string; saved: boolean };
type Member = { id: string; name: string };
/** Admin's dropdown choices for a day (account ids, '' = not assigned). */
type Picks = { leader: string; co_leader: string; co_leader2: string };
const PICK_FIELDS = [
  { key: 'leader', label: 'Leader' },
  { key: 'co_leader', label: 'Co-Leader 1' },
  { key: 'co_leader2', label: 'Co-Leader 2' },
] as const;
const savedPicks = (p: DayPlan): Picks => ({ leader: p.leader_id ?? '', co_leader: p.co_leader_id ?? '', co_leader2: p.co_leader2_id ?? '' });

const emptyGame = (): GameForm => ({ leader: '', name: '', description: '', tools: '', saved: false });
const isEmptyGame = (g: GameForm) => [g.leader, g.name, g.description, g.tools].every((v) => v.trim() === '');
const clean = (v: string) => (v.trim() === '' ? null : v.trim());

/** Saved games -> form games (at least one, when the day can be edited). */
const toGameForms = (p: DayPlan | undefined, editable: boolean): GameForm[] => {
  const games = (p?.games ?? []).map((g) => ({
    leader: g.leader ?? '',
    name: g.name ?? '',
    description: g.description ?? '',
    tools: g.tools ?? '',
    saved: true,
  }));
  return games.length || !editable ? games : [emptyGame()];
};

/** Form games -> games to save (only saved ones; empty ones left out). */
const toSave = (games: GameForm[]) =>
  games
    .filter((g) => g.saved)
    .map((g) => ({ leader: clean(g.leader), name: clean(g.name), description: clean(g.description), tools: clean(g.tools) }))
    .filter((g) => Object.values(g).some((v) => v !== null));

const enDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** "Day 2 · Reflection 2 · Tue, 15 Dec 2026 · 3:00 PM – 5:00 PM" */
const dayHeading = (i: number, d?: ScheduleSlot) =>
  [`Day ${i + 1}`, d?.title, d && enDate(d.date), d && formatRange(d)].filter(Boolean).join(' · ');

/** "Email sent to …" / "Email not sent: …" under Save leaders. */
function AssignEmailNote({ result }: { result: AssignmentEmailsResult | 'sending' }) {
  if (result === 'sending') {
    return <p className="email-note leaders-legacy" role="status"><MailIcon size={16} /> Sending emails to the leaders…</p>;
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

type EventOption = { id: string; title: string; event_date: string; day_plans?: unknown };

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
  // Admin: result of the "you've been assigned" emails, per day.
  const [assignEmails, setAssignEmails] = useState<Record<number, AssignmentEmailsResult | 'sending'>>({});
  // The selected event's Event Registration details, shown read-only above the plan.
  const [details, setDetails] = useState<EventDetails | null>(null);
  const [status, setStatus] = useState<{ state: 'idle' | 'saving' | 'error' | 'saved'; message: string | null }>({
    state: 'idle',
    message: null,
  });

  useEffect(() => {
    supabase
      .from('events')
      .select('id, title, event_date, day_plans')
      .order('event_date', { ascending: false })
      .then(({ data, error }) => {
        if (error) setStatus({ state: 'error', message: error.message });
        else setEvents(data);
      });
  }, []);

  // Admin: team members (user role) who can be leaders.
  useEffect(() => {
    if (!admin) return;
    supabase
      .from('users')
      .select('id, full_name, email')
      .eq('role', 'user')
      .order('full_name')
      .then(({ data }) => setMembers((data ?? []).map((p) => ({ id: p.id, name: p.full_name || p.email }))));
  }, [admin]);

  const load = (id: string) =>
    supabase
      .from('events')
      .select(`${DAY_PLAN_COLUMNS}, ${EVENT_DETAILS_COLUMNS}`)
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) return setStatus({ state: 'error', message: error.message });
        if (!data) return setStatus({ state: 'error', message: 'Event not found.' });
        setDetails(data);
        const plans = parseDayPlans(data);
        const dayCount = Math.max(parseSchedule(data.schedule).length, 1);
        const days = Array.from({ length: dayCount }, (_, i) => plans[i] ?? { games: [] });
        setSaved(days);
        setGames(days.map((p) => toGameForms(p, admin || leadsDay(p, viewer?.id))));
        setPicks(days.map(savedPicks));
      });

  useEffect(() => {
    setDetails(null);
    setSaved([]);
    setGames([]);
    if (eventId) void load(eventId);
  }, [eventId, admin, viewer?.id]);

  const days = parseSchedule(details?.schedule);
  const canEdit = (d: number) => admin || leadsDay(saved[d], viewer?.id);
  const editableDays = saved.map((_, d) => d).filter(canEdit);

  const setGameField = (d: number, i: number, key: keyof GameForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setGames((all) => all.map((list, j) => (j === d ? list.map((g, k) => (k === i ? { ...g, [key]: e.target.value } : g)) : list)));

  const setDayGames = (d: number, list: GameForm[]) => setGames((all) => all.map((x, j) => (j === d ? list : x)));

  /** Saves one day's games (only those marked saved). */
  const persistDay = async (d: number, list: GameForm[]) => {
    setDayGames(d, list);
    setStatus({ state: 'saving', message: null });
    const { error } = await supabase.rpc('save_day_games', { p_event_id: eventId, p_day: d, p_games: toSave(list) });
    setStatus(error ? { state: 'error', message: error.message } : { state: 'saved', message: null });
    return !error;
  };

  /** Save one game: it turns into a card and the day's games are stored. */
  const saveGame = (d: number, i: number) => {
    const g = games[d][i];
    if (!g.name.trim() && !g.leader.trim()) {
      return setStatus({ state: 'error', message: 'Enter at least the game name or the game leader.' });
    }
    void persistDay(d, games[d].map((x, j) => (j === i ? { ...x, saved: true } : x)));
  };

  const editGame = (d: number, i: number) => setDayGames(d, games[d].map((g, j) => (j === i ? { ...g, saved: false } : g)));

  const removeGame = (d: number, i: number) => {
    const g = games[d][i];
    if (!g.saved) return setDayGames(d, games[d].filter((_, j) => j !== i));
    if (!confirm(`Delete game "${g.name || `Game ${i + 1}`}"?`)) return;
    void persistDay(d, games[d].filter((_, j) => j !== i));
  };

  /** Admin: save the day's leader and co-leader. */
  const saveLeaders = async (d: number) => {
    const { leader, co_leader, co_leader2 } = picks[d];
    const chosen = [leader, co_leader, co_leader2].filter(Boolean);
    if (new Set(chosen).size !== chosen.length) {
      return setStatus({ state: 'error', message: 'The leader and co-leaders must be different people.' });
    }
    setStatus({ state: 'saving', message: null });
    const { error } = await supabase.rpc('assign_day_leaders', {
      p_event_id: eventId,
      p_day: d,
      p_leader: leader || null,
      p_co_leader: co_leader || null,
      p_co_leader2: co_leader2 || null,
    });
    if (error) return setStatus({ state: 'error', message: error.message });
    // Email whoever is new in a role (not people who kept the same role).
    const before = savedPicks(saved[d]);
    const newlyAssigned = PICK_FIELDS.map(({ key }) => picks[d][key]).filter(
      (id, k) => id && id !== before[PICK_FIELDS[k].key],
    );
    if (newlyAssigned.length) {
      setAssignEmails((all) => ({ ...all, [d]: 'sending' }));
      void sendAssignmentEmails(eventId, d, newlyAssigned).then((result) =>
        setAssignEmails((all) => ({ ...all, [d]: result })),
      );
    }
    const name = (id: string) => members.find((m) => m.id === id)?.name ?? null;
    setSaved((all) =>
      all.map((p, j) =>
        j === d
          ? {
              ...p,
              leader_id: leader || null,
              co_leader_id: co_leader || null,
              co_leader2_id: co_leader2 || null,
              leader: name(leader),
              co_leader: name(co_leader),
              co_leader2: name(co_leader2),
            }
          : p,
      ),
    );
    setStatus({ state: 'saved', message: null });
  };

  // The main Save button saves every filled-in game form on the days you can edit.
  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    for (const d of editableDays) {
      const list = games[d].map((g) => (isEmptyGame(g) ? g : { ...g, saved: true }));
      if (!(await persistDay(d, list))) return;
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

  return (
    <section className="card card-wide">
      <h1>One 99 Event Management</h1>
      <p className="muted em-intro">
        {admin
          ? 'Assign each day’s leader and co-leader. They (and you) can then add the games.'
          : 'You can add games on the event days where you are the leader or co-leader.'}
      </p>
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
                {ev.event_date} · {ev.title}{!admin && leadsEvent(ev) ? ' ★ (you lead)' : ''}
              </option>
            ))}
          </select>
        </label>

        {eventId && details && (
          <>
            <EventDetailsTable event={details} />
            {saved.map((plan, d) => {
              const editable = canEdit(d);
              const list = games[d] ?? [];
              const pick = picks[d] ?? savedPicks(plan);
              const before = savedPicks(plan);
              const leadersChanged = PICK_FIELDS.some(({ key }) => pick[key] !== before[key]);
              return (
                <section key={d} className="day-plan">
                  {saved.length > 1 && <h2 className="day-plan-title">{dayHeading(d, days[d])}</h2>}

                  {admin ? (
                    <div className="leaders-assign">
                      {PICK_FIELDS.map(({ key, label }) => (
                        <label key={key}>
                          <span>{label}{key === 'co_leader2' && <small className="optional"> (optional)</small>}</span>
                          <select
                            value={pick[key]}
                            onChange={(e) => setPicks((all) => all.map((p, j) => (j === d ? { ...p, [key]: e.target.value } : p)))}
                          >
                            <option value="">Not assigned</option>
                            {members.map((m) => (
                              <option key={m.id} value={m.id}>{m.name}</option>
                            ))}
                          </select>
                        </label>
                      ))}
                      <button
                        type="button"
                        className="leaders-save"
                        onClick={() => void saveLeaders(d)}
                        disabled={!leadersChanged || status.state === 'saving'}
                      >
                        Save leaders
                      </button>
                      {/* Older events: names typed in before leaders were accounts. */}
                      {((plan.leader && !plan.leader_id) || (plan.co_leader && !plan.co_leader_id)) && (
                        <p className="field-hint leaders-legacy">
                          Previously written: {[plan.leader && `Leader ${plan.leader}`, plan.co_leader && `Co-Leader ${plan.co_leader}`]
                            .filter(Boolean)
                            .join(' · ')}. Pick their accounts above.
                        </p>
                      )}
                      {assignEmails[d] && <AssignEmailNote result={assignEmails[d]} />}
                      {members.length === 0 && (
                        <p className="field-hint leaders-legacy">
                          No team members yet. Add them to the <code>users</code> table in Supabase.
                        </p>
                      )}
                    </div>
                  ) : (
                    <dl className="leaders-view">
                      <div>
                        <dt>Leader</dt>
                        <dd>{plan.leader || <span className="muted">Not assigned yet</span>}</dd>
                      </div>
                      <div>
                        <dt>{plan.co_leader && plan.co_leader2 ? 'Co-Leaders' : 'Co-Leader'}</dt>
                        <dd>{coLeaders(plan) || <span className="muted">Not assigned yet</span>}</dd>
                      </div>
                    </dl>
                  )}

                  {!editable && (
                    <p className="field-hint">Only this day’s leader and co-leader (or the admin) can add or change its games.</p>
                  )}

                  <div className="games-grid">
                    {list.length === 0 && !editable && <p className="muted">No games yet.</p>}
                    {list.map((g, i) =>
                      g.saved ? (
                        <GameCard
                          key={i}
                          index={i}
                          game={g}
                          actions={
                            editable && (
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
                          <div className="game-edit-actions">
                            <button type="button" onClick={() => saveGame(d, i)} disabled={status.state === 'saving'}>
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
