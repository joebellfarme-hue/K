import React, { useEffect, useState } from 'react';
import {
  Bluetooth,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  MessageCircle,
  Printer,
  ReceiptText,
  Share2,
  Star,
  X,
} from 'lucide-react';
import {
  buildEscPosInvoiceBytes,
  connectThermalBluetoothPrinter,
  isAndroidDevice,
  setThermalPrinterWidth,
  subscribeThermalPrinterStatus,
  ThermalPrinterStatus,
  triggerRawBtPrint,
  writeEscPosBytesToBluetooth,
} from '../services/thermalPrinterService';
import { ThermalPaperWidth } from '../types';
import {
  formatBs,
  formatNum,
  formatUsd,
  getShiftShortLabel,
  unitDecimalPlaces,
} from '../utils/format';
import {
  buildWhatsappInvoiceText,
  buildWhatsappUrl,
  ResolvedInvoiceData,
} from '../utils/invoiceUtils';
import { BrandLogoBadge, MascotAvatarBadge } from './blocks/Block1BrandingEngine';
import {
  generateFiscalInvoicePdf,
  generatePosTicketPdf,
  InvoiceCurrencyView,
  shareOrDownloadPdf,
  triggerBlobDownload,
} from '../utils/pdfExport';

interface InvoicePreviewModalProps {
  invoice: ResolvedInvoiceData;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
  onConfirmDraft?: () => Promise<void>;
  onRateTransaction?: (txId: string, rating: number) => Promise<void>;
}

