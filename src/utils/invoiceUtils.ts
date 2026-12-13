import {
  ArqueoSummary,
  BusinessFiscalProfile,
  CartLine,
  DrawerExpectation,
  InventoryItem,
  InvoiceLineRecord,
  InvoiceMetadata,
  PaymentEntry,
  PaymentMethodName,
  StaffMember,
  StaffShift,
  Transaction,
  TransactionType,
} from '../types';
import {
  compareEs,
  formatBs,
  formatNum,
  formatUsd,
  getShiftShortLabel,
  normalizeStaffShift,
  normalizeUnitType,
  nowStr,
  parseNum,
  truncate,
  unitDecimalPlaces,
} from './format';

export const PAYMENT_METHODS: Array<{
  id: PaymentMethodName;
  label: string;
  shortLabel: string;
  defaultCurrency: 'USD' | 'VES';
}> = [
  { id: 'Divisas ($)', label: 'Divisas ($ Efectivo)', shortLabel: 'Divisas $', defaultCurrency: 'USD' },
  { id: 'Pago Móvil', label: 'Pago Móvil', shortLabel: 'Pago Móvil', defaultCurrency: 'VES' },
  { id: 'Efectivo (Bs)', label: 'Efectivo (Bs)', shortLabel: 'Efectivo Bs', defaultCurrency: 'VES' },
  { id: 'Biopago', label: 'Biopago', shortLabel: 'Biopago', defaultCurrency: 'VES' },
  { id: 'Punto de Venta', label: 'Punto de Venta (Tarjeta)', shortLabel: 'Punto', defaultCurrency: 'VES' },
  { id: 'Transferencia', label: 'Transferencia Bancaria', shortLabel: 'Transferencia', defaultCurrency: 'VES' },
  { id: 'Zelle / Binance', label: 'Zelle / Binance', shortLabel: 'Zelle/USDT', defaultCurrency: 'USD' },
];

export const DEFAULT_FISCAL_PROFILE: BusinessFiscalProfile = {
  rif: '',
  address: '',
  phone: '',
  emergencyPhone: '',
  email: '',
  ivaPercent: 0,
  controlPrefix: '00-',
  footerNote: '¡Gracias por su compra!',
};

export function parseFiscalProfile(raw?: string): BusinessFiscalProfile {
  if (!raw || !raw.trim()) return { ...DEFAULT_FISCAL_PROFILE };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_FISCAL_PROFILE };
    return {
      rif: truncate(String(parsed.rif || ''), 32),
      address: truncate(String(parsed.address || ''), 240),
      phone: truncate(String(parsed.phone || ''), 40),
      emergencyPhone: truncate(String(parsed.emergencyPhone || ''), 32),
      email: truncate(String(parsed.email || ''), 80),
      ivaPercent: Math.max(0, Math.min(50, Number(parsed.ivaPercent) || 0)),
      controlPrefix: truncate(String(parsed.controlPrefix || '00-'), 16) || '00-',
      footerNote: truncate(String(parsed.footerNote || '¡Gracias por su compra!'), 200),
    };
  } catch {
    return { ...DEFAULT_FISCAL_PROFILE };
  }
}

export function encodeFiscalProfile(profile: BusinessFiscalProfile): string {
  const clean: BusinessFiscalProfile = {
    rif: truncate(profile.rif.trim(), 32),
    address: truncate(profile.address.trim(), 240),
    phone: truncate(profile.phone.trim(), 40),
    ...(profile.emergencyPhone?.trim() ? { emergencyPhone: truncate(profile.emergencyPhone.trim(), 32) } : {}),
    email: truncate(profile.email.trim(), 80),
    ivaPercent: Math.max(0, Math.min(50, +Number(profile.ivaPercent || 0).toFixed(2))),
    controlPrefix: truncate(profile.controlPrefix.trim() || '00-', 16),
    footerNote: truncate(profile.footerNote.trim() || '¡Gracias por su compra!', 200),
  };
  return truncate(JSON.stringify(clean), 890);
}

export function parseInvoiceMetadata(raw?: string): InvoiceMetadata | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as InvoiceMetadata;
  } catch {
    return null;
  }
}

export function encodeInvoiceMetadata(meta: InvoiceMetadata): string {
  const json = JSON.stringify(meta);
  if (json.length <= 7800) return json;
  // Compact lines if extraordinarily large
  const compact: InvoiceMetadata = {
    ...meta,
    lines: (meta.lines || []).slice(0, 60).map((l) => ({
      ...l,
      name: truncate(l.name, 48),
      category: truncate(l.category, 24),
    })),
  };
  return truncate(JSON.stringify(compact), 7800);
}

export function generateInvoiceNo(ts: number): string {
  const tail = String(ts).slice(-8);
  return tail.padStart(8, '0');
}

export function formatPaymentSummary(payments: PaymentEntry[]): string {
  if (!payments.length) return '';
  return truncate(
    payments
      .map((p) => {
        const amt =
          p.currency === 'VES'
            ? `${formatNum(p.enteredAmount, 2)} Bs (${formatUsd(p.amountUsd)})`
            : formatUsd(p.amountUsd);
        const ref = p.reference ? ` #${p.reference}` : '';
        return `${p.method}: ${amt}${ref}`;
      })
      .join(' · '),
    290
  );
}

