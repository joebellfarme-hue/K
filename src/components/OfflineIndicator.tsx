import React, { useEffect, useRef, useState } from 'react';
import { CloudCheck, RefreshCw, WifiOff } from 'lucide-react';
import { onSnapshotsInSync } from 'firebase/firestore';
import { db } from '../firebase';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'synced'>('idle');
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      setSyncState('idle');
      return;
    }

    if (wasOfflineRef.current) {
      setSyncState('syncing');
    }

    const unsub = onSnapshotsInSync(db, () => {
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        setSyncState('synced');
        const timer = window.setTimeout(() => {
          setSyncState('idle');
        }, 3500);
        return () => window.clearTimeout(timer);
      }
    });

    const fallbackTimer = wasOfflineRef.current
      ? window.setTimeout(() => {
          wasOfflineRef.current = false;
          setSyncState('synced');
          window.setTimeout(() => setSyncState('idle'), 3000);
        }, 2500)
      : undefined;

    return () => {
      unsub();
      if (fallbackTimer) window.clearTimeout(fallbackTimer);
    };
  }, [isOnline]);

  if (!isOnline) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
      >
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        <span>Modo sin conexión — Los cambios se guardan y sincronizarán al volver la red</span>
      </div>
    );
  }

  if (syncState === 'syncing') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
      >
        <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
        <span>Sincronizando cambios pendientes con la nube…</span>
      </div>
    );
  }

  if (syncState === 'synced') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
      >
        <CloudCheck className="w-3.5 h-3.5 shrink-0" />
        <span>Sincronización con la nube completada</span>
      </div>
    );
  }

  return null;
};
