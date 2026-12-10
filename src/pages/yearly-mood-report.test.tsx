import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { buildYearlyMoodReport, type MoodEntry } from '@/domain';

import { createYearlyReportHtml, YearlyMoodReport } from './yearly-mood-report';

function entry(overrides: Partial<MoodEntry> = {}): MoodEntry {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    userId: 'user-1',
    moodRating: 5,
    energyRating: null,
    noteJson: null,
    notePlainText: 'A genuinely good day',
    activityTags: ['Walk'],
    photo: null,
    occurredAtUtc: '2025-01-02T18:00:00.000Z',
    occurredTimeZone: 'America/Chicago',
    occurredLocalDate: '2025-01-02',
    createdAt: '2025-01-02T18:00:00.000Z',
    updatedAt: '2025-01-02T18:00:00.000Z',
    deletedAt: null,
    revision: 0,
    clientMutationId: '00000000-0000-4000-8000-000000000002',
    ...overrides,
  };
}

describe('createYearlyReportHtml', () => {
  it('creates a portable report with embedded image data and no storage URL', () => {
    const report = buildYearlyMoodReport([entry()], 2025);
    const html = createYearlyReportHtml(report, [
      { date: '2025-01-02', dataUrl: 'data:image/png;base64,AAAA' },
      { date: '2025-01-02', dataUrl: 'https://example.com/private-photo' },
    ]);

    expect(html).toContain('2025 mood report');
    expect(html).toContain('1</strong><br>entries');
    expect(html).toContain('data:image/png;base64,AAAA');
    expect(html).toContain('img-src data:');
    expect(html).not.toContain('https://example.com/private-photo');
    expect(html).not.toContain('firebasestorage.googleapis.com');
    expect(html).not.toContain('storagePath');
  });
});

describe('YearlyMoodReport', () => {
  it('changes the report when a different available year is selected', () => {
    render(
      <YearlyMoodReport
        entries={[
          entry(),
          entry({
            id: '00000000-0000-4000-8000-000000000003',
            occurredLocalDate: '2024-02-03',
            occurredAtUtc: '2024-02-03T18:00:00.000Z',
          }),
        ]}
      />,
    );

    expect(
      screen.getByRole('heading', { name: '2025 yearly report' }),
    ).toBeVisible();
    fireEvent.change(screen.getByLabelText('Report year'), {
      target: { value: '2024' },
    });
    expect(
      screen.getByRole('heading', { name: '2024 yearly report' }),
    ).toBeVisible();
  });
});