export function parseLegacyDescriptionLines(
  tx: Transaction,
  inventory: InventoryItem[]
): InvoiceLineRecord[] {
  let rawDesc = (tx.description || '').trim();
  rawDesc = rawDesc.replace(/^👤\s*[^:]+:\s*/, '');

  const findCategory = (name: string): string => {
    const norm = name.replace(/^❓\s*/, '').trim().toLowerCase();
    const match = inventory.find((item) => item.name.trim().toLowerCase() === norm);
    return match?.category || 'Otros / Sin categoría';
  };

  const parts = rawDesc.split(/(?<=\)),\s+/);
  const parsed: InvoiceLineRecord[] = [];

  for (const part of parts) {
    const m = part
      .trim()
      .match(/^(?:❓\s*)?(.+?)\s*\(([\d.,]+)(?:\s*(Unid\.|Kg|Litro))?\s*[x×]\s*\$?([\d.,]+)\)$/i);
    if (m) {
      const cleanName = m[1].trim();
      const qty = parseNum(m[2]) || 1;
      const unit = normalizeUnitType(m[3]);
      const unitPrice = parseNum(m[4]);
      const subtotal = +(qty * unitPrice).toFixed(2);
      parsed.push({
        name: cleanName,
        category: findCategory(cleanName),
        qty,
        unit,
        unitPrice,
        subtotal,
      });
    }
  }

  if (parsed.length > 0) return parsed;

  if (rawDesc.startsWith('Compra mercancía:')) {
    return [
      {
        name: rawDesc,
        category: 'Compras / Reposición',
        qty: 1,
        unit: 'Unid.',
        unitPrice: tx.amountUsd,
        subtotal: tx.amountUsd,
      },
    ];
  }

  if (rawDesc.startsWith('Abono fiado:')) {
    return [
      {
        name: rawDesc,
        category: 'Abono de Fiado',
        qty: 1,
        unit: 'Unid.',
        unitPrice: tx.amountUsd,
        subtotal: tx.amountUsd,
      },
    ];
  }

  return [
    {
      name: rawDesc || (tx.type === 'income' ? 'Venta general' : 'Gasto / Compra'),
      category: tx.type === 'income' ? 'General' : 'Gastos / Egresos',
      qty: 1,
      unit: 'Unid.',
      unitPrice: tx.amountUsd,
      subtotal: tx.amountUsd,
    },
  ];
}

export interface ResolvedInvoiceData {
  id: string;
  invoiceNo: string;
  controlNo: string;
  type: TransactionType;
  dateStr: string;
  timeStr: string;
  businessName: string;
  fiscal: BusinessFiscalProfile;
  staffName: string;
  staffShift?: StaffShift;
  clientName: string;
  clientRif: string;
  clientPhone: string;
  clientAddress: string;
  condition: 'Contado' | 'Crédito';
  rate: number;
  ivaPercent: number;
  subtotalUsd: number;
  ivaUsd: number;
  totalUsd: number;
  totalBs: number;
  lines: InvoiceLineRecord[];
  payments: PaymentEntry[];
  receivedUsd: number;
  changeUsd: number;
  changePayments?: PaymentEntry[];
  isPreviewDraft?: boolean;
  logoData?: string;
  mascotData?: string;
  receiptPhotoData?: string;
  satisfactionRating?: number;
}

export function buildResolvedInvoiceFromTx(params: {
  tx: Transaction;
  businessName: string;
  fiscal: BusinessFiscalProfile;
  inventory: InventoryItem[];
  fallbackRate: number;
  logoData?: string;
  mascotData?: string;
}): ResolvedInvoiceData {
  const { tx, businessName, fiscal, inventory, fallbackRate, logoData, mascotData } = params;
  const meta = parseInvoiceMetadata(tx.invoiceData);
  const effectiveRate = tx.rate > 0 ? tx.rate : fallbackRate;
  const lines =
    meta?.lines && meta.lines.length > 0
      ? meta.lines
      : parseLegacyDescriptionLines(tx, inventory);

  const rawLinesSum = +lines.reduce((s, l) => s + l.subtotal, 0).toFixed(2);
  const ivaPercent = meta?.ivaPercent ?? fiscal.ivaPercent ?? 0;
  const totalUsd = tx.amountUsd;
  const subtotalUsd =
    meta?.subtotalUsd !== undefined
      ? meta.subtotalUsd
      : ivaPercent > 0
      ? +(totalUsd / (1 + ivaPercent / 100)).toFixed(2)
      : rawLinesSum > 0
      ? rawLinesSum
      : totalUsd;
  const ivaUsd =
    meta?.ivaUsd !== undefined
      ? meta.ivaUsd
      : +(Math.max(0, totalUsd - subtotalUsd)).toFixed(2);
  const totalBs = Number.isFinite(tx.amountBs) && tx.amountBs > 0 ? tx.amountBs : +(totalUsd * effectiveRate).toFixed(2);

  const invNo = tx.invoiceNo || meta?.invoiceNo || generateInvoiceNo(tx.ts || Date.now());
  const ctrlNo = meta?.controlNo || `${fiscal.controlPrefix || '00-'}${invNo}`;

  const payments: PaymentEntry[] =
    meta?.payments && meta.payments.length > 0
      ? meta.payments
      : [
          {
            method: 'Divisas ($)',
            currency: 'USD',
            enteredAmount: totalUsd,
            amountUsd: totalUsd,
            reference: tx.paymentSummary ? undefined : 'Registrado',
          },
        ];

  const paidUsd = payments.reduce((s, p) => s + p.amountUsd, 0);
  const receivedUsd = meta?.receivedUsd !== undefined ? meta.receivedUsd : Math.max(totalUsd, +paidUsd.toFixed(2));
  const changeUsd = meta?.changeUsd !== undefined ? meta.changeUsd : +Math.max(0, receivedUsd - totalUsd).toFixed(2);

  return {
    id: tx.id,
    invoiceNo: invNo,
    controlNo: ctrlNo,
    type: tx.type,
    dateStr: tx.dateStr,
    timeStr: tx.timeStr,
    businessName,
    fiscal,
    staffName: tx.staffName,
    ...(tx.staffShift ? { staffShift: normalizeStaffShift(tx.staffShift) } : {}),
    clientName: tx.clientName || 'Consumidor Final',
    clientRif: meta?.clientRif || '',
    clientPhone: meta?.clientPhone || '',
    clientAddress: meta?.clientAddress || '',
    condition: meta?.condition || 'Contado',
    rate: effectiveRate,
    ivaPercent,
    subtotalUsd,
    ivaUsd,
    totalUsd,
    totalBs,
    lines,
    payments,
    receivedUsd,
    changeUsd,
    ...(meta?.changePayments && meta.changePayments.length > 0
      ? { changePayments: meta.changePayments }
      : {}),
    ...(logoData ? { logoData } : {}),
    ...(mascotData ? { mascotData } : {}),
    ...(tx.receiptPhotoData ? { receiptPhotoData: tx.receiptPhotoData } : {}),
    ...(tx.satisfactionRating ? { satisfactionRating: tx.satisfactionRating } : {}),
  };
}

