import type { ScheduleSlot } from '@/lib/schedule';

export type EventStatus = 'pending' | 'approved' | 'completed' | 'declined';

export type EventGame = {
  leader?: string;
  name?: string;
  description?: string;
  tools?: string;
};

export type Event = {
  id: string;
  created_at: string;
  updated_at: string;
  title: string;
  responsible_person?: string | null;
  phone?: string | null;
  email?: string | null;
  remarks?: string | null;
  /** Message written when the event was declined (Events Pending). */
  decline_reason?: string | null;
  declined_at?: string | null;
  day_name?: string | null;
  /** الهدف العام (each day's own goal is schedule[i].title). */
  general_goal?: string | null;
  event_date: string;
  participants_count?: number | null;
  location?: string | null;
  /** Older events only; new events use `schedule`. */
  games_time?: number | null;
  schedule: ScheduleSlot[];
  status: EventStatus;
  /** 'one_day' (default) or 'conference'; see lib/conferences.ts. */
  category?: string | null;
  /** Games plan per day (same order as `schedule`); see lib/dayPlans.ts. */
  day_plans?: unknown;
  /** Older events only: one plan for the whole event. */
  leader?: string | null;
  co_leader?: string | null;
  games: EventGame[];
  day_details?: string | null;
};