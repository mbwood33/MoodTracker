import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMoodEntry } from '@/domain';

import { StatsPage } from './stats-page';

const { listForUser } = vi.hoisted(() => ({ listForUser: vi.fn() }));

vi.mock('@/data/local', () => ({
  DexieLocalEntryRepository: class {
    listForUser(userId: string) {
      return listForUser(userId);
    }
  },
}));

vi.mock('@/features/auth', () => ({
  useAuth: () => ({ status: 'authenticated', user: { uid: 'stats-user' } }),
}));

function entry(localDate: string, moodRating: 1 | 2 | 3 | 4 | 5) {
  return createMoodEntry({
    userId: 'stats-user',
    moodRating,
    occurredAtUtc: `${localDate}T12:00:00.000Z`,
    occurredTimeZone: 'America/Chicago',
    occurredLocalDate: localDate,
  });
}

describe('StatsPage ranges', () => {
  beforeEach(() => {
    listForUser.mockResolvedValue([
      entry('2026-08-20', 1),
      entry('2026-09-10', 4),
      entry('2026-10-04', 5),
    ]);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('offers 30, 60, and 90 days and applies the range to distribution', async () => {
    const user = userEvent.setup();
    render(<StatsPage />);

    const range = await screen.findByRole<HTMLSelectElement>('combobox', {
      name: 'Daily mood range',
    });
    expect(Array.from(range.options, (option) => option.textContent)).toEqual([
      '30 days',
      '60 days',
      '90 days',
    ]);
    expect(range).toHaveValue('30');

    const awfulRow = screen.getByText('Awful').parentElement!;
    expect(within(awfulRow).getByText(/0 · 0%/)).toBeInTheDocument();

    await user.selectOptions(range, '60');

    expect(within(awfulRow).getByText(/1 · 33%/)).toBeInTheDocument();
  });

  it('keeps the daily mood graph contained while longer ranges compress', async () => {
    const user = userEvent.setup();
    render(<StatsPage />);

    const range = await screen.findByRole<HTMLSelectElement>('combobox', {
      name: 'Daily mood range',
    });
    const panel = screen
      .getByRole('heading', { name: 'Daily mood' })
      .closest('article');
    const chart = screen.getByLabelText('Daily mood bar chart');

    expect(panel).toHaveClass('min-w-0', 'overflow-hidden');
    expect(chart).toHaveClass('w-full', 'min-w-0', 'overflow-hidden');

    await user.selectOptions(range, '90');

    expect(screen.getByLabelText('Daily mood bar chart')).toHaveClass(
      'w-full',
      'min-w-0',
      'overflow-hidden',
    );
  });

  it('updates the daily average for each range and when browsing older periods', async () => {
    listForUser.mockResolvedValue([
      entry('2026-07-15', 2),
      entry('2026-08-20', 1),
      entry('2026-09-10', 4),
      entry('2026-10-04', 5),
    ]);
    const user = userEvent.setup();
    render(<StatsPage />);

    const range = await screen.findByRole('combobox', {
      name: 'Daily mood range',
    });
    const summary = within(
      screen.getByRole('region', { name: 'Mood summary' }),
    );
    const average = within(
      summary.getByText('Average daily mood').closest('article')!,
    );
    expect(average.getByText('4.50')).toBeVisible();

    await user.selectOptions(range, '60');
    expect(average.getByText('3.33')).toBeVisible();

    await user.selectOptions(range, '90');
    expect(average.getByText('3.00')).toBeVisible();

    await user.selectOptions(range, '30');
    await user.click(screen.getByRole('button', { name: /Older/ }));
    expect(average.getByText('1.00')).toBeVisible();
  });

  it('renders the smooth view as a line without point markers', async () => {
    const user = userEvent.setup();
    const { container } = render(<StatsPage />);

    await screen.findByRole('combobox', { name: 'Daily mood range' });
    await user.click(screen.getByRole('button', { name: 'Smooth line' }));

    expect(screen.getByLabelText('Daily mood smooth line chart')).toBeVisible();
    expect(container.querySelectorAll('circle')).toHaveLength(0);
  });

  it('updates the best weekday and stability with the selected window', async () => {
    listForUser.mockResolvedValue([
      ...['01', '02', '03', '04', '05', '06'].map((day) =>
        entry(`2026-08-${day}`, 5),
      ),
      entry('2026-10-03', 2),
      entry('2026-10-04', 4),
    ]);
    const user = userEvent.setup();
    render(<StatsPage />);

    const range = await screen.findByRole('combobox', {
      name: 'Daily mood range',
    });
    const weekdays = within(
      screen.getByRole('region', { name: 'Average mood by weekday' }),
    );
    const stability = within(
      screen.getByRole('region', { name: 'Mood stability' }),
    );
    expect(weekdays.getByText('Sunday').closest('li')).toHaveTextContent(
      'Best average',
    );
    expect(weekdays.getByText('Tuesday').closest('li')).toHaveTextContent(
      'No entries',
    );
    expect(stability.getByText(/at least 5 pairs/)).toBeVisible();

    await user.selectOptions(range, '90');
    expect(weekdays.getByText('Tuesday').closest('li')).toHaveTextContent(
      'Best average',
    );
    expect(weekdays.getByText('Sunday').closest('li')).not.toHaveTextContent(
      'Best average',
    );
    expect(stability.getByText('92 / 100')).toBeVisible();
  });

  it('opens the selected date window and keeps dates available in smooth line view', async () => {
    const user = userEvent.setup();
    // jsdom does not implement modal dialog methods.
    const showModal = Object.getOwnPropertyDescriptor(
      HTMLDialogElement.prototype,
      'showModal',
    );
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    });
    try {
      render(<StatsPage />);
      const range = await screen.findByRole('combobox', {
        name: 'Daily mood range',
      });
      await user.selectOptions(range, '90');
      await user.click(
        screen.getByRole('button', { name: 'Expand mood graph' }),
      );

      const dialog = within(
        screen.getByRole('dialog', { name: 'Explore daily mood' }),
      );
      const days = within(
        dialog.getByRole('group', { name: 'Explore individual days' }),
      );
      expect(days.getAllByRole('button')).toHaveLength(90);
      expect(dialog.getByRole('img')).toHaveTextContent('7/7');
      expect(dialog.getByRole('img')).not.toHaveTextContent('8/20');

      await user.click(dialog.getByRole('button', { name: 'Smooth line' }));
      const chart = dialog.getByRole('img', { name: /smooth line graph/ });
      expect(chart.querySelectorAll('path')).toHaveLength(3);
      expect(chart.querySelector('circle')).toBeNull();
      await user.hover(days.getByRole('button', { name: /August 20, 2026/ }));
      expect(dialog.getByRole('status')).toHaveTextContent(
        'Average mood 1.00 / 5',
      );

      await user.click(days.getByRole('button', { name: /August 20, 2026/ }));
      await user.keyboard('{ArrowRight}');
      expect(dialog.getByRole('status')).toHaveTextContent('August 21, 2026');
      expect(dialog.getByRole('status')).toHaveTextContent('No entries');

      fireEvent(screen.getByRole('dialog'), new Event('close'));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(
        screen.getByLabelText('Daily mood smooth line chart'),
      ).toBeVisible();
    } finally {
      if (showModal) {
        Object.defineProperty(
          HTMLDialogElement.prototype,
          'showModal',
          showModal,
        );
      } else {
        Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
      }
    }
  });
});