export function buildResolvedInvoiceFromDraft(params: {
  lines: CartLine[];
  type: TransactionType;
  businessName: string;
  fiscal: BusinessFiscalProfile;
  inventory: InventoryItem[];
  rate: number;
  staffName: string;
  staffShift?: StaffShift;
  clientName: string;
  clientRif?: string;
  clientPhone?: string;
  clientAddress?: string;
  condition?: 'Contado' | 'Crédito';
  ivaPercent?: number;
  payments: PaymentEntry[];
  receivedUsd?: number;
  changePayments?: PaymentEntry[];
  logoData?: string;
  mascotData?: string;
  receiptPhotoData?: string;
}): ResolvedInvoiceData {
  const {
    lines,
    type,
    businessName,
    fiscal,
    inventory,
    rate,
    staffName,
    staffShift,
    clientName,
    clientRif = '',
    clientPhone = '',
    clientAddress = '',
    condition = 'Contado',
    ivaPercent = fiscal.ivaPercent || 0,
    payments,
    receivedUsd,
    changePayments = [],
    logoData,
    mascotData,
    receiptPhotoData,
  } = params;
  const ns = nowStr();
  const invNo = generateInvoiceNo(Date.now());
  const mappedLines: InvoiceLineRecord[] = lines.map((l) => {
    const found = inventory.find((x) => x.id === l.productId);
    const cleanName =
      l.productId === 'c' || l.productId === 'unk'
        ? l.customName || l.description
        : found?.name || l.description;
    const cat =
      l.category ||
      found?.category ||
      (l.productId === 'unk' ? 'Fuera de inventario' : 'Otros / Conceptos');
    return {
      name: cleanName,
      category: cat,
      qty: l.quantity,
      unit: l.unit,
      unitPrice: l.unitPrice,
      subtotal: l.subtotal,
    };
  });

  const subtotalUsd = +mappedLines.reduce((s, l) => s + l.subtotal, 0).toFixed(2);
  const ivaUsd = ivaPercent > 0 ? +((subtotalUsd * ivaPercent) / 100).toFixed(2) : 0;
  const totalUsd = +(subtotalUsd + ivaUsd).toFixed(2);
  const totalBs = +(totalUsd * rate).toFixed(2);

  const effectivePayments: PaymentEntry[] =
    payments.length > 0
      ? payments
      : [
          {
            method: 'Divisas ($)',
            currency: 'USD',
            enteredAmount: totalUsd,
            amountUsd: totalUsd,
          },
        ];

  const paidSum = +effectivePayments.reduce((s, p) => s + p.amountUsd, 0).toFixed(2);
  const finalReceived = receivedUsd && receivedUsd > 0 ? +receivedUsd.toFixed(2) : Math.max(totalUsd, paidSum);
  const changeUsd = +Math.max(0, finalReceived - totalUsd).toFixed(2);

  return {
    id: 'preview_draft',
    invoiceNo: invNo,
    controlNo: `${fiscal.controlPrefix || '00-'}${invNo}`,
    type,
    dateStr: ns.dt,
    timeStr: ns.tm,
    businessName,
    fiscal,
    staffName,
    ...(staffShift ? { staffShift: normalizeStaffShift(staffShift) } : {}),
    clientName: clientName.trim() || 'Consumidor Final',
    clientRif: clientRif.trim(),
    clientPhone: clientPhone.trim(),
    clientAddress: clientAddress.trim(),
    condition,
    rate,
    ivaPercent,
    subtotalUsd,
    ivaUsd,
    totalUsd,
    totalBs,
    lines: mappedLines,
    payments: effectivePayments,
    receivedUsd: finalReceived,
    changeUsd,
    ...(changePayments.length > 0 ? { changePayments } : {}),
    isPreviewDraft: true,
    ...(logoData ? { logoData } : {}),
    ...(mascotData ? { mascotData } : {}),
    ...(receiptPhotoData ? { receiptPhotoData } : {}),
  };
}

