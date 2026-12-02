import Link from 'next/link';
import type { ReactNode } from 'react';
import { createClient } from '@/lib/supabase/server';
import { parseSchedule, subEventName } from '@/lib/schedule';
import TimeSlotList from '@/components/TimeSlotList';
import {
  CalendarIcon,
  ClockIcon,
  EditIcon,
  GamesIcon,
  MailIcon,
  PhoneIcon,
  PinIcon,
  SparklesIcon,
  UserIcon,
  UsersIcon,
} from '@/components/icons';
import DeleteEventButton from '@/components/DeleteEventButton';
import GameCard from '@/components/GameCard';
import { displayStatus } from '@/lib/status';
import { isAdmin } from '@/lib/roles';
import { getViewer } from '@/lib/viewer';
import { dayPlanFilled, names, parseDayPlans } from '@/lib/dayPlans';
import {
  CATEGORY_LABEL,
  CONFERENCE_COLUMNS,
  conferenceOf,
  formatConferenceDates,
  type Conference,
  type EventCategory,
} from '@/lib/conferences';
import type { Event } from '@/lib/types';

// Event details page, laid out like Event Registration: a navy banner with the
// event's name, status and key facts, then cards for the details, the contact
// person, the sub events (each with its goal, date and time slots) and the
// games plan (one per sub event).

const STATUS_LABEL: Record<string, { en: string; ar: string }> = {
  pending: { en: 'Pending', ar: 'بانتظار الموافقة' },
  approved: { en: 'Approved', ar: 'تمت الموافقة' },
  completed: { en: 'Completed', ar: 'مكتمل' },
  declined: { en: 'Declined', ar: 'مرفوض' },
};

const arDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const enDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** A card with a round icon and an English + Arabic title (same as the registration steps). */
function Section({ icon, en, ar, children, className }: { icon: ReactNode; en: string; ar: string; children: ReactNode; className?: string }) {
  return (
    <section className={`reg-card ev-card${className ? ` ${className}` : ''}`}>
      <header className="reg-step-header">
        <span className="reg-step-icon">{icon}</span>
        <div className="reg-step-titles">
          <h2>{en}</h2>
        </div>
        <span dir="rtl" lang="ar" className="reg-step-ar">{ar}</span>
      </header>
      {children}
    </section>
  );
}

/** One labelled value: English label on the left, Arabic on the right, value below. */
function Item({ en, ar, children }: { en: string; ar: string; children: ReactNode }) {
  return (
    <div className="ev-item">
      <div className="ev-item-label">
        <span>{en}</span>
        <span dir="rtl" lang="ar">{ar}</span>
      </div>
      <div className="ev-item-value" dir="auto">{children}</div>
    </div>
  );
}

