import type { MoodEntry } from '@/domain/entries';

import { calculateMoodStatistics, type DailyMood } from './mood-stats';

export type WeekdayMoodSummary = {
  /** Sunday is 0, matching JavaScript's calendar weekday convention. */
  weekday: number;
  average: number | null;
  loggedDays: number;
};

export type YearlyMonthMoodSummary = {
  month: number;
  average: number | null;
  loggedDays: number;
};

export type PositiveDayStreak = {
  days: number;
  startDate: string;
  endDate: string;
};

export type YearlyReportPhoto = {
  id: string;
  storagePath: string;
  date: string;
};

export type YearlyMoodReport = {
  year: number;
  entries: number;
  loggedDays: number;
  averageDailyMood: number | null;
  /** One point per logged local date, for annual charts and year-in-pixels grids. */
  dailyMoods: DailyMood[];
  uniqueTagCount: number;
  tagUseCount: number;
  noteWordCount: number;
  weekdays: WeekdayMoodSummary[];
  months: YearlyMonthMoodSummary[];
  longestPositiveStreak: PositiveDayStreak | null;
  photos: YearlyReportPhoto[];
};

type MoodDay = Pick<DailyMood, 'date' | 'average'>;

/**
 * Averages daily averages by weekday, so extra entries on one day do not
 * receive disproportionate weight. The seven results always start on Sunday.
 */
export function summarizeWeekdayMoods(
  days: readonly { date: string; average: number | null }[],
): WeekdayMoodSummary[] {
  const totals = Array<number>(7).fill(0);
  const counts = Array<number>(7).fill(0);

  for (const day of days) {
    if (day.average === null) continue;
    const weekday = weekdayForDate(day.date);
    totals[weekday] = (totals[weekday] ?? 0) + day.average;
    counts[weekday] = (counts[weekday] ?? 0) + 1;
  }

  return Array.from({ length: 7 }, (_, weekday) => {
    const loggedDays = counts[weekday] ?? 0;
    return {
      weekday,
      average: loggedDays ? (totals[weekday] ?? 0) / loggedDays : null,
      loggedDays,
    };
  });
}

/** Builds an unweighted-by-entry yearly summary using each entry's local date. */
export function buildYearlyMoodReport(
  entries: readonly MoodEntry[],
  year: number,
): YearlyMoodReport {
  const yearPrefix = `${year}-`;
  const activeEntries = entries.filter(
    (entry) =>
      entry.deletedAt === null &&
      entry.occurredLocalDate.startsWith(yearPrefix),
  );
  const statistics = calculateMoodStatistics(activeEntries);
  const dailyMoods = statistics.dailyMoods;
  const tagCounts = countTags(activeEntries);

  return {
    year,
    entries: activeEntries.length,
    loggedDays: dailyMoods.length,
    averageDailyMood: statistics.averageDailyMood,
    dailyMoods,
    uniqueTagCount: tagCounts.size,
    tagUseCount: [...tagCounts.values()].reduce(
      (total, count) => total + count,
      0,
    ),
    noteWordCount: activeEntries.reduce(
      (total, entry) => total + countNoteWords(entry.notePlainText),
      0,
    ),
    weekdays: summarizeWeekdayMoods(dailyMoods),
    months: summarizeMonths(dailyMoods),
    longestPositiveStreak: findLongestPositiveStreak(dailyMoods),
    photos: activeEntries
      .flatMap((entry) =>
        entry.photo
          ? [
              {
                id: entry.photo.id,
                storagePath: entry.photo.storagePath,
                date: entry.occurredLocalDate,
              },
            ]
          : [],
      )
      .sort(
        (left, right) =>
          left.date.localeCompare(right.date) ||
          left.id.localeCompare(right.id),
      ),
  };
}

/** Lists years with active entries, newest first, for a year picker. */
export function listMoodReportYears(entries: readonly MoodEntry[]): number[] {
  return [
    ...new Set(
      entries
        .filter((entry) => entry.deletedAt === null)
        .map((entry) => Number(entry.occurredLocalDate.slice(0, 4)))
        .filter(Number.isFinite),
    ),
  ].sort((left, right) => right - left);
}

function countTags(entries: readonly MoodEntry[]) {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const entryTags = new Set<string>();
    for (const tag of entry.activityTags ?? []) {
      const normalized = tag.trim().toLocaleLowerCase();
      if (!normalized || entryTags.has(normalized)) continue;
      entryTags.add(normalized);
      counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
    }
  }
  return counts;
}

function countNoteWords(note: string) {
  // URLs are deliberately excluded because they are usually pasted references,
  // not journal prose. The Unicode-aware expression handles accented scripts.
  const withoutUrls = note.replace(/(?:https?:\/\/|www\.)\S+/giu, ' ');
  return (
    withoutUrls.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)?.length ?? 0
  );
}

function summarizeMonths(days: readonly MoodDay[]): YearlyMonthMoodSummary[] {
  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const matching = days.filter(
      (day) => Number(day.date.slice(5, 7)) === month,
    );
    return {
      month,
      average: matching.length
        ? matching.reduce((total, day) => total + day.average, 0) /
          matching.length
        : null,
      loggedDays: matching.length,
    };
  });
}

function findLongestPositiveStreak(
  days: readonly MoodDay[],
): PositiveDayStreak | null {
  let longest: PositiveDayStreak | null = null;
  let current: PositiveDayStreak | null = null;

  for (const day of days) {
    if (day.average < 4) {
      current = null;
      continue;
    }

    if (current && daysBetween(current.endDate, day.date) === 1) {
      current = {
        days: current.days + 1,
        startDate: current.startDate,
        endDate: day.date,
      };
    } else {
      current = { days: 1, startDate: day.date, endDate: day.date };
    }

    // Retaining an equal-length existing result makes ties choose the earliest.
    if (!longest || current.days > longest.days) longest = current;
  }

  return longest;
}

function weekdayForDate(date: string) {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

function daysBetween(start: string, end: string) {
  return (
    (Date.parse(`${end}T00:00:00.000Z`) -
      Date.parse(`${start}T00:00:00.000Z`)) /
    86_400_000
  );
}
