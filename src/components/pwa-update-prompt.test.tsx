import { StrictMode } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

const registerSWMock = vi.hoisted(() => vi.fn());

vi.mock('virtual:pwa-register', () => ({
  registerSW: registerSWMock,
}));

import {
  PWA_UPDATE_CHECK_INTERVAL_MS,
  PwaUpdatePrompt,
  resetPwaUpdatePromptForTests,
} from './pwa-update-prompt';

function getRegistrationCallback() {
  return registerSWMock.mock.calls[0]?.[0]?.onRegisteredSW as
    | ((
        serviceWorkerUrl: string,
        registration: ServiceWorkerRegistration | undefined,
      ) => void)
    | undefined;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  registerSWMock.mockReset();
  resetPwaUpdatePromptForTests();
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: 'visible',
  });
});

describe('PwaUpdatePrompt', () => {
  it('registers Workbox once when React runs effects twice in Strict Mode', () => {
    render(
      <StrictMode>
        <PwaUpdatePrompt />
      </StrictMode>,
    );

    expect(registerSWMock).toHaveBeenCalledOnce();
  });

  it('checks on registration and periodically while the app is visible', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-09T12:00:00Z'));
    const update = vi.fn().mockResolvedValue(undefined);
    const registration = { update } as unknown as ServiceWorkerRegistration;

    render(<PwaUpdatePrompt />);

    await act(async () => {
      getRegistrationCallback()?.('/sw.js', registration);
    });
    expect(update).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event('online'));
    expect(update).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(PWA_UPDATE_CHECK_INTERVAL_MS);
    });
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('does not check while the document is hidden, then checks when it returns', async () => {
    vi.useFakeTimers();
    const update = vi.fn().mockResolvedValue(undefined);
    const registration = { update } as unknown as ServiceWorkerRegistration;

    render(<PwaUpdatePrompt />);
    await act(async () => {
      getRegistrationCallback()?.('/sw.js', registration);
    });
    expect(update).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PWA_UPDATE_CHECK_INTERVAL_MS);
    });
    expect(update).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('retries immediately when connectivity returns after an update check fails', async () => {
    const update = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(undefined);
    const registration = { update } as unknown as ServiceWorkerRegistration;

    render(<PwaUpdatePrompt />);
    await act(async () => {
      getRegistrationCallback()?.('/sw.js', registration);
    });
    expect(update).toHaveBeenCalledTimes(1);

    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('only activates a downloaded update after the user explicitly reloads', async () => {
    const updateServiceWorker = vi.fn().mockResolvedValue(undefined);
    registerSWMock.mockReturnValue(updateServiceWorker);
    const user = userEvent.setup();

    render(<PwaUpdatePrompt />);
    await act(async () => {
      registerSWMock.mock.calls[0]?.[0]?.onNeedRefresh();
    });

    expect(
      screen.getByText(/saved any entry you are working on/i),
    ).toBeInTheDocument();
    expect(updateServiceWorker).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Reload now' }));

    expect(updateServiceWorker).toHaveBeenCalledWith(true);
  });

  it('shows a dismissed waiting update again when the app returns to the foreground', async () => {
    const user = userEvent.setup();

    render(<PwaUpdatePrompt />);
    await act(async () => {
      registerSWMock.mock.calls[0]?.[0]?.onNeedRefresh();
    });
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('An update is ready')).not.toBeInTheDocument();

    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(screen.getByText('An update is ready')).toBeInTheDocument();
  });
});
