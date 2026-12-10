import { useMemo } from 'react';

import { summarizeWeekdayMoods } from '@/domain';
import {
  calculateMoodStability,
  getSevenDayRollingMood,
} from '@/domain/stats/mood-stability';

import { buildSmoothPaths, type ChartDay } from './stats-page-utils';

const weekdayNames = Array.from({ length: 7 }, (_, index) =>
  new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2026, 0, 4 + index))),
);

export function MoodPeriodInsights({
  days,
  rangeLabel,
}: {
  days: readonly ChartDay[];
  rangeLabel: string;
}) {
  const weekdays = useMemo(() => summarizeWeekdayMoods(days), [days]);
  const stability = useMemo(() => calculateMoodStability(days), [days]);
  const rollingMood = useMemo(() => getSevenDayRollingMood(days), [days]);
  const bestAverage = Math.max(...weekdays.map((day) => day.average ?? 0));

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <section
        aria-label="Average mood by weekday"
        className="border-border bg-card min-w-0 rounded-3xl border p-5 shadow-sm sm:p-6"
      >
        <h2 className="text-lg font-semibold">Average mood by weekday</h2>
        <p className="text-muted-foreground mt-1 text-sm">{rangeLabel}</p>
        <ul className="mt-4 space-y-2">
          {weekdays.map(({ weekday, average, loggedDays }) => {
            const best = average !== null && average === bestAverage;
            return (
              <li
                key={weekday}
                className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-xl px-3 py-1.5 text-sm ${best ? 'bg-primary/10' : ''}`}
              >
                <span className="font-medium">{weekdayNames[weekday]}</span>
                <span className="text-right font-semibold tabular-nums">
                  {average === null ? '—' : average.toFixed(2)}
                </span>
                <span className="text-muted-foreground text-xs">
                  {loggedDays
                    ? `${loggedDays} logged ${loggedDays === 1 ? 'day' : 'days'}`
                    : 'No entries'}
                </span>
                {best && (
                  <span className="text-primary text-right text-xs font-semibold">
                    Best average
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-muted-foreground mt-4 text-xs leading-5">
          Each logged day counts equally, even if you checked in more than once.
        </p>
      </section>
      <section
        aria-label="Mood stability"
        className="border-border bg-card min-w-0 rounded-3xl border p-5 shadow-sm sm:p-6"
      >
        <h2 className="text-lg font-semibold">Mood stability</h2>
        <p className="text-muted-foreground mt-1 text-sm">{rangeLabel}</p>
        <p className="mt-4 text-3xl font-semibold tabular-nums">
          {stability.score === null ? '—' : `${stability.score} / 100`}
        </p>
        {stability.score === null && (
          <p className="text-muted-foreground mt-1 text-sm">
            A score needs at least {stability.minimumComparisons} pairs of
            consecutive logged days.
          </p>
        )}
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-muted-foreground">Average daily change</dt>
            <dd className="mt-0.5 font-medium">
              {stability.averageChange === null
                ? '—'
                : stability.averageChange.toFixed(2)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Day-to-day comparisons</dt>
            <dd className="mt-0.5 font-medium">{stability.comparisons}</dd>
          </div>
        </dl>
        {days.some((day) => day.average !== null) && (
          <StabilityTrend days={days} rollingMood={rollingMood} />
        )}
        <details className="text-muted-foreground mt-4 text-xs leading-5">
          <summary className="text-primary cursor-pointer font-medium">
            How stability is calculated
          </summary>
          <p className="mt-1">
            For each pair of consecutive logged days, take the absolute
            difference between their daily averages. The score starts at 100 and
            drops by 25 points for each point of average change. Missing days
            break the comparison. A steady mood at any rating can score 100.
          </p>
        </details>
      </section>
    </div>
  );
}

function StabilityTrend({
  days,
  rollingMood,
}: {
  days: readonly ChartDay[];
  rollingMood: readonly (number | null)[];
}) {
  const x = (index: number) =>
    14 + (index / Math.max(1, days.length - 1)) * 284;
  const y = (mood: number) => 76 - ((mood - 1) / 4) * 72;
  const dailyPaths = buildSmoothPaths(days, x, y, 1);
  const rollingPaths = buildSmoothPaths(
    days.map((day, index) => ({ ...day, average: rollingMood[index] ?? null })),
    x,
    y,
    1,
  );
  const average = rollingMood.at(-1);

  return (
    <figure className="mt-5">
      <svg
        viewBox="0 0 300 84"
        preserveAspectRatio="none"
        className="block h-24 w-full"
        role="img"
        aria-label="Daily mood and trailing seven-day average on a 1 to 5 scale"
      >
        {[1, 3, 5].map((rating) => (
          <g key={rating}>
            <line
              x1="12"
              x2="300"
              y1={y(rating)}
              y2={y(rating)}
              stroke="var(--border)"
            />
            <text
              x="2"
              y={y(rating) + 3}
              fontSize="8"
              fill="var(--muted-foreground)"
            >
              {rating}
            </text>
          </g>
        ))}
        {dailyPaths.map((path) => (
          <path
            key={path}
            d={path}
            stroke="var(--muted-foreground)"
            strokeWidth="1.5"
            fill="none"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {rollingPaths.map((path) => (
          <path
            key={path}
            d={path}
            stroke="var(--primary)"
            strokeWidth="2"
            strokeDasharray="4 3"
            fill="none"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <figcaption className="text-muted-foreground mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <span>Daily mood</span>
        <span className="text-primary">
          7-day average (dashed)
          {average == null ? '' : ` · ${average.toFixed(2)} at period end`}
        </span>
      </figcaption>
    </figure>
  );
}
