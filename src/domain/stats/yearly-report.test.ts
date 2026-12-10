import { describe, expect, it } from 'vitest';

import {
  buildYearlyMoodReport,
  listMoodReportYears,
  summarizeWeekdayMoods,
  type MoodEntry,
} from '@/domain';

const entry = (
  date: string,
  moodRating: number,
  overrides: Partial<MoodEntry> = {},
): MoodEntry => ({
  id: crypto.randomUUID(),
  userId: 'user',
  moodRating,
  energyRating: null,
  noteJson: null,
  notePlainText: '',
  occurredAtUtc: `${date}T12:00:00.000Z`,
  occurredTimeZone: 'America/Chicago',
  occurredLocalDate: date,
  createdAt: `${date}T12:00:00.000Z`,
  updatedAt: `${date}T12:00:00.000Z`,
  deletedAt: null,
  revision: 0,
  clientMutationId: crypto.randomUUID(),
  ...overrides,
});

describe('summarizeWeekdayMoods', () => {
  it('returns Sunday-first daily-average summaries and keeps unlogged weekdays null', () => {
    const result = summarizeWeekdayMoods([
      { date: '2026-01-04', average: 5 }, // Sunday
      { date: '2026-01-11', average: 3 }, // Sunday
      { date: '2026-01-05', average: 4 }, // Monday
      { date: '2026-01-06', average: null },
    ]);

    expect(result).toHaveLength(7);
    expect(result[0]).toEqual({ weekday: 0, average: 4, loggedDays: 2 });
    expect(result[1]).toEqual({ weekday: 1, average: 4, loggedDays: 1 });
    expect(result[2]).toEqual({ weekday: 2, average: null, loggedDays: 0 });
  });
});

describe('buildYearlyMoodReport', () => {
  it('uses local daily averages and excludes deleted entries from every annual value', () => {
    const januaryPhotoId = crypto.randomUUID();
    const februaryPhotoId = crypto.randomUUID();
    const report = buildYearlyMoodReport(
      [
        entry('2026-01-01', 5, {
          notePlainText: 'Hello world https://example.com/reference',
          activityTags: ['Walk'],
          photo: { id: januaryPhotoId, storagePath: 'photos/january.jpg' },
        }),
        entry('2026-01-02', 3, {
          notePlainText: 'Three words here',
          activityTags: ['walk', 'Work'],
        }),
        entry('2026-01-03', 4, {
          notePlainText: 'éclair café',
          activityTags: ['Rest'],
        }),
        entry('2026-01-04', 4),
        entry('2026-01-05', 2, { activityTags: ['work'] }),
        entry('2026-02-10', 5, {
          activityTags: ['Walk'],
          photo: { id: februaryPhotoId, storagePath: 'photos/february.jpg' },
        }),
        entry('2026-02-10', 3, { activityTags: ['Focus'] }),
        entry('2026-03-01', 1, {
          deletedAt: '2026-03-01T13:00:00.000Z',
          notePlainText: 'This deleted note must not count',
          activityTags: ['Ignored'],
        }),
        entry('2025-12-31', 5),
      ],
      2026,
    );

    expect(report.entries).toBe(7);
    expect(report.loggedDays).toBe(6);
    expect(report.averageDailyMood).toBeCloseTo(22 / 6);
    expect(report.dailyMoods).toHaveLength(6);
    expect(report.uniqueTagCount).toBe(4);
    expect(report.tagUseCount).toBe(7);
    expect(report.noteWordCount).toBe(7);
    expect(report.months[0]).toMatchObject({
      month: 1,
      average: 3.6,
      loggedDays: 5,
    });
    expect(report.months[1]).toMatchObject({
      month: 2,
      average: 4,
      loggedDays: 1,
    });
    expect(report.months[2]).toEqual({
      month: 3,
      average: null,
      loggedDays: 0,
    });
    expect(report.longestPositiveStreak).toEqual({
      days: 2,
      startDate: '2026-01-03',
      endDate: '2026-01-04',
    });
    expect(report.photos).toEqual([
      {
        id: januaryPhotoId,
        storagePath: 'photos/january.jpg',
        date: '2026-01-01',
      },
      {
        id: februaryPhotoId,
        storagePath: 'photos/february.jpg',
        date: '2026-02-10',
      },
    ]);
  });

  it('uses the earliest positive streak when several have the same length', () => {
    const report = buildYearlyMoodReport(
      [
        entry('2026-04-01', 4),
        entry('2026-04-02', 4),
        entry('2026-04-05', 5),
        entry('2026-04-06', 5),
      ],
      2026,
    );

    expect(report.longestPositiveStreak).toEqual({
      days: 2,
      startDate: '2026-04-01',
      endDate: '2026-04-02',
    });
  });
});

describe('listMoodReportYears', () => {
  it('lists years with active entries in descending order', () => {
    expect(
      listMoodReportYears([
        entry('2024-01-01', 3),
        entry('2026-01-01', 4),
        entry('2025-01-01', 2),
        entry('2027-01-01', 5, { deletedAt: '2027-01-02T00:00:00.000Z' }),
      ]),
    ).toEqual([2026, 2025, 2024]);
  });
});
