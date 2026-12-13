import {
  BusinessConfig,
  CapitalMovement,
  DrawerSession,
  EmployeeLedgerEntry,
  EmployeePayrollBalance,
  PartnerShare,
  SecurityCameraLink,
  SecurityCameraPlatform,
  StaffMember,
  StaffRole,
  Transaction,
  UnitType,
} from '../types';
import { formatBs, formatNum, formatUsd, nowStr, truncate } from './format';
import { buildDailyClosingReport } from './invoiceUtils';

export const VOUCHER_COST_MARKUP = 1.05;

export function getRoleLabel(role: StaffRole, isOwner?: boolean): string {
  if (role === 'admin') return isOwner ? 'Dueño' : 'Administrador';
  if (role === 'encargado') return 'Encargado';
  return 'Empleado';
}

export function isManagerOrOwner(staff: Pick<StaffMember, 'role' | 'isOwner'> | null | undefined): boolean {
  if (!staff) return false;
  return staff.isOwner || staff.role === 'admin' || staff.role === 'encargado';
}

export function isOwnerOrAdmin(staff: Pick<StaffMember, 'role' | 'isOwner'> | null | undefined): boolean {
  if (!staff) return false;
  return staff.isOwner || staff.role === 'admin';
}

export function canBypassSupervisorPin(staff: Pick<StaffMember, 'role' | 'isOwner'> | null | undefined): boolean {
  return isManagerOrOwner(staff);
}

export function verifySupervisorPin(
  enteredPin: string,
  staffList: StaffMember[],
  masterPin: string
): { authorizedBy: string; role: StaffRole; staffId: string } | null {
  const clean = enteredPin.trim();
  if (!clean) return null;

  const matchedManager = staffList.find(
    (s) => (s.isOwner || s.role === 'admin' || s.role === 'encargado') && s.pin === clean
  );
  if (matchedManager) {
    return {
      authorizedBy: matchedManager.name,
      role: matchedManager.role,
      staffId: matchedManager.id,
    };
  }

  if (masterPin && clean === masterPin) {
    const owner = staffList.find((s) => s.isOwner || s.role === 'admin');
    return {
      authorizedBy: owner?.name || 'Dueño (Clave Maestra)',
      role: 'admin',
      staffId: owner?.id || 'owner',
    };
  }

  return null;
}

export interface VoucherLineComputation {
  ok: boolean;
  reason?: string;
  baseCostUnitUsd: number;
  voucherUnitPriceUsd: number;
  subtotalUsd: number;
}

export function computeEmployeeVoucherLine(params: {
  costPrice: number;
  fallbackSalePrice?: number;
  quantity: number;
}): VoucherLineComputation {
  const qty = Number(params.quantity) || 0;
  if (qty <= 0) {
    return {
      ok: false,
      reason: 'La cantidad debe ser mayor a cero.',
      baseCostUnitUsd: 0,
      voucherUnitPriceUsd: 0,
      subtotalUsd: 0,
    };
  }

  const rawCost = Number(params.costPrice) || 0;
  if (rawCost <= 0) {
    return {
      ok: false,
      reason: 'Este producto no tiene Costo de Compra registrado para calcular Costo + 5%.',
      baseCostUnitUsd: 0,
      voucherUnitPriceUsd: 0,
      subtotalUsd: 0,
    };
  }

  const voucherUnitPriceUsd = +(rawCost * VOUCHER_COST_MARKUP).toFixed(4);
  const subtotalUsd = +(voucherUnitPriceUsd * qty).toFixed(2);
  return {
    ok: true,
    baseCostUnitUsd: +rawCost.toFixed(4),
    voucherUnitPriceUsd,
    subtotalUsd,
  };
}

