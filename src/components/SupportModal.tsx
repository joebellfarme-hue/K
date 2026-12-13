import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  Gift,
  MessageSquare,
  Send,
  Share2,
} from 'lucide-react';
import {
  buildReferralLink,
  CREATOR_EMAIL,
  getEffectiveLicensePricing,
  hasAnyPaymentMethod,
  MAINTENANCE_PRICE_USD,
} from '../services/licenseService';
import {
  CreatorPaymentSettings,
  DeveloperMessage,
  DeveloperMessageCategory,
  MessageAttachmentPayload,
} from '../types';
import { buildWhatsappLink, dataUrlToFile } from '../utils/attachments';
import { Modal } from './Modal';
import {
  AttachmentInput,
  MessageAttachmentViewer,
  PaymentMethodsDisplay,
} from './PaymentAndAttachmentWidgets';

interface SupportModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: 'message' | 'referral';
  mode: 'cloud' | 'local';
  deviceCode: string;
  businessName: string;
  senderName: string;
  senderEmail?: string | null;
  paymentSettings: CreatorPaymentSettings;
  myMessages: DeveloperMessage[];
  onSendMessage: (
    category: DeveloperMessageCategory,
    message: string,
    attachment?: MessageAttachmentPayload | null
  ) => Promise<void>;
  onClientReplyOrRead?: (
    msgId: string,
    status: 'read' | 'resolved',
    reply: string
  ) => Promise<void>;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

const CATEGORY_LABELS: Record<DeveloperMessageCategory, string> = {
  consulta: 'Consulta / Duda',
  sugerencia: 'Sugerencia de mejora',
  queja: 'Queja / Reportar error',
  activacion: 'Solicitud de activación o licencia',
  aviso: 'Aviso del Desarrollador',
};

