import React, { useMemo, useState } from 'react';
import { Camera, Copy, ExternalLink, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { SecurityCameraLink, SecurityCameraPlatform } from '../../types';
import {
  encodeSecurityCameras,
  isSafeCameraLaunchUrl,
  parseSecurityCameras,
} from '../../utils/block6Logic';
import { makeDocId } from '../../utils/format';

interface Block6SecurityCamerasModalProps {
  isOpen: boolean;
  onClose: () => void;
  camerasData?: string;
  canManage: boolean;
  onSaveCameras: (encoded: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

const PLATFORM_LABELS: Record<SecurityCameraPlatform, string> = {
  hik_connect: 'Hik-Connect',
  ezviz: 'EZVIZ',
  dahua: 'Dahua (gDMSS / iDMSS)',
  ip_stream: 'Cámara IP / Web DVR',
  other: 'Otro enlace',
};

const PLATFORM_PLACEHOLDERS: Record<SecurityCameraPlatform, string> = {
  hik_connect: 'https://www.hik-connect.com o hikconnect://',
  ezviz: 'https://ezvizlife.com o ezviz://',
  dahua: 'http://192.168.1.108 o gdmss://',
  ip_stream: 'http://192.168.1.50:8080/video',
  other: 'https://...',
};

export const Block6SecurityCamerasModal: React.FC<Block6SecurityCamerasModalProps> = ({
  isOpen,
  onClose,
  camerasData,
  canManage,
  onSaveCameras,
  onNotify,
}) => {
  const cameras = useMemo(() => parseSecurityCameras(camerasData), [camerasData]);
  const [name, setName] = useState('');
  const [platform, setPlatform] = useState<SecurityCameraPlatform>('hik_connect');
  const [url, setUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const cleanName = name.trim();
    const cleanUrl = url.trim();
    if (!cleanName || !cleanUrl) {
      onNotify('warning', 'Ingresa el nombre y el enlace de la cámara o DVR.');
      return;
    }
    if (!isSafeCameraLaunchUrl(cleanUrl)) {
      onNotify(
        'error',
        'El enlace debe comenzar por https://, http://, rtsp://, hikconnect://, ezviz://, gdmss:// o idmss://.'
      );
      return;
    }
    setSaving(true);
    try {
      const next: SecurityCameraLink[] = [
        ...cameras,
        {
          id: makeDocId('cam'),
          name: cleanName,
          platform,
          url: cleanUrl,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        },
      ];
      await onSaveCameras(encodeSecurityCameras(next));
      setName('');
      setUrl('');
      setNotes('');
      onNotify('success', `Cámara "${cleanName}" guardada.`);
    } catch {
      onNotify('error', 'No se pudo guardar el enlace de cámara.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (camId: string) => {
    if (!canManage) return;
    setSaving(true);
    try {
      const next = cameras.filter((c) => c.id !== camId);
      await onSaveCameras(encodeSecurityCameras(next));
      onNotify('info', 'Cámara eliminada.');
    } catch {
      onNotify('error', 'No se pudo eliminar la cámara.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (rawUrl: string) => {
    try {
      await navigator.clipboard.writeText(rawUrl);
      onNotify('success', 'Enlace copiado al portapapeles.');
    } catch {
      onNotify('warning', 'No se pudo copiar automáticamente.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cameras-modal-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 flex items-center justify-center">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="cameras-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                📹 Cámaras del Local
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Acceso directo 1-tap a tus sistemas Hik-Connect, EZVIZ, Dahua o IP
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de cámaras"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {cameras.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center">
              <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Aún no hay cámaras guardadas
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Agrega el enlace web o esquema de tu app (Hik-Connect, EZVIZ, Dahua o IP local) para abrirlo con un toque.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {cameras.map((cam) => {
                const safe = isSafeCameraLaunchUrl(cam.url);
                return (
                  <div
                    key={cam.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {cam.name}
                          </p>
                          <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                            {PLATFORM_LABELS[cam.platform]}
                          </p>
                        </div>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(cam.id)}
                            disabled={saving}
                            aria-label={`Eliminar cámara ${cam.name}`}
                            className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-1.5">
                        {cam.url}
                      </p>
                      {cam.notes && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                          {cam.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {safe ? (
                        <a
                          href={cam.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-700 text-white text-xs font-bold px-3 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Abrir Cámara
                        </a>
                      ) : (
                        <span className="flex-1 text-center text-xs text-rose-600 font-semibold">
                          Enlace no válido
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCopy(cam.url)}
                        aria-label={`Copiar enlace de ${cam.name}`}
                        className="min-h-[40px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copiar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {canManage && (
            <form
              onSubmit={handleAdd}
              className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3 bg-white dark:bg-slate-900"
            >
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                Agregar nueva cámara / DVR
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Nombre / Zona
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej: Caja Principal / Pasillo"
                    maxLength={50}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Sistema / App
                  </label>
                  <select
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value as SecurityCameraPlatform)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {Object.entries(PLATFORM_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Enlace web, IP o esquema de app
                  </label>
                  <input
                    type="text"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder={PLATFORM_PLACEHOLDERS[platform]}
                    maxLength={400}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Nota opcional (usuario / canal)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej: Canal 1 al 4 · DVR Depósito"
                    maxLength={120}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] w-full sm:w-auto px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-4 h-4" />
                {saving ? 'Guardando…' : 'Guardar cámara'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