export function computeEmployeePayrollBalances(
  staffList: StaffMember[],
  ledger: EmployeeLedgerEntry[]
): EmployeePayrollBalance[] {
  const byStaff = new Map<string, EmployeeLedgerEntry[]>();
  for (const entry of ledger) {
    const arr = byStaff.get(entry.staffId) || [];
    arr.push(entry);
    byStaff.set(entry.staffId, arr);
  }

  return staffList.map((member) => {
    const entries = byStaff.get(member.id) || [];
    let vouchersUsd = 0;
    let advancesUsd = 0;
    let bonusesUsd = 0;
    let paidUsd = 0;

    for (const e of entries) {
      const amt = Math.max(0, Number(e.amountUsd) || 0);
      if (e.entryType === 'voucher') vouchersUsd += amt;
      else if (e.entryType === 'advance') advancesUsd += amt;
      else if (e.entryType === 'bonus') bonusesUsd += amt;
      else if (e.entryType === 'payroll_payment') paidUsd += amt;
    }

    const baseSalaryUsd = Math.max(0, Number(member.baseSalaryUsd) || 0);
    const creditLimitUsd = Math.max(0, Number(member.creditLimitUsd) || 0);
    const totalCredits = baseSalaryUsd + bonusesUsd;
    const totalDebits = vouchersUsd + advancesUsd + paidUsd;
    const netOwedUsd = +(totalCredits - totalDebits).toFixed(2);
    const voucherDebtUsed = +(vouchersUsd + advancesUsd).toFixed(2);
    const remainingCreditUsd =
      creditLimitUsd > 0 ? +Math.max(0, creditLimitUsd - voucherDebtUsed).toFixed(2) : null;

    return {
      staff: member,
      roleLabel: getRoleLabel(member.role, member.isOwner),
      baseSalaryUsd: +baseSalaryUsd.toFixed(2),
      creditLimitUsd: +creditLimitUsd.toFixed(2),
      vouchersUsd: +vouchersUsd.toFixed(2),
      advancesUsd: +advancesUsd.toFixed(2),
      bonusesUsd: +bonusesUsd.toFixed(2),
      paidUsd: +paidUsd.toFixed(2),
      netOwedUsd,
      remainingCreditUsd,
    };
  });
}

export interface CapitalSummary {
  ownerInjectedUsd: number;
  ownerInventoryFundedUsd: number;
  ownerWithdrawnUsd: number;
  netOwnerCapitalOwedUsd: number;
  cashInventoryFundedUsd: number;
  pettyCashUsd: number;
  generatorFuelUsd: number;
  transportUsd: number;
  totalSpecialExpensesUsd: number;
}

export function computeCapitalSummary(movements: CapitalMovement[]): CapitalSummary {
  let ownerInjectedUsd = 0;
  let ownerInventoryFundedUsd = 0;
  let ownerWithdrawnUsd = 0;
  let cashInventoryFundedUsd = 0;
  let pettyCashUsd = 0;
  let generatorFuelUsd = 0;
  let transportUsd = 0;

  for (const m of movements) {
    const amt = Math.max(0, Number(m.amountUsd) || 0);
    switch (m.movementType) {
      case 'owner_injection':
        ownerInjectedUsd += amt;
        break;
      case 'inventory_owner_funded':
        ownerInventoryFundedUsd += amt;
        break;
      case 'owner_withdrawal':
        ownerWithdrawnUsd += amt;
        break;
      case 'inventory_cash_funded':
        cashInventoryFundedUsd += amt;
        break;
      case 'petty_cash':
        pettyCashUsd += amt;
        break;
      case 'generator_fuel':
        generatorFuelUsd += amt;
        break;
      case 'transport':
        transportUsd += amt;
        break;
    }
  }

  const netOwnerCapitalOwedUsd = +(
    ownerInjectedUsd +
    ownerInventoryFundedUsd -
    ownerWithdrawnUsd
  ).toFixed(2);
  const totalSpecialExpensesUsd = +(pettyCashUsd + generatorFuelUsd + transportUsd).toFixed(2);

  return {
    ownerInjectedUsd: +ownerInjectedUsd.toFixed(2),
    ownerInventoryFundedUsd: +ownerInventoryFundedUsd.toFixed(2),
    ownerWithdrawnUsd: +ownerWithdrawnUsd.toFixed(2),
    netOwnerCapitalOwedUsd,
    cashInventoryFundedUsd: +cashInventoryFundedUsd.toFixed(2),
    pettyCashUsd: +pettyCashUsd.toFixed(2),
    generatorFuelUsd: +generatorFuelUsd.toFixed(2),
    transportUsd: +transportUsd.toFixed(2),
    totalSpecialExpensesUsd,
  };
}

export interface PartnerSplitRow {
  partner: PartnerShare;
  profitShareUsd: number;
  effectivePercent: number;
}

export function computePartnerProfitSplit(
  netProfitUsd: number,
  partners: PartnerShare[]
): { rows: PartnerSplitRow[]; totalPercent: number } {
  const totalPercent = +partners.reduce((s, p) => s + Math.max(0, Number(p.sharePercent) || 0), 0).toFixed(2);
  const rows = partners.map((partner) => {
    const pct = Math.max(0, Number(partner.sharePercent) || 0);
    const effectivePercent = totalPercent > 0 ? +((pct / Math.max(100, totalPercent)) * 100).toFixed(2) : 0;
    const profitShareUsd = +(netProfitUsd * (pct / 100)).toFixed(2);
    return {
      partner,
      profitShareUsd,
      effectivePercent,
    };
  });
  return { rows, totalPercent };
}

