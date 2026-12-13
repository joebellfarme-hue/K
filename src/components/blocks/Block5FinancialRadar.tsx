import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crown,
  MessageCircle,
  Plus,
  ShieldAlert,
  Star,
  TrendingUp,
} from 'lucide-react';
import {
  CustomerRecord,
  FiadoAccount,
  PayableKind,
  StorefrontOrder,
  SupplierPayable,
  Transaction,
} from '../../types';
import {
  buildFiadoDueReminderWhatsappText,
  buildUnifiedFinancialRadar,
  computeVipCustomerRanking,
  FinancialRadarEntry,
  formatAvgSatisfactionSummary,
} from '../../utils/block5Logic';
import { formatBs, formatUsd } from '../../utils/format';
import { buildWhatsappUrl } from '../../utils/invoiceUtils';

interface Block5FinancialRadarProps {
  businessName: string;
  rate: number;
  fiados: FiadoAccount[];
  payables: SupplierPayable[];
  orders: StorefrontOrder[];
  customers: CustomerRecord[];
  transactions: Transaction[];
  onRequestPayFiado: (fiado: FiadoAccount) => void;
  onPayPayable?: (payable: SupplierPayable, paymentUsd: number) => Promise<void>;
  onCreatePayable?: (params: {
    kind?: PayableKind;
    supplierName: string;
    invoiceNo?: string;
    description: string;
    amountUsd: number;
    dueDate?: string;
    notes?: string;
  }) => Promise<void>;
}