export function buildWhatsappInvoiceText(inv: ResolvedInvoiceData): string {
  const title = inv.type === 'income' ? 'Factura / Comprobante de Venta' : 'Comprobante de Egreso';
  const linesTxt = inv.lines
    .map(
      (l) =>
        `• ${l.name} (${formatNum(l.qty, unitDecimalPlaces(l.qty, l.unit))} ${l.unit} x ${formatUsd(l.unitPrice)}) = ${formatUsd(l.subtotal)}`
    )
    .join('\n');

  const payTxt = inv.payments
    .map((p) => {
      const amt =
        p.currency === 'VES'
          ? `${formatNum(p.enteredAmount, 2)} Bs (${formatUsd(p.amountUsd)})`
          : formatUsd(p.amountUsd);
      return `  - ${p.method}: ${amt}${p.reference ? ` (Ref: ${p.reference})` : ''}`;
    })
    .join('\n');

  return [
    `*${title} — ${inv.businessName}*`,
    inv.fiscal.rif ? `RIF: ${inv.fiscal.rif}` : '',
    `Factura N°: ${inv.invoiceNo}`,
    `Fecha: ${inv.dateStr} · ${inv.timeStr}`,
    `Cajero: ${inv.staffName}${inv.staffShift ? ` (${getShiftShortLabel(inv.staffShift)})` : ''}`,
    `Cliente: ${inv.clientName}${inv.clientRif ? ` (${inv.clientRif})` : ''}`,
    '--- Detalle ---',
    linesTxt,
    inv.ivaPercent > 0 ? `Subtotal: ${formatUsd(inv.subtotalUsd)}` : '',
    inv.ivaPercent > 0 ? `IVA (${formatNum(inv.ivaPercent, 2)}%): ${formatUsd(inv.ivaUsd)}` : '',
    `*TOTAL: ${formatUsd(inv.totalUsd)}* (${formatNum(inv.totalBs, 2)} Bs)`,
    `Tasa ref.: ${formatNum(inv.rate, 2)} Bs/$`,
    '--- Forma de Pago ---',
    payTxt,
    inv.changeUsd > 0
      ? inv.changePayments && inv.changePayments.length > 0
        ? `Cambio/Vuelto (${formatUsd(inv.changeUsd)}):\n${inv.changePayments
            .map(
              (ch) =>
                `  • ${ch.method}: ${
                  ch.currency === 'VES'
                    ? `${formatNum(ch.enteredAmount, 2)} Bs (${formatUsd(ch.amountUsd)})`
                    : formatUsd(ch.amountUsd)
                }${ch.reference ? ` #${ch.reference}` : ''}`
            )
            .join('\n')}`
        : `Cambio/Vuelto: ${formatUsd(inv.changeUsd)} (${formatBs(inv.changeUsd, inv.rate)})`
      : '',
    inv.fiscal.footerNote || '',
  ]
    .filter(Boolean)
    .join('\n');
}

export interface ClosingCategoryGroup {
  category: string;
  totalQty: number;
  totalUsd: number;
  totalBs: number;
  items: Array<{
    name: string;
    unit: string;
    qty: number;
    totalUsd: number;
    totalBs: number;
  }>;
}

export interface ClosingPaymentBreakdown {
  method: string;
  count: number;
  incomeUsd: number;
  incomeBs: number;
  expenseUsd: number;
  expenseBs: number;
  netUsd: number;
  netBs: number;
}

export interface ClosingStaffBreakdown {
  staffName: string;
  staffShift?: StaffShift;
  salesCount: number;
  salesUsd: number;
  salesBs: number;
  expenseCount: number;
  expenseUsd: number;
}

export interface DailyClosingReport {
  businessName: string;
  fiscal: BusinessFiscalProfile;
  periodLabel: string;
  generatedDateStr: string;
  generatedTimeStr: string;
  generatedBy: string;
  rate: number;
  incomeUsd: number;
  incomeBs: number;
  expenseUsd: number;
  expenseBs: number;
  balanceUsd: number;
  balanceBs: number;
  profitUsd: number;
  profitBs: number;
  saleCount: number;
  expenseCount: number;
  paymentBreakdown: ClosingPaymentBreakdown[];
  outgoingCategories: ClosingCategoryGroup[];
  incomingPurchases: Array<{
    dateStr: string;
    timeStr: string;
    description: string;
    staffName: string;
    amountUsd: number;
    amountBs: number;
    kind: 'compra' | 'abono' | 'gasto' | 'retiro';
  }>;
  staffBreakdown: ClosingStaffBreakdown[];
  transactions: Transaction[];
  arqueo?: ArqueoSummary;
}

