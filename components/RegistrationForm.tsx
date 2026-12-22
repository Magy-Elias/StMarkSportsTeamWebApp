'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { saveErrorMessage } from '@/components/EventForm';
import { CATEGORY_FIELD, FORM1_CONTACTS, FORM1_FIELDS } from '@/components/form1Fields';
import { CalendarIcon, ClockIcon, PhoneIcon, SparklesIcon, UserIcon, UsersIcon } from '@/components/icons';
import { notifyTeamOfSubmission, sendEventUpdatedEmails } from '@/lib/notify';
import { endsTooEarly, subEvent, type ScheduleSlot, type TimeRange } from '@/lib/schedule';
import { supabase } from '@/lib/supabase/client';

// Public Event Registration form (/event-registration): three steps (event
// details, contact person, sub events), a progress bar, and a submit bar that
// stays at the bottom of the screen.
// The admin's Edit page (/events/[id]/edit) uses the same form with `edit`:
// it starts filled in, saves changes to the event and emails its leaders.

/** Sub events per event. The database accepts games plans for up to 31 (day 0–30). */
const MAX_SUB_EVENTS = 30;
/** Time slots per sub event. */
const MAX_TIME_SLOTS = 6;

/** Event type (required): see lib/conferences.ts. */
const CATEGORIES = [
  { value: 'one_day', en: 'One day', ar: 'يوم واحد' },
  { value: 'conference', en: 'Conference', ar: 'مؤتمر' },
] as const;
/** Every sub event must be at least this many days from today. */
const MIN_DAYS_AHEAD = 14;
// Turned off for now: set back to true to require events to be at least MIN_DAYS_AHEAD days away.
export const ENFORCE_MIN_DAYS_AHEAD = false;

/** One sub event in the form: a date (two sub events may share one), its goal and 1+ time slots. */
export type Day = { date: string; station: string; title: string; times: TimeRange[] };
const newSlot = (): TimeRange => ({ from: '15:00', to: '16:00', area: '' });
const newDay = (): Day => ({ date: '', station: '', title: '', times: [newSlot()] });
const toSchedule = (days: Day[]): ScheduleSlot[] => days.map((d) => subEvent(d.date, d.title.trim(), d.times, d.station));

const EMPTY = {
  /** 'one_day' or 'conference' (required, no default). */
  category: '',
  title: '',
  day_name: '',
  location: '',
  general_goal: '',
  participants_count: '',
  responsible_person: '',
  phone: '',
  email: '',
  remarks: '',
};
export type Values = typeof EMPTY;

/** Edit mode: the event to change and its current details. */
export type EditEvent = { id: string; values: Values; days: Day[] };

/** Arabic name of each field, for the "what changed" list in the leaders' email. */
const FIELD_LABELS: Record<string, string> = Object.fromEntries(
  [CATEGORY_FIELD, ...FORM1_FIELDS].map((f) => [f.name, ('sectionLabel' in f && f.sectionLabel) || f.label]),
);

const filled = (v: string) => v.trim() !== '';
const isEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());

/** Browser's own date + n days, as "YYYY-MM-DD". */
const daysFromToday = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const slotTooEarly = (t: TimeRange) => Boolean(t.from && t.to && endsTooEarly(t.from, t.to));

/** A sub event's problem (English · Arabic), or null. Empty fields aren't problems, just not done yet. */
function dayError(d: Day, minDate: string, allowed: string[] = []): string | null {
  // When editing, the event's own dates stay allowed even if they're now close.
  if (d.date && minDate && d.date < minDate && !allowed.includes(d.date)) {
    return 'Events must be at least 2 weeks from today. · لا يمكن أن يكون موعد الحدث قبل مرور أسبوعين من اليوم.';
  }
  if (d.times.some(slotTooEarly)) {
    return 'The end time must be after the start time. · وقت النهاية يجب أن يكون بعد وقت البداية.';
  }
  return null;
}

