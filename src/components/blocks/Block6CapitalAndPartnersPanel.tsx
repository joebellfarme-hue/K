import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Fuel,
  PiggyBank,
  Plus,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  BusinessConfig,
  CapitalMovement,
  CapitalMovementType,
  PartnerShare,
  PeriodFilter,
  Transaction,
} from '../../types';
import {
  computeCapitalSummary,
  computePartnerProfitSplit,
  encodePartnersData,
  parsePartnersData,
} from '../../utils/block6Logic';
import { formatBs, formatNum, formatUsd, makeDocId, parseNum } from '../../utils/format';

interface Block6CapitalAndPartnersPanelProps {
  business: BusinessConfig;
  capitalMovements: CapitalMovement[];
  transactions: Transaction[];
  rate: number;
  isOwner: boolean;
  onCreateCapitalMovement: (params: {
    movementType: CapitalMovementType;
    amountUsd: number;
    description: string;
    partnerName?: string;
    recordInCaja: boolean;
  }) => Promise<void>;
  onDeleteCapitalMovement: (movementId: string) => Promise<void>;
  onSavePartners: (partnersData: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

const MOVEMENT_LABELS: Record<CapitalMovementType, string> = {
  owner_injection: 'Inyección de Capital Propio',
  owner_withdrawal: 'Retiro de Capital del Dueño',
  inventory_owner_funded: 'Compra de Stock (Capital Propio)',
  inventory_cash_funded: 'Compra de Stock (Caja)',
  petty_cash: 'Caja Chica / Gasto Hormiga',
  generator_fuel: 'Planta Eléctrica / Combustible',
  transport: 'Transporte / Flete de Puesto',
};

export const Block6CapitalAndPartnersPanel: React.FC<Block6CapitalAndPartnersPanelProps> = ({
  business,
  capitalMovements,
  transactions,
  rate,
  isOwner,
  onCreateCapitalMovement,
  onDeleteCapitalMovement,
  onSavePartners,
  onNotify,
}) => {
  const summary = useMemo(() => computeCapitalSummary(capitalMovements), [capitalMovements]);

  const [movementType, setMovementType] = useState<CapitalMovementType>('owner_injection');
  const [usdStr, setUsdStr] = useState('');
  const [bsStr, setBsStr] = useState('');
  const [desc, setDesc] = useState('');
  const [partnerName, setPartnerName] = useState('');
  const [recordInCaja, setRecordInCaja] = useState(true);
  const [savingMove, setSavingMove] = useState(false);

  const [period, setPeriod] = useState<PeriodFilter>('month');
  const [partners, setPartners] = useState<PartnerShare[]>(() =>
    parsePartnersData(business.partnersData)
  );
  const [newPartnerName, setNewPartnerName] = useState('');
  const [newPartnerPct, setNewPartnerPct] = useState('');
  const [newPartnerContrib, setNewPartnerContrib] = useState('');
  const [savingPartners, setSavingPartners] = useState(false);

  const computedUsd = +(
    Math.max(0, parseNum(usdStr)) +
    (rate > 0 ? Math.max(0, parseNum(bsStr)) / rate : 0)
  ).toFixed(2);

  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (movementType === 'owner_withdrawal' && !isOwner) {
      onNotify('warning', 'Solo el Dueño puede registrar un retiro directo de capital propio.');
      return;
    }
    if (computedUsd <= 0) {
      onNotify('warning', 'Ingresa un monto válido en $ o Bs.');
      return;
    }
    setSavingMove(true);
    try {
      await onCreateCapitalMovement({
        movementType,
        amountUsd: computedUsd,
        description: desc.trim() || MOVEMENT_LABELS[movementType],
        partnerName: partnerName.trim() || undefined,
        recordInCaja,
      });
      setUsdStr('');
      setBsStr('');
      setDesc('');
      setPartnerName('');
      onNotify('success', 'Movimiento de capital / gasto registrado.');
    } catch {
      onNotify('error', 'No se pudo registrar el movimiento.');
    } finally {
      setSavingMove(false);
    }
  };

  const periodNetProfitUsd = useMemo(() => {
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const cutoff =
      period === 'day'
        ? startOfToday.getTime()
        : period === 'week'
        ? now - 7 * 86400000
        : period === 'month'
        ? now - 30 * 86400000
        : 0;

    const filteredTx = transactions.filter((t) => (cutoff > 0 ? t.ts >= cutoff : true));
    const grossProfit = filteredTx
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + (Number(t.profitUsd) || 0), 0);
    const expenses = filteredTx
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + (Number(t.amountUsd) || 0), 0);
    return +(grossProfit - expenses).toFixed(2);
  }, [transactions, period]);

  const splitResult = useMemo(
    () => computePartnerProfitSplit(periodNetProfitUsd, partners),
    [periodNetProfitUsd, partners]
  );

  const handleAddPartner = () => {
    const cleanName = newPartnerName.trim();
    const pct = Math.max(0, Math.min(100, parseNum(newPartnerPct)));
    const contrib = Math.max(0, parseNum(newPartnerContrib));
    if (!cleanName || pct <= 0) {
      onNotify('warning', 'Indica el nombre del socio y un % mayor a 0.');
      return;
    }
    setPartners((prev) => [
      ...prev,
      {
        id: makeDocId('ptr'),
        name: cleanName,
        sharePercent: pct,
        ...(contrib > 0 ? { contributedUsd: contrib } : {}),
      },
    ]);
    setNewPartnerName('');
    setNewPartnerPct('');
    setNewPartnerContrib('');
  };

  const handleSavePartnersClick = async () => {
    setSavingPartners(true);
    try {
      await onSavePartners(encodePartnersData(partners));
      onNotify('success', 'Distribución de socios guardada.');
    } catch {
      onNotify('error', 'No se pudo guardar la configuración de socios.');
    } finally {
      setSavingPartners(false);
    }
  };

  const sortedMovements = useMemo(
    () => [...capitalMovements].sort((a, b) => b.ts - a.ts),
    [capitalMovements]
  );

  return (
    <div className="space-y-4">
      {/* KPIs Capital vs Caja */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Capital Propio Pendiente</p>
          <p className="text-base font-extrabold font-mono-num text-blue-700 dark:text-blue-400">
            {formatUsd(summary.netOwnerCapitalOwedUsd)}
          </p>
          <p className="text-[11px] text-slate-500">
            Inyectado + Stock propio - Retiros
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Compras con Caja</p>
          <p className="text-base font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400">
            {formatUsd(summary.cashInventoryFundedUsd)}
          </p>
          <p className="text-[11px] text-slate-500">Stock reinvertido</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Caja Chica / Hormiga</p>
          <p className="text-base font-extrabold font-mono-num text-amber-700 dark:text-amber-400">
            {formatUsd(summary.pettyCashUsd)}
          </p>
          <p className="text-[11px] text-slate-500">Gastos menores acumulados</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Planta y Transporte</p>
          <p className="text-base font-extrabold font-mono-num text-rose-700 dark:text-rose-400">
            {formatUsd(summary.generatorFuelUsd + summary.transportUsd)}
          </p>
          <p className="text-[11px] text-slate-500">
            Planta {formatUsd(summary.generatorFuelUsd)} · Flete {formatUsd(summary.transportUsd)}
          </p>
        </div>
      </div>

      {/* Formulario de Movimiento de Capital / Gasto */}
      <form
        onSubmit={handleSaveMovement}
        className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3"
      >
        <div className="flex items-center gap-2">
          <PiggyBank className="w-4 h-4 text-blue-600" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Registrar Inyección, Retiro, Caja Chica o Planta / Transporte
          </h4>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Tipo de Movimiento
            </label>
            <select
              value={movementType}
              onChange={(e) => setMovementType(e.target.value as CapitalMovementType)}
              className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
            >
              <option value="owner_injection">Inyección de Capital Operativo</option>
              {isOwner && <option value="owner_withdrawal">Retiro de Capital del Dueño</option>}
              <option value="petty_cash">Caja Chica / Gasto Hormiga</option>
              <option value="generator_fuel">Planta Eléctrica / Combustible</option>
              <option value="transport">Transporte / Flete de Puesto</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Monto ($)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={usdStr}
              onChange={(e) => setUsdStr(e.target.value)}
              placeholder="0.00"
              className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Monto (Bs)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={bsStr}
              onChange={(e) => setBsStr(e.target.value)}
              placeholder="0.00"
              className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono-num"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Socio / Responsable (opcional)
            </label>
            <input
              type="text"
              value={partnerName}
              onChange={(e) => setPartnerName(e.target.value)}
              placeholder="Ej: Socio A / Dueño"
              className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
          <input
            type="text"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Detalle (Ej: 20 lts gasolina planta, hielo, bolsa, flete...)"
            className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={recordInCaja}
              onChange={(e) => setRecordInCaja(e.target.checked)}
              className="rounded border-slate-300"
            />
            Reflejar en Caja ({formatUsd(computedUsd)})
          </label>
          <button
            type="submit"
            disabled={savingMove || computedUsd <= 0}
            className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <CheckCircle2 className="w-4 h-4" />
            {savingMove ? 'Guardando…' : 'Registrar Movimiento'}
          </button>
        </div>
      </form>

      {/* Calculadora de Reparto de Ganancias entre Socios */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-600" />
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Calculadora de Reparto de Ganancias entre Socios
              </h4>
              <p className="text-[11px] text-slate-500">
                Ganancia neta estimada del período ({period === 'day' ? 'Hoy' : period === 'week' ? '7 días' : period === 'month' ? '30 días' : 'Histórico'}):{' '}
                <span className={`font-bold font-mono-num ${periodNetProfitUsd >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}`}>
                  {formatUsd(periodNetProfitUsd)} ({formatBs(Math.max(0, periodNetProfitUsd), rate)})
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs">
            {(
              [
                { id: 'day', label: 'Hoy' },
                { id: 'week', label: '7d' },
                { id: 'month', label: '30d' },
                { id: 'all', label: 'Todo' },
              ] as Array<{ id: PeriodFilter; label: string }>
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-2.5 py-1 rounded-lg font-semibold ${
                  period === p.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Alta rápida de socio */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            value={newPartnerName}
            onChange={(e) => setNewPartnerName(e.target.value)}
            placeholder="Nombre del socio"
            className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
          <input
            type="text"
            inputMode="decimal"
            value={newPartnerPct}
            onChange={(e) => setNewPartnerPct(e.target.value)}
            placeholder="% Participación (ej. 50)"
            className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono-num"
          />
          <input
            type="text"
            inputMode="decimal"
            value={newPartnerContrib}
            onChange={(e) => setNewPartnerContrib(e.target.value)}
            placeholder="Capital aportado $ (opc)"
            className="px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono-num"
          />
          <button
            type="button"
            onClick={handleAddPartner}
            className="min-h-[38px] px-3 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Agregar Socio
          </button>
        </div>

        {partners.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-4">
            Agrega uno o más socios con su % de capital para calcular el reparto automático de utilidades.
          </p>
        ) : (
          <div className="space-y-2">
            <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
              {splitResult.rows.map((row) => (
                <div
                  key={row.partner.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs bg-slate-50/50 dark:bg-slate-800/30"
                >
                  <div>
                    <p className="font-bold text-slate-900 dark:text-slate-100">
                      {row.partner.name}{' '}
                      <span className="text-blue-600 font-mono-num">
                        ({formatNum(row.partner.sharePercent, 1)}%)
                      </span>
                    </p>
                    {row.partner.contributedUsd ? (
                      <p className="text-[11px] text-slate-500 font-mono-num">
                        Capital aportado: {formatUsd(row.partner.contributedUsd)}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right font-mono-num">
                      <p className="font-extrabold text-emerald-700 dark:text-emerald-400">
                        {formatUsd(row.profitShareUsd)}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {formatBs(Math.max(0, row.profitShareUsd), rate)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPartners((prev) => prev.filter((p) => p.id !== row.partner.id))
                      }
                      aria-label={`Quitar socio ${row.partner.name}`}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <span
                className={`font-semibold ${
                  Math.abs(splitResult.totalPercent - 100) < 0.01
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                Suma de participación: {formatNum(splitResult.totalPercent, 1)}%
                {Math.abs(splitResult.totalPercent - 100) >= 0.01 ? ' (ideal: 100%)' : ' ✓'}
              </span>
              <button
                type="button"
                disabled={savingPartners}
                onClick={handleSavePartnersClick}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {savingPartners ? 'Guardando…' : 'Guardar Socios'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Historial de Movimientos de Capital */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2.5">
        <div className="flex items-center gap-2">
          <Briefcase className="w-4 h-4 text-slate-600 dark:text-slate-300" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Historial de Capital, Caja Chica y Planta ({sortedMovements.length})
          </h4>
        </div>
        {sortedMovements.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-5">
            Sin movimientos de capital ni gastos especiales registrados.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-64 overflow-y-auto">
            {sortedMovements.slice(0, 60).map((m) => (
              <div key={m.id} className="py-2.5 flex items-start justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                      {m.movementType === 'generator_fuel' ? (
                        <Fuel className="w-3 h-3 text-rose-500" />
                      ) : (
                        <TrendingUp className="w-3 h-3 text-blue-500" />
                      )}
                      {MOVEMENT_LABELS[m.movementType]}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {m.dateStr} {m.timeStr}
                    </span>
                  </div>
                  <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                    {m.description}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Por: {m.staffName}
                    {m.partnerName ? ` · Socio: ${m.partnerName}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right font-mono-num">
                    <p className="font-extrabold text-slate-900 dark:text-slate-100">
                      {formatUsd(m.amountUsd)}
                    </p>
                    {m.amountBs ? (
                      <p className="text-[10px] text-slate-500">{formatNum(m.amountBs, 2)} Bs</p>
                    ) : null}
                  </div>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => onDeleteCapitalMovement(m.id)}
                      aria-label={`Eliminar movimiento ${m.description}`}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
