import {
  CourierProfile,
  CustomerRecord,
  FiadoAccount,
  StorefrontOrder,
  StorefrontSettings,
  SupplierPayable,
  Transaction,
} from '../types';
import { formatBs, formatNum, formatUsd } from './format';
import { getDaysUntilIsoDate } from './block4Logic';

export const DEFAULT_STOREFRONT_SETTINGS: StorefrontSettings = {
  active: true,
  whatsappPhone: '',
  welcomeNote: 'Haz tu pedido desde el teléfono y retira sin hacer cola.',
  deliveryEnabled: true,
  deliveryZones: [
    { id: 'z_centro', name: 'Zona Centro / Cercana', feeUsd: 1.5 },
    { id: 'z_media', name: 'Zona Intermedia', feeUsd: 2.5 },
    { id: 'z_lejos', name: 'Zona Retirada', feeUsd: 4.0 },
  ],
  couriers: [],
  nextOrderSeq: 101,
};

export function parseStorefrontSettings(raw?: string): StorefrontSettings {
  if (!raw || !raw.trim()) {
    return {
      ...DEFAULT_STOREFRONT_SETTINGS,
      deliveryZones: DEFAULT_STOREFRONT_SETTINGS.deliveryZones.map((z) => ({ ...z })),
      couriers: [],
    };
  }
  try {
    const p = JSON.parse(raw) as Partial<StorefrontSettings>;
    return {
      active: p.active !== undefined ? Boolean(p.active) : true,
      whatsappPhone: typeof p.whatsappPhone === 'string' ? p.whatsappPhone : '',
      welcomeNote:
        typeof p.welcomeNote === 'string' && p.welcomeNote.trim()
          ? p.welcomeNote
          : DEFAULT_STOREFRONT_SETTINGS.welcomeNote,
      deliveryEnabled: p.deliveryEnabled !== undefined ? Boolean(p.deliveryEnabled) : true,
      deliveryZones:
        Array.isArray(p.deliveryZones) && p.deliveryZones.length > 0
          ? p.deliveryZones.map((z, idx) => ({
              id: String(z.id || `z_${idx}`),
              name: String(z.name || 'Zona').slice(0, 60),
              feeUsd: Math.max(0, Number(z.feeUsd) || 0),
            }))
          : DEFAULT_STOREFRONT_SETTINGS.deliveryZones.map((z) => ({ ...z })),
      couriers: Array.isArray(p.couriers)
        ? p.couriers.map((c, idx) => ({
            id: String(c.id || `c_${idx}`),
            name: String(c.name || 'Motorizado').slice(0, 60),
            phone: String(c.phone || '').slice(0, 32),
            ...(c.vehicle ? { vehicle: String(c.vehicle).slice(0, 40) } : {}),
            active: c.active !== false,
          }))
        : [],
      nextOrderSeq: Math.max(101, Math.round(Number(p.nextOrderSeq) || 101)),
    };
  } catch {
    return {
      ...DEFAULT_STOREFRONT_SETTINGS,
      deliveryZones: DEFAULT_STOREFRONT_SETTINGS.deliveryZones.map((z) => ({ ...z })),
      couriers: [],
    };
  }
}

export function encodeStorefrontSettings(settings: StorefrontSettings): string {
  return JSON.stringify({
    active: Boolean(settings.active),
    whatsappPhone: (settings.whatsappPhone || '').trim().slice(0, 32),
    welcomeNote: (settings.welcomeNote || '').trim().slice(0, 180),
    deliveryEnabled: Boolean(settings.deliveryEnabled),
    deliveryZones: settings.deliveryZones.slice(0, 20),
    couriers: settings.couriers.slice(0, 30),
    nextOrderSeq: Math.max(101, Math.round(settings.nextOrderSeq || 101)),
  });
}

export function buildOrderCode(seq: number): string {
  return `PED-${Math.max(101, Math.round(seq))}`;
}

export function buildOrderQrToken(orderCode: string, orderId: string): string {
  const tail = (orderId || '0000').replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'OK';
  return `MN-PED:${orderCode.toUpperCase()}:${tail}`;
}

