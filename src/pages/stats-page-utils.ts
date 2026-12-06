import type { MoodStatistics } from '@/domain';

export type StatsRangeDays = 30 | 60 | 90;
export type ChartView = 'bar' | 'line';

export type ChartDay = {
  date: string;
  average: number | null;
  entryCount: number;
  distribution: readonly number[];
};

export function buildChartDays(
  dailyMoods: MoodStatistics['dailyMoods'],
  offset: number,
  rangeDays: StatsRangeDays,
): ChartDay[] {
  const last = dailyMoods.at(-1)?.date;
  if (!last) return [];
  const dayByDate = new Map(dailyMoods.map((day) => [day.date, day]));
  const end = addLocalDays(last, -offset * rangeDays);

  return Array.from({ length: rangeDays }, (_, index) => {
    const date = addLocalDays(end, index - (rangeDays - 1));
    const day = dayByDate.get(date);
    return {
      date,
      average: day?.average ?? null,
      entryCount: day?.entryCount ?? 0,
      distribution: day?.distribution ?? [0, 0, 0, 0, 0],
    };
  });
}

export function summarizeChartDays(days: readonly ChartDay[]) {
  const distribution = [0, 0, 0, 0, 0];
  let entries = 0;
  let loggedDays = 0;
  let dailyMoodTotal = 0;

  for (const day of days) {
    entries += day.entryCount;
    if (day.average !== null) {
      loggedDays += 1;
      dailyMoodTotal += day.average;
    }
    day.distribution.forEach((count, index) => {
      distribution[index] = (distribution[index] ?? 0) + count;
    });
  }

  return {
    distribution,
    entries,
    averageDailyMood: loggedDays ? dailyMoodTotal / loggedDays : null,
  };
}

export function buildSmoothPaths(
  days: readonly ChartDay[],
  xFor: (index: number) => number,
  yFor: (average: number) => number,
  singleDayHalfWidth: number,
) {
  const paths: string[] = [];
  let segment: Array<{ x: number; y: number }> = [];
  const finishSegment = () => {
    const first = segment[0];
    if (!first) return;

    if (segment.length === 1) {
      paths.push(
        `M ${first.x - singleDayHalfWidth} ${first.y} H ${first.x + singleDayHalfWidth}`,
      );
    } else {
      let path = `M ${first.x} ${first.y}`;
      for (let index = 1; index < segment.length; index += 1) {
        const previous = segment[index - 1]!;
        const point = segment[index]!;
        const middle = (previous.x + point.x) / 2;
        path += ` C ${middle} ${previous.y}, ${middle} ${point.y}, ${point.x} ${point.y}`;
      }
      paths.push(path);
    }
    segment = [];
  };

  days.forEach((day, index) => {
    if (day.average === null) finishSegment();
    else segment.push({ x: xFor(index), y: yFor(day.average) });
  });
  finishSegment();
  return paths;
}

export function formatChartDate(
  date: string,
  options: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat(undefined, {
    ...options,
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00.000Z`));
}

function addLocalDays(date: string, amount: number) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}
