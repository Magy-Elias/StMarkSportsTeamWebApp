import { createClient } from '@/lib/supabase/server';
import { ANALYTICS_COLUMNS, buildAnalytics } from '@/lib/analytics';
import { BarList, ChartCard, ColumnChart } from '@/components/Charts';
import PagedBarList from '@/components/PagedBarList';

// Home: team statistics about events (no links; use the sidebar to open pages).
export default async function Home() {
  const supabase = await createClient();
  const { data, error } = await supabase.from('events').select(ANALYTICS_COLUMNS);
  const a = buildAnalytics(data ?? []);
  const current = 6; // eventsByMonth: 6 months back, this month, 5 ahead

  const tiles = [
    { label: 'Total events', value: a.totals.all },
    { label: 'Upcoming', value: a.totals.upcoming },
    { label: 'Completed', value: a.totals.completed },
    { label: 'Pending review', value: a.totals.pending },
    { label: 'Total Sub Events', value: a.totals.eventDays },
    { label: 'Participants', value: a.totals.participants.toLocaleString('en-GB') },
  ];

  return (
    <section className="home">
      <div className="hero">
        <img src="/logo.svg" alt="" className="hero-logo" />
        <div>
          <h1>Welcome to ONE99 Sports Team</h1>
          <p>Event statistics at a glance.</p>
        </div>
      </div>

      {error ? <p className="error">Could not load statistics: {error.message}</p> : null}

      <div className="stat-grid">
        {tiles.map((t) => (
          <div key={t.label} className="stat-tile">
            <span className="stat-value">{t.value}</span>
            <span className="stat-label">{t.label}</span>
          </div>
        ))}
      </div>

      <div className="chart-grid">
        <ChartCard title="Events per month" note={`Approved events, 6 months back to 5 ahead (${a.thisMonth} marked).`}>
          <ColumnChart bars={a.eventsByMonth} unit="events" highlight={current} />
        </ChartCard>
        <ChartCard title="Participants per month" note="Expected participants of approved events.">
          <ColumnChart bars={a.participantsByMonth} unit="participants" highlight={current} />
        </ChartCard>

        <ChartCard title="Participants per event" note="Approved events, biggest first, by expected participants." wide>
          <PagedBarList bars={a.participantsByEvent} unit="participants" />
        </ChartCard>

        <ChartCard title="Events by status" note="Every event request.">
          <BarList bars={a.status} unit="events" tones={['tone-blue', 'tone-green', 'tone-amber', 'tone-red']} />
        </ChartCard>
        <ChartCard title="New requests" note="Event Registration submissions, last 7 months.">
          <ColumnChart bars={a.requestsByMonth} unit="requests" highlight={current} />
        </ChartCard>

        <ChartCard title="Top locations" note="Approved events per place.">
          <BarList bars={a.locations} unit="events" />
        </ChartCard>
        <ChartCard title="Event type" note="Approved events.">
          <BarList bars={a.category} unit="events" />
        </ChartCard>

        <ChartCard title="Upcoming events readiness" note="Has Event Management been filled in?" wide>
          <BarList bars={a.gamesPlan} unit="events" tones={['tone-green', 'tone-amber']} />
        </ChartCard>
      </div>
    </section>
  );
}
