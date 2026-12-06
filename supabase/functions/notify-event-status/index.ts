// Supabase Edge Function: emails the event's contact (the البريد الإلكتروني from
// Form 1) when the event is approved or declined, using the ONE99 template.
//
// Called by the app right after Approve / Decline on Events Pending:
//   supabase.functions.invoke('notify-event-status', { body: { event_id } })
//
// Also emails the ONE99 team (TEAM_EMAIL, default one.99.stmark@gmail.com) when
// someone submits Event Registration: body { event_id, kind: "submitted" }.
//
// Email is sent over SMTP from a normal email account (e.g. the team's Gmail);
// see mailer.ts for the SMTP_* secrets. Other secrets:
//   SITE_URL        the website address (for the "submit a new request" link),
//                   e.g. https://st-mark-sports-team-web-app.vercel.app
//   EMAIL_REPLY_TO  optional: where replies go (default: the sending account)
// Also emails team members when the admin makes them a day's Leader or
// Co-Leader in Event Management: body { event_id, kind: "assigned", day, member_ids },
// and an event's leaders / co-leaders when its details change: body
// { event_id, kind: "updated", changes }, and GAMES_EMAIL (default: TEAM_EMAIL)
// when games are added / edited / deleted: body { event_id, kind: "games", day, game_changes }.
// SUPABASE_URL and SUPABASE_ANON_KEY are provided by Supabase automatically.

import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  buildAssignmentEmail,
  buildGamesChangedEmail,
  buildNewEventEmail,
  buildStatusEmail,
  buildUpdatedEmail,
  LOGO_CID,
} from './template.ts';
import { LOGO_PNG_BASE64 } from './logo.ts';
import { sendEmail } from './mailer.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const EVENT_COLUMNS =
  'title, status, decline_reason, event_date, day_name, location, general_goal, participants_count, responsible_person, phone, email, remarks, schedule';

/** Who gets the "new request" email (secret TEAM_EMAIL can change it). */
const teamEmail = () => Deno.env.get('TEAM_EMAIL') || 'one.99.stmark@gmail.com';

/**
 * "New request" email to the ONE99 team after someone submits Event
 * Registration. No login needed (visitors submit the form), so it only works
 * for a genuinely new event: still pending, created in the last 15 minutes and
 * not announced yet. Each submission sends exactly one email.
 */
async function notifyTeam(eventId: string): Promise<Response> {
  // Service role: read the new event (visitors can't) and record the email.
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: event, error } = await admin
    .from('events')
    .select(`id, created_at, team_notified_at, ${EVENT_COLUMNS}`)
    .eq('id', eventId)
    .maybeSingle();
  if (error) return json(500, { error: error.message });
  if (!event) return json(404, { error: 'Event not found' });
  if (event.status !== 'pending') return json(400, { error: 'Only new (pending) events are announced' });
  if (event.team_notified_at) return json(200, { sent: false, reason: 'already notified' });
  if (Date.now() - new Date(event.created_at).getTime() > 15 * 60 * 1000) {
    return json(400, { error: 'Only events submitted in the last 15 minutes are announced' });
  }

  // Claim it first, so two calls at once can't both send.
  const { data: claimed, error: claimError } = await admin
    .from('events')
    .update({ team_notified_at: new Date().toISOString() })
    .eq('id', eventId)
    .is('team_notified_at', null)
    .select('id');
  if (claimError) return json(500, { error: claimError.message });
  if (!claimed?.length) return json(200, { sent: false, reason: 'already notified' });

  const email = buildNewEventEmail(event, Deno.env.get('SITE_URL') ?? '');
  try {
    await sendEmail({
      to: teamEmail(),
      subject: email.subject,
      html: email.html,
      text: email.text,
      // "Reply" goes to the person who submitted the request.
      replyTo: event.email || undefined,
      attachments: [{ filename: 'one99-logo.png', content: LOGO_PNG_BASE64, cid: LOGO_CID }],
    });
  } catch (e) {
    // Let a later attempt try again.
    await admin.from('events').update({ team_notified_at: null }).eq('id', eventId);
    return json(502, { error: `Could not send email: ${e instanceof Error ? e.message : String(e)}` });
  }
  return json(200, { sent: true, to: teamEmail() });
}