export function computeDrawerExpectation(params: {
  openingCashUsd?: number;
  openingCashBs?: number;
  transactions: Transaction[];
  fallbackRate: number;
}): DrawerExpectation {
  const openingCashUsd = +Math.max(0, Number(params.openingCashUsd) || 0).toFixed(2);
  const openingCashBs = +Math.max(0, Number(params.openingCashBs) || 0).toFixed(2);
  let cashInUsd = 0;
  let cashInBs = 0;
  let cashOutUsd = 0;
  let cashOutBs = 0;
  let withdrawalsUsd = 0;
  let withdrawalsBs = 0;
  let posInBs = 0;
  let posOutBs = 0;
  let digitalInBs = 0;
  let digitalOutBs = 0;
  let zelleInUsd = 0;
  let zelleOutUsd = 0;

  const withdrawals: DrawerExpectation['withdrawals'] = [];

  for (const tx of params.transactions) {
    const txRate = tx.rate > 0 ? tx.rate : params.fallbackRate > 0 ? params.fallbackRate : 1;
    const meta = parseInvoiceMetadata(tx.invoiceData);
    const isRetiro = tx.type === 'expense' && meta?.expenseKind === 'retiro';
    let txRetiroUsd = 0;
    let txRetiroBs = 0;

    if (meta?.payments && meta.payments.length > 0) {
      const hasExplicitChange =
        tx.type === 'income' && meta.changePayments && meta.changePayments.length > 0;
      const rawPaySum = meta.payments.reduce((s, p) => s + p.amountUsd, 0);
      const scale =
        !hasExplicitChange && tx.type === 'income' && rawPaySum > tx.amountUsd && rawPaySum > 0
          ? tx.amountUsd / rawPaySum
          : 1;

      for (const p of meta.payments) {
        const netUsd = +(p.amountUsd * scale).toFixed(2);
        const netVes =
          p.currency === 'VES'
            ? +(p.enteredAmount * scale).toFixed(2)
            : +(netUsd * txRate).toFixed(2);

        if (p.method === 'Divisas ($)') {
          if (tx.type === 'income') {
            cashInUsd += netUsd;
          } else {
            cashOutUsd += netUsd;
            if (isRetiro) txRetiroUsd += netUsd;
          }
        } else if (p.method === 'Efectivo (Bs)') {
          if (tx.type === 'income') {
            cashInBs += netVes;
          } else {
            cashOutBs += netVes;
            if (isRetiro) txRetiroBs += netVes;
          }
        } else if (p.method === 'Punto de Venta' || p.method === 'Biopago') {
          if (tx.type === 'income') posInBs += netVes;
          else posOutBs += netVes;
        } else if (p.method === 'Pago Móvil' || p.method === 'Transferencia') {
          if (tx.type === 'income') digitalInBs += netVes;
          else digitalOutBs += netVes;
        } else if (p.method === 'Zelle / Binance') {
          if (tx.type === 'income') zelleInUsd += netUsd;
          else zelleOutUsd += netUsd;
        }
      }

      // Deduct explicit split change/vuelto from each respective drawer bucket
      if (hasExplicitChange && meta.changePayments) {
        for (const ch of meta.changePayments) {
          const chUsd = +Math.max(0, ch.amountUsd).toFixed(2);
          const chVes =
            ch.currency === 'VES'
              ? +Math.max(0, ch.enteredAmount).toFixed(2)
              : +(chUsd * txRate).toFixed(2);
          if (ch.method === 'Divisas ($)') {
            cashOutUsd += chUsd;
          } else if (ch.method === 'Efectivo (Bs)') {
            cashOutBs += chVes;
          } else if (ch.method === 'Punto de Venta' || ch.method === 'Biopago') {
            posOutBs += chVes;
          } else if (ch.method === 'Pago Móvil' || ch.method === 'Transferencia') {
            digitalOutBs += chVes;
          } else if (ch.method === 'Zelle / Binance') {
            zelleOutUsd += chUsd;
          }
        }
      }
    } else {
      // Legacy transaction without explicit payment split -> treat USD cash as default
      if (tx.type === 'income') {
        cashInUsd += tx.amountUsd;
      } else {
        cashOutUsd += tx.amountUsd;
        if (isRetiro) txRetiroUsd += tx.amountUsd;
      }
    }

    if (isRetiro) {
      withdrawalsUsd += txRetiroUsd;
      withdrawalsBs += txRetiroBs;
      withdrawals.push({
        id: tx.id,
        dateStr: tx.dateStr,
        timeStr: tx.timeStr,
        staffName: tx.staffName,
        recipient: meta?.withdrawalRecipient || tx.clientName || 'Dueño / Caja',
        reason: meta?.withdrawalReason || tx.description,
        usd: +txRetiroUsd.toFixed(2),
        bs: +txRetiroBs.toFixed(2),
        totalUsdEq: tx.amountUsd,
      });
    }
  }

  return {
    openingCashUsd,
    openingCashBs,
    cashInUsd: +cashInUsd.toFixed(2),
    cashInBs: +cashInBs.toFixed(2),
    cashOutUsd: +cashOutUsd.toFixed(2),
    cashOutBs: +cashOutBs.toFixed(2),
    withdrawalsUsd: +withdrawalsUsd.toFixed(2),
    withdrawalsBs: +withdrawalsBs.toFixed(2),
    expectedCashUsd: +(openingCashUsd + cashInUsd - cashOutUsd).toFixed(2),
    expectedCashBs: +(openingCashBs + cashInBs - cashOutBs).toFixed(2),
    expectedPosBs: +(posInBs - posOutBs).toFixed(2),
    expectedDigitalBs: +(digitalInBs - digitalOutBs).toFixed(2),
    expectedZelleUsd: +(zelleInUsd - zelleOutUsd).toFixed(2),
    periodTxCount: params.transactions.length,
    withdrawals,
  };
}

