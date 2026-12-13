import React, { useMemo, useState } from 'react';
import {
  Check,
  MessageCircle,
  PackageCheck,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { ReturnableLoan, ReturnablePartyType } from '../../types';
import { computeReturnablesSummary } from '../../utils/block4Logic';
import { formatUsd } from '../../utils/format';
import { buildWhatsappUrl } from '../../utils/invoiceUtils';

interface Block4ReturnablesModalProps {
  open: boolean;
  businessName: string;
  loans: ReturnableLoan[];
  isAdmin: boolean;
  onCreateLoan: (params: {
    partyType: ReturnablePartyType;
    partyName: string;
    phone?: string;
    itemType: string;
    qtyLoaned: number;
    depositUsd?: number;
    notes?: string;
  }) => Promise<void>;
  onRecordReturn: (loan: ReturnableLoan, addReturnedQty: number) => Promise<void>;
  onDeleteLoan: (id: string) => Promise<void>;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

const PRESET_CONTAINERS = [
  'Envase Vidrio (Cerveza / Refresco)',
  'Cesta Plástica (30/24 unid.)',
  'Botellón de Agua (20L)',
  'Gavera / Caja Retornable',
];

export const Block4ReturnablesModal: React.FC<Block4ReturnablesModalProps> = ({
  open,
  businessName,
  loans,
  isAdmin,
  onCreateLoan,
  onRecordReturn,
  onDeleteLoan,
  onClose,
  onToast,
}) => {
  const [partyType, setPartyType] = useState<ReturnablePartyType>('client');
  const [partyName, setPartyName] = useState('');
  const [phone, setPhone] = useState('');
  const [itemType, setItemType] = useState(PRESET_CONTAINERS[0]);
  const [qtyStr, setQtyStr] = useState('1');
  const [depositStr, setDepositStr] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');

  const summary = useMemo(() => computeReturnablesSummary(loans), [loans]);

  const visibleLoans = useMemo(() => {
    if (filter === 'pending') {
      return loans.filter((l) => l.status !== 'returned' && l.qtyLoaned - l.qtyReturned > 0);
    }
    return loans;
  }, [loans, filter]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.max(0, Math.round(Number(qtyStr) || 0));
    const deposit = Math.max(0, Number(depositStr.replace(',', '.')) || 0);
    if (!partyName.trim() || qty <= 0) {
      onToast('error', 'Indica el nombre y la cantidad de envases/cestas.');
      return;
    }
    setSaving(true);
    try {
      await onCreateLoan({
        partyType,
        partyName: partyName.trim(),
        phone: phone.trim() || undefined,
        itemType: itemType.trim() || 'Envase / Cesta',
        qtyLoaned: qty,
        depositUsd: deposit > 0 ? deposit : undefined,
        notes: notes.trim() || undefined,
      });
      setPartyName('');
      setPhone('');
      setQtyStr('1');
      setDepositStr('');
      setNotes('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-2xl max-h-[92vh] theme-modal rounded-t-3xl sm:rounded-2xl border shadow-2xl overflow-hidden flex flex-col">
        <div className="px-4 py-3.5 theme-modal-header flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <RefreshCw className="w-4 h-4 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">Control de Envases y Cestas Prestadas</h3>
              <p className="text-[11px] text-slate-300 truncate">
                Clientes: {summary.pendingClientUnits} por devolver · Proveedores:{' '}
                {summary.pendingSupplierUnits} pendientes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar control de envases"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* Summary KPI strip */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-sky-50 border border-sky-200 p-2.5">
              <p className="text-[10px] font-semibold text-sky-800">En Clientes</p>
              <p className="text-base font-black font-mono-num text-sky-900">
                {summary.pendingClientUnits}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5">
              <p className="text-[10px] font-semibold text-amber-800">De Proveedores</p>
              <p className="text-base font-black font-mono-num text-amber-900">
                {summary.pendingSupplierUnits}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5">
              <p className="text-[10px] font-semibold text-emerald-800">Depósitos ($)</p>
              <p className="text-base font-black font-mono-num text-emerald-900">
                {formatUsd(summary.totalDepositsUsd)}
              </p>
            </div>
          </div>

          {/* Add Loan Form */}
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">Registrar Préstamo de Envases</p>
              <div className="inline-flex rounded-lg border theme-pill-group p-0.5">
                <button
                  type="button"
                  onClick={() => setPartyType('client')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                    partyType === 'client' ? 'theme-pill-active' : 'theme-pill'
                  }`}
                >
                  A Cliente
                </button>
                <button
                  type="button"
                  onClick={() => setPartyType('supplier')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                    partyType === 'supplier' ? 'theme-pill-active' : 'theme-pill'
                  }`}
                >
                  De Proveedor
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={partyName}
                onChange={(e) => setPartyName(e.target.value)}
                placeholder={
                  partyType === 'client' ? 'Nombre del cliente' : 'Nombre del proveedor / ruta'
                }
                className="min-h-[40px] px-3 py-1.5 rounded-xl border theme-input text-xs"
              />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="WhatsApp (opcional)"
                className="min-h-[40px] px-3 py-1.5 rounded-xl border theme-input text-xs"
              />
            </div>

            <div className="grid grid-cols-12 gap-2">
              <select
                value={PRESET_CONTAINERS.includes(itemType) ? itemType : 'custom'}
                onChange={(e) => {
                  if (e.target.value !== 'custom') setItemType(e.target.value);
                  else setItemType('');
                }}
                className="col-span-6 min-h-[40px] px-2.5 py-1.5 rounded-xl border theme-input text-xs"
              >
                {PRESET_CONTAINERS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
                <option value="custom">Otro tipo…</option>
              </select>
              <input
                type="number"
                min={1}
                value={qtyStr}
                onChange={(e) => setQtyStr(e.target.value)}
                placeholder="Cant."
                className="col-span-3 min-h-[40px] px-2.5 py-1.5 rounded-xl border theme-input text-xs font-mono-num"
              />
              <input
                type="text"
                inputMode="decimal"
                value={depositStr}
                onChange={(e) => setDepositStr(e.target.value)}
                placeholder="Depósito $"
                className="col-span-3 min-h-[40px] px-2.5 py-1.5 rounded-xl border theme-input text-xs font-mono-num"
              />
            </div>

            {!PRESET_CONTAINERS.includes(itemType) && (
              <input
                type="text"
                value={itemType}
                onChange={(e) => setItemType(e.target.value)}
                placeholder="Describe el envase o cesta…"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border theme-input text-xs"
              />
            )}

            <div className="flex gap-2">
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Nota (ej. Gavera Polar negra / Devuelve el lunes)"
                className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl border theme-input text-xs"
              />
              <button
                type="submit"
                disabled={saving}
                className="min-h-[38px] px-4 rounded-xl theme-btn-primary text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{saving ? 'Guardando…' : 'Registrar'}</span>
              </button>
            </div>
          </form>

          {/* List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">
                Movimientos ({visibleLoans.length})
              </p>
              <div className="inline-flex rounded-lg border theme-pill-group p-0.5">
                <button
                  type="button"
                  onClick={() => setFilter('pending')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                    filter === 'pending' ? 'theme-pill-active' : 'theme-pill'
                  }`}
                >
                  Pendientes ({summary.pendingRecordsCount})
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                    filter === 'all' ? 'theme-pill-active' : 'theme-pill'
                  }`}
                >
                  Todos ({loans.length})
                </button>
              </div>
            </div>

            {visibleLoans.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No hay envases o cestas pendientes por devolver.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-white">
                {visibleLoans.map((loan) => {
                  const remaining = Math.max(0, loan.qtyLoaned - loan.qtyReturned);
                  const isDone = remaining === 0 || loan.status === 'returned';
                  const waText = `Hola ${loan.partyName}, te saludamos de ${businessName}. Te recordamos amablemente que tienes ${remaining} ${loan.itemType} prestado(s) desde el ${loan.dateStr}. ¡Gracias!`;
                  return (
                    <div
                      key={loan.id}
                      className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              loan.partyType === 'client'
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {loan.partyType === 'client' ? 'Cliente' : 'Proveedor'}
                          </span>
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {loan.partyName}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono-num ${
                              isDone
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {isDone ? 'Devuelto' : `Faltan ${remaining} de ${loan.qtyLoaned}`}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 truncate">
                          {loan.itemType} · {loan.dateStr}
                          {loan.depositUsd && loan.depositUsd > 0
                            ? ` · Depósito: ${formatUsd(loan.depositUsd)}`
                            : ''}
                          {loan.notes ? ` · ${loan.notes}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isDone && (
                          <>
                            <button
                              type="button"
                              onClick={() => void onRecordReturn(loan, 1)}
                              className="min-h-[34px] px-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100"
                            >
                              +1 Devuelto
                            </button>
                            <button
                              type="button"
                              onClick={() => void onRecordReturn(loan, remaining)}
                              className="min-h-[34px] px-2.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 inline-flex items-center gap-1"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              <span>Todo</span>
                            </button>
                            {loan.phone && (
                              <a
                                href={buildWhatsappUrl(loan.phone, waText)}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Recordar por WhatsApp a ${loan.partyName}`}
                                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </>
                        )}
                        {isDone && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 px-2">
                            <Check className="w-3.5 h-3.5" /> Cerrado
                          </span>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => void onDeleteLoan(loan.id)}
                            aria-label="Eliminar registro"
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
