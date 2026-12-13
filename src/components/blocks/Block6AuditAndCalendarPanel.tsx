import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Copy,
  FileText,
  MessageCircle,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  BusinessConfig,
  CapitalMovement,
  DrawerSession,
  EmployeeLedgerEntry,
  FiadoAccount,
  InventoryAudit,
  InventoryItem,
  StaffMember,
  Transaction,
} from '../../types';
import {
  buildNightlyExecutiveSummaryText,
  downloadCalendarIcs,
} from '../../utils/block6Logic';
import { formatUsd } from '../../utils/format';
import { buildWhatsappUrl } from '../../utils/invoiceUtils';

interface Block6AuditAndCalendarPanelProps {
  business: BusinessConfig;
  transactions: Transaction[];
  staffList: StaffMember[];
  drawerSessions: DrawerSession[];
  capitalMovements: CapitalMovement[];
  employeeLedger: EmployeeLedgerEntry[];
  audits: InventoryAudit[];
  inventory: InventoryItem[];
  fiados: FiadoAccount[];
  rate: number;
  isOwner: boolean;
  onDeleteAudit?: (auditId: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

export const Block6AuditAndCalendarPanel: React.FC<Block6AuditAndCalendarPanelProps> = ({
  business,
  transactions,
  staffList,
  drawerSessions,
  capitalMovements,
  employeeLedger,
  audits,
  inventory,
  fiados,
  rate,
  isOwner,
  onDeleteAudit,
  onNotify,
}) => {
  const [auditFilter, setAuditFilter] = useState<'all' | 'panic' | 'pin' | 'voucher' | 'stock'>('all');
  const [calTitle, setCalTitle] = useState('Pago de Nómina / Proveedores');
  const [calDate, setCalDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [calHour, setCalHour] = useState('09');
  const [calNotes, setCalNotes] = useState('');
  const [ownerPhone, setOwnerPhone] = useState(
    () => staffList.find((s) => s.isOwner)?.phone || ''
  );

  const lowStockCount = useMemo(
    () => inventory.filter((i) => i.quantity <= 5).length,
    [inventory]
  );
  const fiadosTotalUsd = useMemo(
    () => fiados.reduce((s, f) => s + (Number(f.amountUsd) || 0), 0),
    [fiados]
  );

  const nightlyText = useMemo(
    () =>
      buildNightlyExecutiveSummaryText({
        business,
        transactions,
        staffList,
        drawerSessions,
        capitalMovements,
        employeeLedger,
        rate,
        lowStockCount,
        fiadosTotalUsd,
      }),
    [
      business,
      transactions,
      staffList,
      drawerSessions,
      capitalMovements,
      employeeLedger,
      rate,
      lowStockCount,
      fiadosTotalUsd,
    ]
  );

  const filteredAudits = useMemo(() => {
    const base = audits.filter((a) => {
      const m = a.message.toUpperCase();
      if (auditFilter === 'panic') return m.includes('ALERTA SILENCIOSA');
      if (auditFilter === 'pin') return m.includes('AUTORIZ') || m.includes('PIN');
      if (auditFilter === 'voucher') return m.includes('VALE');
      if (auditFilter === 'stock') return m.includes('STOCK') || m.includes('MERMA') || m.includes('AGOTADO');
      return true;
    });
    return base;
  }, [audits, auditFilter]);

  const applyPreset = (preset: 'nomina' | 'proveedor' | 'fiados' | 'turno') => {
    if (preset === 'nomina') {
      setCalTitle(`Pago de Nómina — ${business.name}`);
      setCalHour('17');
      setCalNotes('Revisar vales Costo+5%, adelantos y bonos en Ajustes.');
    } else if (preset === 'proveedor') {
      setCalTitle(`Pago a Proveedor — ${business.name}`);
      setCalHour('10');
      setCalNotes('Verificar facturas pendientes en Radar Financiero.');
    } else if (preset === 'fiados') {
      setCalTitle(`Cobranza de Fiados (${formatUsd(fiadosTotalUsd)})`);
      setCalHour('09');
      setCalNotes('Enviar recordatorios por WhatsApp desde Fiados.');
    } else {
      setCalTitle(`Cambio de Turno / Arqueo — ${business.name}`);
      setCalHour('14');
      setCalNotes('Ejecutar Arqueo Ciego y conteo de divisas/Bs.');
    }
  };

  const handleDownloadCalendar = () => {
    if (!calTitle.trim()) return;
    downloadCalendarIcs({
      title: calTitle.trim(),
      description: calNotes.trim() || `Recordatorio programado desde ${business.name}.`,
      dateStr: calDate,
      hourLocal: Math.max(0, Math.min(23, Number(calHour) || 9)),
      location: business.name,
    });
    onNotify('success', 'Evento descargado (.ics). Ábrelo para guardarlo en tu Calendario.');
  };

  return (
    <div className="space-y-4">
      {/* Resumen Ejecutivo Nocturno */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-emerald-600" />
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Resumen Ejecutivo Nocturno (1-Tap WhatsApp al Dueño)
              </h4>
              <p className="text-[11px] text-slate-500">
                Consolidado automático de ventas, ganancia, vales, fiados y capital del día
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              placeholder="WhatsApp del Dueño (opc)"
              className="px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs w-44"
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(nightlyText);
                  onNotify('success', 'Resumen ejecutivo copiado.');
                } catch {
                  onNotify('error', 'No se pudo copiar.');
                }
              }}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar
            </button>
            <a
              href={buildWhatsappUrl(ownerPhone, nightlyText)}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Enviar al Dueño
            </a>
          </div>
        </div>
        <pre className="whitespace-pre-wrap rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 text-xs text-slate-800 dark:text-slate-200 font-sans leading-relaxed">
          {nightlyText}
        </pre>
      </div>

      {/* Agendar en Calendario del Móvil (.ics) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <CalendarPlus className="w-4 h-4 text-blue-600" />
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              📅 Agendar en Calendario del Móvil (.ics)
            </h4>
            <p className="text-[11px] text-slate-500">
              Genera recordatorios nativos para Google Calendar / Apple Calendar con alarma 30 min antes
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => applyPreset('nomina')}
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:bg-slate-200"
          >
            Nómina
          </button>
          <button
            type="button"
            onClick={() => applyPreset('proveedor')}
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:bg-slate-200"
          >
            Pago Proveedor
          </button>
          <button
            type="button"
            onClick={() => applyPreset('fiados')}
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:bg-slate-200"
          >
            Cobranza Fiados
          </button>
          <button
            type="button"
            onClick={() => applyPreset('turno')}
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:bg-slate-200"
          >
            Cambio de Turno
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            value={calTitle}
            onChange={(e) => setCalTitle(e.target.value)}
            placeholder="Título del recordatorio"
            className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
          />
          <input
            type="date"
            value={calDate}
            onChange={(e) => setCalDate(e.target.value)}
            aria-label="Fecha del evento"
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
          <select
            value={calHour}
            onChange={(e) => setCalHour(e.target.value)}
            aria-label="Hora del evento"
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          >
            {Array.from({ length: 16 }, (_, i) => i + 6).map((h) => (
              <option key={h} value={String(h).padStart(2, '0')}>
                {String(h).padStart(2, '0')}:00
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={calNotes}
            onChange={(e) => setCalNotes(e.target.value)}
            placeholder="Nota del recordatorio (opcional)"
            className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />
          <button
            type="button"
            onClick={handleDownloadCalendar}
            className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
          >
            <CalendarPlus className="w-4 h-4" />
            📅 Agendar en Calendario del Móvil
          </button>
        </div>
      </div>

      {/* Bitácora de Auditoría y Seguridad */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600" />
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Bitácora de Auditoría y Cadena de Mando ({filteredAudits.length})
            </h4>
          </div>
          <div className="flex flex-wrap gap-1 text-[11px]">
            {(
              [
                { id: 'all', label: 'Todas' },
                { id: 'panic', label: 'Alertas Silenciosas' },
                { id: 'pin', label: 'Autorizaciones PIN' },
                { id: 'voucher', label: 'Vales' },
                { id: 'stock', label: 'Stock / Mermas' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setAuditFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg font-semibold ${
                  auditFilter === f.id
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredAudits.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-5">
            No hay eventos de auditoría bajo este filtro.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-72 overflow-y-auto">
            {filteredAudits.slice(0, 80).map((a) => {
              const isPanic = a.message.toUpperCase().includes('ALERTA SILENCIOSA');
              return (
                <div
                  key={a.id}
                  className={`py-2.5 px-2 rounded-lg flex items-start justify-between gap-2 text-xs ${
                    isPanic ? 'bg-rose-50/70 dark:bg-rose-950/25' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-500">{a.dateTimeStr}</p>
                    <p
                      className={`mt-0.5 ${
                        isPanic
                          ? 'font-bold text-rose-700 dark:text-rose-300'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {a.message}
                    </p>
                  </div>
                  {isOwner && onDeleteAudit && (
                    <button
                      type="button"
                      onClick={() => onDeleteAudit(a.id)}
                      aria-label="Eliminar registro de auditoría"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
