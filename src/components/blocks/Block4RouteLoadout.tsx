/**
 * ============================================================================
 * [BLOCK 4: Unit/Case Inventory & Daily Route Loadout Manager]
 * Morning stock loadout and end-of-day route/stall reconciliation for street
 * vendors, stalls, and delivery routes.
 * ============================================================================
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  History,
  Package,
  Plus,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  InventoryItem,
  RouteLoadout,
  RouteLoadoutItem,
  StaffMember,
  Transaction,
} from '../../types';
import {
  formatBs,
  formatNum,
  formatPackBreakdown,
  formatQtyWithUnit,
  formatUsd,
  normalizeUnitType,
  parseNum,
} from '../../utils/format';
import { parseInvoiceMetadata, parseLegacyDescriptionLines } from '../../utils/invoiceUtils';

interface Block4RouteLoadoutProps {
  open: boolean;
  onClose: () => void;
  inventory: InventoryItem[];
  transactions: Transaction[];
  rate: number;
  currentStaff: StaffMember;
  routeLoadouts: RouteLoadout[];
  onCreateLoadout: (params: {
    routeLabel: string;
    items: RouteLoadoutItem[];
    notes?: string;
  }) => Promise<void>;
  onCloseLoadout: (params: {
    loadoutId: string;
    items: RouteLoadoutItem[];
    totalSoldUsd: number;
    totalReturnedUsd: number;
    cashCollectedUsd: number;
    notes?: string;
  }) => Promise<void>;
  onDeleteLoadout?: (loadoutId: string) => Promise<void>;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

export const Block4RouteLoadoutModal: React.FC<Block4RouteLoadoutProps> = ({
  open,
  onClose,
  inventory,
  transactions,
  rate,
  currentStaff,
  routeLoadouts,
  onCreateLoadout,
  onCloseLoadout,
  onDeleteLoadout,
  onToast,
}) => {
  const activeLoadout = useMemo(
    () => routeLoadouts.find((r) => r.status === 'active') || null,
    [routeLoadouts]
  );
  const closedLoadouts = useMemo(
    () =>
      routeLoadouts
        .filter((r) => r.status === 'closed')
        .sort((a, b) => (b.closedAtTs || b.openedAtTs) - (a.closedAtTs || a.openedAtTs)),
    [routeLoadouts]
  );

  // Create form state
  const [routeLabel, setRouteLabel] = useState('Ruta / Puesto del Día');
  const [notes, setNotes] = useState('');
  const [prodSearch, setProdSearch] = useState('');
  const [selectedProdId, setSelectedProdId] = useState('');
  const [qtyStr, setQtyStr] = useState('1');
  const [qtyAsPacks, setQtyAsPacks] = useState(false);
  const [stagedItems, setStagedItems] = useState<RouteLoadoutItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Close / Liquidation state
  const [returnedById, setReturnedById] = useState<Record<string, string>>({});
  const [cashCollectedStr, setCashCollectedStr] = useState('');
  const [closingNotes, setClosingNotes] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  // Compute sales recorded in app since activeLoadout.openedAtTs
  const soldSinceLoadoutByName = useMemo(() => {
    const map = new Map<string, number>();
    if (!activeLoadout) return map;
    for (const tx of transactions) {
      if (tx.type !== 'income' || tx.ts < activeLoadout.openedAtTs) continue;
      if (tx.description.startsWith('Abono fiado:')) continue;
      const meta = parseInvoiceMetadata(tx.invoiceData);
      const lines =
        meta?.lines && meta.lines.length > 0
          ? meta.lines
          : parseLegacyDescriptionLines(tx, inventory);
      for (const l of lines) {
        const key = l.name.trim().toLowerCase();
        map.set(key, +((map.get(key) || 0) + l.qty).toFixed(3));
      }
    }
    return map;
  }, [activeLoadout, transactions, inventory]);

  useEffect(() => {
    if (!open || !activeLoadout) return;
    const initRet: Record<string, string> = {};
    let estSoldTotal = 0;
    for (const it of activeLoadout.items) {
      const soldApp = soldSinceLoadoutByName.get(it.name.trim().toLowerCase()) || 0;
      const estRem = Math.max(0, +(it.loadedQty - soldApp).toFixed(3));
      initRet[it.productId] = String(estRem);
      estSoldTotal += Math.max(0, it.loadedQty - estRem) * it.salePrice;
    }
    setReturnedById(initRet);
    setCashCollectedStr(estSoldTotal > 0 ? String(+estSoldTotal.toFixed(2)) : '0');
    setClosingNotes('');
  }, [open, activeLoadout, soldSinceLoadoutByName]);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return inventory.filter((x) => {
      if (!q) return true;
      return (
        x.name.toLowerCase().includes(q) ||
        x.category.toLowerCase().includes(q) ||
        (x.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [inventory, prodSearch]);

  const selectedProduct = useMemo(
    () => inventory.find((x) => x.id === selectedProdId) || null,
    [inventory, selectedProdId]
  );

  useEffect(() => {
    if (selectedProduct && selectedProduct.unitsPerPack && selectedProduct.unitsPerPack > 1) {
      setQtyAsPacks(true);
    } else {
      setQtyAsPacks(false);
    }
  }, [selectedProduct]);

  if (!open) return null;

  const handleAddStageItem = () => {
    if (!selectedProduct) {
      onToast('error', 'Selecciona un producto para añadir a la carga');
      return;
    }
    const rawQty = parseNum(qtyStr);
    if (!rawQty || rawQty <= 0) {
      onToast('error', 'Ingresa una cantidad mayor a 0');
      return;
    }
    const baseQty =
      qtyAsPacks && selectedProduct.unitsPerPack && selectedProduct.unitsPerPack > 1
        ? +(rawQty * selectedProduct.unitsPerPack).toFixed(3)
        : +rawQty.toFixed(3);

    setStagedItems((prev) => {
      const existingIdx = prev.findIndex((p) => p.productId === selectedProduct.id);
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          loadedQty: +(next[existingIdx].loadedQty + baseQty).toFixed(3),
        };
        return next;
      }
      return [
        ...prev,
        {
          productId: selectedProduct.id,
          name: selectedProduct.name,
          category: selectedProduct.category,
          unit: normalizeUnitType(selectedProduct.unit),
          ...(selectedProduct.packName ? { packName: selectedProduct.packName } : {}),
          ...(selectedProduct.unitsPerPack && selectedProduct.unitsPerPack > 1
            ? { unitsPerPack: selectedProduct.unitsPerPack }
            : {}),
          loadedQty: baseQty,
          salePrice: selectedProduct.salePrice,
        },
      ];
    });
    setSelectedProdId('');
    setProdSearch('');
    setQtyStr('1');
  };

  const handleLoadTopAvailable = () => {
    const withStock = inventory.filter((x) => x.quantity > 0).slice(0, 10);
    if (!withStock.length) {
      onToast('warning', 'No hay productos con existencia positiva en inventario');
      return;
    }
    setStagedItems(
      withStock.map((p) => {
        const defaultQty =
          p.unitsPerPack && p.unitsPerPack > 1
            ? Math.min(p.quantity, p.unitsPerPack)
            : Math.min(p.quantity, p.unit === 'Kg' ? 5 : 10);
        return {
          productId: p.id,
          name: p.name,
          category: p.category,
          unit: normalizeUnitType(p.unit),
          ...(p.packName ? { packName: p.packName } : {}),
          ...(p.unitsPerPack && p.unitsPerPack > 1 ? { unitsPerPack: p.unitsPerPack } : {}),
          loadedQty: +defaultQty.toFixed(3),
          salePrice: p.salePrice,
        };
      })
    );
    onToast('info', `Cargados ${withStock.length} productos disponibles. Ajusta las cantidades antes de iniciar.`);
  };

  const stagedTotalUsd = +stagedItems.reduce((s, i) => s + i.loadedQty * i.salePrice, 0).toFixed(2);

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (stagedItems.length === 0) {
      onToast('error', 'Agrega al menos un producto a tu carga del día');
      return;
    }
    setSubmitting(true);
    try {
      await onCreateLoadout({
        routeLabel: routeLabel.trim() || 'Ruta / Puesto del Día',
        items: stagedItems,
        notes: notes.trim() || undefined,
      });
      setStagedItems([]);
      setNotes('');
    } catch {
      // handled by parent
    } finally {
      setSubmitting(false);
    }
  };

  const liquidationMetrics = (() => {
    if (!activeLoadout) {
      return { totalSoldUsd: 0, totalReturnedUsd: 0, finalItems: [] as RouteLoadoutItem[] };
    }
    let totalSoldUsd = 0;
    let totalReturnedUsd = 0;
    const finalItems: RouteLoadoutItem[] = activeLoadout.items.map((it) => {
      const rawRet = parseNum(returnedById[it.productId] ?? '0');
      const clampedRet = Math.max(0, Math.min(it.loadedQty, +rawRet.toFixed(3)));
      const soldQty = Math.max(0, +(it.loadedQty - clampedRet).toFixed(3));
      totalSoldUsd += soldQty * it.salePrice;
      totalReturnedUsd += clampedRet * it.salePrice;
      return {
        ...it,
        returnedQty: clampedRet,
      };
    });
    return {
      totalSoldUsd: +totalSoldUsd.toFixed(2),
      totalReturnedUsd: +totalReturnedUsd.toFixed(2),
      finalItems,
    };
  })();

  const handleSubmitLiquidation = async () => {
    if (!activeLoadout) return;
    const cashUsd = Math.max(0, +parseNum(cashCollectedStr).toFixed(2));
    setSubmitting(true);
    try {
      await onCloseLoadout({
        loadoutId: activeLoadout.id,
        items: liquidationMetrics.finalItems,
        totalSoldUsd: liquidationMetrics.totalSoldUsd,
        totalReturnedUsd: liquidationMetrics.totalReturnedUsd,
        cashCollectedUsd: cashUsd,
        notes: closingNotes.trim() || undefined,
      });
    } catch {
      // handled by parent
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-3xl theme-modal border rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-card-muted)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-primary)] text-white flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[var(--text-primary)] truncate">
                Carga del Día y Liquidación de Ruta
              </h2>
              <p className="text-xs text-[var(--text-secondary)] truncate">
                {activeLoadout
                  ? `Activa: ${activeLoadout.routeLabel} · ${activeLoadout.openedDateStr} ${activeLoadout.openedTimeStr}`
                  : 'Registra la mercancía que sale en carro, carrito o puesto móvil'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {closedLoadouts.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHistory((p) => !p)}
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  showHistory
                    ? 'theme-pill-active border-[var(--accent-primary)]'
                    : 'theme-btn-outline'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Historial ({closedLoadouts.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              aria-label="Cerrar carga de ruta"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1">
          {showHistory ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Rutas Liquidadas</h3>
                <button
                  type="button"
                  onClick={() => setShowHistory(false)}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Volver
                </button>
              </div>
              {closedLoadouts.map((r) => {
                const diffUsd = +((r.cashCollectedUsd || 0) - (r.totalSoldUsd || 0)).toFixed(2);
                return (
                  <div
                    key={r.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-[var(--text-primary)]">{r.routeLabel}</p>
                        <p className="text-[var(--text-secondary)]">
                          {r.staffName} · Abierta {r.openedDateStr} {r.openedTimeStr} · Cerrada{' '}
                          {r.closedTimeStr || '--'}
                        </p>
                      </div>
                      {currentStaff.role === 'admin' && onDeleteLoadout && (
                        <button
                          type="button"
                          onClick={() => void onDeleteLoadout(r.id)}
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-50"
                          aria-label="Eliminar registro de ruta"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono-num">
                      <div className="bg-[var(--bg-card)] rounded-lg border border-[var(--border-subtle)] p-2">
                        <span className="block text-[10px] font-sans text-[var(--text-muted)]">Cargado</span>
                        <strong className="text-[var(--text-primary)]">{formatUsd(r.totalLoadedUsd)}</strong>
                      </div>
                      <div className="bg-[var(--bg-card)] rounded-lg border border-[var(--border-subtle)] p-2">
                        <span className="block text-[10px] font-sans text-[var(--text-muted)]">Vendido</span>
                        <strong className="text-emerald-700">
                          {formatUsd(r.totalSoldUsd || 0)}
                        </strong>
                      </div>
                      <div className="bg-[var(--bg-card)] rounded-lg border border-[var(--border-subtle)] p-2">
                        <span className="block text-[10px] font-sans text-[var(--text-muted)]">Devuelto</span>
                        <strong className="text-[var(--text-secondary)]">
                          {formatUsd(r.totalReturnedUsd || 0)}
                        </strong>
                      </div>
                      <div className="bg-[var(--bg-card)] rounded-lg border border-[var(--border-subtle)] p-2">
                        <span className="block text-[10px] font-sans text-[var(--text-muted)]">Entregado</span>
                        <strong
                          className={
                            Math.abs(diffUsd) < 0.05 ? 'text-emerald-700' : 'text-amber-700'
                          }
                        >
                          {formatUsd(r.cashCollectedUsd || 0)}
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : activeLoadout ? (
            <div className="space-y-4">
              {/* Summary banner */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-medium text-slate-500">Mercancía Cargada</p>
                  <p className="text-base font-bold font-mono-num text-slate-900 mt-0.5">
                    {formatUsd(activeLoadout.totalLoadedUsd)}
                  </p>
                  <p className="text-[11px] font-mono-num text-slate-500">
                    {formatBs(activeLoadout.totalLoadedUsd, rate)}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <p className="text-[11px] font-medium text-emerald-800">Vendido (Liquidación)</p>
                  <p className="text-base font-bold font-mono-num text-emerald-700 mt-0.5">
                    {formatUsd(liquidationMetrics.totalSoldUsd)}
                  </p>
                  <p className="text-[11px] font-mono-num text-emerald-700/80">
                    {formatBs(liquidationMetrics.totalSoldUsd, rate)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-[11px] font-medium text-slate-500">Sobrante / Retorna</p>
                  <p className="text-base font-bold font-mono-num text-slate-800 mt-0.5">
                    {formatUsd(liquidationMetrics.totalReturnedUsd)}
                  </p>
                  <p className="text-[11px] font-mono-num text-slate-500">
                    {formatBs(liquidationMetrics.totalReturnedUsd, rate)}
                  </p>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                  <p className="text-[11px] font-medium text-blue-900">Responsable</p>
                  <p className="text-sm font-bold text-blue-950 truncate mt-0.5">
                    {activeLoadout.staffName}
                  </p>
                  <p className="text-[11px] text-blue-800 truncate">{activeLoadout.routeLabel}</p>
                </div>
              </div>

              {/* Per-product check list */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">
                    Conciliación por Producto
                  </h3>
                  <span className="text-xs text-slate-500">
                    Indica el sobrante físico que regresa al cierre
                  </span>
                </div>

                <div className="space-y-2">
                  {activeLoadout.items.map((it) => {
                    const soldApp = soldSinceLoadoutByName.get(it.name.trim().toLowerCase()) || 0;
                    const retVal = Math.max(
                      0,
                      Math.min(it.loadedQty, parseNum(returnedById[it.productId] ?? '0'))
                    );
                    const soldFinal = Math.max(0, +(it.loadedQty - retVal).toFixed(3));
                    const packStr = formatPackBreakdown(
                      it.loadedQty,
                      it.unit,
                      it.unitsPerPack,
                      it.packName
                    );

                    return (
                      <div
                        key={it.productId}
                        className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-slate-900 truncate">{it.name}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Cargado:{' '}
                            <strong className="font-mono-num text-slate-800">
                              {formatQtyWithUnit(it.loadedQty, it.unit)}
                            </strong>
                            {packStr ? ` (${packStr})` : ''} · Ventas en Caja:{' '}
                            <strong className="font-mono-num text-blue-700">
                              {formatQtyWithUnit(soldApp, it.unit)}
                            </strong>
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="w-28">
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              Sobrante ({it.unit})
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={returnedById[it.productId] ?? '0'}
                              onChange={(e) =>
                                setReturnedById((prev) => ({
                                  ...prev,
                                  [it.productId]: e.target.value,
                                }))
                              }
                              className="w-full min-h-[40px] px-2.5 rounded-lg border theme-input text-sm font-mono-num font-semibold"
                            />
                          </div>
                          <div className="text-right min-w-[92px]">
                            <span className="block text-[11px] text-[var(--text-muted)]">Vendido</span>
                            <span className="block text-xs font-mono-num font-bold text-emerald-700">
                              {formatQtyWithUnit(soldFinal, it.unit)}
                            </span>
                            <span className="block text-xs font-mono-num font-bold text-[var(--text-primary)]">
                              {formatUsd(soldFinal * it.salePrice)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Liquidation confirmation inputs */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      Total recaudado / entregado ($)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={cashCollectedStr}
                      onChange={(e) => setCashCollectedStr(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border theme-input text-sm font-mono-num font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      Nota de liquidación (opcional)
                    </label>
                    <input
                      type="text"
                      value={closingNotes}
                      onChange={(e) => setClosingNotes(e.target.value)}
                      placeholder="Ej. Todo cuadrado, 2 botellas dañadas"
                      className="w-full min-h-[44px] px-3 rounded-xl border theme-input text-sm"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSubmitLiquidation()}
                  className="w-full min-h-[48px] rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-60 inline-flex items-center justify-center gap-2 tap-feedback"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{submitting ? 'Liquidando ruta…' : 'Cerrar y Liquidar Ruta del Día'}</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitCreate} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nombre de ruta o puesto
                  </label>
                  <input
                    type="text"
                    value={routeLabel}
                    onChange={(e) => setRouteLabel(e.target.value)}
                    placeholder="Ej. Camión Ruta Norte / Puesto Plaza"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Observación de salida (opcional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Cava con hielo y 2 cajas extras"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              {/* Add item to loadout */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                    <ClipboardList className="w-4 h-4 text-[var(--accent-text)]" />
                    Añadir productos a la carga
                  </span>
                  <button
                    type="button"
                    onClick={handleLoadTopAvailable}
                    className="text-xs font-semibold text-[var(--accent-text)] hover:underline"
                  >
                    + Cargar productos con stock rápido
                  </button>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    placeholder="Buscar producto para cargar..."
                    className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border theme-input text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-6">
                    <select
                      value={selectedProdId}
                      onChange={(e) => setSelectedProdId(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border theme-input text-sm"
                    >
                      <option value="">-- Selecciona producto --</option>
                      {filteredProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} · Stock: {formatQtyWithUnit(p.quantity, p.unit)} ·{' '}
                          {formatUsd(p.salePrice)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-medium text-[var(--text-secondary)]">Cantidad</span>
                      {selectedProduct?.unitsPerPack && selectedProduct.unitsPerPack > 1 && (
                        <button
                          type="button"
                          onClick={() => setQtyAsPacks((prev) => !prev)}
                          className="text-[11px] font-bold text-[var(--accent-text)] hover:underline"
                        >
                          {qtyAsPacks
                            ? `En ${selectedProduct.packName || 'Cajas'}`
                            : `En ${selectedProduct.unit}`}
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={qtyStr}
                      onChange={(e) => setQtyStr(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border theme-input text-sm font-mono-num"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <button
                      type="button"
                      onClick={handleAddStageItem}
                      className="w-full min-h-[44px] px-3 rounded-xl theme-btn-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 tap-feedback"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Agregar</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Staged list */}
              {stagedItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500">
                  <Package className="w-6 h-6 mx-auto text-slate-400 mb-1.5" />
                  Aún no has añadido mercancía a la carga de ruta.
                </div>
              ) : (
                <div className="space-y-2">
                  {stagedItems.map((it) => {
                    const packStr = formatPackBreakdown(
                      it.loadedQty,
                      it.unit,
                      it.unitsPerPack,
                      it.packName
                    );
                    return (
                      <div
                        key={it.productId}
                        className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">{it.name}</p>
                          <p className="text-xs text-slate-500">
                            {formatQtyWithUnit(it.loadedQty, it.unit)}
                            {packStr ? ` (${packStr})` : ''} · {formatUsd(it.salePrice)} c/u ={' '}
                            <strong className="font-mono-num text-slate-800">
                              {formatUsd(it.loadedQty * it.salePrice)}
                            </strong>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setStagedItems((prev) =>
                              prev.filter((p) => p.productId !== it.productId)
                            )
                          }
                          className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                          aria-label={`Quitar ${it.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-sm">
                    <span className="font-semibold text-slate-700">Total mercancía cargada:</span>
                    <span className="font-mono-num font-bold text-slate-900">
                      {formatUsd(stagedTotalUsd)} ({formatBs(stagedTotalUsd, rate)})
                    </span>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || stagedItems.length === 0}
                className="w-full min-h-[48px] rounded-xl theme-btn-primary text-sm font-bold disabled:opacity-60 inline-flex items-center justify-center gap-2 tap-feedback"
              >
                <Truck className="w-4 h-4" />
                <span>{submitting ? 'Registrando carga…' : 'Iniciar Carga del Día en Ruta'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