export function buildDailyClosingReport(params: {
  transactions: Transaction[];
  inventory: InventoryItem[];
  staff?: StaffMember[];
  rate: number;
  periodLabel: string;
  businessName: string;
  fiscal: BusinessFiscalProfile;
  staffName: string;
  arqueo?: ArqueoSummary;
}): DailyClosingReport {
  const { transactions, inventory, staff = [], rate, periodLabel, businessName, fiscal, staffName, arqueo } = params;
  const ns = nowStr();

  const staffShiftByName = new Map<string, StaffShift>();
  for (const member of staff) {
    staffShiftByName.set(member.name.trim().toLowerCase(), normalizeStaffShift(member.shift));
  }

  let incomeUsd = 0;
  let incomeBs = 0;
  let expenseUsd = 0;
  let expenseBs = 0;
  let profitUsd = 0;
  let saleCount = 0;
  let expenseCount = 0;

  const payMap = new Map<string, ClosingPaymentBreakdown>();
  const catMap = new Map<
    string,
    Map<string, { name: string; unit: string; qty: number; totalUsd: number; totalBs: number }>
  >();
  const staffMap = new Map<string, ClosingStaffBreakdown>();
  const incomingPurchases: DailyClosingReport['incomingPurchases'] = [];

  const ensurePay = (method: string): ClosingPaymentBreakdown => {
    let row = payMap.get(method);
    if (!row) {
      row = {
        method,
        count: 0,
        incomeUsd: 0,
        incomeBs: 0,
        expenseUsd: 0,
        expenseBs: 0,
        netUsd: 0,
        netBs: 0,
      };
      payMap.set(method, row);
    }
    return row;
  };

  const ensureStaff = (name: string, txShift?: StaffShift): ClosingStaffBreakdown => {
    const clean = name.trim() || 'Usuario';
    const resolvedShift = txShift
      ? normalizeStaffShift(txShift)
      : staffShiftByName.get(clean.toLowerCase());
    let row = staffMap.get(clean);
    if (!row) {
      row = {
        staffName: clean,
        ...(resolvedShift ? { staffShift: resolvedShift } : {}),
        salesCount: 0,
        salesUsd: 0,
        salesBs: 0,
        expenseCount: 0,
        expenseUsd: 0,
      };
      staffMap.set(clean, row);
    } else if (!row.staffShift && resolvedShift) {
      row.staffShift = resolvedShift;
    }
    return row;
  };

  for (const tx of transactions) {
    const txRate = tx.rate > 0 ? tx.rate : rate;
    const txBs = Number.isFinite(tx.amountBs) ? tx.amountBs : +(tx.amountUsd * txRate).toFixed(2);
    const meta = parseInvoiceMetadata(tx.invoiceData);
    const st = ensureStaff(tx.staffName, tx.staffShift);

    if (tx.type === 'income') {
      saleCount++;
      incomeUsd += tx.amountUsd;
      incomeBs += txBs;
      profitUsd += tx.profitUsd || 0;
      st.salesCount++;
      st.salesUsd += tx.amountUsd;
      st.salesBs += txBs;
    } else {
      expenseCount++;
      expenseUsd += tx.amountUsd;
      expenseBs += txBs;
      st.expenseCount++;
      st.expenseUsd += tx.amountUsd;
    }

    // Payment method attribution
    if (meta?.payments && meta.payments.length > 0) {
      const hasExplicitChange =
        tx.type === 'income' && meta.changePayments && meta.changePayments.length > 0;
      const rawPaySum = meta.payments.reduce((s, p) => s + p.amountUsd, 0);
      const scale =
        !hasExplicitChange && tx.type === 'income' && rawPaySum > tx.amountUsd && rawPaySum > 0
          ? tx.amountUsd / rawPaySum
          : 1;
      for (const p of meta.payments) {
        const netUsd = +(p.amountUsd * scale).toFixed(2);
        const netBs =
          p.currency === 'VES'
            ? +(p.enteredAmount * scale).toFixed(2)
            : +(netUsd * txRate).toFixed(2);
        const row = ensurePay(p.method);
        row.count++;
        if (tx.type === 'income') {
          row.incomeUsd += netUsd;
          row.incomeBs += netBs;
        } else {
          row.expenseUsd += netUsd;
          row.expenseBs += netBs;
        }
        row.netUsd = +(row.incomeUsd - row.expenseUsd).toFixed(2);
        row.netBs = +(row.incomeBs - row.expenseBs).toFixed(2);
      }

      if (hasExplicitChange && meta.changePayments) {
        for (const ch of meta.changePayments) {
          const chUsd = +Math.max(0, ch.amountUsd).toFixed(2);
          const chBs =
            ch.currency === 'VES'
              ? +Math.max(0, ch.enteredAmount).toFixed(2)
              : +(chUsd * txRate).toFixed(2);
          const row = ensurePay(ch.method);
          row.expenseUsd += chUsd;
          row.expenseBs += chBs;
          row.netUsd = +(row.incomeUsd - row.expenseUsd).toFixed(2);
          row.netBs = +(row.incomeBs - row.expenseBs).toFixed(2);
        }
      }
    } else {
      const label = tx.paymentSummary?.trim() ? tx.paymentSummary.split(':')[0].trim() : 'Sin especificar / Efectivo';
      const row = ensurePay(label);
      row.count++;
      if (tx.type === 'income') {
        row.incomeUsd += tx.amountUsd;
        row.incomeBs += txBs;
      } else {
        row.expenseUsd += tx.amountUsd;
        row.expenseBs += txBs;
      }
      row.netUsd = +(row.incomeUsd - row.expenseUsd).toFixed(2);
      row.netBs = +(row.incomeBs - row.expenseBs).toFixed(2);
    }

    // Outgoing vs Incoming categorization
    if (tx.type === 'income') {
      if (tx.description.startsWith('Abono fiado:')) {
        incomingPurchases.push({
          dateStr: tx.dateStr,
          timeStr: tx.timeStr,
          description: tx.description,
          staffName: tx.staffName,
          amountUsd: tx.amountUsd,
          amountBs: txBs,
          kind: 'abono',
        });
      } else {
        const lines =
          meta?.lines && meta.lines.length > 0
            ? meta.lines
            : parseLegacyDescriptionLines(tx, inventory);
        for (const l of lines) {
          const cat = l.category || 'Otros / Sin categoría';
          let itemMap = catMap.get(cat);
          if (!itemMap) {
            itemMap = new Map();
            catMap.set(cat, itemMap);
          }
          const itemKey = `${l.name.toLowerCase()}||${l.unit}`;
          const existing = itemMap.get(itemKey);
          const lineBs = +(l.subtotal * txRate).toFixed(2);
          if (existing) {
            existing.qty = +(existing.qty + l.qty).toFixed(3);
            existing.totalUsd = +(existing.totalUsd + l.subtotal).toFixed(2);
            existing.totalBs = +(existing.totalBs + lineBs).toFixed(2);
          } else {
            itemMap.set(itemKey, {
              name: l.name,
              unit: l.unit,
              qty: l.qty,
              totalUsd: l.subtotal,
              totalBs: lineBs,
            });
          }
        }
      }
    } else {
      const isRetiro = meta?.expenseKind === 'retiro';
      const isCompra = tx.description.startsWith('Compra mercancía:');
      incomingPurchases.push({
        dateStr: tx.dateStr,
        timeStr: tx.timeStr,
        description: tx.description,
        staffName: tx.staffName,
        amountUsd: tx.amountUsd,
        amountBs: txBs,
        kind: isRetiro ? 'retiro' : isCompra ? 'compra' : 'gasto',
      });
    }
  }

  const outgoingCategories: ClosingCategoryGroup[] = Array.from(catMap.entries())
    .sort(([a], [b]) => compareEs(a, b))
    .map(([category, itemMap]) => {
      const items = Array.from(itemMap.values()).sort((a, b) => compareEs(a.name, b.name));
      return {
        category,
        totalQty: +items.reduce((s, i) => s + i.qty, 0).toFixed(3),
        totalUsd: +items.reduce((s, i) => s + i.totalUsd, 0).toFixed(2),
        totalBs: +items.reduce((s, i) => s + i.totalBs, 0).toFixed(2),
        items,
      };
    });

  const paymentBreakdown = Array.from(payMap.values()).sort((a, b) => b.incomeUsd - a.incomeUsd);
  const staffBreakdown = Array.from(staffMap.values()).sort((a, b) => b.salesUsd - a.salesUsd);

  return {
    businessName,
    fiscal,
    periodLabel,
    generatedDateStr: ns.dt,
    generatedTimeStr: ns.tm,
    generatedBy: staffName,
    rate,
    incomeUsd: +incomeUsd.toFixed(2),
    incomeBs: +incomeBs.toFixed(2),
    expenseUsd: +expenseUsd.toFixed(2),
    expenseBs: +expenseBs.toFixed(2),
    balanceUsd: +(incomeUsd - expenseUsd).toFixed(2),
    balanceBs: +(incomeBs - expenseBs).toFixed(2),
    profitUsd: +profitUsd.toFixed(2),
    profitBs: +(profitUsd * rate).toFixed(2),
    saleCount,
    expenseCount,
    paymentBreakdown,
    outgoingCategories,
    incomingPurchases,
    staffBreakdown,
    transactions,
    ...(arqueo ? { arqueo } : {}),
  };
}

