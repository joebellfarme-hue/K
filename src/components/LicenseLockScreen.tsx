import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  MessageSquare,
  Send,
  Share2,
  ShieldAlert,
} from 'lucide-react';
import {
  applyOfflineActivationKey,
  CREATOR_EMAIL,
  getEffectiveLicensePricing,
  hasAnyPaymentMethod,
  LocalLicenseState,
  MAINTENANCE_PRICE_USD,
} from '../services/licenseService';
import {
  CreatorPaymentSettings,
  DeveloperMessage,
  LicenseStatus,
  MessageAttachmentPayload,
} from '../types';
import { buildWhatsappLink, dataUrlToFile } from '../utils/attachments';
import { LegalTab } from './LegalModal';
import {
  AttachmentInput,
  MessageAttachmentViewer,
  PaymentMethodsDisplay,
} from './PaymentAndAttachmentWidgets';

interface LicenseLockScreenProps {
  mode: 'cloud' | 'local';
  status: LicenseStatus;
  deviceCode: string;
  email?: string | null;
  businessName?: string;
  remainingDays: number;
  voluntary?: boolean;
  paymentSettings: CreatorPaymentSettings;
  myMessages?: DeveloperMessage[];
  onDismissVoluntary?: () => void;
  onLocalActivated?: (nextState: LocalLicenseState) => void;
  onRequestCloudActivation?: (
    note?: string,
    attachment?: MessageAttachmentPayload | null
  ) => Promise<void>;
  onOpenLegal?: (tab: LegalTab) => void;
  onExitAccount: () => Promise<void>;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

export const LicenseLockScreen: React.FC<LicenseLockScreenProps> = ({
  mode,
  status,
  deviceCode,
  email,
  businessName,
  remainingDays,
  voluntary = false,
  paymentSettings,
  myMessages = [],
  onDismissVoluntary,
  onLocalActivated,
  onRequestCloudActivation,
  onOpenLegal,
  onExitAccount,
  onToast,
}) => {
  const [activationKey, setActivationKey] = useState('');
  const [copied, setCopied] = useState(false);
  const [paymentNote, setPaymentNote] = useState('');
  const [attachment, setAttachment] = useState<MessageAttachmentPayload | null>(null);
  const [showPayments, setShowPayments] = useState(() => hasAnyPaymentMethod(paymentSettings));
  const [sendingRequest, setSendingRequest] = useState(false);
  const [requestSent, setRequestSent] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const isSuspended = status === 'suspended';
  const pricing = getEffectiveLicensePricing(paymentSettings.activatedCount);

  const shareMessage =
    mode === 'cloud' && email
      ? `Hola, solicito activación de Mi Negocio ($${pricing.currentPriceUsd}${
          pricing.isPromoActive ? ' Promo' : ''
        }).\nNegocio: ${
          businessName || 'Mi Negocio'
        }\nCorreo: ${email}\nCódigo de cliente: ${deviceCode}${
          paymentNote.trim() ? `\nRef/Nota: ${paymentNote.trim()}` : ''
        }`
      : `Hola, solicito llave de activación para Mi Negocio ($${pricing.currentPriceUsd}${
          pricing.isPromoActive ? ' Promo' : ''
        }).\nNegocio: ${
          businessName || 'Mi Negocio'
        }\nCódigo de cliente: ${deviceCode}${
          paymentNote.trim() ? `\nRef/Nota: ${paymentNote.trim()}` : ''
        }`;

  const whatsappHref = buildWhatsappLink(paymentSettings.creatorWhatsapp, shareMessage);
  const mailtoHref = `mailto:${CREATOR_EMAIL}?subject=${encodeURIComponent(
    `Activación Mi Negocio (${deviceCode})`
  )}&body=${encodeURIComponent(shareMessage)}`;

  const handleCopyInfo = async () => {
    try {
      await navigator.clipboard.writeText(shareMessage);
      setCopied(true);
      onToast('success', 'Datos con tu código copiados para enviar al creador');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast('info', shareMessage);
    }
  };

  const handleShareLocalReceipt = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const shareData: ShareData = {
          title: `Activación Mi Negocio (${deviceCode})`,
          text: shareMessage,
        };
        if (attachment) {
          const fileObj = dataUrlToFile(
            attachment.dataUrl,
            attachment.name,
            attachment.mimeType
          );
          if (
            fileObj &&
            typeof navigator.canShare === 'function' &&
            navigator.canShare({ files: [fileObj] })
          ) {
            shareData.files = [fileObj];
          }
        }
        await navigator.share(shareData);
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
    await handleCopyInfo();
  };

