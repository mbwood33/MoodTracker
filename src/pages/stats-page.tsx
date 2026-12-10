import {
  BarChart3,
  CalendarDays,
  Flame,
  LoaderCircle,
  Maximize2,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { calculateMoodStatistics, type MoodEntry } from '@/domain';
import { DexieLocalEntryRepository } from '@/data/local';
import { useAuth } from '@/features/auth';

import { MoodChartDialog } from './mood-chart-dialog';
import { MoodPeriodInsights } from './mood-period-insights';
import {
  buildChartDays,
  buildSmoothPaths,
  formatChartDate,
  summarizeChartDays,
  type ChartDay,
  type ChartView,
  type StatsRangeDays,
} from './stats-page-utils';
import { YearlyMoodReport } from './yearly-mood-report';

const moodLabels = ['Awful', 'Bad', 'Meh', 'Good', 'Rad'];
const moodColors = [
  'var(--mood-awful)',
  'var(--mood-bad)',
  'var(--mood-meh)',
  'var(--mood-good)',
  'var(--mood-rad)',
];
type ChartWindowDirection = 'older' | 'newer';

export function StatsPage() {
  const { status, user } = useAuth();
  const userId = user?.uid;
  const [snapshot, setSnapshot] = useState<{
    userId: string;
    refreshCount: number;
    entries: MoodEntry[] | null;
  } | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);
  const [chartView, setChartView] = useState<ChartView>('bar');
  const [chartExpanded, setChartExpanded] = useState(false);
  const [rangeDays, setRangeDays] = useState<StatsRangeDays>(30);
  const [windowOffset, setWindowOffset] = useState(0);
  const [chartWindowDirection, setChartWindowDirection] =
    useState<ChartWindowDirection>('older');

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void new DexieLocalEntryRepository()
      .listForUser(userId)
      .then((entries) => {
        if (active) setSnapshot({ userId, refreshCount, entries });
      })
      .catch(() => {
        if (active) setSnapshot({ userId, refreshCount, entries: null });
      });
    return () => {
      active = false;
    };
  }, [userId, refreshCount]);

  const entries =
    snapshot?.userId === userId && snapshot?.refreshCount === refreshCount
      ? snapshot.entries
      : undefined;
  const stats = useMemo(
    () => (entries ? calculateMoodStatistics(entries) : null),
    [entries],
  );
  const chartDays = useMemo(
    () =>
      stats ? buildChartDays(stats.dailyMoods, windowOffset, rangeDays) : [],
    [rangeDays, stats, windowOffset],
  );
  const selectedPeriod = useMemo(
    () => summarizeChartDays(chartDays),
    [chartDays],
  );

  if (status === 'loading') return <LoadingState />;
  if (!userId) return <SignedOutState />;
  if (entries === undefined) return <LoadingState />;
  if (entries === null) {
    return (
      <div className="py-8" role="alert">
        <p>Couldn’t load your statistics from this device.</p>
        <button
          className="text-primary mt-2 underline"
          onClick={() => setRefreshCount((count) => count + 1)}
          type="button"
        >
          Try again
        </button>
      </div>
    );
  }
  if (!stats || stats.entries === 0) return <EmptyState />;

  const oldestDate = stats.dailyMoods[0]?.date;
  const canViewOlder = Boolean(
    oldestDate && chartDays[0] && chartDays[0].date > oldestDate,
  );
  const maxEntries = Math.max(...chartDays.map((day) => day.entryCount), 1);
  const chartWindowKey = `${rangeDays}-${chartDays[0]?.date ?? 'empty'}`;

  const showOlderEntries = () => {
    setChartWindowDirection('older');
    setWindowOffset((offset) => offset + 1);
  };

  const showNewerEntries = () => {
    setChartWindowDirection('newer');
    setWindowOffset((offset) => Math.max(0, offset - 1));
  };
  const changeRange = (nextRange: StatsRangeDays) => {
    setRangeDays(nextRange);
    setWindowOffset(0);
    setChartWindowDirection('newer');
  };
  const rangeLabel = `${formatDate(chartDays[0]?.date)} – ${formatDate(chartDays.at(-1)?.date)}`;

  return (
    <section className="mx-auto max-w-5xl min-w-0 pb-8">
      <p className="text-primary text-sm font-medium">Stats</p>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Your mood, clearly
          </h1>
          <p className="text-muted-foreground mt-2 max-w-2xl leading-7">
            Based on {stats.entries} entries across {stats.loggedDays} logged{' '}
            {stats.loggedDays === 1 ? 'day' : 'days'}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <a
            className="text-primary text-sm font-medium underline-offset-4 hover:underline"
            href="#yearly-report"
          >
            Yearly report
          </a>
          <button
            className="text-primary text-sm font-medium underline-offset-4 hover:underline"
            onClick={() => setRefreshCount((count) => count + 1)}
            type="button"
          >
            Refresh
          </button>
        </div>
      </div>

      <section
        aria-label="Mood summary"
        className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <StatCard
          icon={TrendingUp}
          label="Average daily mood"
          value={formatMood(selectedPeriod.averageDailyMood)}
        />
        <StatCard
          icon={CalendarDays}
          label="Logged days"
          value={String(stats.loggedDays)}
        />
        <StatCard
          icon={Flame}
          label="Current chain"
          value={`${stats.currentChain} days`}
        />
        <StatCard
          icon={BarChart3}
          label="Longest chain"
          value={`${stats.longestChain} days`}
        />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <article className="border-border bg-card min-w-0 overflow-hidden rounded-3xl border p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Daily mood</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                {rangeLabel}. Missing days remain gaps.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <label className="text-muted-foreground flex items-center gap-2 text-sm">
                View
                <select
                  aria-label="Daily mood range"
                  className="border-input bg-background text-foreground h-9 rounded-lg border px-2.5 text-sm"
                  value={rangeDays}
                  onChange={(event) =>
                    changeRange(Number(event.target.value) as StatsRangeDays)
                  }
                >
                  <option value={30}>30 days</option>
                  <option value={60}>60 days</option>
                  <option value={90}>90 days</option>
                </select>
              </label>
              <div
                className="bg-muted flex rounded-lg p-1"
                aria-label="Chart type"
                role="group"
              >
                <ChartToggle
                  active={chartView === 'bar'}
                  onClick={() => setChartView('bar')}
                >
                  Bars
                </ChartToggle>
                <ChartToggle
                  active={chartView === 'line'}
                  onClick={() => setChartView('line')}
                >
                  Smooth line
                </ChartToggle>
              </div>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <button
              className="border-input hover:bg-muted rounded-lg border px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!canViewOlder}
              onClick={showOlderEntries}
              type="button"
            >
              ← Older
            </button>
            <button
              className="border-input hover:bg-muted rounded-lg border px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
              disabled={windowOffset === 0}
              onClick={showNewerEntries}
              type="button"
            >
              Newer →
            </button>
          </div>
          <button
            type="button"
            aria-label="Expand mood graph"
            aria-haspopup="dialog"
            onClick={() => setChartExpanded(true)}
            className={`stats-chart-window stats-chart-window--${chartWindowDirection} group focus-visible:ring-ring relative block w-full min-w-0 cursor-zoom-in overflow-hidden rounded-lg text-left focus-visible:ring-2 focus-visible:ring-inset`}
            key={chartWindowKey}
          >
            {chartView === 'bar' ? (
              <MoodBarChart days={chartDays} />
            ) : (
              <MoodLineChart days={chartDays} />
            )}
            <span
              aria-hidden="true"
              className="bg-card/95 text-primary group-hover:bg-accent absolute top-1 right-0 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium"
            >
              <Maximize2 className="size-3.5" /> Expand mood graph
            </span>
          </button>
          <p className="text-muted-foreground mt-5 text-xs leading-5">
            Daily mood is the average of all entries recorded on the same local
            calendar date. The line is constrained to the 1–5 scale and does not
            connect missing days.
          </p>
        </article>

        <article className="border-border bg-card min-w-0 rounded-3xl border p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold">Mood distribution</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            How individual entries are rated from {rangeLabel}.
          </p>
          <div className="mt-6 space-y-4">
            {selectedPeriod.distribution.map((count, index) => (
              <div key={moodLabels[index]}>
                <div className="mb-1.5 flex justify-between text-sm">
                  <span>{moodLabels[index]}</span>
                  <span className="text-muted-foreground">
                    {count} ·{' '}
                    {selectedPeriod.entries
                      ? Math.round((count / selectedPeriod.entries) * 100)
                      : 0}
                    %
                  </span>
                </div>
                <div className="bg-muted h-2.5 overflow-hidden rounded-full">
                  <div
                    className="h-full rounded-full"
                    style={{
                      backgroundColor: moodColors[index],
                      width: `${selectedPeriod.entries ? (count / selectedPeriod.entries) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="text-muted-foreground mt-6 text-xs leading-5">
            This counts entries, not days—multiple check-ins on one day each
            count here.
          </p>
        </article>
      </div>

      <MoodPeriodInsights days={chartDays} rangeLabel={rangeLabel} />

      <article className="border-border bg-card mt-6 rounded-3xl border p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold">Logging activity</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Entries per day for the selected period.
        </p>
        <div
          aria-label="Logging activity in selected period"
          aria-live="polite"
          className={`stats-chart-window stats-chart-window--${chartWindowDirection} min-w-0 overflow-hidden`}
          key={chartWindowKey}
        >
          <div className="mt-5 flex h-20 w-full min-w-0 items-end gap-px">
            {chartDays.map((day) => (
              <div
                className="bg-secondary min-w-0 flex-1 rounded-t-md"
                key={day.date}
                style={{
                  height: day.entryCount
                    ? `${Math.max(8, (day.entryCount / maxEntries) * 72)}px`
                    : '2px',
                }}
                title={`${day.date}: ${day.entryCount} entries`}
              />
            ))}
          </div>
        </div>
      </article>
      <div id="yearly-report" className="mt-8 scroll-mt-24">
        <YearlyMoodReport entries={entries} />
      </div>
      {chartExpanded && (
        <MoodChartDialog
          days={chartDays}
          rangeLabel={rangeLabel}
          view={chartView}
          onViewChange={setChartView}
          onClose={() => setChartExpanded(false)}
        />
      )}
    </section>
  );
}

function ChartToggle({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={active}
      className={`rounded-md px-2.5 py-1 text-xs font-medium ${active ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

function MoodBarChart({ days }: { days: ChartDay[] }) {
  return (
    <span
      className="mt-9 block w-full min-w-0 overflow-hidden"
      aria-label="Daily mood bar chart"
    >
      <span className="flex h-40 w-full min-w-0 items-end gap-px">
        {days.map((day) => (
          <span
            className="group/day relative flex h-full min-w-0 flex-1 items-end"
            key={day.date}
          >
            {day.average === null ? (
              <span
                className="bg-muted mt-auto h-0.5 w-full"
                title={`${day.date}: no entries`}
              />
            ) : (
              <>
                <span className="bg-card text-muted-foreground pointer-events-none absolute top-0 left-1/2 z-10 -translate-x-1/2 rounded px-1 text-[10px] whitespace-nowrap opacity-0 shadow-sm transition-opacity group-hover/day:opacity-100">
                  {formatMood(day.average)}
                </span>
                <span
                  className="mood-chart-bar-gradient w-full rounded-t-sm transition-opacity group-hover/day:opacity-80"
                  style={{
                    height: `${Math.max(12, (day.average / 5) * 115)}px`,
                  }}
                  title={`${day.date}: ${formatMood(day.average)} from ${day.entryCount} entries`}
                />
              </>
            )}
          </span>
        ))}
      </span>
      <span className="text-muted-foreground mt-2 flex justify-between text-[10px]">
        <span>{days[0]?.date}</span>
        <span>{days.at(-1)?.date}</span>
      </span>
    </span>
  );
}

function MoodLineChart({ days }: { days: ChartDay[] }) {
  const paths = buildSmoothPaths(
    days,
    (index) => ((index + 0.5) / days.length) * 100,
    yFor,
    18 / days.length,
  );
  return (
    <span
      className="mt-9 block w-full min-w-0 overflow-hidden"
      aria-label="Daily mood smooth line chart"
    >
      <svg
        className="block h-44 w-full overflow-visible"
        preserveAspectRatio="none"
        role="img"
        viewBox="0 0 100 100"
      >
        <title>Daily mood averages from 1 to 5; missing days are gaps.</title>
        <defs>
          <linearGradient
            gradientUnits="userSpaceOnUse"
            id="daily-mood-line-gradient"
            x1="0"
            x2="0"
            y1="100"
            y2="0"
          >
            {moodColors.map((color, index) => (
              <stop key={color} offset={`${index * 25}%`} stopColor={color} />
            ))}
          </linearGradient>
        </defs>
        <line
          stroke="currentColor"
          className="text-border"
          strokeDasharray="2 2"
          x1="0"
          x2="100"
          y1="0"
          y2="0"
        />
        <line
          stroke="currentColor"
          className="text-border"
          strokeDasharray="2 2"
          x1="0"
          x2="100"
          y1="100"
          y2="100"
        />
        {paths.map((path, index) => (
          <path
            d={path}
            fill="none"
            key={index}
            stroke="url(#daily-mood-line-gradient)"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <span className="text-muted-foreground mt-2 flex justify-between text-[10px]">
        <span>{days[0]?.date}</span>
        <span>{days.at(-1)?.date}</span>
      </span>
    </span>
  );
}

function yFor(average: number) {
  return 100 - ((Math.min(5, Math.max(1, average)) - 1) / 4) * 100;
}
function formatDate(date: string | undefined) {
  return date
    ? formatChartDate(date, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '';
}

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof TrendingUp;
  label: string;
  value: string;
}) {
  return (
    <article className="border-border bg-card rounded-2xl border p-4 shadow-sm">
      <Icon className="text-primary size-5" />
      <p className="text-muted-foreground mt-4 text-sm">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </article>
  );
}
function formatMood(value: number | null) {
  return value === null ? '—' : value.toFixed(2);
}
function LoadingState() {
  return (
    <div className="text-muted-foreground flex items-center gap-2 py-12">
      <LoaderCircle className="size-5 animate-spin" /> Loading your statistics…
    </div>
  );
}
function SignedOutState() {
  return (
    <section>
      <p className="text-primary text-sm font-medium">Stats</p>
      <h1 className="mt-1 text-3xl font-semibold">Your mood, clearly</h1>
      <p className="text-muted-foreground mt-3 leading-7">
        Sign in to see patterns from your private entries.
      </p>
    </section>
  );
}
function EmptyState() {
  return (
    <section>
      <p className="text-primary text-sm font-medium">Stats</p>
      <h1 className="mt-1 text-3xl font-semibold">Your mood, clearly</h1>
      <div className="border-border bg-card mt-7 max-w-xl rounded-3xl border p-6 shadow-sm">
        <h2 className="text-lg font-semibold">No entries yet</h2>
        <p className="text-muted-foreground mt-2 leading-6">
          Add a few check-ins and this page will show your daily averages,
          streaks, and mood distribution.
        </p>
      </div>
    </section>
  );
}