export function parseSecurityCameras(raw?: string): SecurityCameraLink[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const validPlatforms: SecurityCameraPlatform[] = [
      'hik_connect',
      'ezviz',
      'dahua',
      'ip_stream',
      'other',
    ];
    return parsed
      .filter((x) => x && typeof x === 'object' && typeof x.name === 'string' && typeof x.url === 'string')
      .map((x, idx) => ({
        id: String(x.id || `cam_${idx}`),
        name: truncate(String(x.name), 50),
        platform: validPlatforms.includes(x.platform) ? x.platform : 'other',
        url: truncate(String(x.url), 400),
        ...(typeof x.notes === 'string' && x.notes.trim() ? { notes: truncate(x.notes.trim(), 120) } : {}),
      }));
  } catch {
    return [];
  }
}

export function encodeSecurityCameras(cameras: SecurityCameraLink[]): string {
  const clean = cameras.slice(0, 24).map((c) => ({
    id: truncate(c.id, 40),
    name: truncate(c.name.trim() || 'Cámara', 50),
    platform: c.platform,
    url: truncate(c.url.trim(), 400),
    ...(c.notes?.trim() ? { notes: truncate(c.notes.trim(), 120) } : {}),
  }));
  return truncate(JSON.stringify(clean), 15500);
}

export function parsePartnersData(raw?: string): PartnerShare[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x === 'object' && typeof x.name === 'string')
      .map((x, idx) => ({
        id: String(x.id || `ptr_${idx}`),
        name: truncate(String(x.name), 60),
        sharePercent: Math.max(0, Math.min(100, Number(x.sharePercent) || 0)),
        ...(Number(x.contributedUsd) > 0 ? { contributedUsd: +Number(x.contributedUsd).toFixed(2) } : {}),
        ...(typeof x.phone === 'string' && x.phone.trim() ? { phone: truncate(x.phone.trim(), 32) } : {}),
      }));
  } catch {
    return [];
  }
}

export function encodePartnersData(partners: PartnerShare[]): string {
  const clean = partners.slice(0, 20).map((p) => ({
    id: truncate(p.id, 40),
    name: truncate(p.name.trim() || 'Socio', 60),
    sharePercent: +Math.max(0, Math.min(100, Number(p.sharePercent) || 0)).toFixed(2),
    ...(p.contributedUsd && p.contributedUsd > 0 ? { contributedUsd: +p.contributedUsd.toFixed(2) } : {}),
    ...(p.phone?.trim() ? { phone: truncate(p.phone.trim(), 32) } : {}),
  }));
  return truncate(JSON.stringify(clean), 15500);
}

export function isSafeCameraLaunchUrl(url: string): boolean {
  const trimmed = url.trim().toLowerCase();
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('rtsp://') ||
    trimmed.startsWith('hikconnect://') ||
    trimmed.startsWith('ezviz://') ||
    trimmed.startsWith('gdmss://') ||
    trimmed.startsWith('idmss://')
  );
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatIcsDateUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    'T' +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    'Z'
  );
}

export function buildCalendarIcsContent(params: {
  title: string;
  description?: string;
  dateStr?: string; // YYYY-MM-DD
  hourLocal?: number;
  durationMinutes?: number;
  location?: string;
  uid?: string;
}): string {
  const {
    title,
    description = '',
    dateStr,
    hourLocal = 9,
    durationMinutes = 30,
    location = '',
    uid,
  } = params;

  let start = new Date();
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
    const [y, m, d] = dateStr.trim().split('-').map(Number);
    start = new Date(y, m - 1, d, hourLocal, 0, 0);
  } else {
    start.setHours(hourLocal, 0, 0, 0);
  }
  const end = new Date(start.getTime() + Math.max(15, durationMinutes) * 60000);
  const stamp = formatIcsDateUtc(new Date());
  const eventUid = uid || `minegocio-${start.getTime()}-${Math.floor(Math.random() * 10000)}@app`;

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mi Negocio//Recordatorio POS//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${eventUid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${formatIcsDateUtc(start)}`,
    `DTEND:${formatIcsDateUtc(end)}`,
    `SUMMARY:${escapeIcsText(title)}`,
    description ? `DESCRIPTION:${escapeIcsText(description)}` : '',
    location ? `LOCATION:${escapeIcsText(location)}` : '',
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .filter(Boolean)
    .join('\r\n');
}

