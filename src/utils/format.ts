import { CategoryType, StaffShift, UnitType } from '../types';

export const DEFAULT_CATEGORIES: CategoryType[] = ['Víveres', 'Charcutería', 'Papelería', 'Confitería'];
export const CATEGORIES: CategoryType[] = DEFAULT_CATEGORIES;
export const MAX_CUSTOM_CATEGORIES_BYTES = 9800;

export const STAFF_SHIFTS: Array<{
  id: StaffShift;
  label: string;
  shortLabel: string;
}> = [
  { id: 'manana', label: 'Turno Mañana (Matutino)', shortLabel: 'Turno Mañana' },
  { id: 'tarde', label: 'Turno Tarde (Vespertino)', shortLabel: 'Turno Tarde' },
  { id: 'noche', label: 'Turno Noche (Nocturno)', shortLabel: 'Turno Noche' },
  { id: 'completo', label: 'Turno Completo / Rotativo', shortLabel: 'Turno Completo' },
];

export function normalizeStaffShift(raw?: string | null): StaffShift {
  if (raw === 'manana' || raw === 'tarde' || raw === 'noche' || raw === 'completo') {
    return raw;
  }
  return 'completo';
}

export function getShiftLabel(shift?: string | null): string {
  const norm = normalizeStaffShift(shift);
  return STAFF_SHIFTS.find((s) => s.id === norm)?.label || 'Turno Completo / Rotativo';
}

export function getShiftShortLabel(shift?: string | null): string {
  const norm = normalizeStaffShift(shift);
  return STAFF_SHIFTS.find((s) => s.id === norm)?.shortLabel || 'Turno Completo';
}

export function parseCustomCategories(raw?: string): string[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set(DEFAULT_CATEGORIES.map((c) => c.toLowerCase()));
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const clean = item.trim().slice(0, 40);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
    }
    return out;
  } catch {
    return [];
  }
}

export function encodeCustomCategories(list: string[]): string {
  const seen = new Set(DEFAULT_CATEGORIES.map((c) => c.toLowerCase()));
  const cleanList: string[] = [];
  for (const item of list) {
    const clean = item.trim().slice(0, 40);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    const candidateJson = JSON.stringify([...cleanList, clean]);
    if (candidateJson.length > MAX_CUSTOM_CATEGORIES_BYTES) break;
    seen.add(key);
    cleanList.push(clean);
  }
  return JSON.stringify(cleanList);
}

export function parseNum(v: string | number | undefined | null): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (!v) return 0;
  let t = String(v).trim().replace(/\s+/g, '');
  if (!t) return 0;

  if (t.includes(',') && t.includes('.')) {
    const lastComma = t.lastIndexOf(',');
    const lastDot = t.lastIndexOf('.');
    if (lastComma > lastDot) {
      // es-VE format: 1.500,25 -> 1500.25
      t = t.replace(/\./g, '').replace(',', '.');
    } else {
      // en-US format: 1,500.25 -> 1500.25
      t = t.replace(/,/g, '');
    }
  } else if (t.includes(',')) {
    // Comma decimal or multiple comma thousands (e.g. 1,500,000)
    if (/^-?[1-9]\d{0,2}(,\d{3}){2,}$/.test(t)) {
      t = t.replace(/,/g, '');
    } else {
      t = t.replace(',', '.');
    }
  } else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) {
    // es-VE thousand separators without decimals (e.g. 1.500 or 50.000 or 1.000.000)
    t = t.replace(/\./g, '');
  }

  const n = parseFloat(t);
  return Number.isFinite(n) ? n : 0;
}

export function parseMathQty(v: string | number | undefined | null): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (!v) return 0;
  const t = String(v).trim();
  if (!t) return 0;
  if (/[*xX]/.test(t)) {
    return t.split(/[*xX]/).reduce((acc, part) => acc * (parseNum(part) || 0), 1);
  }
  return parseNum(t);
}

export function formatNum(v: number, dec = 2): string {
  const n = Number(v) || 0;
  const neg = n < 0 ? '-' : '';
  const parts = Math.abs(n).toFixed(dec).split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return neg + (dec > 0 ? `${parts[0]},${parts[1]}` : parts[0]);
}

export function formatUsd(v: number): string {
  return '$' + formatNum(v, 2);
}

export function formatBs(v: number, rate: number): string {
  return formatNum(v * rate, 2) + ' Bs';
}

export function nowStr(): { dt: string; tm: string } {
  const d = new Date();
  return {
    dt: d.toLocaleDateString('es-VE'),
    tm: d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

export function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function truncate(str: string, max: number): string {
  if (str.length <= max) return str;
  return str.slice(0, Math.max(0, max - 1)) + '…';
}

export function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

export function compareEs(a: string, b: string): number {
  return (a || '').localeCompare(b || '', 'es', { sensitivity: 'base' });
}

export function sortCategoriesAlpha(categories: string[]): string[] {
  return [...categories].sort(compareEs);
}

export function sortInventoryByCategoryAndName<T extends { category: string; name: string }>(
  items: T[]
): T[] {
  return [...items].sort((a, b) => {
    const catCmp = compareEs(a.category || '', b.category || '');
    if (catCmp !== 0) return catCmp;
    return compareEs(a.name || '', b.name || '');
  });
}

export function normalizeUnitType(raw?: string | null): UnitType {
  if (raw === 'Kg') return 'Kg';
  if (raw === 'Litro') return 'Litro';
  return 'Unid.';
}

export function unitDecimalPlaces(qty: number, unit?: string | null): number {
  const norm = normalizeUnitType(unit);
  if (norm === 'Kg') return qty % 1 !== 0 ? 3 : 0;
  if (norm === 'Litro') return qty % 1 !== 0 ? 2 : 0;
  return qty % 1 !== 0 ? 2 : 0;
}

export function formatQtyWithUnit(qty: number, unit?: string | null): string {
  const norm = normalizeUnitType(unit);
  return `${formatNum(qty, unitDecimalPlaces(qty, norm))} ${norm}`;
}

function pluralizePackName(name: string, count: number): string {
  const clean = name.trim() || 'Caja';
  if (Math.abs(count) === 1) return clean;
  if (/[aeiouáéíóú]$/i.test(clean)) return `${clean}s`;
  if (/[z]$/i.test(clean)) return `${clean.slice(0, -1)}ces`;
  return `${clean}es`;
}

export function formatPackBreakdown(
  qty: number,
  unit?: string | null,
  unitsPerPack?: number,
  packName?: string
): string | null {
  if (!unitsPerPack || unitsPerPack <= 1 || qty <= 0) return null;
  const norm = normalizeUnitType(unit);
  const label = (packName || 'Caja').trim() || 'Caja';
  const wholePacks = Math.floor(qty / unitsPerPack + 1e-9);
  const remainder = +(qty - wholePacks * unitsPerPack).toFixed(norm === 'Kg' ? 3 : 2);
  if (wholePacks <= 0) return null;
  const packStr = `${formatNum(wholePacks, 0)} ${pluralizePackName(label, wholePacks)}`;
  if (remainder > 0.0001) {
    return `${packStr} + ${formatQtyWithUnit(remainder, norm)}`;
  }
  return packStr;
}