export function matchOrderFromQrInput(
  rawInput: string,
  orders: StorefrontOrder[]
): StorefrontOrder | null {
  const clean = (rawInput || '').trim();
  if (!clean) return null;
  const upper = clean.toUpperCase();

  // Exact qrToken match
  const byToken = orders.find((o) => o.qrToken.toUpperCase() === upper);
  if (byToken) return byToken;

  // Format MN-PED:PED-104:XYZ
  if (upper.startsWith('MN-PED:')) {
    const parts = upper.split(':');
    const codePart = (parts[1] || '').trim();
    const byCode = orders.find((o) => o.orderCode.toUpperCase() === codePart);
    if (byCode) return byCode;
  }

  // Order code directly e.g. PED-104 or 104
  const pedMatch = upper.match(/PED-\d+/);
  if (pedMatch) {
    const code = pedMatch[0];
    const byCode = orders.find((o) => o.orderCode.toUpperCase() === code);
    if (byCode) return byCode;
  }

  const normalizedNumeric = upper.replace(/^#/, '');
  if (/^\d{3,6}$/.test(normalizedNumeric)) {
    const targetCode = `PED-${normalizedNumeric}`;
    const byCode = orders.find((o) => o.orderCode.toUpperCase() === targetCode);
    if (byCode) return byCode;
  }

  return null;
}

export type OrderQrValidationResult =
  | { status: 'not_found' }
  | { status: 'already_delivered'; order: StorefrontOrder }
  | { status: 'cancelled'; order: StorefrontOrder }
  | { status: 'valid'; order: StorefrontOrder };

export function validateOrderQrScan(
  rawInput: string,
  orders: StorefrontOrder[]
): OrderQrValidationResult {
  const order = matchOrderFromQrInput(rawInput, orders);
  if (!order) return { status: 'not_found' };
  if (order.qrLocked || order.status === 'entregado') {
    return { status: 'already_delivered', order };
  }
  if (order.status === 'cancelado') {
    return { status: 'cancelled', order };
  }
  return { status: 'valid', order };
}

export type RadarLight = 'red' | 'amber' | 'green';

export interface FinancialRadarEntry {
  id: string;
  direction: 'receivable' | 'payable';
  source: 'fiado' | 'courier_cash' | 'supplier' | 'fixed_expense';
  light: RadarLight;
  title: string;
  subtitle: string;
  phone?: string;
  totalUsd: number;
  paidUsd: number;
  remainingUsd: number;
  dueDate?: string;
  daysLeft: number | null;
  fiado?: FiadoAccount;
  payable?: SupplierPayable;
}

export interface UnifiedFinancialRadar {
  red: FinancialRadarEntry[];
  amber: FinancialRadarEntry[];
  green: FinancialRadarEntry[];
  totalReceivablesUsd: number;
  totalPayablesUsd: number;
  netBalanceUsd: number;
}

function parseDdMmYyyyToMs(dateStr?: string): number | null {
  if (!dateStr) return null;
  const m = dateStr.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]) - 1;
  const year = Number(m[3]);
  const ms = new Date(year, month, day).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function classifyDueDateTrafficLight(
  dueDateIso?: string,
  createdDateStr?: string,
  nowMs = Date.now()
): { light: RadarLight; daysLeft: number | null } {
  const explicitDays = getDaysUntilIsoDate(dueDateIso, nowMs);
  if (explicitDays !== null) {
    if (explicitDays < 0) return { light: 'red', daysLeft: explicitDays };
    if (explicitDays <= 3) return { light: 'amber', daysLeft: explicitDays };
    return { light: 'green', daysLeft: explicitDays };
  }

  // Fallback for legacy records without explicit dueDate
  const createdMs = parseDdMmYyyyToMs(createdDateStr);
  if (createdMs !== null) {
    const ageDays = Math.floor((nowMs - createdMs) / 86400000);
    if (ageDays >= 30) return { light: 'red', daysLeft: 15 - ageDays };
    if (ageDays >= 12) return { light: 'amber', daysLeft: Math.max(0, 15 - ageDays) };
    return { light: 'green', daysLeft: Math.max(1, 15 - ageDays) };
  }

  return { light: 'green', daysLeft: null };
}