export function buildWhatsappClosingText(report: DailyClosingReport): string {
  const payLines = report.paymentBreakdown
    .map(
      (p) =>
        `• ${p.method}: +${formatUsd(p.incomeUsd)} (${formatNum(p.incomeBs, 2)} Bs)${
          p.expenseUsd > 0 ? ` | Egr: -${formatUsd(p.expenseUsd)}` : ''
        }`
    )
    .join('\n');

  const catLines = report.outgoingCategories
    .map((c) => `• ${c.category}: ${formatUsd(c.totalUsd)} (${formatNum(c.totalBs, 2)} Bs)`)
    .join('\n');

  const staffLines = report.staffBreakdown
    .map(
      (st) =>
        `• ${st.staffName}${st.staffShift ? ` (${getShiftShortLabel(st.staffShift)})` : ''}: ${st.salesCount} ventas · ${formatUsd(st.salesUsd)} (${formatNum(st.salesBs, 2)} Bs)`
    )
    .join('\n');

  const arq = report.arqueo;
  const arqueoBlock = arq
    ? [
        '--- Arqueo de Gaveta ---',
        `Fondo inicial: ${formatUsd(arq.openingCashUsd)} · ${formatNum(arq.openingCashBs, 2)} Bs`,
        arq.withdrawalsUsd > 0 || arq.withdrawalsBs > 0
          ? `Retiros/Salidas en turno: -${formatUsd(arq.withdrawalsUsd)} · -${formatNum(arq.withdrawalsBs, 2)} Bs`
          : '',
        `Efectivo USD: Esperado ${formatUsd(arq.expectedCashUsd)} | Entregado ${formatUsd(arq.declaredCashUsd)} (${arq.diffUsd >= 0 ? '+' : '-'}${formatUsd(Math.abs(arq.diffUsd))})`,
        `Efectivo Bs: Esperado ${formatNum(arq.expectedCashBs, 2)} Bs | Entregado ${formatNum(arq.declaredCashBs, 2)} Bs (${arq.diffBs >= 0 ? '+' : '-'}${formatNum(Math.abs(arq.diffBs), 2)} Bs)`,
        `Lotes Punto/Biopago: ${arq.declaredPosCount} lotes · Esperado ${formatNum(arq.expectedPosBs, 2)} Bs | Entregado ${formatNum(arq.declaredPosBs, 2)} Bs`,
        arq.notes ? `Nota arqueo: ${arq.notes}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  return [
    `*CIERRE / CUADRE DE CAJA — ${report.businessName}*`,
    `Período: ${report.periodLabel}`,
    `Generado: ${report.generatedDateStr} · ${report.generatedTimeStr} (Por: ${report.generatedBy})`,
    `Tasa ref.: ${formatNum(report.rate, 2)} Bs/$`,
    '--- Resumen General ---',
    `Ingresos (${report.saleCount} ops): *${formatUsd(report.incomeUsd)}* (${formatNum(report.incomeBs, 2)} Bs)`,
    `Gastos/Retiros (${report.expenseCount} ops): *${formatUsd(report.expenseUsd)}* (${formatNum(report.expenseBs, 2)} Bs)`,
    `Balance Caja: *${formatUsd(report.balanceUsd)}* (${formatNum(report.balanceBs, 2)} Bs)`,
    `Ganancia Neta Est.: *${formatUsd(report.profitUsd)}* (${formatNum(report.profitBs, 2)} Bs)`,
    payLines ? '--- Por Medios de Pago ---' : '',
    payLines,
    catLines ? '--- Rubros que Salieron (Ventas) ---' : '',
    catLines,
    staffLines ? '--- Por Personal / Turno ---' : '',
    staffLines,
    arqueoBlock,
  ]
    .filter(Boolean)
    .join('\n');
}

export interface DuplicateReferenceMatch {
  txId: string;
  dateStr: string;
  timeStr: string;
  amountUsd: number;
  clientName: string;
  method: string;
  reference: string;
}

export function findDuplicateReference(
  transactions: Transaction[],
  reference: string,
  excludeTxId?: string
): DuplicateReferenceMatch | null {
  const clean = reference.trim().toLowerCase();
  if (!clean || clean.length < 3) return null;

  for (const tx of transactions) {
    if (excludeTxId && tx.id === excludeTxId) continue;
    const meta = parseInvoiceMetadata(tx.invoiceData);
    if (meta?.payments) {
      for (const p of meta.payments) {
        if (p.reference && p.reference.trim().toLowerCase() === clean) {
          return {
            txId: tx.id,
            dateStr: tx.dateStr,
            timeStr: tx.timeStr,
            amountUsd: tx.amountUsd,
            clientName: tx.clientName || 'Consumidor Final',
            method: p.method,
            reference: p.reference.trim(),
          };
        }
      }
    }
    if (tx.paymentSummary && tx.paymentSummary.toLowerCase().includes(`#${clean}`)) {
      return {
        txId: tx.id,
        dateStr: tx.dateStr,
        timeStr: tx.timeStr,
        amountUsd: tx.amountUsd,
        clientName: tx.clientName || 'Consumidor Final',
        method: tx.paymentSummary.split(':')[0] || 'Digital',
        reference: reference.trim(),
      };
    }
  }
  return null;
}

