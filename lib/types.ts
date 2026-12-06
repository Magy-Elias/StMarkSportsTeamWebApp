import type { ScheduleSlot } from '@/lib/schedule';

export type EventStatus = 'pending' | 'approved' | 'completed' | 'declined';

export type EventGame = {
  /** Set by the database when the game is saved (uuid). */
  id?: string;
  leader?: string;
  name?: string;
  description?: string;
  tools?: string;
  /** Attached PDF (public link in the game-files bucket) and its file name. */
  pdf_url?: string;
  pdf_name?: string;
  /** Link to an image or video. */
  media_url?: string;
  /** Marked done by the games reviewer: locked from then on. */
  done?: boolean;
  done_at?: string;
  done_by?: string;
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