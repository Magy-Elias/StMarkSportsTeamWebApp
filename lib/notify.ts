import { supabase } from '@/lib/supabase/client';
import type { GameChange } from '@/lib/gameChanges';

export type EmailResult = { ok: true; to: string } | { ok: false; error: string };

/** A readable message for an error from the email function. */
async function functionError(error: Error): Promise<string> {
  const context = (error as { context?: unknown }).context;
  if (context instanceof Response) {
    const body = (await context.json().catch(() => null)) as { code?: string; error?: string; message?: string } | null;
    // Supabase's own reply when the function hasn't been deployed yet.
    if (context.status === 404 && body?.code === 'NOT_FOUND') {
      return 'the email function is not set up in Supabase yet (notify-event-status not found)';
    }
    // Otherwise the function's own explanation (e.g. "This event has no email address").
    if (body?.error || body?.message) return (body.error ?? body.message) as string;
  } else if (error.name === 'FunctionsFetchError') {
    return 'could not reach the email function in Supabase (is it deployed?)';
  }
  return error.message;
}

/**
 * Emails the event's contact about its new status (approved / declined) using
 * the ONE99 template. Runs in the Supabase Edge Function `notify-event-status`
 * (supabase/functions/notify-event-status). Never throws: approving/declining
 * should still count even if the email can't be sent.
 */
export async function sendStatusEmail(eventId: string): Promise<EmailResult> {
  try {
    const { data, error } = await supabase.functions.invoke<{ sent?: boolean; to?: string }>('notify-event-status', {
      body: { event_id: eventId },
    });
    if (error) return { ok: false, error: await functionError(error) };
    return { ok: true, to: data?.to ?? '' };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Tells the ONE99 team (one.99.stmark@gmail.com) about a new Event Registration
 * submission. Works without login, but the function only sends for a genuinely
 * new event, once. Never throws: the submission is saved either way.
 */
export async function notifyTeamOfSubmission(eventId: string): Promise<void> {
  try {
    await supabase.functions.invoke('notify-event-status', { body: { event_id: eventId, kind: 'submitted' } });
  } catch {
    // Ignore: the visitor's submission was saved; the team can still see it in Events Pending.
  }
}

export type AssignmentEmailsResult =
  | { ok: true; sent: string[]; failed: { email: string; error: string }[] }
  | { ok: false; error: string };

/**
 * Emails team members that the admin just made Leader or Co-Leader of an event
 * day (from one.99.stmark@gmail.com, with the event details in a table).
 * Never throws: the assignment is saved either way.
 */
export async function sendAssignmentEmails(eventId: string, day: number, memberIds: string[]): Promise<AssignmentEmailsResult> {
  try {
    const { data, error } = await supabase.functions.invoke<{ sent?: string[]; failed?: { email: string; error: string }[] }>(
      'notify-event-status',
      { body: { event_id: eventId, kind: 'assigned', day, member_ids: memberIds } },
    );
    if (error) return { ok: false, error: await functionError(error) };
    return { ok: true, sent: data?.sent ?? [], failed: data?.failed ?? [] };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Emails an event's leaders and co-leaders (every day) that the admin changed
 * its details. `changes` = the names of the fields that changed (shown in the
 * email). Never throws: the changes are saved either way.
 */
export async function sendEventUpdatedEmails(eventId: string, changes: string[]): Promise<AssignmentEmailsResult> {
  try {
    const { data, error } = await supabase.functions.invoke<{ sent?: string[]; failed?: { email: string; error: string }[] }>(
      'notify-event-status',
      { body: { event_id: eventId, kind: 'updated', changes } },
    );
    if (error) return { ok: false, error: await functionError(error) };
    return { ok: true, sent: data?.sent ?? [], failed: data?.failed ?? [] };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Emails the games inbox (GAMES_EMAIL secret in Supabase) that games of a sub
 * event were added, edited or deleted, with the sub event's games as they are
 * now. Never throws: the games are saved either way.
 */
export async function sendGamesChangedEmail(eventId: string, day: number, changes: GameChange[]): Promise<AssignmentEmailsResult> {
  try {
    const { data, error } = await supabase.functions.invoke<{ sent?: string[]; failed?: { email: string; error: string }[] }>(
      'notify-event-status',
      { body: { event_id: eventId, kind: 'games', day, game_changes: changes } },
    );
    if (error) return { ok: false, error: await functionError(error) };
    return { ok: true, sent: data?.sent ?? [], failed: data?.failed ?? [] };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