export const SupportModal: React.FC<SupportModalProps> = ({
  open,
  onClose,
  initialTab = 'message',
  mode,
  deviceCode,
  businessName,
  senderName,
  senderEmail,
  paymentSettings,
  myMessages,
  onSendMessage,
  onClientReplyOrRead,
  onToast,
}) => {
  const [tab, setTab] = useState<'message' | 'referral'>(initialTab);
  const [category, setCategory] = useState<DeveloperMessageCategory>('sugerencia');
  const [messageText, setMessageText] = useState('');
  const [attachment, setAttachment] = useState<MessageAttachmentPayload | null>(null);
  const [showPaymentData, setShowPaymentData] = useState(false);
  const [sending, setSending] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [clientReplyDraft, setClientReplyDraft] = useState<Record<string, string>>({});
  const [updatingMsgId, setUpdatingMsgId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (category === 'activacion') {
      setShowPaymentData(true);
    }
  }, [category]);

  const referralUrl = buildReferralLink(deviceCode);
  const hasPayments = hasAnyPaymentMethod(paymentSettings);
  const pricing = getEffectiveLicensePricing(paymentSettings.activatedCount);

  const buildReferralInvite = () =>
    `Te recomiendo *Mi Negocio* para controlar tu Caja, Inventarios y Fiados desde el teléfono.\n\nTienes *7 días de prueba gratis*. Si te gusta, la licencia completa cuesta $${pricing.regularPriceUsd} pago único (${
      pricing.isPromoActive
        ? `promo lanzamiento $${pricing.promoPriceUsd} para las primeras ${pricing.promoLimit} cuentas — quedan ${pricing.promoRemaining} cupos`
        : 'licencia permanente'
    }) y mantenimiento opcional de $${MAINTENANCE_PRICE_USD}/mes.\n\nDescárgala e instálala aquí:\n${referralUrl}`;

  const buildFormattedTicket = (rawText: string) =>
    `[${CATEGORY_LABELS[category]}]\nNegocio: ${businessName}\nUsuario: ${senderName}\nCódigo de cliente: ${deviceCode}\n\nMensaje:\n${rawText.trim()}`;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = messageText.trim();
    if (clean.length < 4 && !attachment) {
      onToast('error', 'Escribe un mensaje de al menos 4 caracteres o adjunta un comprobante');
      return;
    }
    const finalMsg =
      clean.length >= 4
        ? clean
        : `Adjunto comprobante (${attachment?.name || 'archivo'}). Código: ${deviceCode}`;

    if (mode === 'local') {
      const ticket = buildFormattedTicket(finalMsg);
      try {
        await navigator.clipboard.writeText(ticket);
        onToast(
          'success',
          'Ticket con tu código copiado. Ahora toca "Compartir Comprobante" o "Enviar por WhatsApp".'
        );
      } catch {
        onToast('info', `Envía tu mensaje por WhatsApp o al correo ${CREATOR_EMAIL}`);
      }
      return;
    }

    setSending(true);
    try {
      await onSendMessage(category, finalMsg, attachment);
      setMessageText('');
      setAttachment(null);
    } catch {
      onToast(
        'error',
        `No se pudo enviar el mensaje en la nube. Verifica tu conexión o envíalo por WhatsApp / ${CREATOR_EMAIL}.`
      );
    } finally {
      setSending(false);
    }
  };

  const handleShareLocalAttachment = async () => {
    const ticket = buildFormattedTicket(
      messageText.trim() || 'Hola, adjunto comprobante de pago / soporte para Mi Negocio.'
    );
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const shareData: ShareData = {
          title: `Mi Negocio (${deviceCode})`,
          text: ticket,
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
    try {
      await navigator.clipboard.writeText(ticket);
      onToast(
        'info',
        'Texto copiado. Abre WhatsApp o Correo y adjunta la captura desde tu galería.'
      );
    } catch {
      onToast('info', 'Usa el botón de WhatsApp o Correo y adjunta la imagen en el chat.');
    }
  };

  const handleClientUpdateMessage = async (
    msg: DeveloperMessage,
    nextStatus: 'read' | 'resolved',
    replyText: string
  ) => {
    if (!onClientReplyOrRead) return;
    if (nextStatus === 'resolved' && !replyText.trim()) {
      onToast('error', 'Escribe tu respuesta antes de enviar');
      return;
    }
    setUpdatingMsgId(msg.id);
    try {
      await onClientReplyOrRead(msg.id, nextStatus, replyText.trim());
      if (nextStatus === 'resolved') {
        setClientReplyDraft((prev) => ({ ...prev, [msg.id]: '' }));
        onToast('success', 'Respuesta enviada al desarrollador');
      } else {
        onToast('success', 'Mensaje marcado como leído');
      }
    } catch {
      onToast('error', 'No se pudo actualizar el mensaje. Intenta de nuevo.');
    } finally {
      setUpdatingMsgId(null);
    }
  };

  const handleCopyReferralLink = async () => {
    try {
      await navigator.clipboard.writeText(referralUrl);
      setCopiedRef(true);
      onToast('success', 'Enlace de referido copiado');
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      onToast('info', referralUrl);
    }
  };

  const handleCopyWhatsappReferral = async () => {
    try {
      await navigator.clipboard.writeText(buildReferralInvite());
      onToast('success', 'Invitación copiada para WhatsApp');
    } catch {
      onToast('info', referralUrl);
    }
  };

  const handleShareReferral = async () => {
    const text = buildReferralInvite();
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Recomendar Mi Negocio',
          text,
          url: referralUrl,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
    await handleCopyWhatsappReferral();
  };

  const localTicketPreview = buildFormattedTicket(
    messageText.trim() || 'Hola, necesito soporte / activación para Mi Negocio.'
  );

  const localWhatsappHref = buildWhatsappLink(
    paymentSettings.creatorWhatsapp,
    localTicketPreview
  );

  const localMailtoHref = `mailto:${CREATOR_EMAIL}?subject=${encodeURIComponent(
    `Mi Negocio - ${CATEGORY_LABELS[category]} (${deviceCode})`
  )}&body=${encodeURIComponent(localTicketPreview)}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tab === 'message' ? 'Mensajes, Pagos y Soporte' : 'Recomendar la App'}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1 p-1 border theme-pill-group rounded-xl">
          <button
            type="button"
            onClick={() => setTab('message')}
            className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'message' ? 'theme-pill-active' : 'theme-pill'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Mensajes y Pagos</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('referral')}
            className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'referral' ? 'theme-pill-active' : 'theme-pill'
            }`}
          >
            <Gift className="w-3.5 h-3.5" />
            <span>Recomendar App</span>
          </button>
        </div>

        {tab === 'message' ? (
          <div className="space-y-4">
            {/* Payment methods collapsible card */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] overflow-hidden">
              <button
                type="button"
                onClick={() => setShowPaymentData((v) => !v)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                  <span>
                    Ver Datos para Pagar (${pricing.currentPriceUsd}
                    {pricing.isPromoActive ? ` Promo · Reg. $${pricing.regularPriceUsd}` : ''} · Pago Móvil / Banco / Binance)
                  </span>
                </span>
                {showPaymentData ? (
                  <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                )}
              </button>
              {showPaymentData && (
                <div className="px-3.5 pb-3.5 pt-2 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] space-y-2">
                  {pricing.isPromoActive && (
                    <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900">
                      Promo primeras {pricing.promoLimit} cuentas: ${pricing.promoPriceUsd} (quedan {pricing.promoRemaining} cupos; luego ${pricing.regularPriceUsd}).
                    </div>
                  )}
                  <PaymentMethodsDisplay settings={paymentSettings} onToast={onToast} />
                  {!hasPayments && paymentSettings.creatorWhatsapp.trim() && (
                    <a
                      href={buildWhatsappLink(
                        paymentSettings.creatorWhatsapp,
                        `Hola, necesito los datos de pago para activar Mi Negocio (${deviceCode}).`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Solicitar datos por WhatsApp</span>
                    </a>
                  )}
                </div>
              )}
            </div>

            {mode === 'cloud' ? (
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Envía mensajes o adjunta el comprobante de tu pago al desarrollador y espera aquí su respuesta o confirmación de licencia.
              </p>
            ) : (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950 leading-relaxed space-y-1">
                <p className="font-bold">Estás usando la app sin correo (modo local):</p>
                <p>
                  Escribe tu mensaje o adjunta tu captura de comprobante (se incluirá tu código{' '}
                  <strong className="font-mono-num">{deviceCode}</strong>) y envíalo con{' '}
                  <strong>Compartir Comprobante</strong>, <strong>WhatsApp</strong> o{' '}
                  <strong>Correo</strong>.
                </p>
              </div>
            )}

            <form onSubmit={handleSend} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Tipo de mensaje
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as DeveloperMessageCategory)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border theme-input text-xs sm:text-sm"
                >
                  <option value="activacion">Solicitud de activación / Enviar comprobante</option>
                  <option value="sugerencia">Sugerencia de mejora</option>
                  <option value="consulta">Consulta o duda de uso</option>
                  <option value="queja">Queja / Reportar error</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Tu mensaje ({businessName} · <span className="font-mono-num">{deviceCode}</span>)
                </label>
                <textarea
                  rows={3}
                  maxLength={950}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder="Cuéntanos tu duda, referencia de pago, banco o adjunta la captura abajo…"
                  className="w-full p-3 rounded-xl border theme-input text-sm"
                />
              </div>

              <AttachmentInput
                attachment={attachment}
                onChange={setAttachment}
                onToast={onToast}
                disabled={sending}
                label="Adjuntar comprobante o imagen/PDF (opcional)"
              />

              {mode === 'cloud' ? (
                <button
                  type="submit"
                  disabled={sending}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl theme-btn-primary text-sm font-semibold disabled:opacity-60 transition-colors"
                >
                  <Send className="w-4 h-4" />
                  <span>{sending ? 'Enviando…' : 'Enviar al Desarrollador'}</span>
                </button>
              ) : (
                <div className="space-y-2">
                  {attachment && (
                    <button
                      type="button"
                      onClick={handleShareLocalAttachment}
                      className="w-full min-h-[42px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl theme-btn-primary text-xs font-semibold transition-colors"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>Compartir Comprobante + Mensaje</span>
                    </button>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <a
                      href={localWhatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>Enviar por WhatsApp</span>
                    </a>
                    <a
                      href={localMailtoHref}
                      className="min-h-[42px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors"
                    >
                      <Send className="w-4 h-4" />
                      <span>Enviar por Correo</span>
                    </a>
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar Ticket con Código</span>
                  </button>
                </div>
              )}
            </form>

            {mode === 'cloud' && (
              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Conversación y Avisos ({myMessages.length})
                </p>
                {myMessages.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    Aún no hay mensajes{senderEmail ? ` para ${senderEmail}` : ''}.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                    {myMessages.map((m) => {
                      const isFromCreator = Boolean(m.fromCreator);
                      const replyDraftVal = clientReplyDraft[m.id] ?? '';
                      const busy = updatingMsgId === m.id;

                      return (
                        <div
                          key={m.id}
                          className={`rounded-xl border p-3 space-y-2 text-xs ${
                            isFromCreator
                              ? 'border-blue-200 bg-blue-50/70'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-card-muted)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[var(--text-primary)]">
                              {isFromCreator
                                ? `Desarrollador · ${CATEGORY_LABELS[m.category]}`
                                : `Tú · ${CATEGORY_LABELS[m.category]}`}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                m.status === 'resolved'
                                  ? 'text-emerald-600'
                                  : m.status === 'read'
                                  ? 'text-[var(--accent-text)]'
                                  : 'text-amber-600'
                              }`}
                            >
                              {m.status === 'resolved' ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3" />
                                  {isFromCreator ? 'Respondido' : 'Resuelto'}
                                </>
                              ) : m.status === 'read' ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  Leído
                                </>
                              ) : (
                                <>
                                  <Clock className="w-3 h-3" />
                                  {isFromCreator ? 'Nuevo' : 'Enviado'}
                                </>
                              )}
                            </span>
                          </div>

                          <p className="text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
                            {m.message}
                          </p>

                          {m.attachmentData && (
                            <MessageAttachmentViewer
                              name={m.attachmentName}
                              mimeType={m.attachmentType}
                              dataUrl={m.attachmentData}
                            />
                          )}

                          <p className="text-[11px] text-[var(--text-muted)]">{m.dateTimeStr}</p>

                          {!isFromCreator && m.reply && (
                            <div className="mt-1.5 rounded-lg bg-emerald-50 border border-emerald-200 p-2 text-emerald-950">
                              <span className="font-bold">Respuesta del desarrollador: </span>
                              <span className="whitespace-pre-wrap">{m.reply}</span>
                            </div>
                          )}

                          {isFromCreator && m.reply && (
                            <div className="mt-1.5 rounded-lg bg-[var(--bg-card)] border border-blue-200 p-2 text-[var(--text-primary)]">
                              <span className="font-bold">Tu respuesta: </span>
                              <span className="whitespace-pre-wrap">{m.reply}</span>
                            </div>
                          )}

                          {isFromCreator && onClientReplyOrRead && (
                            <div className="pt-1 space-y-1.5">
                              {!m.reply && (
                                <div className="flex gap-1.5">
                                  <input
                                    type="text"
                                    value={replyDraftVal}
                                    onChange={(e) =>
                                      setClientReplyDraft((prev) => ({
                                        ...prev,
                                        [m.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="Responder al desarrollador…"
                                    className="flex-1 min-h-[36px] px-2.5 py-1 rounded-lg border theme-input text-xs"
                                  />
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleClientUpdateMessage(m, 'resolved', replyDraftVal)
                                    }
                                    className="min-h-[36px] px-3 py-1 rounded-lg theme-btn-primary text-xs font-semibold disabled:opacity-50 transition-colors shrink-0"
                                  >
                                    Responder
                                  </button>
                                </div>
                              )}
                              {m.status === 'unread' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    handleClientUpdateMessage(m, 'read', m.reply || '')
                                  }
                                  className="text-[11px] font-semibold text-[var(--accent-text)] hover:underline disabled:opacity-50"
                                >
                                  Marcar como leído
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl bg-blue-50 border border-blue-200 p-3.5 space-y-1.5 text-xs text-blue-950 leading-relaxed">
              <p className="font-bold">Comparte tu enlace de referido</p>
              <p>
                Recomienda <strong>Mi Negocio</strong> a otros comercios o conocidos con tu código personal{' '}
                <span className="font-mono-num font-bold">{deviceCode}</span>. Cuando se registren desde tu enlace quedará guardado que llegaron recomendados por ti.
              </p>
            </div>

            <div className="rounded-xl bg-[var(--bg-card-muted)] border border-[var(--border-subtle)] p-3 space-y-2">
              <p className="text-[11px] font-medium text-[var(--text-secondary)]">Tu enlace de recomendación:</p>
              <p className="text-xs font-mono-num font-semibold text-[var(--text-primary)] break-all select-all">
                {referralUrl}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopyReferralLink}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl theme-btn-primary text-xs font-semibold transition-colors"
              >
                {copiedRef ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedRef ? 'Enlace Copiado' : 'Copiar Enlace'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyWhatsappReferral}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Copiar para WhatsApp</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleShareReferral}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Compartir con Otros Comercios</span>
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
};
