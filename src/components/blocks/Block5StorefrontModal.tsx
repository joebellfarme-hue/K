import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  PauseCircle,
  PlayCircle,
  QrCode,
  Truck,
  X,
} from 'lucide-react';
import { StorefrontSettings } from '../../types';
import { buildWhatsappUrl } from '../../utils/invoiceUtils';
import { triggerBlobDownload } from '../../utils/pdfExport';
import { QrCodeSvg, renderQrToCanvasDataUrl } from '../QrCodeSvg';

interface Block5StorefrontModalProps {
  open: boolean;
  businessName: string;
  logoData?: string;
  mascotName?: string;
  mascotData?: string;
  storefrontUrl: string;
  settings: StorefrontSettings;
  onSaveSettings: (next: StorefrontSettings) => Promise<void>;
  onOpenPublicPreview: () => void;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

export const Block5StorefrontModal: React.FC<Block5StorefrontModalProps> = ({
  open,
  businessName,
  logoData,
  mascotName = 'Koda Max',
  mascotData,
  storefrontUrl,
  settings,
  onSaveSettings,
  onOpenPublicPreview,
  onClose,
  onToast,
}) => {
  const [whatsappPhone, setWhatsappPhone] = useState(settings.whatsappPhone);
  const [welcomeNote, setWelcomeNote] = useState(
    settings.welcomeNote || 'Haz tu pedido desde el teléfono y retira sin hacer cola.'
  );
  const [deliveryEnabled, setDeliveryEnabled] = useState(settings.deliveryEnabled);
  const [saving, setSaving] = useState(false);
  const [downloadingPoster, setDownloadingPoster] = useState(false);

  const shareText = useMemo(
    () =>
      `🛒 *¡Haz tu pedido en ${businessName} sin hacer cola!* 📲\n\nEscanea o entra directo a nuestro catálogo en vivo:\n${storefrontUrl}\n\n✅ Precios al día\n✅ Pago al retirar o Delivery\n✅ Ticket QR al instante`,
    [businessName, storefrontUrl]
  );

  if (!open) return null;

  const handleToggleActive = async () => {
    setSaving(true);
    try {
      await onSaveSettings({
        ...settings,
        active: !settings.active,
        whatsappPhone,
        welcomeNote,
        deliveryEnabled,
      });
      onToast(
        'success',
        !settings.active
          ? 'Tienda QR activada para pedidos en línea.'
          : 'Tienda QR pausada temporalmente.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings({
        ...settings,
        whatsappPhone: whatsappPhone.trim(),
        welcomeNote: welcomeNote.trim(),
        deliveryEnabled,
      });
      onToast('success', 'Configuración de Tienda QR guardada.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPoster = async () => {
    setDownloadingPoster(true);
    try {
      const qrDataUrl = await renderQrToCanvasDataUrl(storefrontUrl, 420);
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 1220;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas no disponible');

      // Background card
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Top blue banner
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, 0, canvas.width, 250);

      const loadImage = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });

      if (logoData) {
        try {
          const logoImg = await loadImage(logoData);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(56, 52, 136, 136, 24);
          ctx.fill();
          ctx.drawImage(logoImg, 66, 62, 116, 116);
        } catch {
          // ignore logo load error
        }
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 46px sans-serif';
      const titleX = logoData ? 220 : 60;
      ctx.fillText(businessName.slice(0, 26), titleX, 118);

      ctx.fillStyle = '#dbeafe';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('PEDIDOS REMOTOS SIN COLA', titleX, 168);

      // Main headline
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText('Escanea para pedir sin hacer cola', 450, 330);

      ctx.fillStyle = '#475569';
      ctx.font = '24px sans-serif';
      ctx.fillText('Elige tus productos, recibe tu ticket QR y retira rápido', 450, 375);

      // White QR container
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(190, 420, 520, 520, 36);
      ctx.fill();
      ctx.stroke();

      const qrImg = await loadImage(qrDataUrl);
      ctx.drawImage(qrImg, 230, 460, 440, 440);

      // Mascot footer ("Koda Max")
      ctx.fillStyle = '#eff6ff';
      ctx.strokeStyle = '#bfdbfe';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(80, 990, 740, 155, 28);
      ctx.fill();
      ctx.stroke();

      if (mascotData) {
        try {
          const mImg = await loadImage(mascotData);
          ctx.drawImage(mImg, 110, 1012, 110, 110);
        } catch {
          // ignore
        }
      }

      ctx.textAlign = mascotData ? 'left' : 'center';
      const textX = mascotData ? 245 : 450;
      ctx.fillStyle = '#1e3a8a';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(`Atendido con ${mascotName}`, textX, 1055);
      ctx.fillStyle = '#475569';
      ctx.font = '23px sans-serif';
      ctx.fillText('Pago al retirar o Delivery · Precios en $ y Bs', textX, 1098);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (blob) {
        triggerBlobDownload(blob, `Cartel_QR_${businessName.replace(/\s+/g, '_')}.png`);
        onToast('success', 'Cartel QR descargado en PNG listo para imprimir o compartir.');
      }
    } catch {
      onToast('error', 'No se pudo generar el cartel QR en imagen.');
    } finally {
      setDownloadingPoster(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-3xl max-h-[92vh] theme-modal rounded-t-3xl sm:rounded-2xl border shadow-2xl overflow-hidden flex flex-col">
        <div className="px-4 py-3.5 theme-modal-header flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <QrCode className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">
                Menú QR Autoservicio — Pedidos Remotos sin Cola
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                Tus clientes escanean o entran por enlace sin registrarse
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar menú QR"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-12 gap-4 overflow-y-auto flex-1">
          {/* Storefront QR Poster Card */}
          <div className="md:col-span-6 space-y-3">
            <div className="rounded-2xl border-2 border-blue-200 bg-white overflow-hidden shadow-sm">
              <div className="bg-blue-700 text-white px-4 py-3 flex items-center gap-3">
                {logoData ? (
                  <img
                    src={logoData}
                    alt={businessName}
                    className="w-10 h-10 rounded-xl bg-white object-contain p-1 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center font-black text-sm shrink-0">
                    {businessName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-extrabold truncate">{businessName}</p>
                  <p className="text-[10px] text-blue-100 font-semibold uppercase tracking-wide">
                    Pedidos Remotos sin Cola
                  </p>
                </div>
              </div>

              <div className="p-4 flex flex-col items-center text-center space-y-2.5">
                <p className="text-sm font-extrabold text-slate-900">
                  Escanea para pedir sin hacer cola
                </p>
                <div className="p-2.5 rounded-2xl border border-slate-200 bg-white shadow-xs">
                  <QrCodeSvg
                    value={storefrontUrl}
                    size={168}
                    label={`Código QR de ${businessName}`}
                  />
                </div>
                <div className="w-full rounded-xl bg-blue-50 border border-blue-100 px-3 py-2 flex items-center justify-center gap-2">
                  {mascotData && (
                    <img
                      src={mascotData}
                      alt={mascotName}
                      className="w-8 h-8 rounded-full object-cover border border-blue-200 shrink-0"
                    />
                  )}
                  <div className="text-left min-w-0">
                    <p className="text-[11px] font-bold text-blue-900 truncate">
                      {mascotName} te atiende
                    </p>
                    <p className="text-[10px] text-blue-700 truncate">
                      Pago al retirar · Precios en $ y Bs
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={downloadingPoster}
                onClick={() => void handleDownloadPoster()}
                className="min-h-[42px] px-3 rounded-xl theme-btn-primary text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>{downloadingPoster ? 'Generando…' : 'Descargar Cartel PNG'}</span>
              </button>
              <a
                href={buildWhatsappUrl('', shareText)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 inline-flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Estado WhatsApp</span>
              </a>
            </div>
          </div>

          {/* Controls & Link */}
          <div className="md:col-span-6 space-y-3.5">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Estado: {settings.active ? 'Tienda Activa' : 'Tienda Pausada'}
                </p>
                <p className="text-[11px] text-slate-500">
                  {settings.active
                    ? 'Clientes pueden enviar pedidos ahora mismo.'
                    : 'Muestra aviso de pausa temporal al cliente.'}
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleToggleActive()}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 ${
                  settings.active
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    : 'bg-amber-100 text-amber-800 border border-amber-300'
                }`}
              >
                {settings.active ? (
                  <>
                    <PauseCircle className="w-4 h-4" />
                    <span>Pausar</span>
                  </>
                ) : (
                  <>
                    <PlayCircle className="w-4 h-4" />
                    <span>Activar</span>
                  </>
                )}
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-600">
                Enlace compartible del Menú QR
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={storefrontUrl}
                  className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl border theme-input text-[11px] font-mono-num"
                />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(storefrontUrl)
                      .then(() => onToast('success', 'Enlace copiado al portapapeles'))
                      .catch(() => onToast('error', 'No se pudo copiar'));
                  }}
                  aria-label="Copiar enlace de tienda"
                  className="min-h-[38px] px-3 rounded-xl border theme-btn-outline text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar</span>
                </button>
              </div>
              <button
                type="button"
                onClick={onOpenPublicPreview}
                className="w-full min-h-[38px] rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-xs font-bold hover:bg-blue-100 inline-flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Abrir Vista Pública del Cliente</span>
              </button>
            </div>

            <form onSubmit={handleSaveConfig} className="space-y-2.5 pt-2 border-t border-slate-200">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-slate-600">
                  WhatsApp de la tienda (opcional)
                </label>
                <input
                  type="tel"
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  placeholder="Ej. 04141234567"
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border theme-input text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-slate-600">
                  Mensaje de bienvenida en el menú
                </label>
                <input
                  type="text"
                  value={welcomeNote}
                  onChange={(e) => setWelcomeNote(e.target.value)}
                  maxLength={140}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border theme-input text-xs"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deliveryEnabled}
                  onChange={(e) => setDeliveryEnabled(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-600"
                />
                <Truck className="w-3.5 h-3.5 text-blue-600" />
                <span>Permitir opción Delivery en pedidos públicos</span>
              </label>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[40px] rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>{saving ? 'Guardando…' : 'Guardar Ajustes de Tienda'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
