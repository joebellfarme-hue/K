import {
  InventoryItem,
  InventoryLot,
  QualityTier,
  ReturnableLoan,
  Transaction,
} from '../types';

export const QUALITY_TIER_META: Record<
  QualityTier,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    activeBtnClass: string;
  }
> = {
  economico: {
    label: 'Económico',
    shortLabel: 'Econ.',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    activeBtnClass: 'bg-sky-600 text-white border-sky-600',
  },
  estandar: {
    label: 'Estándar',
    shortLabel: 'Estánd.',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    activeBtnClass: 'bg-slate-800 text-white border-slate-800',
  },
  premium: {
    label: 'Premium',
    shortLabel: 'Premium',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
    activeBtnClass: 'bg-amber-500 text-white border-amber-500',
  },
};

export function normalizeQualityTier(raw?: string | null): QualityTier | undefined {
  if (raw === 'economico' || raw === 'estandar' || raw === 'premium') return raw;
  return undefined;
}

export function sortLotsFifo(lots: InventoryLot[]): InventoryLot[] {
  return [...lots]
    .filter((l) => l && Number(l.qty) > 0.0001)
    .sort((a, b) => {
      const da = (a.expirationDate || '').trim();
      const db = (b.expirationDate || '').trim();
      if (!da && !db) return 0;
      if (!da) return 1;
      if (!db) return -1;
      return da.localeCompare(db);
    });
}

export function addFifoLot(
  existingLots: InventoryLot[] | undefined,
  newLot: InventoryLot
): { nextLots: InventoryLot[]; earliestExpirationDate: string } {
  const base = Array.isArray(existingLots) ? existingLots.map((l) => ({ ...l })) : [];
  const cleanExp = (newLot.expirationDate || '').trim();
  const cleanQty = +Math.max(0, Number(newLot.qty) || 0).toFixed(3);
  if (cleanQty > 0) {
    const sameExpIdx = cleanExp
      ? base.findIndex((l) => (l.expirationDate || '').trim() === cleanExp)
      : -1;
    if (sameExpIdx > -1) {
      base[sameExpIdx] = {
        ...base[sameExpIdx],
        qty: +(base[sameExpIdx].qty + cleanQty).toFixed(3),
        ...(newLot.costUsd !== undefined ? { costUsd: newLot.costUsd } : {}),
      };
    } else {
      base.push({
        ...newLot,
        qty: cleanQty,
        expirationDate: cleanExp,
      });
    }
  }
  const sorted = sortLotsFifo(base);
  const earliest = sorted.find((l) => Boolean(l.expirationDate))?.expirationDate || '';
  return { nextLots: sorted, earliestExpirationDate: earliest };
}

export function deductFifoLots(
  existingLots: InventoryLot[] | undefined,
  deductQty: number
): { nextLots: InventoryLot[]; earliestExpirationDate: string; consumedFromLots: number } {
  const sorted = sortLotsFifo(existingLots || []);
  let remaining = Math.max(0, Number(deductQty) || 0);
  let consumedFromLots = 0;
  const nextLots: InventoryLot[] = [];

  for (const lot of sorted) {
    if (remaining <= 0.0001) {
      nextLots.push({ ...lot });
      continue;
    }
    const take = Math.min(lot.qty, remaining);
    const left = +(lot.qty - take).toFixed(3);
    remaining = +(remaining - take).toFixed(3);
    consumedFromLots = +(consumedFromLots + take).toFixed(3);
    if (left > 0.0001) {
      nextLots.push({ ...lot, qty: left });
    }
  }

  const finalSorted = sortLotsFifo(nextLots);
  const earliest = finalSorted.find((l) => Boolean(l.expirationDate))?.expirationDate || '';
  return { nextLots: finalSorted, earliestExpirationDate: earliest, consumedFromLots };
}

export function getEarliestFifoLot(item: InventoryItem): InventoryLot | null {
  const sorted = sortLotsFifo(item.lots || []);
  if (sorted.length > 0) return sorted[0];
  if (item.expirationDate && item.quantity > 0) {
    return {
      id: 'legacy_exp',
      qty: item.quantity,
      expirationDate: item.expirationDate,
      addedDateStr: '',
    };
  }
  return null;
}

export function getDaysUntilIsoDate(isoDate?: string, nowMs = Date.now()): number | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate.trim())) return null;
  const target = new Date(`${isoDate.trim()}T00:00:00`).getTime();
  if (!Number.isFinite(target)) return null;
  const d = new Date(nowMs);
  const todayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((target - todayStart) / 86400000);
}