type Body = {
  event_id?: string;
  kind?: string;
  day?: number;
  member_ids?: string[];
  changes?: string[];
  game_changes?: { action?: unknown; name?: unknown }[];
};

/** A day plan's people: lists, or the single fields from before lists. */
function planPeople(plan: Record<string, unknown> | null | undefined) {
  const list = (...v: unknown[]) =>
    v.flatMap((x) => (Array.isArray(x) ? x : [x])).filter((x): x is string => typeof x === 'string' && x !== '');
  const p = plan ?? {};
  return {
    leaderIds: Array.isArray(p.leader_ids) ? list(p.leader_ids) : list(p.leader_id),
    coLeaderIds: Array.isArray(p.co_leader_ids) ? list(p.co_leader_ids) : list(p.co_leader_id, p.co_leader2_id),
    leaders: Array.isArray(p.leaders) ? list(p.leaders) : list(p.leader),
    coLeaders: Array.isArray(p.co_leaders) ? list(p.co_leaders) : list(p.co_leader, p.co_leader2),
  };
}


/**
 * "You've been assigned" emails (admin only): one to each of `member_ids` who
 * is now the Leader or a Co-Leader of day `day`. Reads everything as the admin
 * (the database's access rules apply).
 */
async function notifyAssigned(supabase: ReturnType<typeof createClient>, body: Body): Promise<Response> {
  // The admin, or the leader of the event's conference.
  const { data: allowed } = await supabase.rpc('can_manage_event', { p_event_id: body.event_id });
  if (allowed !== true) return json(403, { error: 'Only the admin or the conference leader can send these emails' });
  const day = Number(body.day);
  const ids = [...new Set(body.member_ids ?? [])].filter((id) => typeof id === 'string');
  if (!Number.isInteger(day) || day < 0) return json(400, { error: 'day is required' });
  if (!ids.length) return json(400, { error: 'member_ids is required' });

  const { data: event, error } = await supabase
    .from('events')
    .select(`id, day_plans, ${EVENT_COLUMNS}`)
    .eq('id', body.event_id!)
    .maybeSingle();
  if (error) return json(500, { error: error.message });
  if (!event) return json(404, { error: 'Event not found' });
  const plan = (Array.isArray(event.day_plans) ? event.day_plans[day] : null) as Record<string, unknown> | null;
  if (!plan) return json(400, { error: 'No leaders are assigned for this day' });
  const team = planPeople(plan);

  const roleOf = (id: string) =>
    team.leaderIds.includes(id) ? 'leader' : team.coLeaderIds.includes(id) ? 'co_leader' : null;
  const { data: people, error: peopleError } = await supabase
    .from('users')
    .select('id, full_name, email')
    .in('id', ids.filter((id) => roleOf(id)));
  if (peopleError) return json(500, { error: peopleError.message });

  const site = Deno.env.get('SITE_URL') ?? '';
  const sent: string[] = [];
  const failed: { email: string; error: string }[] = [];
  for (const person of people ?? []) {
    const email = buildAssignmentEmail(
      event,
      { name: person.full_name || person.email, role: roleOf(person.id)!, dayIndex: day, leaders: team.leaders, coLeaders: team.coLeaders },
      site,
    );
    try {
      await sendEmail({
        to: person.email,
        subject: email.subject,
        html: email.html,
        text: email.text,
        replyTo: Deno.env.get('EMAIL_REPLY_TO') || undefined,
        attachments: [{ filename: 'one99-logo.png', content: LOGO_PNG_BASE64, cid: LOGO_CID }],
      });
      sent.push(person.email);
    } catch (e) {
      failed.push({ email: person.email, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return json(200, { sent, failed });
}

/**
 * "Event updated" emails (admin only): one to every leader and co-leader
 * assigned to any day of the event, listing what changed (body.changes).
 */
async function notifyUpdated(supabase: ReturnType<typeof createClient>, body: Body): Promise<Response> {
  const { data: admin } = await supabase.rpc('is_admin');
  if (admin !== true) return json(403, { error: 'Only the admin can send these emails' });

  const { data: event, error } = await supabase
    .from('events')
    .select(`id, day_plans, ${EVENT_COLUMNS}`)
    .eq('id', body.event_id!)
    .maybeSingle();
  if (error) return json(500, { error: error.message });
  if (!event) return json(404, { error: 'Event not found' });

  // Everyone assigned on any day; "leader" if they lead at least one day.
  const roles = new Map<string, 'leader' | 'co_leader'>();
  for (const plan of (Array.isArray(event.day_plans) ? event.day_plans : []) as Record<string, unknown>[]) {
    const team = planPeople(plan);
    for (const id of team.leaderIds) roles.set(id, 'leader');
    for (const id of team.coLeaderIds) if (!roles.has(id)) roles.set(id, 'co_leader');
  }
  if (!roles.size) return json(200, { sent: [], failed: [] });

  const { data: people, error: peopleError } = await supabase
    .from('users')
    .select('id, full_name, email')
    .in('id', [...roles.keys()]);
  if (peopleError) return json(500, { error: peopleError.message });

  const site = Deno.env.get('SITE_URL') ?? '';
  const changes = (Array.isArray(body.changes) ? body.changes : []).filter((c): c is string => typeof c === 'string').slice(0, 30);
  const sent: string[] = [];
  const failed: { email: string; error: string }[] = [];
  for (const person of people ?? []) {
    const email = buildUpdatedEmail(event, { name: person.full_name || person.email, role: roles.get(person.id)! }, changes, site);
    try {
      await sendEmail({
        to: person.email,
        subject: email.subject,
        html: email.html,
        text: email.text,
        replyTo: Deno.env.get('EMAIL_REPLY_TO') || undefined,
        attachments: [{ filename: 'one99-logo.png', content: LOGO_PNG_BASE64, cid: LOGO_CID }],
      });
      sent.push(person.email);
    } catch (e) {
      failed.push({ email: person.email, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return json(200, { sent, failed });
}

/**
 * Who gets the "games changed" emails: the games reviewer (app setting
 * games_email, the same person who marks games done), else the GAMES_EMAIL
 * secret, else the team email.
 */
async function gamesEmail(): Promise<string> {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data } = await admin.from('app_settings').select('value').eq('key', 'games_email').maybeSingle();
  return data?.value?.trim() || Deno.env.get('GAMES_EMAIL') || teamEmail();
}
const GAME_ACTIONS = new Set(['added', 'edited', 'deleted']);

/**
 * "Games changed" email to GAMES_EMAIL after someone adds, edits or deletes
 * games of a sub event in Event Management (body { event_id, kind: "games",
 * day, game_changes: [{ action, name }] }). Only people who may edit that sub
 * event's games can send it (same rule as save_day_games).
 */
async function notifyGames(supabase: ReturnType<typeof createClient>, body: Body, userEmail: string): Promise<Response> {
  const day = Number(body.day);
  if (!Number.isInteger(day) || day < 0) return json(400, { error: 'day is required' });
  const changes = (Array.isArray(body.game_changes) ? body.game_changes : [])
    .filter((c): c is { action: 'added' | 'edited' | 'deleted'; name: string } =>
      !!c && typeof c === 'object' && GAME_ACTIONS.has(String(c.action)) && typeof c.name === 'string')
    .slice(0, 30)
    .map((c) => ({ action: c.action, name: c.name.trim().slice(0, 200) || 'Game' }));
  if (!changes.length) return json(400, { error: 'game_changes is required' });

  const { data: event, error } = await supabase
    .from('events')
    .select(`id, day_plans, ${EVENT_COLUMNS}`)
    .eq('id', body.event_id!)
    .maybeSingle();
  if (error) return json(500, { error: error.message });
  if (!event) return json(404, { error: 'Event not found' });
  const plan = (Array.isArray(event.day_plans) ? event.day_plans[day] : null) as Record<string, unknown> | null;
  const team = planPeople(plan);

  const [{ data: manage }, { data: me }] = await Promise.all([
    supabase.rpc('can_manage_event', { p_event_id: body.event_id }),
    supabase.rpc('my_member_id'),
  ]);
  const myId = typeof me === 'string' ? me : null;
  if (manage !== true && !(myId && (team.leaderIds.includes(myId) || team.coLeaderIds.includes(myId)))) {
    return json(403, { error: 'Only people who can edit this sub event’s games can send this email' });
  }
  let by = userEmail;
  if (myId) {
    const { data: person } = await supabase.from('users').select('full_name').eq('id', myId).maybeSingle();
    if (person?.full_name) by = person.full_name;
  }
  const games = (Array.isArray(plan?.games) ? plan.games : []).filter(
    (g): g is Record<string, string | null> => !!g && typeof g === 'object',
  );

  const to = await gamesEmail();
  const site = Deno.env.get('SITE_URL') ?? '';
  const email = buildGamesChangedEmail(event, { dayIndex: day, by, changes, games }, site);
  try {
    await sendEmail({
      to,
      subject: email.subject,
      html: email.html,
      text: email.text,
      replyTo: userEmail || undefined,
      attachments: [{ filename: 'one99-logo.png', content: LOGO_PNG_BASE64, cid: LOGO_CID }],
    });
  } catch (e) {
    return json(200, { sent: [], failed: [{ email: to, error: e instanceof Error ? e.message : String(e) }] });
  }
  return json(200, { sent: [to], failed: [] });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });

  const body = (await req.json().catch(() => ({}))) as Body;
  if (!body.event_id) return json(400, { error: 'event_id is required' });

  // New Event Registration submission → email the team (no login needed).
  if (body.kind === 'submitted') return notifyTeam(body.event_id);

  // Approved / declined → email the event's contact. Only logged-in team
  // members (not the public anon key) may send these.
  const authHeader = req.headers.get('Authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Login required' });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData } = await supabase.auth.getUser(token);
  if (!userData?.user) return json(401, { error: 'Login required' });

  // Leader / co-leader assigned in Event Management → email them.
  if (body.kind === 'assigned') return notifyAssigned(supabase, body);
  // Event details changed (Edit page) → email its leaders and co-leaders.
  if (body.kind === 'updated') return notifyUpdated(supabase, body);
  // Games added / edited / deleted in Event Management → email GAMES_EMAIL.
  if (body.kind === 'games') return notifyGames(supabase, body, userData.user.email ?? '');

  // Read the event as the logged-in user (the database's access rules apply).
  const { data: event, error } = await supabase
    .from('events')
    .select(EVENT_COLUMNS)
    .eq('id', body.event_id)
    .maybeSingle();
  if (error) return json(500, { error: error.message });
  if (!event) return json(404, { error: 'Event not found' });
  if (event.status !== 'approved' && event.status !== 'declined') {
    return json(400, { error: `No email is sent for status "${event.status}"` });
  }
  if (!event.email) return json(422, { error: 'This event has no email address' });

  const email = buildStatusEmail(event, Deno.env.get('SITE_URL') ?? '');
  try {
    await sendEmail({
      to: event.email,
      subject: email.subject,
      html: email.html,
      text: email.text,
      replyTo: Deno.env.get('EMAIL_REPLY_TO') || undefined,
      // The ONE99 logo as an inline image, shown in the header via cid:one99-logo.
      attachments: [{ filename: 'one99-logo.png', content: LOGO_PNG_BASE64, cid: LOGO_CID }],
    });
  } catch (e) {
    return json(502, { error: `Could not send email: ${e instanceof Error ? e.message : String(e)}` });
  }

  return json(200, { sent: true, to: event.email });
});
