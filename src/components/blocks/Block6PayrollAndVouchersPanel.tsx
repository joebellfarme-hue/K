import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  DollarSign,
  Edit3,
  HardHat,
  MessageCircle,
  MinusCircle,
  PlusCircle,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  EmployeeLedgerEntry,
  EmployeePayrollBalance,
  StaffMember,
} from '../../types';
import {
  buildPayrollWhatsappText,
  computeEmployeePayrollBalances,
  downloadCalendarIcs,
} from '../../utils/block6Logic';
import { formatBs, formatNum, formatUsd, getShiftShortLabel, parseNum } from '../../utils/format';
import { buildWhatsappUrl } from '../../utils/invoiceUtils';

interface Block6PayrollAndVouchersPanelProps {
  businessName: string;
  staffList: StaffMember[];
  employeeLedger: EmployeeLedgerEntry[];
  rate: number;
  isOwner: boolean;
  onUpdateStaffPayrollConfig: (
    staff: StaffMember,
    patch: { baseSalaryUsd: number; creditLimitUsd: number; phone: string }
  ) => Promise<void>;
  onCreateLedgerEntry: (params: {
    staff: StaffMember;
    entryType: 'bonus' | 'advance' | 'payroll_payment';
    amountUsd: number;
    description: string;
    paymentSummary?: string;
    recordInCajaExpense: boolean;
  }) => Promise<void>;
  onDeleteLedgerEntry: (entryId: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

export const Block6PayrollAndVouchersPanel: React.FC<Block6PayrollAndVouchersPanelProps> = ({
  businessName,
  staffList,
  employeeLedger,
  rate,
  isOwner,
  onUpdateStaffPayrollConfig,
  onCreateLedgerEntry,
  onDeleteLedgerEntry,
  onNotify,
}) => {
  const balances = useMemo(
    () => computeEmployeePayrollBalances(staffList, employeeLedger),
    [staffList, employeeLedger]
  );

  const totals = useMemo(() => {
    return balances.reduce(
      (acc, b) => {
        acc.netOwed += b.netOwedUsd;
        acc.vouchers += b.vouchersUsd;
        acc.advances += b.advancesUsd;
        acc.bonuses += b.bonusesUsd;
        acc.paid += b.paidUsd;
        return acc;
      },
      { netOwed: 0, vouchers: 0, advances: 0, bonuses: 0, paid: 0 }
    );
  }, [balances]);

  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [editSalary, setEditSalary] = useState('');
  const [editCreditLimit, setEditCreditLimit] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  const [actionStaffId, setActionStaffId] = useState<string | null>(null);
  const [actionType, setActionType] = useState<'bonus' | 'advance' | 'payroll_payment'>('payroll_payment');
  const [usdAmountStr, setUsdAmountStr] = useState('');
  const [bsAmountStr, setBsAmountStr] = useState('');
  const [actionDesc, setActionDesc] = useState('');
  const [recordInCaja, setRecordInCaja] = useState(true);
  const [submittingAction, setSubmittingAction] = useState(false);

  const [filterStaffId, setFilterStaffId] = useState<string>('all');
  const [paydayDate, setPaydayDate] = useState<string>(() => new Date().toISOString().slice(0, 10));

  const startEditConfig = (bal: EmployeePayrollBalance) => {
    setEditingStaffId(bal.staff.id);
    setEditSalary(bal.baseSalaryUsd > 0 ? String(bal.baseSalaryUsd) : '');
    setEditCreditLimit(bal.creditLimitUsd > 0 ? String(bal.creditLimitUsd) : '');
    setEditPhone(bal.staff.phone || '');
  };

  const handleSaveConfig = async (staff: StaffMember) => {
    setSavingConfig(true);
    try {
      await onUpdateStaffPayrollConfig(staff, {
        baseSalaryUsd: Math.max(0, parseNum(editSalary)),
        creditLimitUsd: Math.max(0, parseNum(editCreditLimit)),
        phone: editPhone.trim(),
      });
      setEditingStaffId(null);
      onNotify('success', `Configuración salarial actualizada para ${staff.name}.`);
    } catch {
      onNotify('error', 'No se pudo actualizar la configuración salarial.');
    } finally {
      setSavingConfig(false);
    }
  };

  const openActionForm = (
    bal: EmployeePayrollBalance,
    type: 'bonus' | 'advance' | 'payroll_payment'
  ) => {
    setActionStaffId(bal.staff.id);
    setActionType(type);
    if (type === 'payroll_payment' && bal.netOwedUsd > 0) {
      setUsdAmountStr(String(bal.netOwedUsd));
      setBsAmountStr('');
      setActionDesc('Liquidación / Pago de nómina');
    } else {
      setUsdAmountStr('');
      setBsAmountStr('');
      setActionDesc(type === 'bonus' ? 'Bono de desempeño / comisión' : 'Adelanto de sueldo');
    }
    setRecordInCaja(type !== 'bonus');
  };

  const computedActionUsd = +(
    Math.max(0, parseNum(usdAmountStr)) +
    (rate > 0 ? Math.max(0, parseNum(bsAmountStr)) / rate : 0)
  ).toFixed(2);

  const handleSubmitAction = async (staff: StaffMember) => {
    if (computedActionUsd <= 0) {
      onNotify('warning', 'Ingresa un monto mayor a cero en $ o en Bs.');
      return;
    }
    const usdPart = Math.max(0, parseNum(usdAmountStr));
    const bsPart = Math.max(0, parseNum(bsAmountStr));
    const payParts: string[] = [];
    if (usdPart > 0) payParts.push(`Divisas: ${formatUsd(usdPart)}`);
    if (bsPart > 0) payParts.push(`Bs: ${formatNum(bsPart, 2)} Bs`);
    const paymentSummary = payParts.length > 0 ? payParts.join(' + ') : undefined;

    setSubmittingAction(true);
    try {
      await onCreateLedgerEntry({
        staff,
        entryType: actionType,
        amountUsd: computedActionUsd,
        description:
          actionDesc.trim() ||
          (actionType === 'bonus'
            ? 'Bono / Comisión'
            : actionType === 'advance'
            ? 'Adelanto en efectivo'
            : 'Pago de nómina'),
        paymentSummary,
        recordInCajaExpense: actionType !== 'bonus' && recordInCaja,
      });
      setActionStaffId(null);
      setUsdAmountStr('');
      setBsAmountStr('');
      setActionDesc('');
      onNotify('success', `Movimiento registrado para ${staff.name}.`);
    } catch {
      onNotify('error', 'No se pudo registrar el movimiento de nómina.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const filteredLedger = useMemo(() => {
    const base =
      filterStaffId === 'all'
        ? employeeLedger
        : employeeLedger.filter((e) => e.staffId === filterStaffId);
    return [...base].sort((a, b) => b.ts - a.ts);
  }, [employeeLedger, filterStaffId]);

  return (
    <div className="space-y-4">
      {/* KPI Resumen */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Deuda Neta al Personal</p>
          <p className="text-base font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400">
            {formatUsd(totals.netOwed)}
          </p>
          <p className="text-[11px] text-slate-500 font-mono-num">
            {formatBs(Math.max(0, totals.netOwed), rate)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Vales (Costo + 5%)</p>
          <p className="text-base font-extrabold font-mono-num text-amber-700 dark:text-amber-400">
            {formatUsd(totals.vouchers)}
          </p>
          <p className="text-[11px] text-slate-500">Mercancía consumida</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Adelantos Entregados</p>
          <p className="text-base font-extrabold font-mono-num text-rose-700 dark:text-rose-400">
            {formatUsd(totals.advances)}
          </p>
          <p className="text-[11px] text-slate-500">Descontables de sueldo</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Bonos y Pagos</p>
          <p className="text-base font-extrabold font-mono-num text-slate-900 dark:text-slate-100">
            +{formatUsd(totals.bonuses)} / -{formatUsd(totals.paid)}
          </p>
          <p className="text-[11px] text-slate-500">Bonos / Liquidado</p>
        </div>
      </div>

      {/* Fecha para agendar pago en calendario */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
          <CalendarPlus className="w-4 h-4 text-blue-600 shrink-0" />
          <span>Fecha objetivo para agendar pagos de nómina en el calendario del móvil:</span>
        </div>
        <input
          type="date"
          value={paydayDate}
          onChange={(e) => setPaydayDate(e.target.value)}
          aria-label="Fecha para agendar nómina"
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
        />
      </div>

      {/* Lista de Personal y Balance */}
      <div className="space-y-3">
        {balances.map((bal) => {
          const isEditing = editingStaffId === bal.staff.id;
          const isActing = actionStaffId === bal.staff.id;
          const waText = buildPayrollWhatsappText({ businessName, balance: bal, rate });
          const waHref = buildWhatsappUrl(bal.staff.phone || '', waText);

          return (
            <div
              key={bal.staff.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {bal.staff.name}
                    </h4>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                        bal.staff.role === 'admin'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : bal.staff.role === 'encargado'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {bal.roleLabel}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {getShiftShortLabel(bal.staff.shift)}
                    </span>
                  </div>
                  {bal.staff.phone && (
                    <p className="text-[11px] text-slate-500 mt-0.5">WhatsApp: {bal.staff.phone}</p>
                  )}
                </div>

                <div className="text-right font-mono-num">
                  <p className="text-[11px] text-slate-500">Saldo Neto Pendiente</p>
                  <p
                    className={`text-lg font-extrabold ${
                      bal.netOwedUsd > 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : bal.netOwedUsd < 0
                        ? 'text-rose-600'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {formatUsd(bal.netOwedUsd)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatBs(Math.max(0, bal.netOwedUsd), rate)}
                  </p>
                </div>
              </div>

              {/* Desglose */}
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs bg-slate-50 dark:bg-slate-800/50 rounded-xl p-2.5 font-mono-num">
                <div>
                  <span className="text-[10px] text-slate-500 block">Sueldo Base</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {formatUsd(bal.baseSalaryUsd)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">+ Bonos</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">
                    +{formatUsd(bal.bonusesUsd)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">- Vales Costo+5%</span>
                  <span className="font-bold text-amber-700 dark:text-amber-400">
                    -{formatUsd(bal.vouchersUsd)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">- Adelantos</span>
                  <span className="font-bold text-rose-600">-{formatUsd(bal.advancesUsd)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">- Pagado</span>
                  <span className="font-bold text-slate-700 dark:text-slate-300">
                    -{formatUsd(bal.paidUsd)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Tope Vales</span>
                  <span className="font-bold text-slate-700 dark:text-slate-300">
                    {bal.creditLimitUsd > 0 ? formatUsd(bal.creditLimitUsd) : 'Libre'}
                  </span>
                </div>
              </div>

              {/* Botonera por empleado */}
              <div className="flex flex-wrap items-center gap-2">
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => (isEditing ? setEditingStaffId(null) : startEditConfig(bal))}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Sueldo / Tope
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openActionForm(bal, 'bonus')}
                  className="min-h-[38px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-100"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  + Bono
                </button>
                <button
                  type="button"
                  onClick={() => openActionForm(bal, 'advance')}
                  className="min-h-[38px] px-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-amber-100"
                >
                  <MinusCircle className="w-3.5 h-3.5" />
                  - Adelanto
                </button>
                <button
                  type="button"
                  onClick={() => openActionForm(bal, 'payroll_payment')}
                  className="min-h-[38px] px-3 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-90"
                >
                  <DollarSign className="w-3.5 h-3.5" />
                  Pagar Nómina
                </button>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3 rounded-xl border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp Recibo
                </a>
                <button
                  type="button"
                  onClick={() => {
                    downloadCalendarIcs({
                      filename: `nomina-${bal.staff.name.toLowerCase().replace(/\s+/g, '-')}.ics`,
                      title: `Pago de Nómina: ${bal.staff.name} (${formatUsd(Math.max(0, bal.netOwedUsd))})`,
                      description: `${businessName} — Saldo neto pendiente: ${formatUsd(bal.netOwedUsd)} (${formatBs(Math.max(0, bal.netOwedUsd), rate)}).`,
                      dateStr: paydayDate,
                      hourLocal: 17,
                      location: businessName,
                    });
                    onNotify('success', `Evento .ics descargado para pagar a ${bal.staff.name}.`);
                  }}
                  className="min-h-[38px] px-3 rounded-xl border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  📅 Agendar Pago
                </button>
              </div>

              {/* Editor salarial */}
              {isEditing && isOwner && (
                <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/20 p-3 space-y-2.5">
                  <p className="text-xs font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4" />
                    Configurar Sueldo Base, Límite de Vales y WhatsApp
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Sueldo Base ($)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={editSalary}
                        onChange={(e) => setEditSalary(e.target.value)}
                        placeholder="Ej: 160"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Tope Crédito Vales ($)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={editCreditLimit}
                        onChange={(e) => setEditCreditLimit(e.target.value)}
                        placeholder="0 = Sin tope"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Teléfono WhatsApp
                      </label>
                      <input
                        type="text"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        placeholder="04141234567"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingStaffId(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={savingConfig}
                      onClick={() => handleSaveConfig(bal.staff)}
                      className="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold disabled:opacity-50"
                    >
                      {savingConfig ? 'Guardando…' : 'Guardar Configuración'}
                    </button>
                  </div>
                </div>
              )}

              {/* Formulario de movimiento mixto $ / Bs */}
              {isActing && (
                <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-3 space-y-2.5">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {actionType === 'bonus'
                      ? `Registrar Bono / Comisión para ${bal.staff.name}`
                      : actionType === 'advance'
                      ? `Registrar Adelanto para ${bal.staff.name}`
                      : `Pagar Nómina a ${bal.staff.name} (Mixto $ + Bs)`}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Monto en Divisas ($)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={usdAmountStr}
                        onChange={(e) => setUsdAmountStr(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Monto en Bolívares (Bs)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={bsAmountStr}
                        onChange={(e) => setBsAmountStr(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Total Equivalente ($)
                      </label>
                      <div className="px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400">
                        {formatUsd(computedActionUsd)} ({formatBs(computedActionUsd, rate)})
                      </div>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={actionDesc}
                    onChange={(e) => setActionDesc(e.target.value)}
                    placeholder="Detalle / Concepto"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                  {actionType !== 'bonus' && (
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={recordInCaja}
                        onChange={(e) => setRecordInCaja(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Descontar este egreso automáticamente del flujo de Caja de hoy
                    </label>
                  )}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setActionStaffId(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={submittingAction || computedActionUsd <= 0}
                      onClick={() => handleSubmitAction(bal.staff)}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {submittingAction ? 'Registrando…' : 'Confirmar Registro'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Historial de Movimientos de Personal */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardHat className="w-4 h-4 text-amber-600" />
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Historial de Vales, Adelantos y Pagos ({filteredLedger.length})
            </h4>
          </div>
          <select
            value={filterStaffId}
            onChange={(e) => setFilterStaffId(e.target.value)}
            aria-label="Filtrar movimientos por trabajador"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold"
          >
            <option value="all">Todo el personal</option>
            {staffList.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>
        </div>

        {filteredLedger.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-6">
            Aún no hay vales de empleado, adelantos, bonos ni pagos de nómina registrados.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-72 overflow-y-auto">
            {filteredLedger.slice(0, 60).map((entry) => {
              const badge =
                entry.entryType === 'voucher'
                  ? { label: 'Vale Costo+5%', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300' }
                  : entry.entryType === 'advance'
                  ? { label: 'Adelanto', cls: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300' }
                  : entry.entryType === 'bonus'
                  ? { label: 'Bono', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' }
                  : { label: 'Pago Nómina', cls: 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300' };

              return (
                <div key={entry.id} className="py-2.5 flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {entry.staffName}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {entry.dateStr} {entry.timeStr}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 mt-0.5">{entry.description}</p>
                    {entry.paymentSummary && (
                      <p className="text-[11px] text-slate-500 mt-0.5">{entry.paymentSummary}</p>
                    )}
                    {entry.authorizedBy && (
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Autorizado por: {entry.authorizedBy}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right font-mono-num">
                      <p className="font-extrabold text-slate-900 dark:text-slate-100">
                        {formatUsd(entry.amountUsd)}
                      </p>
                      {entry.amountBs !== undefined && entry.amountBs > 0 && (
                        <p className="text-[10px] text-slate-500">{formatNum(entry.amountBs, 2)} Bs</p>
                      )}
                    </div>
                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => onDeleteLedgerEntry(entry.id)}
                        aria-label={`Eliminar movimiento de ${entry.staffName}`}
                        className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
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
  );
};
