import React, { useEffect, useMemo, useState } from 'react';
import {
  Bluetooth,
  CheckCircle2,
  Copy,
  Download,
  EyeOff,
  FileBarChart2,
  Filter,
  Lock,
  Printer,
  Share2,
  Wallet,
  X,
} from 'lucide-react';
import {
  buildEscPosClosingBytes,
  connectThermalBluetoothPrinter,
  isAndroidDevice,
  setThermalPrinterWidth,
  subscribeThermalPrinterStatus,
  ThermalPrinterStatus,
  triggerRawBtPrint,
  writeEscPosBytesToBluetooth,
} from '../services/thermalPrinterService';
import {
  ArqueoSummary,
  BusinessFiscalProfile,
  DrawerExpectation,
  DrawerSession,
  InventoryItem,
  StaffMember,
  StaffRole,
  StaffShift,
  ThermalPaperWidth,
  Transaction,
} from '../types';
import {
  formatNum,
  formatUsd,
  getShiftShortLabel,
  normalizeStaffShift,
  STAFF_SHIFTS,
} from '../utils/format';
import {
  buildDailyClosingReport,
  buildWhatsappClosingText,
  computeDrawerExpectation,
} from '../utils/invoiceUtils';
import {
  generateCashClosingPdf,
  shareOrDownloadPdf,
  triggerBlobDownload,
} from '../utils/pdfExport';

