import { registerSW } from 'virtual:pwa-register';

export interface AppVersionInfo {
  buildId: string;
  builtAt: string;
}

export interface AppUpdateStatus {
  currentBuildId: string;
  currentBuiltAt: string;
  updateAvailable: boolean;
  latestBuildId: string | null;
  checking: boolean;
  applying: boolean;
}

const CURRENT_BUILD_ID =
  typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : 'dev';
const CURRENT_BUILT_AT =
  typeof __APP_BUILD_DATE__ !== 'undefined' ? __APP_BUILD_DATE__ : '';

let swRegistration: ServiceWorkerRegistration | null = null;
let swUpdateRunner: ((reloadPage?: boolean) => Promise<void>) | null = null;
let initialized = false;
let lastAutoCheckAt = 0;

let state: AppUpdateStatus = {
  currentBuildId: CURRENT_BUILD_ID,
  currentBuiltAt: CURRENT_BUILT_AT,
  updateAvailable: false,
  latestBuildId: null,
  checking: false,
  applying: false,
};

const listeners = new Set<(next: AppUpdateStatus) => void>();

function notify(): void {
  const snapshot = { ...state };
  listeners.forEach((fn) => fn(snapshot));
}

function setState(patch: Partial<AppUpdateStatus>): void {
  state = { ...state, ...patch };
  notify();
}

export function getAppUpdateStatus(): AppUpdateStatus {
  return { ...state };
}

export function subscribeAppUpdate(listener: (next: AppUpdateStatus) => void): () => void {
  listeners.add(listener);
  listener(getAppUpdateStatus());
  return () => {
    listeners.delete(listener);
  };
}

export function formatBuildLabel(isoOrEmpty?: string): string {
  if (!isoOrEmpty) return 'Versión actual';
  const d = new Date(isoOrEmpty);
  if (Number.isNaN(d.getTime())) return 'Versión actual';
  return d.toLocaleString('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function fetchServerVersion(): Promise<AppVersionInfo | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<AppVersionInfo>;
    if (typeof data.buildId === 'string' && data.buildId.trim()) {
      return {
        buildId: data.buildId.trim(),
        builtAt: typeof data.builtAt === 'string' ? data.builtAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function checkForAppUpdate(): Promise<{
  status: 'update_available' | 'up_to_date' | 'offline';
  latestBuildId: string | null;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { status: 'offline', latestBuildId: state.latestBuildId };
  }

  setState({ checking: true });
  try {
    // Ask browser/APK WebView to check for an updated Service Worker script
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = swRegistration || (await navigator.serviceWorker.getRegistration());
      if (reg) {
        swRegistration = reg;
        await reg.update().catch(() => undefined);
        if (reg.waiting) {
          setState({ updateAvailable: true, checking: false });
          return { status: 'update_available', latestBuildId: state.latestBuildId };
        }
      }
    }

    const remote = await fetchServerVersion();
    if (remote && remote.buildId !== CURRENT_BUILD_ID) {
      setState({
        updateAvailable: true,
        latestBuildId: remote.buildId,
        checking: false,
      });
      return { status: 'update_available', latestBuildId: remote.buildId };
    }

    setState({
      updateAvailable: false,
      latestBuildId: remote?.buildId || CURRENT_BUILD_ID,
      checking: false,
    });
    return { status: 'up_to_date', latestBuildId: remote?.buildId || CURRENT_BUILD_ID };
  } catch {
    setState({ checking: false });
    return { status: 'up_to_date', latestBuildId: state.latestBuildId };
  }
}

/**
 * Applies the latest web/APK bundle safely without touching IndexedDB or localStorage business data.
 * Only HTTP static asset CacheStorage buckets are cleared before reloading.
 */
export async function applyAppUpdate(): Promise<void> {
  setState({ applying: true });
  try {
    if (swUpdateRunner) {
      await swUpdateRunner(true).catch(() => undefined);
    }

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = swRegistration || (await navigator.serviceWorker.getRegistration());
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      await reg?.update().catch(() => undefined);
    }

    // Clear HTTP static caches (never touches IndexedDB or localStorage user data)
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // Fallback to clean reload below
  }

  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

export function initAppUpdater(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if (import.meta.env.PROD) {
    swUpdateRunner = registerSW({
      immediate: true,
      onNeedRefresh() {
        setState({ updateAvailable: true });
      },
      onRegisteredSW(_swUrl, reg) {
        if (reg) {
          swRegistration = reg;
          if (reg.waiting) {
            setState({ updateAvailable: true });
          }
        }
      },
    });
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // Check if a newer remote build took control
      void checkForAppUpdate();
    });
  }

  const runThrottledCheck = () => {
    const now = Date.now();
    if (now - lastAutoCheckAt < 5 * 60 * 1000) return;
    lastAutoCheckAt = now;
    void checkForAppUpdate();
  };

  setTimeout(runThrottledCheck, 3000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      runThrottledCheck();
    }
  });
}