/** Field label: English (with * or "optional") on the left, Arabic on the right. */
function Field({
  en,
  ar,
  required,
  className,
  children,
}: {
  en: string;
  ar: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`reg-field${className ? ` ${className}` : ''}`}>
      <span className="reg-label">
        <span>
          {en}
          {required ? <span className="reg-req" aria-hidden="true">*</span> : <span className="reg-optional"> (optional)</span>}
        </span>
        <span dir="rtl" lang="ar" className="reg-label-ar">{ar}</span>
      </span>
      {children}
    </label>
  );
}

function Step({
  n,
  icon,
  en,
  ar,
  children,
}: {
  n: number;
  icon: React.ReactNode;
  en: string;
  ar: string;
  children: React.ReactNode;
}) {
  return (
    <section className="reg-card" aria-labelledby={`reg-step-${n}`}>
      <header className="reg-step-header">
        <span className="reg-step-icon">{icon}</span>
        <div className="reg-step-titles">
          <span className="reg-step-number">STEP {n}</span>
          <h2 id={`reg-step-${n}`}>{en}</h2>
        </div>
        <span dir="rtl" lang="ar" className="reg-step-ar">{ar}</span>
      </header>
      {children}
    </section>
  );
}

export default function RegistrationForm({ edit }: { edit?: EditEvent }) {
  const router = useRouter();
  const [values, setValues] = useState<Values>(edit?.values ?? EMPTY);
  const [days, setDays] = useState<Day[]>(edit?.days.length ? edit.days.slice(0, MAX_SUB_EVENTS) : [newDay()]);
  const allowedDates = edit?.days.map((d) => d.date).filter(Boolean) ?? [];
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Earliest allowed date; worked out in the browser so it uses the visitor's "today".
  const [minDate, setMinDate] = useState('');
  useEffect(() => {
    if (ENFORCE_MIN_DAYS_AHEAD) setMinDate(daysFromToday(MIN_DAYS_AHEAD));
  }, []);

  const set = (key: keyof Values) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  const setDay = (i: number, key: 'date' | 'station' | 'title') => (e: React.ChangeEvent<HTMLInputElement>) =>
    setDays((all) => all.map((d, j) => (j === i ? { ...d, [key]: e.target.value } : d)));

  /** Change, add or remove one of a sub event's time slots. */
  const setTimes = (i: number, change: (times: TimeRange[]) => TimeRange[]) =>
    setDays((all) => all.map((d, j) => (j === i ? { ...d, times: change(d.times) } : d)));
  const setSlot = (i: number, k: number, key: keyof TimeRange) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setTimes(i, (times) => times.map((t, n) => (n === k ? { ...t, [key]: e.target.value } : t)));

  const setDayCount = (n: number) =>
    setDays((all) => {
      const next = all.slice(0, n);
      while (next.length < n) next.push(newDay());
      return next;
    });

  // Which steps are done.
  const steps = [
    {
      label: 'event details',
      done:
        filled(values.category) &&
        filled(values.title) &&
        filled(values.day_name) &&
        filled(values.location) &&
        filled(values.general_goal) &&
        filled(values.participants_count),
    },
    {
      label: 'contact information',
      done: filled(values.responsible_person) && filled(values.phone) && isEmail(values.email),
    },
    {
      label: 'sub events',
      done: days.every(
        (d) => d.date && filled(d.title) && d.times.length && d.times.every((t) => t.from && t.to) && !dayError(d, minDate, allowedDates),
      ),
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const missing = steps.filter((s) => !s.done).map((s) => s.label);
  const ready = missing.length === 0;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    setSaveError(null);

    const schedule = toSchedule(days);
    const clean = (v: string) => (filled(v) ? v.trim() : null);
    const fields = {
      category: values.category,
      title: values.title.trim(),
      day_name: clean(values.day_name),
      location: clean(values.location),
      general_goal: clean(values.general_goal),
      participants_count: Number(values.participants_count),
      responsible_person: clean(values.responsible_person),
      phone: clean(values.phone),
      email: clean(values.email),
      remarks: clean(values.remarks),
      schedule,
      // The event's main date (calendar, sorting, duplicate check) is its earliest sub event's date.
      event_date: schedule.map((d) => d.date).sort()[0],
    };

    if (edit) {
      // Only these details change; status and the games plan stay as they are.
      const { error } = await supabase.from('events').update(fields).eq('id', edit.id);
      if (error) {
        setSaving(false);
        setSaveError(saveErrorMessage(error));
        return;
      }
      // Tell the event's leaders and co-leaders what changed (doesn't hold up the page).
      const before: Record<string, unknown> = {
        ...edit.values,
        participants_count: Number(edit.values.participants_count),
        schedule: toSchedule(edit.days),
      };
      const norm = (v: unknown) => (typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '').trim());
      const changes = Object.keys(FIELD_LABELS)
        .filter((k) => norm(before[k]) !== norm(fields[k as keyof typeof fields]))
        .map((k) => FIELD_LABELS[k]);
      if (changes.length) void sendEventUpdatedEmails(edit.id, changes);
      router.push(`/events/${edit.id}`);
      router.refresh();
      return;
    }

    // The ID is generated here rather than read back after the insert, because
    // visitors who aren't logged in are allowed to add events but not read them.
    const id = crypto.randomUUID();
    const { error } = await supabase.from('events').insert({ id, status: 'pending', ...fields });
    if (error) {
      setSaving(false);
      setSaveError(saveErrorMessage(error));
      return;
    }
    // Tell the team about the new request (doesn't hold up the visitor).
    void notifyTeamOfSubmission(id);
    // replace() so the browser's Back button doesn't return to the submitted form.
    router.replace(`/event-registration/submitted?id=${id}`);
  };

  return (
    <div className="reg" dir="ltr">
      {edit ? (
        <Link href={`/events/${edit.id}`} className="back-link reg-back">
          ← Back to event
        </Link>
      ) : (
        <div className="logos-row reg-logos">
          <img src="/logo.svg" alt="ONE99 Sports Team" className="form-logo" />
          <img src="/st-mark-logo-round.png" alt="St. Mark" className="form-logo" />
        </div>
      )}

      <header className="reg-hero">
        <p className="reg-hero-team">ONE99 Sports Team</p>
        <h1>{edit ? 'Edit event' : 'Event Registration'}</h1>
        {edit && edit.values.title && <p className="reg-hero-event" dir="auto">{edit.values.title}</p>}
        <p dir="rtl" lang="ar" className="reg-hero-ar">{edit ? 'تعديل الحدث' : 'نموذج تسجيل فعالية'}</p>
        <div className="reg-progress-text">
          <span>{doneCount} of {steps.length} steps complete</span>
          {!edit && <span>~3 min</span>}
        </div>
        <div
          className="reg-progress"
          role="progressbar"
          aria-label="Steps complete"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={doneCount}
        >
          <span style={{ width: `${(doneCount / steps.length) * 100}%` }} />
        </div>
      </header>

      <form onSubmit={onSubmit} className="reg-form" noValidate>
        <Step n={1} icon={<SparklesIcon size={22} />} en="Event details" ar="تفاصيل الحدث">
          <fieldset className="reg-field reg-category">
            <legend className="reg-label">
              <span>
                Event type<span className="reg-req" aria-hidden="true">*</span>
              </span>
              <span dir="rtl" lang="ar" className="reg-label-ar">نوع الحدث</span>
            </legend>
            <div className="reg-category-options">
              {CATEGORIES.map((c) => (
                <label key={c.value} className={`reg-category-option${values.category === c.value ? ' is-selected' : ''}`}>
                  <input
                    type="radio"
                    name="category"
                    value={c.value}
                    checked={values.category === c.value}
                    onChange={() => setValues((v) => ({ ...v, category: c.value }))}
                    required
                  />
                  <span className="reg-category-text">
                    <strong>{c.en}</strong>
                    <span dir="rtl" lang="ar">{c.ar}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <Field en="Service or meeting name / Grade" ar="اسم الخدمة او الاجتماع / رقم Grade" required>
            <input value={values.title} onChange={set('title')} placeholder="e.g. Youth meeting – Grade 5" required />
          </Field>
          <div className="reg-grid">
            <Field en="Day name" ar="اسم اليوم" required>
              <input value={values.day_name} onChange={set('day_name')} placeholder="e.g. Sports Day" required />
            </Field>
            <Field en="Location" ar="المكان" required>
              <input value={values.location} onChange={set('location')} placeholder="e.g. Church hall" required />
            </Field>
          </div>
          <Field en="General goal" ar="الهدف العام" required>
            <textarea
              value={values.general_goal}
              onChange={set('general_goal')}
              placeholder="What do you hope to achieve overall?"
              rows={4}
              required
            />
          </Field>
          <Field en="Number of participants" ar="عدد المشاركين" required className="reg-half">
            <span className="reg-input-icon">
              <UsersIcon size={18} />
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={values.participants_count}
                onChange={(e) => setValues((v) => ({ ...v, participants_count: e.target.value.replace(/\D/g, '') }))}
                placeholder="0"
                required
              />
            </span>
          </Field>
        </Step>

        <Step n={2} icon={<UserIcon size={22} />} en="Contact person" ar="الشخص المسؤول">
          <Field en="Service Leader / Person in charge of the Day from the Service" ar="امين الاسرة / الشخص المسؤول عن اليوم من الاسرة" required>
            <input value={values.responsible_person} onChange={set('responsible_person')} placeholder="Full name" autoComplete="name" required />
          </Field>
          <div className="reg-grid">
            <Field en="Phone number" ar="رقم التليفون" required>
              <input type="tel" value={values.phone} onChange={set('phone')} placeholder="+971 5X XXX XXXX" autoComplete="tel" required />
            </Field>
            <Field en="Email" ar="البريد الإلكتروني" required>
              <input
                type="email"
                value={values.email}
                onChange={set('email')}
                placeholder="name@example.com"
                autoComplete="email"
                aria-invalid={filled(values.email) && !isEmail(values.email)}
                required
              />
            </Field>
          </div>
        </Step>

        <Step n={3} icon={<CalendarIcon size={22} />} en="Sub events" ar="الأحداث الفرعية">
          <div className="reg-days-count">
            <div>
              <span className="reg-days-count-en">How many sub events?</span>
              <span dir="rtl" lang="ar" className="reg-days-count-ar">عدد الأحداث الفرعية</span>
            </div>
            <div className="reg-stepper">
              <button type="button" onClick={() => setDayCount(days.length - 1)} disabled={days.length <= 1} aria-label="One sub event fewer">
                −
              </button>
              <output aria-live="polite" aria-label="Number of sub events">{days.length}</output>
              <button
                type="button"
                onClick={() => setDayCount(days.length + 1)}
                disabled={days.length >= MAX_SUB_EVENTS}
                aria-label="One more sub event"
              >
                +
              </button>
            </div>
          </div>
          <p className="reg-note">
            <ClockIcon size={18} />
            <span>
              {ENFORCE_MIN_DAYS_AHEAD && 'Events must be at least 2 weeks from today. '}Two sub events can be on the same date.
              {ENFORCE_MIN_DAYS_AHEAD && (
                <>
                  {' '}
                  <span dir="rtl" lang="ar">· لا يمكن أن يكون موعد الحدث قبل مرور أسبوعين</span>
                </>
              )}
            </span>
          </p>
          {days.map((d, i) => {
            const error = dayError(d, minDate, allowedDates);
            return (
              <fieldset key={i} className="reg-day">
                <legend className="sr-only">Sub event {i + 1}</legend>
                <div className="reg-day-header">
                  <span className="reg-day-pill">Sub event {i + 1}</span>
                  <span dir="rtl" lang="ar" className="reg-label-ar">الحدث الفرعي {i + 1}</span>
                </div>
                <Field en="Station Name" ar="اسم المحطة">
                  <input value={d.station} onChange={setDay(i, 'station')} placeholder="e.g. Station 1" />
                </Field>
                <div className="reg-grid">
                  <Field en="Goal" ar="الهدف" required>
                    <input value={d.title} onChange={setDay(i, 'title')} placeholder="e.g. Reflection 1" required />
                  </Field>
                  <Field en="Date" ar="التاريخ" required>
                    <input
                      type="date"
                      value={d.date}
                      min={(minDate && allowedDates.some((a) => a < minDate) ? undefined : minDate) || undefined}
                      max="9999-12-31"
                      onChange={setDay(i, 'date')}
                      aria-invalid={Boolean(d.date && minDate && d.date < minDate && !allowedDates.includes(d.date))}
                      required
                    />
                  </Field>
                </div>
                <div className="reg-slots" role="group" aria-label={`Sub event ${i + 1} time slots`}>
                  <div className="reg-slots-header">
                    <span>Time slots</span>
                    <span dir="rtl" lang="ar" className="reg-label-ar">المواعيد</span>
                  </div>
                  {d.times.map((t, k) => (
                    <div key={k} className="reg-slot">
                      <span className="reg-slot-n" aria-hidden="true">{k + 1}</span>
                      <Field en="From" ar="من" required>
                        <input type="time" value={t.from} onChange={setSlot(i, k, 'from')} required />
                      </Field>
                      <Field en="To" ar="إلى" required>
                        <input type="time" value={t.to} onChange={setSlot(i, k, 'to')} aria-invalid={slotTooEarly(t)} required />
                      </Field>
                      <Field en="Area" ar="المكان" className="reg-slot-area">
                        <input value={t.area ?? ''} onChange={setSlot(i, k, 'area')} placeholder="e.g. Hall 1" />
                      </Field>
                      {d.times.length > 1 && (
                        <button
                          type="button"
                          className="reg-slot-remove"
                          onClick={() => setTimes(i, (times) => times.filter((_, n) => n !== k))}
                          aria-label={`Remove time slot ${k + 1}`}
                          title="Remove time slot"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                  {d.times.length < MAX_TIME_SLOTS && (
                    <button type="button" className="reg-slot-add" onClick={() => setTimes(i, (times) => [...times, newSlot()])}>
                      + Add time slot · <span dir="rtl" lang="ar">إضافة موعد</span>
                    </button>
                  )}
                </div>
                {error && <p className="reg-day-error" role="alert">{error}</p>}
              </fieldset>
            );
          })}
        </Step>

        <section className="reg-card">
          <Field en="Remarks" ar="ملاحظات">
            <textarea value={values.remarks} onChange={set('remarks')} placeholder="Anything else we should know?" rows={4} />
          </Field>
        </section>

        {!edit && (
          <section className="reg-contact" aria-labelledby="reg-contact-title">
            <h2 id="reg-contact-title">
              <PhoneIcon size={20} /> Questions? Get in touch
            </h2>
            <div className="reg-contact-grid">
              {FORM1_CONTACTS.map((c) => (
                <a key={c.name} href={`tel:${c.phone.replace(/\s/g, '')}`} className="reg-contact-card">
                  <span className="reg-contact-name">{c.name}</span>
                  <span className="reg-contact-phone">{c.phone}</span>
                </a>
              ))}
            </div>
          </section>
        )}

        <div className="reg-submit-bar">
          {saveError && <p className="error" role="alert" dir="auto">{saveError}</p>}
          <button type="submit" className="reg-submit" disabled={!ready || saving}>
            {saving ? (edit ? 'Saving…' : 'Submitting…') : edit ? (
              <>Save changes · <span dir="rtl" lang="ar">حفظ التعديلات</span></>
            ) : (
              <>Submit registration · <span dir="rtl" lang="ar">تسجيل</span></>
            )}
          </button>
          <p className="reg-submit-hint" role="status">
            {ready ? (edit ? 'All set — ready to save.' : 'All set — ready to submit.') : `Still needed: ${missing.join(', ')}`}
          </p>
          {edit && (
            <Link href={`/events/${edit.id}`} className="reg-cancel">
              Cancel
            </Link>
          )}
        </div>
      </form>
    </div>
  );
}