interface CashClosingModalProps {
  businessName: string;
  fiscal: BusinessFiscalProfile;
  rate: number;
  staffName: string;
  staffRole?: StaffRole;
  staff?: StaffMember[];
  periodLabel: string;
  transactions: Transaction[];
  allTransactions?: Transaction[];
  inventory: InventoryItem[];
  activeDrawerSession?: DrawerSession | null;
  privacyMode?: boolean;
  onSaveArqueo?: (params: {
    declaredCashUsd: number;
    declaredCashBs: number;
    declaredPosBs: number;
    declaredPosCount: number;
    expectation: DrawerExpectation;
    blindCount?: boolean;
    notes?: string;
  }) => Promise<void>;
  onClose: () => void;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

export const CashClosingModal: React.FC<CashClosingModalProps> = ({
  businessName,
  fiscal,
  rate,
  staffName,
  staffRole = 'admin',
  staff = [],
  periodLabel,
  transactions,
  allTransactions,
  inventory,
  activeDrawerSession,
  privacyMode = false,
  onSaveArqueo,
  onClose,
  onToast,
}) => {
  const [exporting, setExporting] = useState(false);
  const [printingThermal, setPrintingThermal] = useState(false);
  const [printerStatus, setPrinterStatus] = useState<ThermalPrinterStatus | null>(null);
  const [filterScope, setFilterScope] = useState<string>('all');
  const [adminBlindToggle, setAdminBlindToggle] = useState(false);
  const isBlindMode = staffRole === 'cajero' || adminBlindToggle;

  const [declaredUsdStr, setDeclaredUsdStr] = useState('');
  const [declaredBsStr, setDeclaredBsStr] = useState('');
  const [declaredPosBsStr, setDeclaredPosBsStr] = useState('');
  const [declaredPosCountStr, setDeclaredPosCountStr] = useState('');
  const [arqueoNotes, setArqueoNotes] = useState('');
  const [savingArqueo, setSavingArqueo] = useState(false);
  const [arqueoSaved, setArqueoSaved] = useState(false);

  useEffect(() => {
    return subscribeThermalPrinterStatus(setPrinterStatus);
  }, []);

  const staffShiftByName = useMemo(() => {
    const map = new Map<string, StaffShift>();
    for (const s of staff) {
      map.set(s.name.trim().toLowerCase(), normalizeStaffShift(s.shift));
    }
    return map;
  }, [staff]);

  const resolveTxShift = (tx: Transaction): StaffShift => {
    if (tx.staffShift) return normalizeStaffShift(tx.staffShift);
    return staffShiftByName.get(tx.staffName.trim().toLowerCase()) || 'completo';
  };

  const employeeOptions = useMemo(() => {
    const map = new Map<string, { name: string; shift?: StaffShift }>();
    for (const s of staff) {
      map.set(s.name.trim().toLowerCase(), {
        name: s.name.trim(),
        shift: s.shift ? normalizeStaffShift(s.shift) : undefined,
      });
    }
    for (const tx of transactions) {
      const clean = tx.staffName.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          name: clean,
          shift: tx.staffShift ? normalizeStaffShift(tx.staffShift) : undefined,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [staff, transactions]);

  const { scopedTransactions, effectivePeriodLabel } = useMemo(() => {
    if (filterScope === 'all') {
      return { scopedTransactions: transactions, effectivePeriodLabel: periodLabel };
    }
    if (filterScope.startsWith('shift:')) {
      const targetShift = filterScope.slice(6) as StaffShift;
      const shiftLabel = getShiftShortLabel(targetShift);
      return {
        scopedTransactions: transactions.filter((tx) => resolveTxShift(tx) === targetShift),
        effectivePeriodLabel: `${periodLabel} · ${shiftLabel}`,
      };
    }
    if (filterScope.startsWith('staff:')) {
      const targetKey = filterScope.slice(6).toLowerCase();
      const matchedOpt = employeeOptions.find((e) => e.name.toLowerCase() === targetKey);
      const label = matchedOpt
        ? `${matchedOpt.name}${matchedOpt.shift ? ` (${getShiftShortLabel(matchedOpt.shift)})` : ''}`
        : filterScope.slice(6);
      return {
        scopedTransactions: transactions.filter(
          (tx) => tx.staffName.trim().toLowerCase() === targetKey
        ),
        effectivePeriodLabel: `${periodLabel} · ${label}`,
      };
    }
    return { scopedTransactions: transactions, effectivePeriodLabel: periodLabel };
  }, [filterScope, transactions, periodLabel, employeeOptions, staffShiftByName]);

  const drawerSourceTransactions = useMemo(() => {
    const base = allTransactions || transactions;
    if (filterScope !== 'all') return scopedTransactions;
    if (activeDrawerSession) {
      return base.filter((tx) => tx.ts >= activeDrawerSession.openedAtTs);
    }
    return scopedTransactions;
  }, [allTransactions, transactions, filterScope, scopedTransactions, activeDrawerSession]);

  const drawerExpectation = useMemo(
    () =>
      computeDrawerExpectation({
        openingCashUsd:
          filterScope === 'all' && activeDrawerSession ? activeDrawerSession.openingCashUsd : 0,
        openingCashBs:
          filterScope === 'all' && activeDrawerSession ? activeDrawerSession.openingCashBs : 0,
        transactions: drawerSourceTransactions,
        fallbackRate: rate,
      }),
    [filterScope, activeDrawerSession, drawerSourceTransactions, rate]
  );

  const parseField = (val: string): number => {
    const clean = val.trim().replace(',', '.');
    const n = Number(clean);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };

  const hasArqueoInput =
    declaredUsdStr.trim() !== '' ||
    declaredBsStr.trim() !== '' ||
    declaredPosBsStr.trim() !== '' ||
    declaredPosCountStr.trim() !== '' ||
    arqueoSaved;

  const declaredCashUsd = +parseField(declaredUsdStr).toFixed(2);
  const declaredCashBs = +parseField(declaredBsStr).toFixed(2);
  const declaredPosBs = +parseField(declaredPosBsStr).toFixed(2);
  const declaredPosCount = Math.max(0, Math.round(parseField(declaredPosCountStr)));

  const diffUsd = +(declaredCashUsd - drawerExpectation.expectedCashUsd).toFixed(2);
  const diffBs = +(declaredCashBs - drawerExpectation.expectedCashBs).toFixed(2);
  const diffPosBs = +(declaredPosBs - drawerExpectation.expectedPosBs).toFixed(2);

  const liveArqueo: ArqueoSummary | undefined = useMemo(() => {
    if (!hasArqueoInput) return undefined;
    return {
      ...drawerExpectation,
      declaredCashUsd,
      declaredCashBs,
      declaredPosBs,
      declaredPosCount,
      diffUsd,
      diffBs,
      diffPosBs,
      ...(arqueoNotes.trim() ? { notes: arqueoNotes.trim() } : {}),
    };
  }, [
    hasArqueoInput,
    drawerExpectation,
    declaredCashUsd,
    declaredCashBs,
    declaredPosBs,
    declaredPosCount,
    diffUsd,
    diffBs,
    diffPosBs,
    arqueoNotes,
  ]);

  const report = useMemo(
    () =>
      buildDailyClosingReport({
        transactions: scopedTransactions,
        inventory,
        staff,
        rate,
        periodLabel: effectivePeriodLabel,
        businessName,
        fiscal,
        staffName,
        arqueo: liveArqueo,
      }),
    [
      scopedTransactions,
      inventory,
      staff,
      rate,
      effectivePeriodLabel,
      businessName,
      fiscal,
      staffName,
      liveArqueo,
    ]
  );

  const handleDownloadPdf = () => {
    setExporting(true);
    try {
      const { blob, filename } = generateCashClosingPdf(report);
      triggerBlobDownload(blob, filename);
      onToast('success', `Reporte PDF descargado: ${filename}`);
    } catch (err) {
      console.error(err);
      onToast('error', 'No se pudo generar el PDF de cierre');
    } finally {
      setExporting(false);
    }
  };

  const handleSharePdf = async () => {
    setExporting(true);
    try {
      const { blob, filename } = generateCashClosingPdf(report);
      const res = await shareOrDownloadPdf(
        blob,
        filename,
        `Cuadre de Caja - ${businessName} (${periodLabel})`
      );
      if (res === 'shared') {
        onToast('success', 'Reporte enviado para compartir');
      } else if (res === 'downloaded') {
        onToast('success', `PDF descargado (${filename}) para enviar por WhatsApp`);
      }
    } catch (err) {
      console.error(err);
      onToast('error', 'No se pudo compartir el PDF');
    } finally {
      setExporting(false);
    }
  };

  const handleCopyWhatsapp = async () => {
    const text = buildWhatsappClosingText(report);
    try {
      await navigator.clipboard.writeText(text);
      onToast('success', 'Resumen de cuadre copiado para WhatsApp');
    } catch {
      onToast('info', `Balance: ${formatUsd(report.balanceUsd)}`);
    }
  };

  const paperWidth: ThermalPaperWidth = printerStatus?.paperWidth || 58;

  const handlePrintThermal = async () => {
    setPrintingThermal(true);
    try {
      const bytes = buildEscPosClosingBytes(report, paperWidth);
      let connected = Boolean(printerStatus?.connected);
      if (!connected) {
        const conn = await connectThermalBluetoothPrinter();
        if (!conn.ok) {
          if (conn.reason === 'cancelled') return;
          if (isAndroidDevice() && triggerRawBtPrint(bytes)) {
            onToast('info', `${conn.message} Abriendo RawBT para cierre ${paperWidth}mm.`);
            return;
          }
          onToast('warning', conn.message);
          return;
        }
        connected = true;
      }

      if (connected) {
        const res = await writeEscPosBytesToBluetooth(bytes);
        if (res.ok) {
          onToast('success', `Cierre ${paperWidth}mm enviado a impresora Bluetooth`);
        } else if (isAndroidDevice() && triggerRawBtPrint(bytes)) {
          onToast('info', 'Reenviando cierre por RawBT Android.');
        } else {
          onToast('error', res.message);
        }
      }
    } finally {
      setPrintingThermal(false);
    }
  };

  const handleSaveArqueoClick = async () => {
    if (!onSaveArqueo) return;
    setSavingArqueo(true);
    try {
      await onSaveArqueo({
        declaredCashUsd,
        declaredCashBs,
        declaredPosBs,
        declaredPosCount,
        expectation: drawerExpectation,
        blindCount: isBlindMode,
        notes: arqueoNotes.trim() || undefined,
      });
      setArqueoSaved(true);
    } finally {
      setSavingArqueo(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-4xl max-h-[94vh] theme-modal rounded-2xl shadow-2xl border flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] theme-modal-header flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FileBarChart2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">
                Cuadre de Caja y Cierre de Ventas · {effectivePeriodLabel}
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                {businessName} · Tasa {formatNum(rate, 2)} Bs/$ · Generado por {staffName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar reporte"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 bg-[var(--bg-canvas)]">
          {/* Filter by Turno or Employee */}
          <div className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
              <Filter className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
              <span>Filtrar cuadre por Turno / Cajero:</span>
            </div>
            <select
              value={filterScope}
              onChange={(e) => setFilterScope(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border theme-input text-xs font-semibold"
            >
              <option value="all">Todos los turnos y personal ({transactions.length} ops)</option>
              <optgroup label="Por Turno de Trabajo">
                {STAFF_SHIFTS.map((sh) => (
                  <option key={sh.id} value={`shift:${sh.id}`}>
                    Solo {sh.label}
                  </option>
                ))}
              </optgroup>
              {employeeOptions.length > 0 && (
                <optgroup label="Por Vendedor / Cajero">
                  {employeeOptions.map((emp) => (
                    <option key={emp.name} value={`staff:${emp.name}`}>
                      {emp.name}
                      {emp.shift ? ` · ${getShiftShortLabel(emp.shift)}` : ''}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* Top KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <p className="text-[11px] font-semibold text-slate-500">
                Ingresos ({report.saleCount} ops)
              </p>
              <p className="mt-1 text-lg font-bold font-mono text-emerald-600">
                {formatUsd(report.incomeUsd)}
              </p>
              <p className="text-[11px] font-mono text-slate-500">
                {formatNum(report.incomeBs, 2)} Bs
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <p className="text-[11px] font-semibold text-slate-500">
                Gastos / Compras ({report.expenseCount})
              </p>
              <p className="mt-1 text-lg font-bold font-mono text-red-600">
                {formatUsd(report.expenseUsd)}
              </p>
              <p className="text-[11px] font-mono text-slate-500">
                {formatNum(report.expenseBs, 2)} Bs
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3.5">
              <p className="text-[11px] font-semibold text-slate-500">Balance Neto Caja</p>
              <p className="mt-1 text-lg font-bold font-mono text-slate-900">
                {formatUsd(report.balanceUsd)}
              </p>
              <p className="text-[11px] font-mono text-slate-500">
                {formatNum(report.balanceBs, 2)} Bs
              </p>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
              <p className="text-[11px] font-semibold text-emerald-800">Ganancia Neta Est.</p>
              <p
                className={`mt-1 text-lg font-bold font-mono text-emerald-700 ${
                  privacyMode || staffRole === 'cajero' ? 'privacy-blur select-none' : ''
                }`}
              >
                {formatUsd(report.profitUsd)}
              </p>
              <p
                className={`text-[11px] font-mono text-emerald-700/80 ${
                  privacyMode || staffRole === 'cajero' ? 'privacy-blur select-none' : ''
                }`}
              >
                {formatNum(report.profitBs, 2)} Bs
              </p>
            </div>
          </div>

          {/* 1. Payment Methods */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
              1. Desglose por Medios de Pago (Gaveta y Bancos)
            </h4>
            {report.paymentBreakdown.length === 0 ? (
              <p className="text-xs text-slate-500">Sin movimientos en este período.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-1.5 pr-3">Método</th>
                      <th className="py-1.5 px-2 text-right">Ops</th>
                      <th className="py-1.5 px-2 text-right">Entradas ($)</th>
                      <th className="py-1.5 px-2 text-right">Entradas (Bs)</th>
                      <th className="py-1.5 px-2 text-right">Salidas ($)</th>
                      <th className="py-1.5 pl-2 text-right">Neto ($)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {report.paymentBreakdown.map((p) => (
                      <tr key={p.method}>
                        <td className="py-2 pr-3 font-sans font-semibold text-slate-800">
                          {p.method}
                        </td>
                        <td className="py-2 px-2 text-right text-slate-600">{p.count}</td>
                        <td className="py-2 px-2 text-right text-emerald-700">
                          {formatUsd(p.incomeUsd)}
                        </td>
                        <td className="py-2 px-2 text-right text-slate-600">
                          {formatNum(p.incomeBs, 2)} Bs
                        </td>
                        <td className="py-2 px-2 text-right text-red-600">
                          {p.expenseUsd > 0 ? `-${formatUsd(p.expenseUsd)}` : '$0,00'}
                        </td>
                        <td className="py-2 pl-2 text-right font-bold text-slate-900">
                          {formatUsd(p.netUsd)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 2. Outgoing Categories */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
              2. Rubros que Salieron (Ventas por Categoría)
            </h4>
            {report.outgoingCategories.length === 0 ? (
              <p className="text-xs text-slate-500">No hubo salidas por ventas en este período.</p>
            ) : (
              <div className="space-y-3">
                {report.outgoingCategories.map((grp) => (
                  <div
                    key={grp.category}
                    className="rounded-lg border border-slate-200 overflow-hidden"
                  >
                    <div className="px-3 py-2 bg-slate-100 flex items-center justify-between gap-2 text-xs font-bold text-slate-800">
                      <span>{grp.category}</span>
                      <span className="font-mono text-blue-700">
                        {formatUsd(grp.totalUsd)} ({formatNum(grp.totalBs, 2)} Bs)
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100 px-3">
                      {grp.items.map((item, idx) => (
                        <div
                          key={idx}
                          className="py-1.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-slate-700 truncate">
                            {item.name}{' '}
                            <span className="text-slate-400 font-mono">
                              ({formatNum(item.qty, item.unit === 'Kg' ? 3 : 0)} {item.unit})
                            </span>
                          </span>
                          <span className="font-mono font-semibold text-slate-900 shrink-0">
                            {formatUsd(item.totalUsd)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3. Incoming Purchases / Abonos / Expenses */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
            <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
              3. Entradas de Mercancía, Abonos de Fiados y Gastos
            </h4>
            {report.incomingPurchases.length === 0 ? (
              <p className="text-xs text-slate-500">
                Sin compras de mercancía, abonos ni egresos registrados en este período.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {report.incomingPurchases.map((inc, idx) => (
                  <div key={idx} className="py-2 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span
                        className={`inline-block mr-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                          inc.kind === 'abono'
                            ? 'bg-emerald-100 text-emerald-700'
                            : inc.kind === 'compra'
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {inc.kind === 'abono'
                          ? 'Abono'
                          : inc.kind === 'compra'
                          ? 'Entrada stock'
                          : 'Gasto'}
                      </span>
                      <span className="text-slate-800">{inc.description}</span>
                      <p className="text-[11px] text-slate-500">
                        {inc.dateStr} · {inc.timeStr} · {inc.staffName}
                      </p>
                    </div>
                    <span
                      className={`font-mono font-bold shrink-0 ${
                        inc.kind === 'abono' ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {inc.kind === 'abono' ? '+' : '-'}
                      {formatUsd(inc.amountUsd)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 4. Staff summary */}
          {report.staffBreakdown.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                4. Resumen por Vendedor / Cajero y Turno
              </h4>
              <div className="divide-y divide-slate-100 text-xs">
                {report.staffBreakdown.map((st) => (
                  <div
                    key={st.staffName}
                    className="py-1.5 flex items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-slate-800">
                      {st.staffName}
                      {st.staffShift && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">
                          {getShiftShortLabel(st.staffShift)}
                        </span>
                      )}{' '}
                      <span className="font-normal text-slate-500">
                        ({st.salesCount} ventas · {st.expenseCount} egresos)
                      </span>
                    </span>
                    <span className="font-mono font-bold text-slate-900">
                      {formatUsd(st.salesUsd)} ({formatNum(st.salesBs, 2)} Bs)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. Arqueo de Gaveta y Lotes POS */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-blue-600 shrink-0" />
                <h4 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                  5. Arqueo de Gaveta y Lotes Punto de Venta
                </h4>
                {isBlindMode && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-bold">
                    <Lock className="w-3 h-3" />
                    Cierre Ciego
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {staffRole === 'admin' && (
                  <button
                    type="button"
                    onClick={() => setAdminBlindToggle((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                      adminBlindToggle
                        ? 'bg-amber-100 border-amber-300 text-amber-900'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <EyeOff className="w-3 h-3" />
                    <span>{adminBlindToggle ? 'Ver esperados' : 'Modo Cierre Ciego'}</span>
                  </button>
                )}
                {!isBlindMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeclaredUsdStr(String(drawerExpectation.expectedCashUsd));
                      setDeclaredBsStr(String(drawerExpectation.expectedCashBs));
                      setDeclaredPosBsStr(String(drawerExpectation.expectedPosBs));
                    }}
                    className="text-[11px] font-semibold text-blue-600 hover:underline whitespace-nowrap"
                  >
                    Completar con esperado
                  </button>
                )}
              </div>
            </div>

            {isBlindMode ? (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex items-start gap-2.5 text-xs text-amber-950">
                <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold">Cierre Ciego de Turno Activo</p>
                  <p className="text-[11px] text-amber-900/90 leading-relaxed">
                    Cuenta físicamente el efectivo en gaveta y suma los lotes impresos de tu punto de venta. Los montos esperados del sistema permanecen ocultos hasta que el administrador revise el cuadre.
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                  <p className="font-sans text-slate-500">Fondo recibido</p>
                  <p className="font-bold text-slate-900">
                    {formatUsd(drawerExpectation.openingCashUsd)}
                  </p>
                  <p className="text-slate-600">{formatNum(drawerExpectation.openingCashBs, 2)} Bs</p>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                  <p className="font-sans text-slate-500">Retiros en turno</p>
                  <p className="font-bold text-red-600">
                    -{formatUsd(drawerExpectation.withdrawalsUsd)}
                  </p>
                  <p className="text-red-600">
                    -{formatNum(drawerExpectation.withdrawalsBs, 2)} Bs
                  </p>
                </div>
                <div className="rounded-lg bg-blue-50 border border-blue-200 p-2.5">
                  <p className="font-sans font-semibold text-blue-900">Efectivo Esperado</p>
                  <p className="font-bold text-blue-800">
                    {formatUsd(drawerExpectation.expectedCashUsd)}
                  </p>
                  <p className="font-bold text-blue-800">
                    {formatNum(drawerExpectation.expectedCashBs, 2)} Bs
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                  <p className="font-sans text-slate-500">POS / Biopago Esp.</p>
                  <p className="font-bold text-slate-900">
                    {formatNum(drawerExpectation.expectedPosBs, 2)} Bs
                  </p>
                  <p className="font-sans text-[10px] text-slate-500">Según lotes registrados</p>
                </div>
              </div>
            )}

            {/* Declared cash inputs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Contado en Gaveta ($)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={declaredUsdStr}
                  onChange={(e) => {
                    setDeclaredUsdStr(e.target.value);
                    setArqueoSaved(false);
                  }}
                  placeholder={isBlindMode ? '0,00' : String(drawerExpectation.expectedCashUsd)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Contado en Gaveta (Bs)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={declaredBsStr}
                  onChange={(e) => {
                    setDeclaredBsStr(e.target.value);
                    setArqueoSaved(false);
                  }}
                  placeholder={isBlindMode ? '0,00' : String(drawerExpectation.expectedCashBs)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border theme-input text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  Total Lotes POS (Bs)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={declaredPosBsStr}
                  onChange={(e) => {
                    setDeclaredPosBsStr(e.target.value);
                    setArqueoSaved(false);
                  }}
                  placeholder={isBlindMode ? '0,00' : String(drawerExpectation.expectedPosBs)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border theme-input text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                  Cant. Lotes POS
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={declaredPosCountStr}
                  onChange={(e) => {
                    setDeclaredPosCountStr(e.target.value);
                    setArqueoSaved(false);
                  }}
                  placeholder="Ej. 2"
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border theme-input text-xs font-mono"
                />
              </div>
            </div>

            {hasArqueoInput && !isBlindMode && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-mono">
                <div
                  className={`rounded-lg px-3 py-2 border ${
                    Math.abs(diffUsd) < 0.01
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : diffUsd > 0
                      ? 'bg-blue-50 border-blue-200 text-blue-800'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  <span className="font-sans font-semibold">Dif. USD: </span>
                  {Math.abs(diffUsd) < 0.01
                    ? 'CUADRADO'
                    : `${diffUsd > 0 ? 'SOBRANTE +' : 'FALTANTE -'}${formatUsd(Math.abs(diffUsd))}`}
                </div>
                <div
                  className={`rounded-lg px-3 py-2 border ${
                    Math.abs(diffBs) < 0.01
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : diffBs > 0
                      ? 'bg-blue-50 border-blue-200 text-blue-800'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  <span className="font-sans font-semibold">Dif. Bs: </span>
                  {Math.abs(diffBs) < 0.01
                    ? 'CUADRADO'
                    : `${diffBs > 0 ? 'SOBRANTE +' : 'FALTANTE -'}${formatNum(Math.abs(diffBs), 2)} Bs`}
                </div>
                <div
                  className={`rounded-lg px-3 py-2 border ${
                    Math.abs(diffPosBs) < 0.01
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : diffPosBs > 0
                      ? 'bg-blue-50 border-blue-200 text-blue-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  <span className="font-sans font-semibold">Dif. POS: </span>
                  {Math.abs(diffPosBs) < 0.01
                    ? 'CUADRADO'
                    : `${diffPosBs > 0 ? '+' : '-'}${formatNum(Math.abs(diffPosBs), 2)} Bs`}
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
              <input
                type="text"
                value={arqueoNotes}
                onChange={(e) => {
                  setArqueoNotes(e.target.value);
                  setArqueoSaved(false);
                }}
                maxLength={250}
                placeholder="Notas u observaciones del arqueo / entrega de turno (opcional)…"
                className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg border theme-input text-xs"
              />
              {onSaveArqueo && filterScope === 'all' && (
                <button
                  type="button"
                  disabled={savingArqueo}
                  onClick={() => void handleSaveArqueoClick()}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-1.5 rounded-lg theme-btn-primary text-xs font-semibold disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                  <span>
                    {savingArqueo
                      ? 'Guardando…'
                      : arqueoSaved
                      ? 'Arqueo Guardado ✓'
                      : 'Guardar Arqueo de Turno'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 border theme-pill-group rounded-xl text-[11px] font-semibold">
              {([58, 80] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setThermalPrinterWidth(w)}
                  className={`px-2 py-1 rounded-lg transition-colors whitespace-nowrap ${
                    paperWidth === w ? 'theme-pill-active' : 'theme-pill'
                  }`}
                >
                  {w}mm
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={exporting}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl theme-btn-primary text-xs font-semibold disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={handleSharePdf}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Share2 className="w-4 h-4" />
              <span>Compartir</span>
            </button>
            <button
              type="button"
              disabled={printingThermal}
              onClick={() => void handlePrintThermal()}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl theme-btn-primary text-xs font-semibold disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Bluetooth className="w-4 h-4 text-sky-200" />
              <span>
                {printingThermal ? 'Imprimiendo…' : `Térmica (${paperWidth}mm)`}
              </span>
            </button>
            {isAndroidDevice() && (
              <button
                type="button"
                onClick={() => {
                  const bytes = buildEscPosClosingBytes(report, paperWidth);
                  if (triggerRawBtPrint(bytes)) {
                    onToast('info', `Enviando cierre ${paperWidth}mm a RawBT`);
                  }
                }}
                className="inline-flex items-center gap-1 min-h-[42px] px-2.5 py-2 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>RawBT</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyWhatsapp}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Copy className="w-4 h-4" />
              <span>WhatsApp</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