export const InvoicePreviewModal: React.FC<InvoicePreviewModalProps> = ({
  invoice,
  onClose,
  onToast,
  onConfirmDraft,
  onRateTransaction,
}) => {
  const [template, setTemplate] = useState<'pos' | 'fiscal'>('pos');
  const [currencyView, setCurrencyView] = useState<InvoiceCurrencyView>('BOTH');
  const [exporting, setExporting] = useState(false);
  const [printingThermal, setPrintingThermal] = useState(false);
  const [printerStatus, setPrinterStatus] = useState<ThermalPrinterStatus | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [zoomedReceipt, setZoomedReceipt] = useState(false);
  const [rating, setRating] = useState<number>(invoice.satisfactionRating || 0);
  const [savingRating, setSavingRating] = useState(false);

  useEffect(() => {
    setRating(invoice.satisfactionRating || 0);
  }, [invoice.id, invoice.satisfactionRating]);

  const handleSelectRating = async (stars: number) => {
    if (!onRateTransaction || invoice.isPreviewDraft || !invoice.id || savingRating) return;
    setSavingRating(true);
    try {
      await onRateTransaction(invoice.id, stars);
      setRating(stars);
      onToast('success', `Calificación guardada: ${stars}/5 ⭐`);
    } catch {
      onToast('error', 'No se pudo guardar la calificación.');
    } finally {
      setSavingRating(false);
    }
  };

  useEffect(() => {
    return subscribeThermalPrinterStatus(setPrinterStatus);
  }, []);

  const dateParts = invoice.dateStr.split('/');
  const dayStr = dateParts[0] || '--';
  const monthStr = dateParts[1] || '--';
  const yearStr = dateParts[2] || '----';

  const fmtCell = (usd: number) => {
    const bs = +(usd * invoice.rate).toFixed(2);
    if (currencyView === 'USD') return formatUsd(usd);
    if (currencyView === 'BS') return `${formatNum(bs, 2)} Bs`;
    return `${formatUsd(usd)}`;
  };

  const fmtSummary = (usd: number) => {
    const bs = +(usd * invoice.rate).toFixed(2);
    if (currencyView === 'USD') return formatUsd(usd);
    if (currencyView === 'BS') return `${formatNum(bs, 2)} Bs`;
    return `${formatUsd(usd)} (${formatNum(bs, 2)} Bs)`;
  };

  const buildPdf = () =>
    template === 'pos'
      ? generatePosTicketPdf(invoice, currencyView)
      : generateFiscalInvoicePdf(invoice, currencyView);

  const handleDownloadPdf = async () => {
    setExporting(true);
    try {
      const { blob, filename } = buildPdf();
      triggerBlobDownload(blob, filename);
      onToast('success', `PDF descargado: ${filename}`);
    } catch (err) {
      console.error(err);
      onToast('error', 'No se pudo generar el PDF');
    } finally {
      setExporting(false);
    }
  };

  const handleSharePdf = async () => {
    setExporting(true);
    try {
      const { blob, filename } = buildPdf();
      const result = await shareOrDownloadPdf(
        blob,
        filename,
        `Factura ${invoice.invoiceNo} - ${invoice.businessName}`
      );
      if (result === 'shared') {
        onToast('success', 'PDF enviado para compartir');
      } else if (result === 'downloaded') {
        onToast('success', `PDF descargado (${filename}) para adjuntar por WhatsApp`);
      }
    } catch (err) {
      console.error(err);
      onToast('error', 'No se pudo compartir el PDF');
    } finally {
      setExporting(false);
    }
  };

  const handleCopyWhatsapp = async () => {
    const text = buildWhatsappInvoiceText(invoice);
    try {
      await navigator.clipboard.writeText(text);
      onToast('success', 'Comprobante copiado para WhatsApp');
    } catch {
      onToast('info', `Total: ${formatUsd(invoice.totalUsd)} (${formatNum(invoice.totalBs, 2)} Bs)`);
    }
  };

  const handleConfirm = async () => {
    if (!onConfirmDraft) return;
    setConfirming(true);
    try {
      await onConfirmDraft();
    } finally {
      setConfirming(false);
    }
  };

  const paperWidth: ThermalPaperWidth = printerStatus?.paperWidth || 58;

  const handlePrintThermal = async () => {
    setPrintingThermal(true);
    try {
      const bytes = buildEscPosInvoiceBytes(invoice, paperWidth, currencyView);
      let connected = Boolean(printerStatus?.connected);
      if (!connected) {
        const conn = await connectThermalBluetoothPrinter();
        if (!conn.ok) {
          if (conn.reason === 'cancelled') {
            return;
          }
          if (isAndroidDevice() && triggerRawBtPrint(bytes)) {
            onToast(
              'info',
              `${conn.message} Abriendo RawBT para imprimir en ${paperWidth}mm.`
            );
            return;
          }
          onToast('warning', conn.message);
          return;
        }
        connected = true;
      }

      if (connected) {
        const res = await writeEscPosBytesToBluetooth(bytes);
        if (res.ok) {
          onToast('success', `Ticket ${paperWidth}mm enviado a impresora Bluetooth`);
        } else if (isAndroidDevice() && triggerRawBtPrint(bytes)) {
          onToast('info', 'Reenviando ticket por RawBT Android.');
        } else {
          onToast('error', res.message);
        }
      }
    } finally {
      setPrintingThermal(false);
    }
  };

  const handleRawBtOnly = () => {
    const bytes = buildEscPosInvoiceBytes(invoice, paperWidth, currencyView);
    if (triggerRawBtPrint(bytes)) {
      onToast('info', `Enviando ticket ${paperWidth}mm a RawBT`);
    } else {
      onToast('error', 'No se pudo abrir RawBT en este dispositivo');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-3xl max-h-[94vh] theme-modal rounded-2xl shadow-2xl border flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 bg-[var(--bg-card-muted)]">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)] truncate">
              {invoice.isPreviewDraft
                ? 'Vista Previa de Factura (Borrador)'
                : `Vista Previa · Factura N° ${invoice.invoiceNo}`}
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Elige formato Ticket Punto de Venta o Factura Fiscal Tamaño Carta
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar vista previa"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Template & Currency Switcher */}
        <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 border theme-pill-group rounded-xl">
            <button
              type="button"
              onClick={() => setTemplate('pos')}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                template === 'pos' ? 'theme-pill-active' : 'theme-pill'
              }`}
            >
              <ReceiptText className="w-3.5 h-3.5" />
              <span>Ticket Punto de Venta</span>
            </button>
            <button
              type="button"
              onClick={() => setTemplate('fiscal')}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                template === 'fiscal' ? 'theme-pill-active' : 'theme-pill'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Factura Fiscal (Carta)</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 border theme-pill-group rounded-xl text-[11px] font-semibold">
              {([58, 80] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setThermalPrinterWidth(w)}
                  className={`px-2 py-1 rounded-lg transition-colors whitespace-nowrap ${
                    paperWidth === w ? 'theme-pill-active' : 'theme-pill'
                  }`}
                >
                  {w}mm
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 border theme-pill-group rounded-xl text-[11px] font-semibold">
              {(
                [
                  { id: 'BOTH', label: '$ y Bs' },
                  { id: 'BS', label: 'Solo Bs' },
                  { id: 'USD', label: 'Solo $' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCurrencyView(opt.id)}
                  className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap ${
                    currencyView === opt.id ? 'theme-pill-active' : 'theme-pill'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Scrollable Paper Preview */}
        <div className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] p-3 sm:p-5">
          {template === 'pos' ? (
            /* Thermal 80mm POS Ticket Preview */
            <div className="invoice-paper-preview mx-auto max-w-[360px] bg-white border border-slate-300 shadow-md rounded-lg p-4 font-mono text-[11px] leading-snug text-slate-900 space-y-2.5">
              <div className="text-center space-y-1">
                {invoice.logoData && (
                  <div className="flex justify-center pb-0.5">
                    <img
                      src={invoice.logoData}
                      alt={invoice.businessName}
                      className="w-12 h-12 object-contain rounded-lg"
                    />
                  </div>
                )}
                <p className="text-sm font-bold tracking-wide uppercase">{invoice.businessName}</p>
                {invoice.fiscal.rif && <p>RIF: {invoice.fiscal.rif}</p>}
                {invoice.fiscal.address && <p className="text-[10px]">{invoice.fiscal.address}</p>}
                {invoice.fiscal.phone && <p className="text-[10px]">Tlf: {invoice.fiscal.phone}</p>}
              </div>

              <div className="text-center border-y border-dashed border-slate-300 py-1.5 space-y-0.5">
                <p className="font-bold">
                  {invoice.type === 'income'
                    ? `FAC #: ${invoice.invoiceNo}`
                    : `COMPROBANTE #: ${invoice.invoiceNo}`}
                </p>
                <p className="text-[10px]">
                  Control: {invoice.controlNo} · {invoice.condition}
                </p>
              </div>

              <div className="space-y-0.5 text-[10.5px]">
                <p>
                  Cajero: {invoice.staffName}
                  {invoice.staffShift ? ` · ${getShiftShortLabel(invoice.staffShift)}` : ''}
                </p>
                <p>
                  Fecha: {invoice.dateStr} &nbsp; Hora: {invoice.timeStr}
                </p>
                <p className="font-bold">Cliente: {invoice.clientName}</p>
                {invoice.clientRif && <p>Cédula/RIF: {invoice.clientRif}</p>}
                {invoice.clientPhone && <p>Teléfono: {invoice.clientPhone}</p>}
                {invoice.clientAddress && <p>Dirección: {invoice.clientAddress}</p>}
              </div>

              <div className="border-t-2 border-double border-slate-400 pt-1.5">
                <div className="grid grid-cols-12 font-bold text-[10px] border-b border-dashed border-slate-300 pb-1">
                  <span className="col-span-5">DESCRIP</span>
                  <span className="col-span-2 text-right">CANT</span>
                  <span className="col-span-2 text-right">P.UN</span>
                  <span className="col-span-3 text-right">TOTAL</span>
                </div>
                <div className="divide-y divide-dotted divide-slate-200">
                  {invoice.lines.map((l, idx) => (
                    <div key={idx} className="py-1">
                      <div className="grid grid-cols-12 gap-1 items-start">
                        <span className="col-span-5 break-words">{l.name}</span>
                        <span className="col-span-2 text-right">
                          {formatNum(l.qty, unitDecimalPlaces(l.qty, l.unit))}
                        </span>
                        <span className="col-span-2 text-right">
                          {currencyView === 'BS'
                            ? formatNum(l.unitPrice * invoice.rate, 2)
                            : formatNum(l.unitPrice, 2)}
                        </span>
                        <span className="col-span-3 text-right font-bold">
                          {fmtCell(l.subtotal)}
                        </span>
                      </div>
                      {currencyView === 'BOTH' && (
                        <p className="text-right text-[9.5px] text-slate-500">
                          {formatBs(l.subtotal, invoice.rate)}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-dashed border-slate-300 pt-1.5 space-y-0.5">
                {invoice.ivaPercent > 0 && (
                  <>
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span>{fmtSummary(invoice.subtotalUsd)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>IVA ({formatNum(invoice.ivaPercent, 2)}%)</span>
                      <span>{fmtSummary(invoice.ivaUsd)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between text-xs font-bold pt-0.5">
                  <span>TOTAL USD</span>
                  <span>{formatUsd(invoice.totalUsd)}</span>
                </div>
                <div className="flex justify-between text-xs font-bold">
                  <span>TOTAL Bs</span>
                  <span>{formatNum(invoice.totalBs, 2)} Bs</span>
                </div>
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>Tasa ref.:</span>
                  <span>{formatNum(invoice.rate, 2)} Bs/$</span>
                </div>
              </div>

              <div className="border-t border-dashed border-slate-300 pt-1.5 space-y-0.5">
                <p className="font-bold">FORMA DE PAGO:</p>
                {invoice.payments.map((p, idx) => (
                  <div key={idx} className="flex justify-between gap-2 text-[10.5px]">
                    <span className="truncate">
                      {p.method}
                      {p.reference ? ` (#${p.reference})` : ''}
                    </span>
                    <span className="shrink-0 font-semibold">
                      {p.currency === 'VES'
                        ? `${formatNum(p.enteredAmount, 2)} Bs (${formatUsd(p.amountUsd)})`
                        : formatUsd(p.amountUsd)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between text-[10px] text-slate-600 pt-0.5">
                  <span>Recibido: {formatUsd(invoice.receivedUsd)}</span>
                  <span>Cambio: {formatUsd(invoice.changeUsd)}</span>
                </div>
                {invoice.changePayments && invoice.changePayments.length > 0 && (
                  <div className="pt-0.5 space-y-0.5 text-[9.5px] text-emerald-700">
                    {invoice.changePayments.map((ch, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span>
                          Vuelto ({ch.method}
                          {ch.reference ? ` #${ch.reference}` : ''})
                        </span>
                        <span className="font-semibold">
                          {ch.currency === 'VES'
                            ? `${formatNum(ch.enteredAmount, 2)} Bs (${formatUsd(ch.amountUsd)})`
                            : formatUsd(ch.amountUsd)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {invoice.receiptPhotoData && (
                  <div className="pt-2 border-t border-dashed border-slate-300 text-center space-y-1">
                    <p className="text-[9.5px] font-bold text-slate-600 uppercase">
                      Comprobante / Captura Adjunta
                    </p>
                    <button
                      type="button"
                      onClick={() => setZoomedReceipt(true)}
                      className="inline-block rounded-lg overflow-hidden border border-slate-300 shadow-xs hover:opacity-90"
                    >
                      <img
                        src={invoice.receiptPhotoData}
                        alt="Comprobante de pago adjunto"
                        className="max-h-28 w-auto mx-auto object-contain"
                      />
                    </button>
                  </div>
                )}
              </div>

              <div className="border-t border-dashed border-slate-300 pt-2 text-center text-[10px] text-slate-600 space-y-1">
                <p>{invoice.fiscal.footerNote || '¡Gracias por su compra!'}</p>
                <div className="flex items-center justify-center gap-1.5">
                  {invoice.mascotData && (
                    <MascotAvatarBadge
                      mascotData={invoice.mascotData}
                      businessName={invoice.businessName}
                      sizeClass="w-6 h-6"
                    />
                  )}
                  <p className="text-[9px] text-slate-400">Comprobante digital · Mi Negocio</p>
                </div>
              </div>
            </div>
          ) : (
            /* Formal Letter-Size Venezuelan Fiscal Invoice Preview */
            <div className="invoice-paper-preview mx-auto max-w-[680px] bg-white border border-slate-300 shadow-md rounded-lg p-4 sm:p-6 text-xs text-slate-900 space-y-4">
              {/* Top Header */}
              <div className="flex flex-col sm:flex-row justify-between gap-3 items-start">
                <div className="flex items-start gap-3">
                  <BrandLogoBadge
                    logoData={invoice.logoData}
                    businessName={invoice.businessName}
                    sizeClass="w-12 h-12"
                    roundedClass="rounded-xl"
                  />
                  <div className="space-y-0.5">
                    <h4 className="text-base font-extrabold tracking-tight uppercase text-slate-900">
                      {invoice.businessName}
                    </h4>
                    <p className="text-[11px] text-slate-600">
                      {invoice.fiscal.address || 'Domicilio fiscal por configurar en Ajustes'}
                    </p>
                    {(invoice.fiscal.phone || invoice.fiscal.email) && (
                      <p className="text-[11px] text-slate-600">
                        {[invoice.fiscal.phone ? `Tlf: ${invoice.fiscal.phone}` : '', invoice.fiscal.email]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                </div>

                <div className="w-full sm:w-56 space-y-1.5 shrink-0">
                  <p className="text-xs font-bold text-slate-800">
                    RIF: {invoice.fiscal.rif || 'Por configurar'}
                  </p>
                  <div className="grid grid-cols-4 border border-slate-700 rounded text-center text-[10px] overflow-hidden">
                    <div className="col-span-1 border-r border-slate-700 p-1">
                      <p className="text-[8px] font-bold text-slate-500">EMISIÓN</p>
                      <p className="font-semibold">Caja</p>
                    </div>
                    <div className="border-r border-slate-700 p-1">
                      <p className="text-[8px] font-bold text-slate-500">DÍA</p>
                      <p className="font-mono font-semibold">{dayStr}</p>
                    </div>
                    <div className="border-r border-slate-700 p-1">
                      <p className="text-[8px] font-bold text-slate-500">MES</p>
                      <p className="font-mono font-semibold">{monthStr}</p>
                    </div>
                    <div className="p-1">
                      <p className="text-[8px] font-bold text-slate-500">AÑO</p>
                      <p className="font-mono font-semibold">{yearStr}</p>
                    </div>
                  </div>
                  <p className="text-sm font-extrabold tracking-wide text-slate-900">
                    {invoice.type === 'income' ? 'FACTURA' : 'COMPROBANTE'} N° {invoice.invoiceNo}
                  </p>
                </div>
              </div>

              {/* Customer Block */}
              <div className="rounded-lg border border-slate-400 p-3 grid grid-cols-1 sm:grid-cols-12 gap-y-1.5 gap-x-3 text-[11px]">
                <div className="sm:col-span-8">
                  <span className="font-bold">Nombre o Razón Social: </span>
                  <span>{invoice.clientName}</span>
                </div>
                <div className="sm:col-span-4">
                  <span className="font-bold">RIF / C.I.: </span>
                  <span>{invoice.clientRif || 'N/A'}</span>
                </div>
                <div className="sm:col-span-8">
                  <span className="font-bold">Domicilio Fiscal: </span>
                  <span>{invoice.clientAddress || 'No especificado'}</span>
                </div>
                <div className="sm:col-span-4">
                  <span className="font-bold">Tlf.: </span>
                  <span>{invoice.clientPhone || 'N/A'}</span>
                </div>
                <div className="sm:col-span-12 text-[10px] text-slate-500 pt-0.5 border-t border-slate-200 flex flex-wrap gap-3">
                  <span>
                    Atendido por: {invoice.staffName}
                    {invoice.staffShift ? ` (${getShiftShortLabel(invoice.staffShift)})` : ''}
                  </span>
                  <span>Hora: {invoice.timeStr}</span>
                  <span className="font-mono">Tasa BCV/Ref: {formatNum(invoice.rate, 2)} Bs/$</span>
                </div>
              </div>

              {/* Items Table */}
              <div className="border border-slate-700 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-700 text-slate-800">
                      <th className="py-2 px-2 border-r border-slate-300 text-center w-20">
                        CANTIDAD
                      </th>
                      <th className="py-2 px-2 border-r border-slate-300">DESCRIPCIÓN</th>
                      <th className="py-2 px-2 border-r border-slate-300 text-right w-28">
                        P. UNITARIO
                      </th>
                      <th className="py-2 px-2 text-right w-28">TOTAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {invoice.lines.map((l, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-2 border-r border-slate-200 text-center font-mono">
                          {formatNum(l.qty, unitDecimalPlaces(l.qty, l.unit))} {l.unit}
                        </td>
                        <td className="py-2 px-2 border-r border-slate-200">{l.name}</td>
                        <td className="py-2 px-2 border-r border-slate-200 text-right font-mono">
                          {currencyView === 'BS' ? (
                            <span>{formatNum(l.unitPrice * invoice.rate, 2)} Bs</span>
                          ) : currencyView === 'USD' ? (
                            <span>{formatUsd(l.unitPrice)}</span>
                          ) : (
                            <div>
                              <p>{formatUsd(l.unitPrice)}</p>
                              <p className="text-[10px] text-slate-500">
                                {formatNum(l.unitPrice * invoice.rate, 2)} Bs
                              </p>
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2 text-right font-mono font-semibold">
                          {currencyView === 'BS' ? (
                            <span>{formatNum(l.subtotal * invoice.rate, 2)} Bs</span>
                          ) : currencyView === 'USD' ? (
                            <span>{formatUsd(l.subtotal)}</span>
                          ) : (
                            <div>
                              <p>{formatUsd(l.subtotal)}</p>
                              <p className="text-[10px] text-slate-500 font-normal">
                                {formatNum(l.subtotal * invoice.rate, 2)} Bs
                              </p>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Control + Totals */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <div className="sm:col-span-6 space-y-3 pt-1">
                  <p className="text-xs font-extrabold">N° DE CONTROL {invoice.controlNo}</p>
                  <div className="pt-4 max-w-[180px] text-center">
                    <div className="border-t border-slate-700 pt-1 text-[10px] font-bold text-slate-600">
                      RECIBIDO POR
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-6 border border-slate-700 rounded-lg overflow-hidden text-[11px] font-mono">
                  <div className="flex justify-between px-3 py-1.5 border-b border-slate-300">
                    <span className="font-sans font-bold">SUB-TOTAL</span>
                    <span>{fmtSummary(invoice.subtotalUsd)}</span>
                  </div>
                  <div className="flex justify-between px-3 py-1.5 border-b border-slate-300">
                    <span className="font-sans font-bold">
                      I.V.A. ({formatNum(invoice.ivaPercent, 0)}%)
                    </span>
                    <span>{fmtSummary(invoice.ivaUsd)}</span>
                  </div>
                  <div className="flex justify-between px-3 py-2 bg-slate-100 font-bold text-slate-900">
                    <span className="font-sans">TOTAL A PAGAR</span>
                    <span>{fmtSummary(invoice.totalUsd)}</span>
                  </div>
                </div>
              </div>

              {/* Payment Conditions & Methods Box */}
              <div className="border border-slate-700 rounded-lg overflow-hidden text-[11px]">
                <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-400 flex flex-wrap items-center justify-between gap-2 font-bold">
                  <span>
                    CONDICIONES DE PAGO: &nbsp; CONTADO [{invoice.condition === 'Contado' ? 'X' : ' '}]
                    &nbsp; CRÉDITO [{invoice.condition === 'Crédito' ? 'X' : ' '}]
                  </span>
                  <span>FECHA: {invoice.dateStr}</span>
                </div>
                <div className="p-3 space-y-1">
                  <p className="font-bold">FORMA DE PAGO:</p>
                  <div className="flex flex-wrap gap-2">
                    {invoice.payments.map((p, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 font-mono text-[11px]"
                      >
                        <strong>{p.method}:</strong>{' '}
                        {p.currency === 'VES'
                          ? `${formatNum(p.enteredAmount, 2)} Bs (${formatUsd(p.amountUsd)})`
                          : formatUsd(p.amountUsd)}
                        {p.reference ? ` · Ref #${p.reference}` : ''}
                      </span>
                    ))}
                  </div>
                  {invoice.changeUsd > 0 && (
                    <div className="text-[11px] font-mono font-semibold text-emerald-700 pt-1 space-y-0.5">
                      <p>
                        Recibido: {formatUsd(invoice.receivedUsd)} · Cambio/Vuelto:{' '}
                        {formatUsd(invoice.changeUsd)} ({formatBs(invoice.changeUsd, invoice.rate)})
                      </p>
                      {invoice.changePayments && invoice.changePayments.length > 0 && (
                        <p className="text-[10px] font-normal">
                          Desglose vuelto:{' '}
                          {invoice.changePayments
                            .map((ch) =>
                              ch.currency === 'VES'
                                ? `${ch.method} ${formatNum(ch.enteredAmount, 2)} Bs`
                                : `${ch.method} ${formatUsd(ch.amountUsd)}`
                            )
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                  )}
                  {invoice.receiptPhotoData && (
                    <div className="pt-2 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setZoomedReceipt(true)}
                        className="rounded-lg overflow-hidden border border-slate-300 shadow-xs hover:opacity-90 shrink-0"
                      >
                        <img
                          src={invoice.receiptPhotoData}
                          alt="Comprobante de pago adjunto"
                          className="h-16 w-16 object-cover"
                        />
                      </button>
                      <div className="text-[10px] text-slate-600">
                        <p className="font-bold text-slate-800">Comprobante / Captura Adjunta</p>
                        <p>Toca la imagen para ampliar el comprobante de pago móvil / transferencia.</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-center gap-2 pt-1">
                {invoice.mascotData && (
                  <MascotAvatarBadge
                    mascotData={invoice.mascotData}
                    businessName={invoice.businessName}
                    sizeClass="w-7 h-7"
                  />
                )}
                <p className="text-center text-[10px] text-slate-500">
                  {invoice.fiscal.footerNote || 'Documento emitido desde Mi Negocio.'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exporting}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl theme-btn-primary text-xs font-semibold disabled:opacity-60 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Descargar PDF</span>
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={handleSharePdf}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors"
            >
              <Share2 className="w-4 h-4" />
              <span>Compartir PDF</span>
            </button>
            <button
              type="button"
              disabled={printingThermal}
              onClick={() => void handlePrintThermal()}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Bluetooth className="w-4 h-4 text-blue-300" />
              <span>
                {printingThermal
                  ? 'Imprimiendo…'
                  : printerStatus?.connected
                  ? `Imprimir BT (${paperWidth}mm)`
                  : `Térmica BT (${paperWidth}mm)`}
              </span>
            </button>
            {isAndroidDevice() && (
              <button
                type="button"
                onClick={handleRawBtOnly}
                title="Imprimir usando la app RawBT en Android"
                className="inline-flex items-center gap-1.5 min-h-[42px] px-2.5 py-2 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Printer className="w-4 h-4 text-[var(--text-secondary)]" />
                <span>RawBT</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyWhatsapp}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Copy className="w-4 h-4" />
              <span>Copiar</span>
            </button>
            <a
              href={buildWhatsappUrl(invoice.clientPhone, buildWhatsappInvoiceText(invoice))}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Enviar WhatsApp</span>
            </a>
          </div>

          {invoice.isPreviewDraft && onConfirmDraft ? (
            <button
              type="button"
              disabled={confirming}
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl theme-btn-primary text-xs font-semibold disabled:opacity-60 transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{confirming ? 'Registrando…' : 'Confirmar y Registrar'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors"
            >
              Cerrar
            </button>
          )}
          {!invoice.isPreviewDraft && invoice.id && onRateTransaction && (
            <div className="w-full flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                ¿Cómo califica el cliente la atención? (1 toque):
              </span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = rating >= star;
                  return (
                    <button
                      key={star}
                      type="button"
                      disabled={savingRating}
                      onClick={() => void handleSelectRating(star)}
                      aria-label={`Calificar con ${star} estrellas`}
                      className={`min-h-[34px] min-w-[34px] rounded-lg border inline-flex items-center justify-center transition-colors ${
                        active
                          ? 'bg-amber-50 border-amber-300 text-amber-500'
                          : 'bg-white border-slate-200 text-slate-300 hover:text-amber-400'
                      }`}
                    >
                      <Star className={`w-4 h-4 ${active ? 'fill-amber-400 text-amber-500' : ''}`} />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {zoomedReceipt && invoice.receiptPhotoData && (
        <div
          onClick={() => setZoomedReceipt(false)}
          className="fixed inset-0 z-[70] bg-slate-950/90 flex items-center justify-center p-4"
        >
          <div className="relative max-w-lg max-h-[88vh] flex flex-col items-center gap-2">
            <img
              src={invoice.receiptPhotoData}
              alt="Comprobante ampliado"
              className="max-h-[80vh] w-auto rounded-xl border border-white/20 shadow-2xl object-contain"
            />
            <button
              type="button"
              onClick={() => setZoomedReceipt(false)}
              className="px-4 py-2 rounded-xl bg-white text-slate-900 text-xs font-bold"
            >
              Cerrar vista
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