export default async function EventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data, error } = await supabase.from('events').select('*').eq('id', id).maybeSingle();

  if (error) return <p className="error">{error.message} <Link href="/events">Back to events</Link></p>;
  if (!data) return <p className="error">Event not found. <Link href="/events">Back to events</Link></p>;

  const event = data as unknown as Event;
  // Edit and Delete are for the admin only.
  const admin = isAdmin(await getViewer());
  const schedule = parseSchedule(event.schedule);
  // "completed" is automatic: approved and its last date has passed.
  const status = displayStatus(event);
  const statusLabel = STATUS_LABEL[status] ?? { en: status, ar: '' };
  // Games plan per sub event; sub events with nothing filled in are left out.
  const plans = parseDayPlans(event)
    .map((plan, i) => ({ plan, i, day: schedule[i] }))
    .filter(({ plan }) => dayPlanFilled(plan));
  const multiDay = schedule.length > 1 || plans.some(({ i }) => i > 0);

  const dates = schedule.length ? schedule.map((s) => s.date).sort() : [event.event_date];
  const when = dates[0] === dates.at(-1) ? enDate(dates[0]) : `${enDate(dates[0])} – ${enDate(dates.at(-1)!)}`;
  const category = (event.category || 'one_day') as EventCategory;

  // Conference events: their conference and its leader.
  let conference: Conference | undefined;
  let conferenceLeader = '';
  if (event.category === 'conference') {
    const { data: conferenceRows } = await supabase.from('conferences').select(CONFERENCE_COLUMNS);
    conference = conferenceOf(event, conferenceRows ?? []);
    if (conference?.leader_id) {
      const { data: leader } = await supabase.from('users').select('full_name').eq('id', conference.leader_id).maybeSingle();
      conferenceLeader = leader?.full_name ?? '';
    }
  }

  return (
    <article className="reg ev" dir="ltr">
      <Link href="/events" className="back-link reg-back">← Back to events</Link>

      <header className="reg-hero ev-hero">
        <div className="ev-hero-top">
          <div className="ev-badges">
            <span className={`status-badge ${status}`}>
              {statusLabel.en}
              {statusLabel.ar && <> · <span dir="rtl" lang="ar">{statusLabel.ar}</span></>}
            </span>
            <span className="ev-pill">{CATEGORY_LABEL[category] ?? category}</span>
          </div>
          {admin && (
            <div className="detail-actions">
              <Link href={`/events/${event.id}/edit`} className="btn ev-edit">
                <EditIcon size={17} /> Edit
              </Link>
              <DeleteEventButton eventId={event.id} eventTitle={event.title} />
            </div>
          )}
        </div>
        {event.day_name && <p className="reg-hero-team" dir="auto">{event.day_name}</p>}
        <h1 dir="auto">{event.title}</h1>
        <ul className="ev-facts">
          <li><CalendarIcon size={18} /> {when}</li>
          {schedule.length > 1 && <li><ClockIcon size={18} /> {schedule.length} sub events</li>}
          {event.location && <li dir="auto"><PinIcon size={18} /> {event.location}</li>}
          {event.participants_count != null && <li><UsersIcon size={18} /> {event.participants_count} participants</li>}
        </ul>
      </header>

      {event.status === 'declined' && (
        <div className="decline-note" dir="auto">
          <strong>سبب الرفض:</strong> {event.decline_reason || '—'}
          {event.declined_at && (
            <small className="muted" dir="ltr">
              {' '}
              ({new Date(event.declined_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })})
            </small>
          )}
        </div>
      )}

      <div className="ev-grid">
        <Section icon={<SparklesIcon size={22} />} en="Event details" ar="تفاصيل الحدث">
          {event.general_goal && <Item en="General goal" ar="الهدف العام">{event.general_goal}</Item>}
          {event.day_name && <Item en="Day name" ar="اسم اليوم">{event.day_name}</Item>}
          {event.location && <Item en="Location" ar="المكان">{event.location}</Item>}
          {event.participants_count != null && (
            <Item en="Participants" ar="عدد المشاركين">{event.participants_count}</Item>
          )}
          {event.remarks && <Item en="Remarks" ar="ملاحظات">{event.remarks}</Item>}
        </Section>

        <Section icon={<UserIcon size={22} />} en="Contact person" ar="الشخص المسؤول">
          {event.responsible_person && (
            <p className="ev-contact-name" dir="auto">{event.responsible_person}</p>
          )}
          <div className="ev-contact-links">
            {event.phone && (
              <a href={`tel:${event.phone.replace(/\s/g, '')}`} className="ev-contact-link">
                <PhoneIcon size={18} /> <span dir="ltr">{event.phone}</span>
              </a>
            )}
            {event.email && (
              <a href={`mailto:${event.email}`} className="ev-contact-link">
                <MailIcon size={18} /> <span dir="ltr">{event.email}</span>
              </a>
            )}
          </div>
          {!event.responsible_person && !event.phone && !event.email && <p className="muted">No contact details.</p>}
        </Section>
      </div>

      {schedule.length > 0 && (
        <Section icon={<CalendarIcon size={22} />} en="Sub events" ar="الأحداث الفرعية">
          <ol className="ev-days">
            {schedule.map((s, i) => (
              <li key={i} className="ev-day">
                <div className="reg-day-header">
                  <span className="reg-day-pill">Sub event {i + 1}</span>
                  <span dir="rtl" lang="ar" className="reg-label-ar">الحدث الفرعي {i + 1}</span>
                </div>
                {s.station && (
                  <div className="ev-day-goal">
                    <span className="ev-item-label">
                      <span>Station Name</span>
                      <span dir="rtl" lang="ar">اسم المحطة</span>
                    </span>
                    <span dir="auto">{s.station}</span>
                  </div>
                )}
                {/* The sub event's goal. */}
                <div className={`ev-day-goal${s.title ? '' : ' is-empty'}`}>
                  <span className="ev-item-label">
                    <span>Goal</span>
                    <span dir="rtl" lang="ar">الهدف</span>
                  </span>
                  <span dir="auto">{s.title || 'Not set yet · لم يُحدَّد'}</span>
                </div>
                <div className="ev-day-when">
                  <span dir="rtl" lang="ar"><CalendarIcon size={16} /> {arDate(s.date)}</span>
                  <TimeSlotList times={s.times} icons className="ev-day-times" />
                </div>
              </li>
            ))}
          </ol>
        </Section>
      )}

      <Section icon={<GamesIcon size={22} />} en="Games plan" ar="خطة الألعاب" className="plan-card">
        {event.category === 'conference' && (
          <p className="conference-note">
            <strong>Conference</strong>
            {conference ? (
              <>
                {' '}· <Link href="/conferences">{conference.name}</Link> ({formatConferenceDates(conference)})
                {conferenceLeader && <> · Conference leader: <strong>{conferenceLeader}</strong></>}
              </>
            ) : (
              <span className="muted"> · not inside any conference’s dates yet</span>
            )}
          </p>
        )}
        {plans.length || event.day_details ? (
          <>
            {plans.map(({ plan, i, day }) => (
              <div key={i} className="day-plan-view">
                {multiDay && (
                  <h3>
                    Sub event {i + 1}
                    {day && (
                      <small className="muted">
                        {subEventName(day) ? ` · ${subEventName(day)}` : ''} · <span dir="rtl">{arDate(day.date)}</span>
                      </small>
                    )}
                  </h3>
                )}
                {multiDay && day && <TimeSlotList times={day.times} icons className="day-plan-times" />}
                <div className="ev-leaders">
                  {plan.leaders.length > 0 && (
                    <Item en={plan.leaders.length > 1 ? 'Leaders' : 'Leader'} ar="القائد">{names(plan.leaders)}</Item>
                  )}
                  {plan.co_leaders.length > 0 && (
                    <Item en={plan.co_leaders.length > 1 ? 'Co-Leaders' : 'Co-Leader'} ar="مساعد القائد">{names(plan.co_leaders)}</Item>
                  )}
                </div>
                {plan.games.length > 0 && (
                  <div className="games-grid">
                    {plan.games.map((g, j) => (
                      <GameCard key={j} index={j} game={g} />
                    ))}
                  </div>
                )}
              </div>
            ))}
            {event.day_details && <Item en="Details of the day" ar="تفاصيل اليوم">{event.day_details}</Item>}
            <p className="ev-plan-link">
              <Link href={`/event-management?event=${event.id}`} className="btn btn-ghost">
                <EditIcon size={16} /> Edit games plan
              </Link>
            </p>
          </>
        ) : (
          <p className="muted">
            No games plan yet. <Link href={`/event-management?event=${event.id}`}>Add one with One 99 Event Management</Link>
          </p>
        )}
      </Section>
    </article>
  );
}