export function buildUnifiedFinancialRadar(params: {
  fiados: FiadoAccount[];
  payables: SupplierPayable[];
  orders?: StorefrontOrder[];
  nowMs?: number;
}): UnifiedFinancialRadar {
  const { fiados, payables, orders = [], nowMs = Date.now() } = params;
  const entries: FinancialRadarEntry[] = [];

  for (const f of fiados) {
    if (f.amountUsd <= 0.01) continue;
    const { light, daysLeft } = classifyDueDateTrafficLight(f.dueDate, f.dateStr, nowMs);
    const paidUsd = +(f.paidUsd || 0).toFixed(2);
    const totalUsd = +(f.initialAmountUsd && f.initialAmountUsd >= f.amountUsd
      ? f.initialAmountUsd
      : f.amountUsd + paidUsd
    ).toFixed(2);

    entries.push({
      id: `fia_${f.id}`,
      direction: 'receivable',
      source: 'fiado',
      light,
      title: f.clientName,
      subtitle: f.description,
      phone: f.customerPhone,
      totalUsd,
      paidUsd,
      remainingUsd: +f.amountUsd.toFixed(2),
      dueDate: f.dueDate,
      daysLeft,
      fiado: f,
    });
  }

  // Courier cash not yet reconciled
  const courierMap = new Map<
    string,
    { courierName: string; courierPhone?: string; amountUsd: number; count: number }
  >();
  for (const o of orders) {
    if (
      o.fulfillmentType === 'delivery' &&
      o.courierName &&
      !o.courierReconciled &&
      o.status !== 'cancelado' &&
      (o.status === 'en_camino' || o.status === 'entregado')
    ) {
      const key = (o.courierId || o.courierName).toLowerCase();
      const prev = courierMap.get(key) || {
        courierName: o.courierName,
        courierPhone: o.courierPhone,
        amountUsd: 0,
        count: 0,
      };
      prev.amountUsd = +(prev.amountUsd + o.totalUsd).toFixed(2);
      prev.count += 1;
      courierMap.set(key, prev);
    }
  }
  for (const [k, c] of courierMap.entries()) {
    entries.push({
      id: `cour_${k}`,
      direction: 'receivable',
      source: 'courier_cash',
      light: 'amber',
      title: `Motorizado: ${c.courierName}`,
      subtitle: `${c.count} ${c.count === 1 ? 'entrega por rendir' : 'entregas por rendir'}`,
      phone: c.courierPhone,
      totalUsd: c.amountUsd,
      paidUsd: 0,
      remainingUsd: c.amountUsd,
      daysLeft: 0,
    });
  }

  for (const p of payables) {
    const remaining = +(p.amountUsd - p.paidUsd).toFixed(2);
    if (p.status === 'paid' || remaining <= 0.01) continue;
    const { light, daysLeft } = classifyDueDateTrafficLight(p.dueDate, p.createdDateStr, nowMs);
    entries.push({
      id: `pay_${p.id}`,
      direction: 'payable',
      source: p.kind === 'fixed_expense' ? 'fixed_expense' : 'supplier',
      light,
      title: p.supplierName,
      subtitle: p.description,
      totalUsd: +p.amountUsd.toFixed(2),
      paidUsd: +p.paidUsd.toFixed(2),
      remainingUsd: remaining,
      dueDate: p.dueDate,
      daysLeft,
      payable: p,
    });
  }

  const red = entries.filter((e) => e.light === 'red');
  const amber = entries.filter((e) => e.light === 'amber');
  const green = entries.filter((e) => e.light === 'green');

  const totalReceivablesUsd = +entries
    .filter((e) => e.direction === 'receivable')
    .reduce((s, e) => s + e.remainingUsd, 0)
    .toFixed(2);
  const totalPayablesUsd = +entries
    .filter((e) => e.direction === 'payable')
    .reduce((s, e) => s + e.remainingUsd, 0)
    .toFixed(2);

  return {
    red,
    amber,
    green,
    totalReceivablesUsd,
    totalPayablesUsd,
    netBalanceUsd: +(totalReceivablesUsd - totalPayablesUsd).toFixed(2),
  };
}