export function formatWhatsappPhoneDigits(phone?: string): string {
  if (!phone) return '';
  let digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  // Normalize Venezuelan 04xx numbers (11 digits starting with 04) -> 584xx
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = `58${digits.slice(1)}`;
  } else if (digits.length === 10 && digits.startsWith('4')) {
    digits = `58${digits}`;
  }
  return digits.length >= 10 ? digits : '';
}

export function buildWhatsappUrl(phone: string | undefined, text: string): string {
  const digits = formatWhatsappPhoneDigits(phone);
  const encoded = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildWhatsappFiadoNoticeText(params: {
  businessName: string;
  clientName: string;
  description: string;
  amountUsd: number;
  rate: number;
  dateStr?: string;
}): string {
  const { businessName, clientName, description, amountUsd, rate, dateStr } = params;
  return [
    `Hola *${clientName}*, te saludamos de *${businessName}*.`,
    `Te compartimos el resumen de tu cuenta pendiente${dateStr ? ` (desde ${dateStr})` : ''}:`,
    `• Detalle: ${description}`,
    `• Saldo pendiente: *${formatUsd(amountUsd)}* (${formatBs(amountUsd, rate)})`,
    `• Tasa de referencia actual: ${formatNum(rate, 2)} Bs/$`,
    `¡Gracias por tu confianza!`,
  ].join('\n');
}

export function buildRestockOrderWhatsappText(params: {
  businessName: string;
  lowStockItems: InventoryItem[];
  expiringItems?: InventoryItem[];
  suggestedQtyById?: Record<string, string>;
}): string {
  const { businessName, lowStockItems, expiringItems = [], suggestedQtyById } = params;
  const ns = nowStr();
  const lines = [
    `*LISTA DE PEDIDO / REPOSICIÓN — ${businessName}*`,
    `Fecha: ${ns.dt} · ${ns.tm}`,
    '',
  ];
  if (lowStockItems.length > 0) {
    lines.push('*Productos por reponer (Stock bajo o agotado):*');
    for (const item of lowStockItems) {
      const dec = unitDecimalPlaces(item.quantity, item.unit);
      const u = normalizeUnitType(item.unit);
      const packHint =
        item.unitsPerPack && item.unitsPerPack > 1
          ? ` [Por ${item.packName || 'bulto'} de ${item.unitsPerPack}]`
          : '';
      const suggested = suggestedQtyById?.[item.id]?.trim();
      const orderHint = suggested ? ` -> Pedir: *${suggested}*` : '';
      lines.push(
        `• ${item.name} (${item.category}) — Quedan: ${formatNum(item.quantity, dec)} ${u}${packHint}${orderHint}`
      );
    }
  }
  if (expiringItems.length > 0) {
    lines.push('');
    lines.push('*Atención — Próximos a vencer / vencidos:*');
    for (const item of expiringItems) {
      lines.push(`• ${item.name} — Vence: ${item.expirationDate} (Stock: ${item.quantity} ${item.unit})`);
    }
  }
  return lines.join('\n');
}