  const handleActivateOffline = (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedTerms) {
      onToast('error', 'Debes aceptar los Términos y Condiciones y la Política de Privacidad antes de activar.');
      return;
    }
    const res = applyOfflineActivationKey(activationKey);
    if (!res.ok || !res.state) {
      onToast('error', res.message);
      return;
    }
    onToast('success', res.message);
    setActivationKey('');
    if (onLocalActivated) {
      onLocalActivated(res.state);
    }
  };

  const handleSendActivationRequest = async () => {
    if (!onRequestCloudActivation || sendingRequest) return;
    if (!acceptedTerms) {
      onToast('error', 'Acepta los Términos y Condiciones y la Política de Privacidad antes de enviar el comprobante.');
      return;
    }
    setSendingRequest(true);
    try {
      await onRequestCloudActivation(paymentNote.trim(), attachment);
      setRequestSent(true);
      setPaymentNote('');
      setAttachment(null);
    } catch {
      onToast(
        'error',
        `No se pudo enviar en la nube. Usa "Enviar por WhatsApp" o escribe a ${CREATOR_EMAIL}.`
      );
    } finally {
      setSendingRequest(false);
    }
  };

  const recentMessages = myMessages.slice(0, 5);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-4">
      <div className="w-full max-w-lg surface-card rounded-2xl shadow-sm p-5 sm:p-7 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
            {isSuspended ? (
              <ShieldAlert className="w-5 h-5 text-red-600" />
            ) : (
              <Lock className="w-5 h-5 text-amber-600" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold text-[var(--text-primary)]">
              {voluntary
                ? `Activar Licencia Completa ($${pricing.currentPriceUsd})`
                : isSuspended
                ? 'Acceso Suspendido'
                : 'Período de Prueba Finalizado'}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
              {voluntary
                ? `Actualmente usas la versión de prueba (${remainingDays} ${
                    remainingDays === 1 ? 'día restante' : 'días restantes'
                  }). Adquiere la licencia completa por $${pricing.currentPriceUsd} (pago único) para acceso ilimitado.`
                : isSuspended
                ? `Tu acceso ha sido suspendido por el administrador. Confirma tu pago de $${pricing.currentPriceUsd} para reactivar la versión completa.`
                : `Tus 7 días de prueba gratuita han concluido. Adquiere la licencia completa por $${pricing.currentPriceUsd} (pago único) para seguir registrando ventas e inventarios.`}
            </p>
            {pricing.isPromoActive ? (
              <div className="mt-2 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900">
                Oferta de lanzamiento: primeras {pricing.promoLimit} cuentas activadas en{' '}
                <strong className="font-mono-num">${pricing.promoPriceUsd}</strong> (precio regular{' '}
                <span className="line-through font-mono-num">${pricing.regularPriceUsd}</span> · quedan{' '}
                <strong className="font-mono-num">{pricing.promoRemaining}</strong>{' '}
                {pricing.promoRemaining === 1 ? 'cupo' : 'cupos'}).
              </div>
            ) : (
              <p className="text-[11px] text-[var(--text-muted)] mt-1.5">
                Licencia regular: <strong className="font-mono-num">${pricing.regularPriceUsd} USD</strong> (pago único).
              </p>
            )}
            <p className="text-[11px] text-[var(--text-muted)] mt-1">
              Plan opcional de mantenimiento y mejoras continuas: <strong>${MAINTENANCE_PRICE_USD}/mes</strong>.
            </p>
          </div>
        </div>

        {/* Device Code & Direct Contacts */}
        <div className="rounded-xl bg-[var(--bg-card-muted)] border border-[var(--border-subtle)] p-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--text-secondary)] font-medium">Código de instalación</span>
            <span className="font-mono-num font-bold text-[var(--text-primary)]">{deviceCode}</span>
          </div>
          {mode === 'cloud' && email && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--text-secondary)] font-medium">Cuenta vinculada</span>
              <span className="font-semibold text-[var(--text-primary)] truncate max-w-[220px]">{email}</span>
            </div>
          )}
          <button
            type="button"
            onClick={handleCopyInfo}
            className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border theme-btn-outline font-semibold transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>
              {copied
                ? 'Copiado'
                : `Copiar mis datos para confirmar pago ($${pricing.currentPriceUsd})`}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Enviar por WhatsApp</span>
            </a>
            <a
              href={mailtoHref}
              className="min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Enviar por Correo</span>
            </a>
          </div>
        </div>

        {/* Creator Payment Accounts (Pago Móvil / Banco / Binance) */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowPayments((v) => !v)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
              <span>
                Datos para Pagar (${pricing.currentPriceUsd}
                {pricing.isPromoActive ? ' Promo' : ''} · Pago Móvil / Banco / Binance)
              </span>
            </span>
            {showPayments ? (
              <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            )}
          </button>
          {showPayments && (
            <div className="px-3.5 pb-3.5 pt-2 border-t border-[var(--border-subtle)] bg-[var(--bg-card)]">
              <PaymentMethodsDisplay settings={paymentSettings} onToast={onToast} />
            </div>
          )}
        </div>

        <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3 text-xs text-[var(--text-secondary)] cursor-pointer leading-relaxed">
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(e) => setAcceptedTerms(e.target.checked)}
            className="w-4 h-4 mt-0.5 rounded border-[var(--border-input)] accent-[var(--accent-primary)] shrink-0"
          />
          <span>
            He leído y acepto los{' '}
            <button
              type="button"
              onClick={() => onOpenLegal?.('terms')}
              className="font-semibold text-[var(--accent-text)] hover:underline"
            >
              Términos y Condiciones
            </button>{' '}
            y la{' '}
            <button
              type="button"
              onClick={() => onOpenLegal?.('privacy')}
              className="font-semibold text-[var(--accent-text)] hover:underline"
            >
              Política de Privacidad
            </button>{' '}
            (licencia comercial de un solo uso por negocio/dispositivo).
          </span>
        </label>

        {mode === 'cloud' ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-blue-50 border border-blue-200 p-3.5 text-xs text-blue-900 leading-relaxed">
              <strong>Activación remota en tiempo real:</strong> envía tu referencia y adjunta el comprobante de pago abajo. Al confirmar tu pago, esta pantalla se desbloqueará automáticamente y verás aquí la respuesta del desarrollador.
            </div>

            {onRequestCloudActivation && (
              <div className="rounded-xl border border-[var(--border-subtle)] p-3.5 space-y-2.5 bg-[var(--bg-card)]">
                <input
                  type="text"
                  value={paymentNote}
                  onChange={(e) => setPaymentNote(e.target.value)}
                  disabled={sendingRequest || requestSent}
                  placeholder="Opcional: Ref. de pago / banco / Binance ID"
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border theme-input text-xs disabled:opacity-60"
                />

                <AttachmentInput
                  attachment={attachment}
                  onChange={setAttachment}
                  onToast={onToast}
                  disabled={sendingRequest || requestSent}
                  label="Adjuntar captura o PDF del comprobante (opcional)"
                />

                {!requestSent ? (
                  <button
                    type="button"
                    disabled={sendingRequest}
                    onClick={handleSendActivationRequest}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl theme-btn-primary text-xs font-semibold disabled:opacity-60 transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {sendingRequest
                        ? 'Enviando comprobante…'
                        : 'Enviar comprobante / Pedir activación'}
                    </span>
                  </button>
                ) : (
                  <div className="space-y-2">
                    <div className="w-full min-h-[40px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                      <Check className="w-4 h-4" />
                      <span>Solicitud y comprobante enviados · Esperando respuesta</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRequestSent(false)}
                      className="w-full text-[11px] font-semibold text-[var(--accent-text)] hover:underline"
                    >
                      Enviar otro comprobante o nota adicional
                    </button>
                  </div>
                )}
              </div>
            )}

            {recentMessages.length > 0 && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 space-y-2.5">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Estado de tu solicitud y respuestas ({recentMessages.length})
                </p>
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {recentMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-xl border p-2.5 text-xs space-y-1.5 ${
                        m.fromCreator
                          ? 'border-blue-200 bg-blue-50/70'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-card)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[var(--text-primary)]">
                          {m.fromCreator ? 'Desarrollador' : 'Tu solicitud'}
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)]">{m.dateTimeStr}</span>
                      </div>
                      <p className="text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                        {m.message}
                      </p>
                      {m.attachmentData && (
                        <MessageAttachmentViewer
                          name={m.attachmentName}
                          mimeType={m.attachmentType}
                          dataUrl={m.attachmentData}
                        />
                      )}
                      {m.reply && (
                        <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2 text-emerald-950">
                          <span className="font-bold">Respuesta del desarrollador: </span>
                          <span className="whitespace-pre-wrap">{m.reply}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleActivateOffline} className="space-y-3">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3 space-y-2.5">
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                En modo sin correo, realiza el pago, adjunta o ten a la mano tu captura y envía tu código (<strong className="font-mono-num">{deviceCode}</strong>) para recibir tu llave de activación.
              </p>
              <input
                type="text"
                value={paymentNote}
                onChange={(e) => setPaymentNote(e.target.value)}
                placeholder="Opcional: Ref. de pago (ej. Pago Móvil #4821)"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border theme-input text-xs"
              />
              <AttachmentInput
                attachment={attachment}
                onChange={setAttachment}
                onToast={onToast}
                label="Adjuntar captura o PDF del comprobante (opcional)"
              />
              {attachment && (
                <button
                  type="button"
                  onClick={handleShareLocalReceipt}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl theme-btn-primary text-xs font-semibold transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Compartir Comprobante + Código</span>
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Ingresa tu Llave de Activación
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={activationKey}
                  onChange={(e) => setActivationKey(e.target.value)}
                  placeholder="Ej. FULL-A1B2-C3D4"
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border theme-input text-sm font-mono-num uppercase"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl theme-btn-primary text-sm font-semibold transition-colors"
            >
              Activar Licencia
            </button>
          </form>
        )}

        <div className="flex flex-col gap-2 pt-1">
          {voluntary && onDismissVoluntary && (
            <button
              type="button"
              onClick={onDismissVoluntary}
              className="w-full min-h-[42px] rounded-xl border theme-btn-outline text-xs font-semibold transition-colors"
            >
              Continuar con mi prueba gratuita
            </button>
          )}
          <button
            type="button"
            onClick={onExitAccount}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cambiar cuenta o modo de acceso</span>
          </button>

          {onOpenLegal && (
            <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-center gap-3 text-[11px] text-[var(--text-muted)]">
              <button
                type="button"
                onClick={() => onOpenLegal('privacy')}
                className="hover:text-[var(--accent-text)] hover:underline font-medium"
              >
                Política de Privacidad
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() => onOpenLegal('terms')}
                className="hover:text-[var(--accent-text)] hover:underline font-medium"
              >
                Términos y Condiciones
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