export interface DeadStockEntry {
  item: InventoryItem;
  daysWithoutSale: number | null;
  lastSoldTs: number | null;
  lockedCapitalUsd: number;
}

export function findDeadStockItems(
  inventory: InventoryItem[],
  transactions: Transaction[],
  nowMs = Date.now(),
  thresholdDays = 30
): DeadStockEntry[] {
  const thresholdMs = thresholdDays * 86400000;
  const lastSaleByProductId = new Map<string, number>();
  const lastSaleByName = new Map<string, number>();
  let oldestBusinessTxTs: number | null = null;

  for (const tx of transactions) {
    if (tx.ts > 0 && (oldestBusinessTxTs === null || tx.ts < oldestBusinessTxTs)) {
      oldestBusinessTxTs = tx.ts;
    }
    if (tx.type !== 'income') continue;

    if (tx.invoiceData) {
      try {
        const meta = JSON.parse(tx.invoiceData) as {
          lines?: Array<{ name?: string; productId?: string }>;
        };
        if (Array.isArray(meta.lines)) {
          for (const line of meta.lines) {
            if (line.productId) {
              const prev = lastSaleByProductId.get(line.productId) || 0;
              if (tx.ts > prev) lastSaleByProductId.set(line.productId, tx.ts);
            }
            if (line.name) {
              const key = line.name.trim().toLowerCase();
              const prev = lastSaleByName.get(key) || 0;
              if (tx.ts > prev) lastSaleByName.set(key, tx.ts);
            }
          }
        }
      } catch {
        // ignore malformed invoiceData
      }
    }

    const descLower = (tx.description || '').toLowerCase();
    for (const item of inventory) {
      const cleanName = item.name.trim().toLowerCase();
      if (cleanName.length >= 3 && descLower.includes(cleanName)) {
        const prev = lastSaleByProductId.get(item.id) || 0;
        if (tx.ts > prev) lastSaleByProductId.set(item.id, tx.ts);
      }
    }
  }

  const dead: DeadStockEntry[] = [];
  for (const item of inventory) {
    if (item.quantity <= 0) continue;
    const byId = lastSaleByProductId.get(item.id) || 0;
    const byName = lastSaleByName.get(item.name.trim().toLowerCase()) || 0;
    const itemLast = item.lastSoldTs || 0;
    const lastSoldTs = Math.max(byId, byName, itemLast) || null;

    if (lastSoldTs !== null) {
      const elapsed = nowMs - lastSoldTs;
      if (elapsed >= thresholdMs) {
        dead.push({
          item,
          daysWithoutSale: Math.floor(elapsed / 86400000),
          lastSoldTs,
          lockedCapitalUsd: +(item.quantity * (item.costPrice > 0 ? item.costPrice : item.salePrice)).toFixed(2),
        });
      }
    } else {
      const referenceCreation = item.createdAtTs || oldestBusinessTxTs;
      if (referenceCreation && nowMs - referenceCreation >= thresholdMs) {
        dead.push({
          item,
          daysWithoutSale: Math.floor((nowMs - referenceCreation) / 86400000),
          lastSoldTs: null,
          lockedCapitalUsd: +(item.quantity * (item.costPrice > 0 ? item.costPrice : item.salePrice)).toFixed(2),
        });
      }
    }
  }

  return dead.sort((a, b) => (b.daysWithoutSale || 0) - (a.daysWithoutSale || 0));
}

export interface ReturnablesSummary {
  pendingClientUnits: number;
  pendingSupplierUnits: number;
  pendingRecordsCount: number;
  totalDepositsUsd: number;
}

export function computeReturnablesSummary(loans: ReturnableLoan[]): ReturnablesSummary {
  let pendingClientUnits = 0;
  let pendingSupplierUnits = 0;
  let pendingRecordsCount = 0;
  let totalDepositsUsd = 0;

  for (const loan of loans) {
    const remaining = Math.max(0, loan.qtyLoaned - loan.qtyReturned);
    if (remaining > 0 && loan.status !== 'returned') {
      pendingRecordsCount++;
      if (loan.partyType === 'client') {
        pendingClientUnits += remaining;
      } else {
        pendingSupplierUnits += remaining;
      }
      if (loan.depositUsd && loan.depositUsd > 0) {
        totalDepositsUsd += loan.depositUsd;
      }
    }
  }

  return {
    pendingClientUnits,
    pendingSupplierUnits,
    pendingRecordsCount,
    totalDepositsUsd: +totalDepositsUsd.toFixed(2),
  };
}
