import { useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

import { Button } from '@/components/ui/button';

/* eslint-disable react-refresh/only-export-components */

// Checking occasionally catches a deployment even when the installed app has
// stayed open for days. A waiting worker is never activated automatically:
// reloading remains an explicit choice so an in-progress entry is not lost.
export const PWA_UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;
export const PWA_FOREGROUND_CHECK_IDLE_MS = 15 * 1000;
const PWA_EVENT_CHECK_DEBOUNCE_MS = 5 * 1000;

type PwaLifecycleEvent =
  | { type: 'offline-ready' }
  | { type: 'refresh-ready' }
  | { type: 'registered'; registration: ServiceWorkerRegistration | undefined };

const lifecycleListeners = new Set<(event: PwaLifecycleEvent) => void>();
let hasStartedRegistration = false;
let offlineReadyCached = false;
let refreshReadyCached = false;
let sharedRegistration: ServiceWorkerRegistration | undefined;
let sharedUpdateServiceWorker:
  ((reloadPage?: boolean) => Promise<void>) | undefined;

function publishLifecycleEvent(event: PwaLifecycleEvent) {
  lifecycleListeners.forEach((listener) => listener(event));
}

function startServiceWorkerRegistration() {
  if (hasStartedRegistration) {
    return;
  }

  hasStartedRegistration = true;
  sharedUpdateServiceWorker = registerSW({
    immediate: true,
    // Native controllerchange below owns reload timing. In particular, it
    // covers workers discovered by registration.update(), not only Workbox's
    // own waiting event path.
    onNeedReload: () => undefined,
    onOfflineReady: () => {
      offlineReadyCached = true;
      publishLifecycleEvent({ type: 'offline-ready' });
    },
    onNeedRefresh: () => {
      refreshReadyCached = true;
      publishLifecycleEvent({ type: 'refresh-ready' });
    },
    onRegisteredSW: (_serviceWorkerUrl, serviceWorkerRegistration) => {
      sharedRegistration = serviceWorkerRegistration;
      publishLifecycleEvent({
        type: 'registered',
        registration: serviceWorkerRegistration,
      });
    },
    onRegisterError: () => {
      // Keep the app usable offline even if a browser temporarily rejects a
      // registration. The next normal page launch will register again.
      sharedRegistration = undefined;
    },
  });
}

export function resetPwaUpdatePromptForTests() {
  hasStartedRegistration = false;
  offlineReadyCached = false;
  refreshReadyCached = false;
  sharedRegistration = undefined;
  sharedUpdateServiceWorker = undefined;
  lifecycleListeners.clear();
}

export function PwaUpdatePrompt() {
  const [offlineReady, setOfflineReady] = useState(() => offlineReadyCached);
  const [needsRefresh, setNeedsRefresh] = useState(() => refreshReadyCached);
  const updateServiceWorker = useRef<
    ((reloadPage?: boolean) => Promise<void>) | undefined
  >(undefined);
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const lastUpdateCheckAt = useRef(0);
  const updateCheckInFlight = useRef<Promise<void> | undefined>(undefined);
  const retryWhenOnline = useRef(false);
  const reloadAfterActivation = useRef(false);

  useEffect(() => {
    const checkForUpdate = (minimumInterval: number, force = false) => {
      const currentRegistration = registration.current;
      const now = Date.now();

      if (
        !currentRegistration ||
        updateCheckInFlight.current ||
        (!force && now - lastUpdateCheckAt.current < minimumInterval)
      ) {
        return;
      }

      if (!navigator.onLine) {
        retryWhenOnline.current = true;
        return;
      }

      lastUpdateCheckAt.current = now;
      const check = currentRegistration.update().then(
        () => undefined,
        () => {
          retryWhenOnline.current = true;
        },
      );
      updateCheckInFlight.current = check;
      void check.finally(() => {
        if (updateCheckInFlight.current === check) {
          updateCheckInFlight.current = undefined;
        }
      });
    };

    const handleLifecycleEvent = (event: PwaLifecycleEvent) => {
      if (event.type === 'offline-ready') {
        setOfflineReady(true);
      } else if (event.type === 'refresh-ready') {
        setOfflineReady(false);
        setNeedsRefresh(true);
      } else {
        registration.current = event.registration;
        checkForUpdate(0, true);
      }
    };

    lifecycleListeners.add(handleLifecycleEvent);
    startServiceWorkerRegistration();
    updateServiceWorker.current = sharedUpdateServiceWorker;
    if (sharedRegistration) {
      registration.current = sharedRegistration;
      checkForUpdate(0, true);
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (refreshReadyCached) {
          setNeedsRefresh(true);
        }
        checkForUpdate(PWA_FOREGROUND_CHECK_IDLE_MS);
      }
    };
    const handleWindowFocus = () => {
      if (refreshReadyCached) {
        setNeedsRefresh(true);
      }
      checkForUpdate(PWA_FOREGROUND_CHECK_IDLE_MS);
    };
    const handleOnline = () => {
      const retryImmediately = retryWhenOnline.current;
      retryWhenOnline.current = false;
      checkForUpdate(
        retryImmediately ? 0 : PWA_EVENT_CHECK_DEBOUNCE_MS,
        retryImmediately,
      );
    };
    const handleControllerChange = () => {
      if (reloadAfterActivation.current) {
        reloadAfterActivation.current = false;
        window.location.reload();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('online', handleOnline);
    navigator.serviceWorker?.addEventListener(
      'controllerchange',
      handleControllerChange,
    );
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkForUpdate(PWA_UPDATE_CHECK_INTERVAL_MS);
      }
    }, PWA_UPDATE_CHECK_INTERVAL_MS);

    return () => {
      lifecycleListeners.delete(handleLifecycleEvent);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('online', handleOnline);
      navigator.serviceWorker?.removeEventListener(
        'controllerchange',
        handleControllerChange,
      );
      window.clearInterval(intervalId);
    };
  }, []);

  if (!offlineReady && !needsRefresh) {
    return null;
  }

  return (
    <section
      aria-live="polite"
      aria-label="Application update status"
      className="border-border bg-card text-card-foreground fixed right-4 bottom-20 z-50 max-w-sm rounded-2xl border p-4 shadow-2xl lg:bottom-6"
    >
      <p className="font-medium">
        {needsRefresh ? 'An update is ready' : 'Ready to use offline'}
      </p>
      <p className="text-muted-foreground mt-1 text-sm">
        {needsRefresh
          ? 'The latest version has downloaded. Reload when you have saved any entry you are working on.'
          : 'The application shell is now cached on this device.'}
      </p>
      <div className="mt-3 flex gap-2">
        {needsRefresh && (
          <Button
            size="sm"
            onClick={() => {
              const activateUpdate = updateServiceWorker.current;
              if (activateUpdate) {
                reloadAfterActivation.current = true;
                void activateUpdate(true).catch(() => undefined);
              }
            }}
          >
            Reload now
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setOfflineReady(false);
            setNeedsRefresh(false);
          }}
        >
          Dismiss
        </Button>
      </div>
    </section>
  );
}