export function buildFiadoDueReminderWhatsappText(params: {
  businessName: string;
  fiado: FiadoAccount;
  rate: number;
  daysLeft?: number | null;
}): string {
  const { businessName, fiado, rate, daysLeft } = params;
  const paidUsd = +(fiado.paidUsd || 0).toFixed(2);
  const totalUsd = +(fiado.initialAmountUsd && fiado.initialAmountUsd >= fiado.amountUsd
    ? fiado.initialAmountUsd
    : fiado.amountUsd + paidUsd
  ).toFixed(2);
  const remainingUsd = +fiado.amountUsd.toFixed(2);

  const urgencyLine =
    daysLeft !== null && daysLeft !== undefined
      ? daysLeft < 0
        ? `⚠️ *Cuenta vencida hace ${Math.abs(daysLeft)} día(s)*`
        : daysLeft === 0
        ? '⏰ *Vence hoy*'
        : `⏳ *Vence en ${daysLeft} día(s)*${fiado.dueDate ? ` (${fiado.dueDate})` : ''}`
      : fiado.dueDate
      ? `📅 *Vencimiento:* ${fiado.dueDate}`
      : '📅 *Recordatorio amable de saldo*';

  return [
    `Hola *${fiado.clientName}*, te saludamos de *${businessName}* 👋`,
    urgencyLine,
    '',
    `📦 *Productos:* ${fiado.description}`,
    `💵 *Total cuenta:* ${formatUsd(totalUsd)}`,
    `✅ *Abonado:* ${formatUsd(paidUsd)}`,
    `🧾 *Restante:* *${formatUsd(remainingUsd)}* (${formatBs(remainingUsd, rate)})`,
    '',
    '¡Gracias por tu preferencia! Escríbenos para coordinar tu abono o pago.',
  ].join('\n');
}

export function buildOrderReadyWhatsappText(params: {
  businessName: string;
  order: StorefrontOrder;
  rate: number;
}): string {
  const { businessName, order, rate } = params;
  return [
    `Hola *${order.customerName}*, ¡tu pedido *${order.orderCode}* en *${businessName}* ya está *LISTO PARA RETIRAR*! ✅`,
    '',
    `Total a pagar al retirar: *${formatUsd(order.totalUsd)}* (${formatBs(order.totalUsd, rate)})`,
    `Presenta tu código QR *${order.orderCode}* en caja para agilizar tu entrega.`,
  ].join('\n');
}

export function buildOrderDeliveredWhatsappText(params: {
  businessName: string;
  order: StorefrontOrder;
  rate: number;
}): string {
  const { businessName, order, rate } = params;
  return [
    `✅ *Entrega confirmada — ${businessName}*`,
    `Pedido: *${order.orderCode}*`,
    `Cliente: ${order.customerName}`,
    `Monto: *${formatUsd(order.totalUsd)}* (${formatBs(order.totalUsd, rate)})`,
    '',
    '¡Gracias por tu compra! ¿Qué tal te pareció nuestra atención? Responde con 1 al 5 ⭐',
  ].join('\n');
}

export function buildCourierDispatchWhatsappText(params: {
  businessName: string;
  order: StorefrontOrder;
  rate: number;
}): string {
  const { businessName, order, rate } = params;
  const itemsText = order.items
    .map((it) => `• ${it.qty} ${it.unit} x ${it.name}${it.note ? ` (${it.note})` : ''}`)
    .join('\n');

  const isCoords =
    order.deliveryAddress && /-?\d+\.\d+\s*,\s*-?\d+\.\d+/.test(order.deliveryAddress);
  const mapsLink = isCoords
    ? `\n📍 GPS: https://maps.google.com/?q=${encodeURIComponent(order.deliveryAddress!.trim())}`
    : '';

  return [
    `🛵 *DESPACHO DELIVERY — ${businessName}*`,
    `Pedido: *${order.orderCode}*`,
    `👤 Cliente: ${order.customerName}`,
    `📞 Teléfono: ${order.customerPhone}`,
    `📍 Dirección: ${order.deliveryAddress || 'Confirmar con cliente'}${
      order.deliveryZoneName ? ` (${order.deliveryZoneName})` : ''
    }${mapsLink}`,
    '',
    '*Productos:*',
    itemsText,
    '',
    order.paymentStatus === 'pagado'
      ? '✅ *YA PAGADO — SOLO ENTREGAR*'
      : `💵 *COBRAR AL ENTREGAR:* *${formatUsd(order.totalUsd)}* (${formatBs(
          order.totalUsd,
          rate
        )})`,
  ].join('\n');
}

