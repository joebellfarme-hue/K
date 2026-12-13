import React, { useState } from 'react';
import { Bookmark, Check, Copy, Download, ExternalLink, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { getPublicAppBaseUrl } from '../services/licenseService';
import { Modal } from './Modal';

const PWA_BANNER_DISMISSED_KEY = 'mi_negocio_pwa_banner_dismissed_v1';

const PWAInstallGuideModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  const [copied, setCopied] = useState(false);
  const officialUrl = getPublicAppBaseUrl();
  const isDevPreview = officialUrl.includes('ais-dev-');

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(officialUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Instalar App en tu Teléfono">
      <div className="space-y-4 text-sm text-[var(--text-secondary)]">
        <p className="text-xs leading-relaxed">
          Instala <strong>Mi Negocio</strong> en la pantalla de inicio para abrirla a pantalla completa, más rápido y sin conexión.
        </p>

        {isDevPreview && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 leading-relaxed">
            <strong>Estás en la vista previa privada:</strong> este enlace funciona para tu cuenta mientras pruebas aquí. Para enviarlo a clientes o instalarla en producción, usa tu enlace publicado.
          </div>
        )}

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3 space-y-2.5">
          <p className="text-[11px] font-bold text-[var(--text-primary)]">Enlace actual de la aplicación:</p>
          <p className="text-xs font-mono-num text-[var(--text-primary)] break-all bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-2">
            {officialUrl}
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="flex-1 min-h-[42px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Enlace copiado' : 'Copiar enlace'}</span>
            </button>
            <a
              href={officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-h-[42px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl theme-btn-primary text-xs font-semibold transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Abrir en navegador</span>
            </a>
          </div>
        </div>

        <div className="space-y-2 text-xs leading-relaxed">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3">
            <p className="font-bold text-[var(--text-primary)]">Android (Google Chrome)</p>
            <p className="mt-0.5">
              Abre el enlace en Chrome, toca el menú <strong>⋮</strong> (arriba a la derecha) y elige{' '}
              <strong>Instalar aplicación</strong> o <strong>Agregar a pantalla de inicio</strong>.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3">
            <p className="font-bold text-[var(--text-primary)]">iPhone / iPad (Safari)</p>
            <p className="mt-0.5">
              Abre en <strong>Safari</strong>, toca el ícono <strong>Compartir</strong> (cuadro con flecha hacia arriba) y selecciona{' '}
              <strong>Agregar a inicio</strong>.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3">
            <p className="font-bold text-[var(--text-primary)]">Computadora (Chrome / Edge)</p>
            <p className="mt-0.5">
              Haz clic en el ícono de instalar en la barra de direcciones o presiona <strong>Ctrl + D</strong> para guardarla en tus marcadores.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-xl theme-btn-primary text-sm font-semibold transition-colors"
        >
          Entendido
        </button>
      </div>
    </Modal>
  );
};

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  return (
    <>
      {isInstallable ? (
        <button
          type="button"
          onClick={install}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg theme-btn-primary text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Instalar App</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border theme-btn-outline text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          {isIOS ? (
            <Smartphone className="w-3.5 h-3.5 text-[var(--accent-text)]" />
          ) : (
            <Bookmark className="w-3.5 h-3.5 text-[var(--accent-text)]" />
          )}
          <span>{isIOS ? 'Instalar en iOS' : 'Guardar App'}</span>
        </button>
      )}

      <PWAInstallGuideModal open={showGuide} onClose={() => setShowGuide(false)} />
    </>
  );
};

export const PWAInstallBanner: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PWA_BANNER_DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  if (isInstalled || dismissed) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(PWA_BANNER_DISMISSED_KEY, 'true');
    } catch {
      // ignore
    }
  };

  return (
    <>
      <div
        className={`surface-card rounded-2xl border border-[var(--border-subtle)] ${
          compact ? 'p-3' : 'p-3.5 sm:px-4 mb-4'
        } flex items-center justify-between gap-3`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4 text-[var(--accent-text)]" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[var(--text-primary)] truncate">
              Instalar App en tu teléfono
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] truncate">
              {isInstallable
                ? 'Ábrela desde tu pantalla de inicio en 1 toque y úsala sin internet.'
                : isIOS
                ? 'En Safari: toca Compartir y luego "Agregar a inicio".'
                : 'Fíjala en tu pantalla de inicio para acceso rápido sin conexión.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isInstallable ? (
            <button
              type="button"
              onClick={install}
              className="min-h-[38px] px-3 rounded-xl theme-btn-primary text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Instalar</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="min-h-[38px] px-3 rounded-xl border theme-btn-outline text-xs font-semibold whitespace-nowrap transition-colors"
            >
              Ver pasos
            </button>
          )}
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Ocultar aviso de instalación"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <PWAInstallGuideModal open={showGuide} onClose={() => setShowGuide(false)} />
    </>
  );
};