export function downloadCalendarIcs(params: {
  filename?: string;
  title: string;
  description?: string;
  dateStr?: string;
  hourLocal?: number;
  location?: string;
}): void {
  const content = buildCalendarIcsContent(params);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = params.filename || 'recordatorio-mi-negocio.ics';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildPayrollWhatsappText(params: {
  businessName: string;
  balance: EmployeePayrollBalance;
  rate: number;
}): string {
  const { businessName, balance, rate } = params;
  const ns = nowStr();
  return [
    `*RECIBO DE NÓMINA Y VALES — ${businessName}*`,
    `Personal: *${balance.staff.name}* (${balance.roleLabel})`,
    `Fecha: ${ns.dt} · ${ns.tm}`,
    `Tasa ref.: ${formatNum(rate, 2)} Bs/$`,
    '--- Balance ---',
    `• Sueldo base: ${formatUsd(balance.baseSalaryUsd)}`,
    balance.bonusesUsd > 0 ? `• Bonos / Comisiones: +${formatUsd(balance.bonusesUsd)}` : '',
    balance.vouchersUsd > 0 ? `• Vales mercancía (Costo+5%): -${formatUsd(balance.vouchersUsd)}` : '',
    balance.advancesUsd > 0 ? `• Adelantos en efectivo: -${formatUsd(balance.advancesUsd)}` : '',
    balance.paidUsd > 0 ? `• Pagos entregados: -${formatUsd(balance.paidUsd)}` : '',
    `*Saldo neto pendiente:* ${formatUsd(balance.netOwedUsd)} (${formatBs(Math.max(0, balance.netOwedUsd), rate)})`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildNightlyExecutiveSummaryText(params: {
  business: BusinessConfig;
  transactions: Transaction[];
  staffList: StaffMember[];
  drawerSessions: DrawerSession[];
  capitalMovements: CapitalMovement[];
  employeeLedger: EmployeeLedgerEntry[];
  rate: number;
  lowStockCount: number;
  fiadosTotalUsd: number;
}): string {
  const {
    business,
    transactions,
    staffList,
    drawerSessions,
    capitalMovements,
    employeeLedger,
    rate,
    lowStockCount,
    fiadosTotalUsd,
  } = params;
  const ns = nowStr();
  const todayTx = transactions.filter((t) => t.dateStr === ns.dt);
  const report = buildDailyClosingReport({
    transactions: todayTx,
    inventory: [],
    staff: staffList,
    rate,
    periodLabel: `Hoy (${ns.dt})`,
    businessName: business.name,
    fiscal: {
      rif: '',
      address: '',
      phone: '',
      email: '',
      ivaPercent: 0,
      controlPrefix: '00-',
      footerNote: '',
    },
    staffName: 'Resumen Ejecutivo',
  });

  const cap = computeCapitalSummary(capitalMovements);
  const closedToday = drawerSessions.filter((s) => s.status === 'closed' && s.closedDateStr === ns.dt);
  const todayVouchers = employeeLedger
    .filter((e) => e.dateStr === ns.dt && e.entryType === 'voucher')
    .reduce((s, e) => s + e.amountUsd, 0);

  return [
    `*RESUMEN EJECUTIVO NOCTURNO — ${business.name}*`,
    `Fecha: ${ns.dt} · ${ns.tm} · Tasa: ${formatNum(rate, 2)} Bs/$`,
    '--- Ventas y Ganancia de Hoy ---',
    `• Ventas (${report.saleCount} ops): *${formatUsd(report.incomeUsd)}* (${formatNum(report.incomeBs, 2)} Bs)`,
    `• Egresos / Gastos (${report.expenseCount} ops): *${formatUsd(report.expenseUsd)}*`,
    `• Ganancia neta estimada: *${formatUsd(report.profitUsd)}* (${formatBs(report.profitUsd, rate)})`,
    '--- Estado Operativo y Capital ---',
    `• Cierres de turno hoy: ${closedToday.length}`,
    todayVouchers > 0 ? `• Vales de empleados hoy: ${formatUsd(todayVouchers)}` : '',
    `• Fiados por cobrar: ${formatUsd(fiadosTotalUsd)}`,
    `• Productos con stock bajo: ${lowStockCount}`,
    cap.totalSpecialExpensesUsd > 0
      ? `• Caja chica / Planta / Transporte acum.: ${formatUsd(cap.totalSpecialExpensesUsd)}`
      : '',
    cap.netOwnerCapitalOwedUsd !== 0
      ? `• Capital propio del dueño pendiente: ${formatUsd(cap.netOwnerCapitalOwedUsd)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}