export function buildCustomerOnTheWayWhatsappText(params: {
  businessName: string;
  order: StorefrontOrder;
  rate: number;
}): string {
  const { businessName, order, rate } = params;
  return [
    `🛵 *¡Tu pedido ${order.orderCode} va en camino!*`,
    `Hola *${order.customerName}*, nuestro motorizado *${
      order.courierName || 'asignado'
    }* salió desde *${businessName}* hacia tu dirección.`,
    order.paymentStatus === 'pagado'
      ? '✅ Pedido ya pagado.'
      : `💵 Monto total (incluye delivery): *${formatUsd(order.totalUsd)}* (${formatBs(
          order.totalUsd,
          rate
        )})`,
  ].join('\n');
}

export interface VipCustomerRankEntry {
  key: string;
  name: string;
  phone?: string;
  totalSpentUsd: number;
  purchaseCount: number;
  pendingDebtUsd: number;
  avgRating: number | null;
  lastPurchaseTs: number;
  tier: 'oro' | 'plata' | 'bronce';
}

export function computeVipCustomerRanking(params: {
  customers: CustomerRecord[];
  transactions: Transaction[];
  fiados: FiadoAccount[];
  orders?: StorefrontOrder[];
}): VipCustomerRankEntry[] {
  const { customers, transactions, fiados, orders = [] } = params;
  const map = new Map<
    string,
    {
      name: string;
      phone?: string;
      totalSpentUsd: number;
      purchaseCount: number;
      pendingDebtUsd: number;
      ratingSum: number;
      ratingCount: number;
      lastPurchaseTs: number;
    }
  >();

  const ensureEntry = (rawName: string, phone?: string) => {
    const clean = rawName.trim();
    const key = clean.toLowerCase();
    let entry = map.get(key);
    if (!entry) {
      entry = {
        name: clean,
        phone: phone?.trim() || undefined,
        totalSpentUsd: 0,
        purchaseCount: 0,
        pendingDebtUsd: 0,
        ratingSum: 0,
        ratingCount: 0,
        lastPurchaseTs: 0,
      };
      map.set(key, entry);
    } else if (!entry.phone && phone?.trim()) {
      entry.phone = phone.trim();
    }
    return entry;
  };

  for (const c of customers) {
    if (c.name.trim()) ensureEntry(c.name, c.phone);
  }

  for (const tx of transactions) {
    if (tx.type !== 'income') continue;
    const cleanName = (tx.clientName || '').trim();
    if (!cleanName || cleanName.toLowerCase() === 'cliente general') continue;
    const entry = ensureEntry(cleanName);
    entry.totalSpentUsd = +(entry.totalSpentUsd + tx.amountUsd).toFixed(2);
    entry.purchaseCount += 1;
    if (tx.ts > entry.lastPurchaseTs) entry.lastPurchaseTs = tx.ts;
    if (tx.satisfactionRating && tx.satisfactionRating >= 1 && tx.satisfactionRating <= 5) {
      entry.ratingSum += tx.satisfactionRating;
      entry.ratingCount += 1;
    }
  }

  for (const o of orders) {
    if (o.status !== 'entregado') continue;
    const cleanName = (o.customerName || '').trim();
    if (!cleanName) continue;
    const entry = ensureEntry(cleanName, o.customerPhone);
    if (o.satisfactionRating && o.satisfactionRating >= 1 && o.satisfactionRating <= 5) {
      entry.ratingSum += o.satisfactionRating;
      entry.ratingCount += 1;
    }
  }

  for (const f of fiados) {
    const cleanName = (f.clientName || '').trim();
    if (!cleanName) continue;
    const entry = ensureEntry(cleanName, f.customerPhone);
    entry.pendingDebtUsd = +(entry.pendingDebtUsd + f.amountUsd).toFixed(2);
  }

  const list = Array.from(map.entries())
    .filter(([, v]) => v.purchaseCount > 0 || v.totalSpentUsd > 0)
    .sort((a, b) => {
      if (b[1].totalSpentUsd !== a[1].totalSpentUsd) {
        return b[1].totalSpentUsd - a[1].totalSpentUsd;
      }
      return b[1].purchaseCount - a[1].purchaseCount;
    });

  return list.slice(0, 15).map(([key, v], idx) => ({
    key,
    name: v.name,
    phone: v.phone,
    totalSpentUsd: v.totalSpentUsd,
    purchaseCount: v.purchaseCount,
    pendingDebtUsd: v.pendingDebtUsd,
    avgRating: v.ratingCount > 0 ? +(v.ratingSum / v.ratingCount).toFixed(1) : null,
    lastPurchaseTs: v.lastPurchaseTs,
    tier: idx === 0 || v.totalSpentUsd >= 100 ? 'oro' : idx <= 3 || v.totalSpentUsd >= 40 ? 'plata' : 'bronce',
  }));
}

