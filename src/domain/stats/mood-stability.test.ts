import { describe, expect, it } from 'vitest';

import {
  calculateMoodStability,
  getSevenDayRollingMood,
} from './mood-stability';

const days = (averages: readonly (number | null)[]) =>
  averages.map((average, index) => ({
    date: `2026-03-${String(index + 6).padStart(2, '0')}`,
    average,
  }));

describe('mood stability', () => {
  it('ignores gaps and requires five qualifying comparisons', () => {
    expect(
      calculateMoodStability(days([1, 2, 3, null, 4, 5, 4])),
    ).toMatchObject({
      comparisons: 4,
      averageChange: 1,
      score: null,
    });
  });

  it('scales the mean daily change and includes consecutive dates across DST', () => {
    expect(calculateMoodStability(days([1, 2, 3, 4, 5, 4]))).toMatchObject({
      comparisons: 5,
      averageChange: 1,
      score: 75,
    });
    expect(calculateMoodStability(days([1, 1, 1, 1, 1, 1])).score).toBe(100);
    expect(calculateMoodStability(days([1, 5, 1, 5, 1, 5])).score).toBe(0);
    expect(calculateMoodStability(days([null])).averageChange).toBeNull();
  });

  it('uses trailing calendar dates and excludes gaps from the rolling average', () => {
    expect(
      getSevenDayRollingMood(days([1, null, null, 3, null, null, 5, 4, null])),
    ).toEqual([1, 1, 1, 2, 2, 2, 3, 4, 4]);
    expect(
      getSevenDayRollingMood(
        days([1, null, null, null, null, null, null, null]),
      ).at(-1),
    ).toBeNull();
  });
});