export const Block5FinancialRadar: React.FC<Block5FinancialRadarProps> = ({
  businessName,
  rate,
  fiados,
  payables,
  orders,
  customers,
  transactions,
  onRequestPayFiado,
  onPayPayable,
  onCreatePayable,
}) => {
  const [radarOpen, setRadarOpen] = useState(false);
  const [vipOpen, setVipOpen] = useState(false);
  const [openLight, setOpenLight] = useState<'red' | 'amber' | 'green'>('red');
  const [showAddPayable, setShowAddPayable] = useState(false);
  const [payableKind, setPayableKind] = useState<PayableKind>('fixed_expense');
  const [supplierName, setSupplierName] = useState('');
  const [description, setDescription] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [savingPayable, setSavingPayable] = useState(false);

  const radar = useMemo(
    () => buildUnifiedFinancialRadar({ fiados, payables, orders }),
    [fiados, payables, orders]
  );

  const vipRanking = useMemo(
    () => computeVipCustomerRanking({ customers, transactions, fiados, orders }),
    [customers, transactions, fiados, orders]
  );

  const satisfaction = useMemo(
    () => formatAvgSatisfactionSummary(transactions, orders),
    [transactions, orders]
  );

  const handleSaveNewPayable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreatePayable) return;
    const amt = Number(amountStr.replace(',', '.')) || 0;
    if (!supplierName.trim() || !description.trim() || amt <= 0) return;
    setSavingPayable(true);
    try {
      await onCreatePayable({
        kind: payableKind,
        supplierName: supplierName.trim(),
        description: description.trim(),
        amountUsd: amt,
        dueDate: dueDate || undefined,
      });
      setSupplierName('');
      setDescription('');
      setAmountStr('');
      setDueDate('');
      setShowAddPayable(false);
    } finally {
      setSavingPayable(false);
    }
  };

  const renderEntryRow = (entry: FinancialRadarEntry) => {
    const badgeLabel =
      entry.source === 'fiado'
        ? 'Fiado Cliente'
        : entry.source === 'courier_cash'
        ? 'Motorizado'
        : entry.source === 'fixed_expense'
        ? 'Gasto Fijo Local'
        : 'Proveedor';

    const urgencyTxt =
      entry.daysLeft === null
        ? 'Sin fecha límite'
        : entry.daysLeft < 0
        ? `Vencido hace ${Math.abs(entry.daysLeft)}d`
        : entry.daysLeft === 0
        ? 'Vence hoy'
        : `Faltan ${entry.daysLeft}d`;

    return (
      <div
        key={entry.id}
        className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white"
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                entry.direction === 'receivable'
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-rose-100 text-rose-800'
              }`}
            >
              {entry.direction === 'receivable' ? 'Por Cobrar' : 'Por Pagar'} · {badgeLabel}
            </span>
            <span className="text-xs font-bold text-slate-900 truncate">{entry.title}</span>
            <span className="text-[10px] font-semibold text-slate-500">· {urgencyTxt}</span>
          </div>
          <p className="text-[11px] text-slate-600 truncate">{entry.subtitle}</p>
          <p className="text-[11px] font-mono-num text-slate-500">
            Total: {formatUsd(entry.totalUsd)} · Abonado: {formatUsd(entry.paidUsd)} ·{' '}
            <strong className="text-slate-900">
              Restante: {formatUsd(entry.remainingUsd)} ({formatBs(entry.remainingUsd, rate)})
            </strong>
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {entry.fiado && (
            <>
              <a
                href={buildWhatsappUrl(
                  entry.fiado.customerPhone,
                  buildFiadoDueReminderWhatsappText({
                    businessName,
                    fiado: entry.fiado,
                    rate,
                    daysLeft: entry.daysLeft,
                  })
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[34px] px-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100 inline-flex items-center gap-1"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Recordar</span>
              </a>
              <button
                type="button"
                onClick={() => onRequestPayFiado(entry.fiado!)}
                className="min-h-[34px] px-2.5 rounded-lg bg-blue-600 text-white text-[11px] font-bold hover:bg-blue-700"
              >
                Cobrar / Abonar
              </button>
            </>
          )}
          {entry.payable && onPayPayable && (
            <button
              type="button"
              onClick={() => void onPayPayable(entry.payable!, entry.remainingUsd)}
              className="min-h-[34px] px-2.5 rounded-lg bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800"
            >
              Marcar Pagado
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Collapsible Financial Radar Accordion */}
      <div className="surface-card rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setRadarOpen((p) => !p)}
          aria-expanded={radarOpen}
          className="w-full p-4 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <TrendingUp className="w-5 h-5 text-blue-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900">
                Menú Desplegable de Cobros y Deudas (Radar Semáforo)
              </p>
              <p className="text-[11px] text-slate-500">
                Por cobrar: <strong className="text-emerald-700">{formatUsd(radar.totalReceivablesUsd)}</strong> · Por pagar:{' '}
                <strong className="text-rose-700">{formatUsd(radar.totalPayablesUsd)}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[11px] font-bold font-mono-num">
              Rojo: {radar.red.length}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold font-mono-num">
              Ámbar: {radar.amber.length}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold font-mono-num">
              Verde: {radar.green.length}
            </span>
            {radarOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            )}
          </div>
        </button>

        {radarOpen && (
          <div className="p-4 pt-0 space-y-3 border-t border-slate-100">
            <div className="pt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ['red', `Vencidos (${radar.red.length})`, 'bg-red-600 text-white'],
                    ['amber', `2–3 Días (${radar.amber.length})`, 'bg-amber-500 text-white'],
                    ['green', `Al Día (${radar.green.length})`, 'bg-emerald-600 text-white'],
                  ] as const
                ).map(([light, label, activeCls]) => (
                  <button
                    key={light}
                    type="button"
                    onClick={() => setOpenLight(light)}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-bold border transition-colors ${
                      openLight === light
                        ? `${activeCls} border-transparent`
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {onCreatePayable && (
                <button
                  type="button"
                  onClick={() => setShowAddPayable((p) => !p)}
                  className="min-h-[34px] px-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs font-bold hover:bg-rose-100 inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Anotar Deuda / Gasto Fijo</span>
                </button>
              )}
            </div>

            {showAddPayable && onCreatePayable && (
              <form
                onSubmit={handleSaveNewPayable}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-800">Nueva Cuenta por Pagar</p>
                  <div className="inline-flex rounded-lg border theme-pill-group p-0.5">
                    <button
                      type="button"
                      onClick={() => setPayableKind('fixed_expense')}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        payableKind === 'fixed_expense' ? 'theme-pill-active' : 'theme-pill'
                      }`}
                    >
                      Gasto Fijo Local
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayableKind('supplier')}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        payableKind === 'supplier' ? 'theme-pill-active' : 'theme-pill'
                      }`}
                    >
                      Proveedor
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder={
                      payableKind === 'fixed_expense'
                        ? 'Ej. Alquiler / Luz / Puesto'
                        : 'Nombre Proveedor'
                    }
                    className="min-h-[38px] px-2.5 rounded-lg border theme-input text-xs"
                  />
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Detalle / Concepto"
                    className="min-h-[38px] px-2.5 rounded-lg border theme-input text-xs"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    placeholder="Monto $"
                    className="min-h-[38px] px-2.5 rounded-lg border theme-input text-xs font-mono-num"
                  />
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="min-h-[38px] px-2.5 rounded-lg border theme-input text-xs"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingPayable}
                    className="min-h-[36px] px-4 rounded-lg bg-slate-900 text-white text-xs font-bold"
                  >
                    {savingPayable ? 'Guardando…' : 'Guardar Cuenta por Pagar'}
                  </button>
                </div>
              </form>
            )}

            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
              {radar[openLight].length === 0 ? (
                <p className="p-5 text-center text-xs text-slate-500 bg-white">
                  No hay cobros ni deudas en esta categoría del semáforo.
                </p>
              ) : (
                radar[openLight].map(renderEntryRow)
              )}
            </div>
          </div>
        )}
      </div>

      {/* Collapsible VIP Customer Ranking + Satisfaction */}
      <div className="surface-card rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setVipOpen((p) => !p)}
          aria-expanded={vipOpen}
          className="w-full p-4 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-slate-50/70 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <Crown className="w-5 h-5 text-amber-500 shrink-0" />
            <div>
              <p className="text-sm font-bold text-slate-900">
                Ranking de Clientes VIP ({vipRanking.length})
              </p>
              <p className="text-[11px] text-slate-500">
                {satisfaction.average !== null
                  ? `Satisfacción promedio en tickets: ${satisfaction.average} / 5 ⭐ (${satisfaction.count} votos)`
                  : 'Clientes frecuentes ordenados por volumen de compra'}
              </p>
            </div>
          </div>
          {vipOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </button>

        {vipOpen && (
          <div className="p-4 pt-0 border-t border-slate-100">
            {vipRanking.length === 0 ? (
              <p className="pt-4 text-center text-xs text-slate-500">
                Registra ventas o pedidos con nombre de cliente para generar el ranking VIP.
              </p>
            ) : (
              <div className="pt-3 divide-y divide-slate-100">
                {vipRanking.map((vip, idx) => (
                  <div
                    key={vip.key}
                    className="py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${
                          vip.tier === 'oro'
                            ? 'bg-amber-100 text-amber-800'
                            : vip.tier === 'plata'
                            ? 'bg-slate-200 text-slate-800'
                            : 'bg-orange-100 text-orange-800'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                          <span>{vip.name}</span>
                          {vip.avgRating !== null && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-600 font-semibold">
                              <Star className="w-3 h-3 fill-amber-400" />
                              {vip.avgRating}
                            </span>
                          )}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {vip.purchaseCount} compra(s)
                          {vip.pendingDebtUsd > 0
                            ? ` · Fiado activo: ${formatUsd(vip.pendingDebtUsd)}`
                            : ' · Sin deuda pendiente'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-num font-black text-emerald-700">
                        {formatUsd(vip.totalSpentUsd)}
                      </span>
                      {vip.phone && (
                        <a
                          href={buildWhatsappUrl(
                            vip.phone,
                            `¡Hola ${vip.name}! Gracias por ser cliente VIP de ${businessName} 🌟. Tenemos ofertas especiales para ti hoy.`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          aria-label={`Enviar saludo VIP a ${vip.name}`}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
