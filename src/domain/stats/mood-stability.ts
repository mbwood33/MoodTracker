type Day = { date: string; average: number | null };
type LoggedDay = Day & { average: number };

const dayMilliseconds = 86_400_000;
const minimumComparisons = 5;

/** Compares only consecutive local calendar dates with recorded moods. */
export function calculateMoodStability(days: readonly Day[]) {
  const logged = days
    .filter((day): day is LoggedDay => day.average !== null)
    .sort((left, right) => left.date.localeCompare(right.date));
  let comparisons = 0;
  let changeTotal = 0;

  for (let index = 1; index < logged.length; index += 1) {
    const previous = logged[index - 1]!;
    const current = logged[index]!;
    const elapsed = dateValue(current.date) - dateValue(previous.date);
    if (elapsed !== dayMilliseconds) continue;
    comparisons += 1;
    changeTotal += Math.abs(current.average - previous.average);
  }

  const averageChange = comparisons ? changeTotal / comparisons : null;
  const score =
    averageChange !== null && comparisons >= minimumComparisons
      ? Math.max(0, Math.min(100, Math.round(100 * (1 - averageChange / 4))))
      : null;

  return { averageChange, comparisons, score, minimumComparisons };
}

/** Each point averages the logged days in its trailing seven calendar dates. */
export function getSevenDayRollingMood(days: readonly Day[]) {
  const averages = new Map(
    days.map((day) => [dateValue(day.date), day.average]),
  );

  return days.map(({ date }) => {
    let total = 0;
    let count = 0;
    const end = dateValue(date);
    for (let offset = 0; offset < 7; offset += 1) {
      const average = averages.get(end - offset * dayMilliseconds);
      if (average == null) continue;
      total += average;
      count += 1;
    }
    return count ? total / count : null;
  });
}

function dateValue(date: string) {
  return Date.parse(`${date}T00:00:00Z`);
}
