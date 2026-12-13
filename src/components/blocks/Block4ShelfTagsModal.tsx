import React, { useMemo, useState } from 'react';
import { Check, Download, Printer, Search, Tag, X } from 'lucide-react';
import { InventoryItem } from '../../types';
import { QUALITY_TIER_META } from '../../utils/block4Logic';
import { formatBs, formatUsd } from '../../utils/format';
import {
  generateShelfPriceTagsPdf,
  ShelfTagSize,
  triggerBlobDownload,
} from '../../utils/pdfExport';

interface Block4ShelfTagsModalProps {
  open: boolean;
  businessName: string;
  rate: number;
  inventory: InventoryItem[];
  initialSelectedIds?: string[];
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

export const Block4ShelfTagsModal: React.FC<Block4ShelfTagsModalProps> = ({
  open,
  businessName,
  rate,
  inventory,
  initialSelectedIds,
  onClose,
  onToast,
}) => {
  const pricedItems = useMemo(
    () => inventory.filter((item) => item.salePrice > 0),
    [inventory]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialSelectedIds && initialSelectedIds.length > 0
      ? initialSelectedIds
      : pricedItems.slice(0, 12).map((i) => i.id)
  );
  const [search, setSearch] = useState('');
  const [tagSize, setTagSize] = useState<ShelfTagSize>('medium');

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pricedItems;
    return pricedItems.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        (i.barcode || '').toLowerCase().includes(q)
    );
  }, [pricedItems, search]);

  const selectedItems = useMemo(() => {
    const set = new Set(selectedIds);
    return pricedItems.filter((i) => set.has(i.id));
  }, [pricedItems, selectedIds]);

  if (!open) return null;

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleExportPdf = () => {
    if (selectedItems.length === 0) {
      onToast('warning', 'Selecciona al menos un producto para generar habladores.');
      return;
    }
    const { blob, filename } = generateShelfPriceTagsPdf({
      businessName,
      rate,
      items: selectedItems,
      size: tagSize,
    });
    triggerBlobDownload(blob, filename);
    onToast('success', `${selectedItems.length} hablador(es) listos en PDF.`);
  };

  const handlePrintNow = () => {
    if (selectedItems.length === 0) {
      onToast('warning', 'Selecciona al menos un producto para imprimir.');
      return;
    }
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-4xl max-h-[92vh] theme-modal rounded-t-3xl sm:rounded-2xl border shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 py-3.5 theme-modal-header flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Tag className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">
                Habladores y Etiquetas de Anaquel ($ y Bs)
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                Precios anclados en USD con conversión en vivo a Bs · Tasa actual: {rate.toFixed(2)} Bs/$
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar habladores"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-y-auto flex-1">
          {/* Left selector */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filtrar productos…"
                  className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl border theme-input text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => setSelectedIds(filteredItems.map((i) => i.id))}
                className="min-h-[38px] px-2.5 rounded-xl border theme-btn-outline text-[11px] font-semibold whitespace-nowrap"
              >
                Todos
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="min-h-[38px] px-2.5 rounded-xl border theme-btn-outline text-[11px] font-semibold whitespace-nowrap"
              >
                Limpiar
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-600">Tamaño:</span>
              {(
                [
                  ['compact', 'Compacto (3x5)'],
                  ['medium', 'Mediano (2x4)'],
                  ['large', 'Grande Promo (2x3)'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTagSize(id)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                    tagSize === id ? 'theme-pill-active' : 'theme-btn-outline'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="max-h-[320px] overflow-y-auto rounded-xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
              {filteredItems.map((item) => {
                const checked = selectedIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleId(item.id)}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors ${
                      checked ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 truncate">{item.name}</p>
                      <p className="text-[10px] font-mono-num text-slate-500">
                        {formatUsd(item.salePrice)} · {formatBs(item.salePrice, rate)}
                      </p>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        checked
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
              {filteredItems.length === 0 && (
                <p className="p-4 text-center text-xs text-slate-500">
                  No hay productos con precio configurado.
                </p>
              )}
            </div>
          </div>

          {/* Right live preview */}
          <div className="lg:col-span-7 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-800">
                Vista Previa de Habladores ({selectedItems.length} seleccionados)
              </p>
              <span className="text-[11px] text-slate-500">Formato Carta listo para cortar</span>
            </div>

            {selectedItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
                Marca productos en la lista para ver sus habladores en $ y Bs.
              </div>
            ) : (
              <div
                className={`grid gap-2.5 max-h-[380px] overflow-y-auto p-1 ${
                  tagSize === 'compact' ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
                }`}
              >
                {selectedItems.map((item) => {
                  const tier = item.qualityTier ? QUALITY_TIER_META[item.qualityTier] : null;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border-2 border-slate-300 bg-white overflow-hidden shadow-xs flex flex-col justify-between"
                    >
                      <div className="bg-blue-700 text-white px-2.5 py-1 flex items-center justify-between gap-1 text-[10px] font-bold">
                        <span className="truncate">{businessName}</span>
                        {tier && (
                          <span className="px-1.5 py-0.5 rounded bg-white/20 uppercase text-[9px]">
                            {tier.label}
                          </span>
                        )}
                      </div>
                      <div className="p-2.5 space-y-1">
                        <p className="text-xs font-extrabold text-slate-900 line-clamp-2 leading-tight">
                          {item.name}
                        </p>
                        <div className="flex items-baseline justify-between gap-1 pt-1">
                          <span className="text-xl font-black font-mono-num text-slate-950">
                            {formatUsd(item.salePrice)}
                          </span>
                          <span className="text-[10px] font-semibold text-slate-500">
                            / {item.unit}
                          </span>
                        </div>
                        <p className="text-xs font-extrabold font-mono-num text-blue-700">
                          {formatBs(item.salePrice, rate)}
                        </p>
                      </div>
                      <div className="px-2.5 py-1 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[9px] text-slate-500">
                        <span className="truncate">
                          {item.unitsPerPack && item.unitsPerPack > 1 && item.packPrice
                            ? `${item.packName || 'Caja'} (${item.unitsPerPack}): ${formatUsd(
                                item.packPrice
                              )}`
                            : item.category}
                        </span>
                        {item.barcode && <span className="font-mono-num">{item.barcode}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-card-muted)] flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 rounded-xl border theme-btn-outline text-xs font-semibold"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={handlePrintNow}
            className="min-h-[42px] px-4 rounded-xl border theme-btn-outline text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="min-h-[42px] px-4 rounded-xl theme-btn-primary text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>Descargar PDF (Carta)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
