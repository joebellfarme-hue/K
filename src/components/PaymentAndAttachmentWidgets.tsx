import React, { useRef, useState } from 'react';
import {
  Building2,
  Check,
  Coins,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Smartphone,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  formatPaymentMethodsSummary,
  hasAnyPaymentMethod,
} from '../services/licenseService';
import { CreatorPaymentSettings, MessageAttachmentPayload } from '../types';
import { isImageAttachment, prepareFileAttachment } from '../utils/attachments';
import { Modal } from './Modal';

interface PaymentMethodsDisplayProps {
  settings: CreatorPaymentSettings;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

export const PaymentMethodsDisplay: React.FC<PaymentMethodsDisplayProps> = ({
  settings,
  onToast,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyField = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onToast('success', `${label} copiado`);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast('info', text);
    }
  };

  if (!hasAnyPaymentMethod(settings)) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 leading-relaxed">
        El desarrollador aún no ha cargado sus cuentas en la app. Envíale un mensaje o toca WhatsApp para solicitar sus datos de Pago Móvil, Banco o Binance.
      </div>
    );
  }

  return (
    <div className="space-y-2.5 text-xs">
      {settings.pagoMovil.trim() && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-blue-950">
              <Smartphone className="w-3.5 h-3.5 text-blue-600" />
              Pago Móvil
            </span>
            <button
              type="button"
              onClick={() => copyField('pm', settings.pagoMovil.trim(), 'Pago Móvil')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-blue-200 text-blue-700 font-semibold hover:bg-blue-100 transition-colors"
            >
              {copiedKey === 'pm' ? (
                <Check className="w-3 h-3 text-emerald-600" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>{copiedKey === 'pm' ? 'Copiado' : 'Copiar'}</span>
            </button>
          </div>
          <p className="text-slate-800 whitespace-pre-wrap leading-relaxed font-mono-num">
            {settings.pagoMovil.trim()}
          </p>
        </div>
      )}

      {settings.bankTransfer.trim() && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
              <Building2 className="w-3.5 h-3.5 text-slate-700" />
              Banco Directo / Transferencia
            </span>
            <button
              type="button"
              onClick={() => copyField('bank', settings.bankTransfer.trim(), 'Datos bancarios')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100 transition-colors"
            >
              {copiedKey === 'bank' ? (
                <Check className="w-3 h-3 text-emerald-600" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>{copiedKey === 'bank' ? 'Copiado' : 'Copiar'}</span>
            </button>
          </div>
          <p className="text-slate-800 whitespace-pre-wrap leading-relaxed font-mono-num">
            {settings.bankTransfer.trim()}
          </p>
        </div>
      )}

      {settings.binance.trim() && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-amber-950">
              <Coins className="w-3.5 h-3.5 text-amber-600" />
              Binance / USDT
            </span>
            <button
              type="button"
              onClick={() => copyField('binance', settings.binance.trim(), 'Datos de Binance')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100 transition-colors"
            >
              {copiedKey === 'binance' ? (
                <Check className="w-3 h-3 text-emerald-600" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>{copiedKey === 'binance' ? 'Copiado' : 'Copiar'}</span>
            </button>
          </div>
          <p className="text-slate-800 whitespace-pre-wrap leading-relaxed font-mono-num">
            {settings.binance.trim()}
          </p>
        </div>
      )}

      {settings.extraNotes.trim() && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 text-emerald-950 leading-relaxed whitespace-pre-wrap">
          {settings.extraNotes.trim()}
        </div>
      )}

      <button
        type="button"
        onClick={() =>
          copyField('all', formatPaymentMethodsSummary(settings), 'Todos los datos de pago')
        }
        className="w-full min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg border theme-btn-outline text-xs font-semibold transition-colors"
      >
        {copiedKey === 'all' ? (
          <Check className="w-3.5 h-3.5 text-emerald-600" />
        ) : (
          <Copy className="w-3.5 h-3.5" />
        )}
        <span>{copiedKey === 'all' ? 'Copiado' : 'Copiar todos los datos de pago'}</span>
      </button>
    </div>
  );
};

interface AttachmentInputProps {
  attachment: MessageAttachmentPayload | null;
  onChange: (next: MessageAttachmentPayload | null) => void;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
  disabled?: boolean;
  label?: string;
}

export const AttachmentInput: React.FC<AttachmentInputProps> = ({
  attachment,
  onChange,
  onToast,
  disabled = false,
  label = 'Adjuntar comprobante (imagen o documento)',
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessing(true);
    try {
      const prepared = await prepareFileAttachment(file);
      onChange(prepared);
      onToast('success', `Archivo listo: ${prepared.name}`);
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'No se pudo adjuntar el archivo seleccionado.'
      );
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/*,.pdf,.txt,.csv,.doc,.docx"
        disabled={disabled || processing}
        onChange={handleFileChange}
        className="hidden"
      />

      {!attachment ? (
        <button
          type="button"
          disabled={disabled || processing}
          onClick={() => inputRef.current?.click()}
          className="w-full min-h-[40px] px-3 py-2 inline-flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 disabled:opacity-50 transition-colors"
        >
          <Paperclip className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span>{processing ? 'Procesando archivo…' : label}</span>
        </button>
      ) : (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-2.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            {isImageAttachment(attachment.mimeType, attachment.name) ? (
              <img
                src={attachment.dataUrl}
                alt={attachment.name}
                className="w-11 h-11 rounded-lg object-cover border border-blue-200 shrink-0 bg-white"
              />
            ) : (
              <div className="w-11 h-11 rounded-lg bg-white border border-blue-200 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5 text-blue-600" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">{attachment.name}</p>
              <p className="text-[11px] text-blue-700">Listo para enviar</p>
            </div>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(null)}
            aria-label="Quitar archivo adjunto"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-red-600 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};

interface MessageAttachmentViewerProps {
  name?: string;
  mimeType?: string;
  dataUrl?: string;
}

export const MessageAttachmentViewer: React.FC<MessageAttachmentViewerProps> = ({
  name,
  mimeType,
  dataUrl,
}) => {
  const [previewOpen, setPreviewOpen] = useState(false);

  if (!dataUrl) return null;
  const isImg = isImageAttachment(mimeType, name);
  const safeName = name || (isImg ? 'comprobante.jpg' : 'comprobante.pdf');

  return (
    <>
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {isImg ? (
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="relative group shrink-0 rounded-lg overflow-hidden border border-slate-200"
              title="Ampliar comprobante"
            >
              <img
                src={dataUrl}
                alt={safeName}
                className="w-14 h-14 object-cover bg-slate-100"
              />
              <span className="absolute inset-0 bg-slate-900/35 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <ZoomIn className="w-4 h-4 text-white" />
              </span>
            </button>
          ) : (
            <div className="w-11 h-11 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-blue-600" />
            </div>
          )}

          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate flex items-center gap-1">
              {isImg ? (
                <ImageIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              )}
              <span className="truncate">{safeName}</span>
            </p>
            <p className="text-[11px] text-slate-500">
              {isImg ? 'Imagen adjunta (toca para ampliar)' : 'Documento adjunto'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isImg && (
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="min-h-[34px] px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 transition-colors inline-flex items-center gap-1"
            >
              <ZoomIn className="w-3.5 h-3.5" />
              <span>Ver</span>
            </button>
          )}
          <a
            href={dataUrl}
            download={safeName}
            className="min-h-[34px] px-2.5 py-1 rounded-lg border theme-btn-outline text-xs font-semibold transition-colors inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Descargar</span>
          </a>
        </div>
      </div>

      {isImg && (
        <Modal open={previewOpen} onClose={() => setPreviewOpen(false)} title={safeName}>
          <div className="space-y-3">
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-900 flex items-center justify-center">
              <img
                src={dataUrl}
                alt={safeName}
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>
            <a
              href={dataUrl}
              download={safeName}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Descargar Comprobante</span>
            </a>
          </div>
        </Modal>
      )}
    </>
  );
};