export interface CourierReconciliationEntry {
  courierId: string;
  courierName: string;
  courierPhone: string;
  tripsCount: number;
  deliveredCount: number;
  activeCount: number;
  totalCashToCollectUsd: number;
  totalDeliveryFeesUsd: number;
  orderIds: string[];
}

export function computeCourierReconciliation(
  orders: StorefrontOrder[],
  couriers: CourierProfile[]
): CourierReconciliationEntry[] {
  const map = new Map<string, CourierReconciliationEntry>();

  for (const c of couriers) {
    map.set(c.id, {
      courierId: c.id,
      courierName: c.name,
      courierPhone: c.phone,
      tripsCount: 0,
      deliveredCount: 0,
      activeCount: 0,
      totalCashToCollectUsd: 0,
      totalDeliveryFeesUsd: 0,
      orderIds: [],
    });
  }

  for (const o of orders) {
    if (o.fulfillmentType !== 'delivery' || o.status === 'cancelado' || o.courierReconciled) {
      continue;
    }
    const cid = o.courierId || (o.courierName ? `name_${o.courierName.toLowerCase()}` : '');
    if (!cid || !o.courierName) continue;

    let entry = map.get(cid);
    if (!entry) {
      entry = {
        courierId: cid,
        courierName: o.courierName,
        courierPhone: o.courierPhone || '',
        tripsCount: 0,
        deliveredCount: 0,
        activeCount: 0,
        totalCashToCollectUsd: 0,
        totalDeliveryFeesUsd: 0,
        orderIds: [],
      };
      map.set(cid, entry);
    }

    entry.tripsCount += 1;
    if (o.status === 'entregado') entry.deliveredCount += 1;
    else entry.activeCount += 1;

    if (o.paymentStatus === 'pago_al_retirar') {
      entry.totalCashToCollectUsd = +(entry.totalCashToCollectUsd + o.totalUsd).toFixed(2);
    }
    entry.totalDeliveryFeesUsd = +(entry.totalDeliveryFeesUsd + (o.deliveryFeeUsd || 0)).toFixed(2);
    entry.orderIds.push(o.id);
  }

  return Array.from(map.values()).filter((e) => e.tripsCount > 0 || couriers.some((c) => c.id === e.courierId && c.active));
}

export function formatAvgSatisfactionSummary(
  transactions: Transaction[],
  orders: StorefrontOrder[] = []
): { average: number | null; count: number } {
  let sum = 0;
  let count = 0;
  for (const t of transactions) {
    if (t.satisfactionRating && t.satisfactionRating >= 1 && t.satisfactionRating <= 5) {
      sum += t.satisfactionRating;
      count++;
    }
  }
  for (const o of orders) {
    if (o.satisfactionRating && o.satisfactionRating >= 1 && o.satisfactionRating <= 5) {
      sum += o.satisfactionRating;
      count++;
    }
  }
  return {
    average: count > 0 ? +(sum / count).toFixed(1) : null,
    count,
  };
}
