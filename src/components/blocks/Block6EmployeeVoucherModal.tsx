import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, HardHat, LockKeyhole, X } from 'lucide-react';
import { CartLine, EmployeeLedgerEntry, InventoryItem, StaffMember } from '../../types';
import {
  computeEmployeePayrollBalances,
  computeEmployeeVoucherLine,
  getRoleLabel,
} from '../../utils/block6Logic';
import { formatBs, formatNum, formatUsd } from '../../utils/format';

interface Block6EmployeeVoucherModalProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartLine[];
  inventory: InventoryItem[];
  staffList: StaffMember[];
  employeeLedger: EmployeeLedgerEntry[];
  rate: number;
  currentStaff: StaffMember;
  onConfirmVoucher: (params: {
    staff: StaffMember;
    voucherLines: CartLine[];
    totalUsd: number;
    notes: string;
  }) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

export const Block6EmployeeVoucherModal: React.FC<Block6EmployeeVoucherModalProps> = ({
  isOpen,
  onClose,
  cart,
  inventory,
  staffList,
  employeeLedger,
  rate,
  currentStaff,
  onConfirmVoucher,
  onNotify,
}) => {
  const eligibleStaff = useMemo(
    () => staffList.filter((s) => !s.isOwner || staffList.length === 1),
    [staffList]
  );

  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [pin, setPin] = useState('');
  const [notes, setNotes] = useState('');
  const [pinError, setPinError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const def =
        eligibleStaff.find((s) => s.id === currentStaff.id) ||
        eligibleStaff[0] ||
        staffList[0];
      setSelectedStaffId(def?.id || '');
      setPin('');
      setNotes('');
      setPinError('');
    }
  }, [isOpen, eligibleStaff, currentStaff.id, staffList]);

  const balances = useMemo(
    () => computeEmployeePayrollBalances(staffList, employeeLedger),
    [staffList, employeeLedger]
  );

  const selectedStaff = useMemo(
    () => staffList.find((s) => s.id === selectedStaffId) || null,
    [staffList, selectedStaffId]
  );

  const selectedBalance = useMemo(
    () => balances.find((b) => b.staff.id === selectedStaffId) || null,
    [balances, selectedStaffId]
  );

  const computedItems = useMemo(() => {
    return cart.map((line) => {
      if (line.productId === 'c' || line.productId === 'unk') {
        return {
          original: line,
          ok: false,
          reason: 'Solo aplica a productos del inventario con costo registrado.',
          voucherUnitPrice: 0,
          subtotal: 0,
          costPrice: 0,
        };
      }
      const invItem = inventory.find((p) => p.id === line.productId);
      const res = computeEmployeeVoucherLine({
        costPrice: invItem?.costPrice ?? 0,
        quantity: line.quantity,
      });
      return {
        original: line,
        ok: res.ok,
        reason: res.reason,
        voucherUnitPrice: res.voucherUnitPriceUsd,
        subtotal: res.subtotalUsd,
        costPrice: res.baseCostUnitUsd,
      };
    });
  }, [cart, inventory]);

  if (!isOpen) return null;

  const invalidLines = computedItems.filter((x) => !x.ok);
  const validLines = computedItems.filter((x) => x.ok);
  const totalUsd = +validLines.reduce((s, x) => s + x.subtotal, 0).toFixed(2);
  const totalBs = +(totalUsd * rate).toFixed(2);

  const remainingCredit = selectedBalance?.remainingCreditUsd ?? null;
  const exceedsCreditLimit =
    remainingCredit !== null && totalUsd > remainingCredit + 0.001;

  const canConfirm =
    Boolean(selectedStaff) &&
    cart.length > 0 &&
    invalidLines.length === 0 &&
    totalUsd > 0 &&
    !exceedsCreditLimit &&
    !submitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaff || !canConfirm) return;

    if (pin.trim() !== selectedStaff.pin) {
      setPinError(
        `PIN incorrecto. Debe ingresar su PIN personal el trabajador (${selectedStaff.name}).`
      );
      return;
    }

    const voucherLines: CartLine[] = validLines.map((x) => ({
      ...x.original,
      unitPrice: x.voucherUnitPrice,
      subtotal: x.subtotal,
    }));

    setSubmitting(true);
    try {
      await onConfirmVoucher({
        staff: selectedStaff,
        voucherLines,
        totalUsd,
        notes: notes.trim(),
      });
      onClose();
    } catch {
      onNotify('error', 'No se pudo registrar el vale de empleado.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voucher-modal-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center">
              <HardHat className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="voucher-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                👷 Vale Empleado (Costo + 5%)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Descuenta inventario al costo + 5% administrativo y se descuenta de nómina
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal de vale empleado"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          <div>
            <label
              htmlFor="voucher-staff-select"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Trabajador que retira la mercancía
            </label>
            <select
              id="voucher-staff-select"
              value={selectedStaffId}
              onChange={(e) => {
                setSelectedStaffId(e.target.value);
                setPinError('');
              }}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              {staffList.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} ({getRoleLabel(st.role, st.isOwner)})
                </option>
              ))}
            </select>
          </div>

          {selectedBalance && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Vales + Adelantos</p>
                <p className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                  {formatUsd(selectedBalance.vouchersUsd + selectedBalance.advancesUsd)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Límite de Crédito</p>
                <p className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-100">
                  {selectedBalance.creditLimitUsd > 0
                    ? formatUsd(selectedBalance.creditLimitUsd)
                    : 'Sin tope'}
                </p>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Cupo Disponible</p>
                <p
                  className={`text-sm font-bold font-mono-num ${
                    exceedsCreditLimit
                      ? 'text-rose-600'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {remainingCredit === null ? 'Ilimitado' : formatUsd(remainingCredit)}
                </p>
              </div>
            </div>
          )}

          {invalidLines.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/30 p-3 text-xs text-rose-800 dark:text-rose-200 space-y-1">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Hay ítems sin Costo de Compra registrado:</span>
              </div>
              {invalidLines.map((x, idx) => (
                <p key={idx} className="pl-5">
                  • {x.original.customName || x.original.description}: {x.reason}
                </p>
              ))}
              <p className="pl-5 text-[11px] opacity-90">
                Retira estos ítems del carrito o regístrales un Costo de Compra en Inventarios.
              </p>
            </div>
          )}

          {exceedsCreditLimit && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/30 p-3 text-xs font-semibold text-rose-800 dark:text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                El monto ({formatUsd(totalUsd)}) supera el límite de crédito disponible para{' '}
                {selectedStaff?.name} ({formatUsd(remainingCredit || 0)}).
              </span>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
            <div className="bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Cálculo al Costo de Compra + 5%
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-44 overflow-y-auto">
              {computedItems.map((item, i) => (
                <div key={i} className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {item.original.customName || item.original.description}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                      {formatNum(item.original.quantity, item.original.quantity % 1 !== 0 ? 3 : 0)}{' '}
                      {item.original.unit} · Costo {formatUsd(item.costPrice)} → Vale{' '}
                      {formatUsd(item.voucherUnitPrice)}
                    </p>
                  </div>
                  <span
                    className={`font-bold font-mono-num shrink-0 ${
                      item.ok ? 'text-slate-900 dark:text-slate-100' : 'text-rose-600'
                    }`}
                  >
                    {item.ok ? formatUsd(item.subtotal) : 'Sin costo'}
                  </span>
                </div>
              ))}
            </div>
            <div className="bg-amber-50/70 dark:bg-amber-950/25 px-3.5 py-2.5 flex items-center justify-between border-t border-slate-200 dark:border-slate-700">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Total Vale a Descontar
              </span>
              <div className="text-right font-mono-num">
                <p className="text-base font-extrabold text-amber-700 dark:text-amber-400">
                  {formatUsd(totalUsd)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {formatBs(totalUsd, rate)}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="voucher-pin-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                PIN de 4 dígitos de {selectedStaff?.name || 'Empleado'}
              </label>
              <div className="relative">
                <LockKeyhole className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="voucher-pin-input"
                  type="password"
                  inputMode="numeric"
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value);
                    setPinError('');
                  }}
                  placeholder="PIN del empleado"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-slate-100"
                />
              </div>
              {pinError && <p className="text-xs font-semibold text-rose-600 mt-1">{pinError}</p>}
            </div>

            <div>
              <label
                htmlFor="voucher-notes-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Nota opcional
              </label>
              <input
                id="voucher-notes-input"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={120}
                placeholder="Ej: Almuerzo / Mercado semanal"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!canConfirm}
              className="min-h-[44px] px-5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Registrando…' : 'Confirmar Vale Empleado'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
