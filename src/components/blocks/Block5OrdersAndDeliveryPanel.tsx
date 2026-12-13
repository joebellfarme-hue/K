import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  MessageCircle,
  Plus,
  QrCode,
  ScanLine,
  ShieldAlert,
  Trash2,
  Truck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  CourierProfile,
  DeliveryZone,
  StorefrontOrder,
  StorefrontOrderStatus,
  StorefrontSettings,
} from '../../types';
import {
  buildCourierDispatchWhatsappText,
  buildCustomerOnTheWayWhatsappText,
  buildOrderDeliveredWhatsappText,
  buildOrderReadyWhatsappText,
  computeCourierReconciliation,
  validateOrderQrScan,
} from '../../utils/block5Logic';
import { formatBs, formatUsd, makeDocId } from '../../utils/format';
import { buildWhatsappUrl } from '../../utils/invoiceUtils';
import { BarcodeScannerModal } from '../BarcodeScannerModal';
import { QrCodeSvg } from '../QrCodeSvg';

interface Block5OrdersAndDeliveryPanelProps {
  businessName: string;
  rate: number;
  orders: StorefrontOrder[];
  settings: StorefrontSettings;
  isAdmin: boolean;
  onSaveSettings: (next: StorefrontSettings) => Promise<void>;
  onUpdateOrderStatus: (
    order: StorefrontOrder,
    status: StorefrontOrderStatus,
    extra?: Partial<StorefrontOrder>
  ) => Promise<void>;
  onConfirmQrPickup: (order: StorefrontOrder, recordSaleInCaja: boolean) => Promise<void>;
  onReconcileCourier: (courierId: string, orderIds: string[]) => Promise<void>;
  onOpenStorefrontModal: () => void;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

const STATUS_BADGE: Record<StorefrontOrderStatus, { label: string; cls: string }> = {
  recibido: { label: 'Recibido', cls: 'bg-sky-100 text-sky-800 border-sky-200' },
  listo: { label: 'Listo para Retirar', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  en_camino: { label: 'En Camino', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  entregado: { label: 'Entregado (QR Bloqueado)', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  cancelado: { label: 'Cancelado', cls: 'bg-slate-200 text-slate-700 border-slate-300' },
};

export const Block5OrdersAndDeliveryPanel: React.FC<Block5OrdersAndDeliveryPanelProps> = ({
  businessName,
  rate,
  orders,
  settings,
  isAdmin,
  onSaveSettings,
  onUpdateOrderStatus,
  onConfirmQrPickup,
  onReconcileCourier,
  onOpenStorefrontModal,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<'orders' | 'delivery'>('orders');
  const [statusFilter, setStatusFilter] = useState<'active' | 'entregado' | 'all'>('active');

  // Single-Use QR Pickup Scanner state
  const [qrInput, setQrInput] = useState('');
  const [showCameraQr, setShowCameraQr] = useState(false);
  const [scannedOrder, setScannedOrder] = useState<StorefrontOrder | null>(null);
  const [fraudWarningOrder, setFraudWarningOrder] = useState<StorefrontOrder | null>(null);
  const [justConfirmedOrder, setJustConfirmedOrder] = useState<StorefrontOrder | null>(null);
  const [recordSaleOnDelivery, setRecordSaleOnDelivery] = useState(true);
  const [confirmingDelivery, setConfirmingDelivery] = useState(false);

  // Courier assignment state
  const [assigningOrder, setAssigningOrder] = useState<StorefrontOrder | null>(null);
  const [selectedCourierId, setSelectedCourierId] = useState('');
  const [selectedZoneId, setSelectedZoneId] = useState('');
  const [newCourierName, setNewCourierName] = useState('');
  const [newCourierPhone, setNewCourierPhone] = useState('');
  const [newCourierVehicle, setNewCourierVehicle] = useState('');
  const [newZoneName, setNewZoneName] = useState('');
  const [newZoneFee, setNewZoneFee] = useState('');

  const filteredOrders = useMemo(() => {
    const sorted = [...orders].sort((a, b) => b.createdAtTs - a.createdAtTs);
    if (statusFilter === 'active') {
      return sorted.filter(
        (o) => o.status !== 'entregado' && o.status !== 'cancelado'
      );
    }
    if (statusFilter === 'entregado') {
      return sorted.filter((o) => o.status === 'entregado');
    }
    return sorted;
  }, [orders, statusFilter]);

  const activeOrdersCount = useMemo(
    () =>
      orders.filter((o) => o.status !== 'entregado' && o.status !== 'cancelado').length,
    [orders]
  );

  const reconciliationList = useMemo(
    () => computeCourierReconciliation(orders, settings.couriers),
    [orders, settings.couriers]
  );

  const handleCheckQrCode = (raw: string) => {
    setFraudWarningOrder(null);
    setJustConfirmedOrder(null);
    const res = validateOrderQrScan(raw, orders);
    if (res.status === 'not_found') {
      setScannedOrder(null);
      onToast('error', `No se encontró ningún pedido con el código "${raw}".`);
      return;
    }
    if (res.status === 'already_delivered') {
      setScannedOrder(null);
      setFraudWarningOrder(res.order);
      onToast(
        'error',
        `ALERTA: El QR de ${res.order.orderCode} ya fue ENTREGADO y está bloqueado.`
      );
      return;
    }
    if (res.status === 'cancelled') {
      setScannedOrder(null);
      onToast('warning', `El pedido ${res.order.orderCode} fue cancelado.`);
      return;
    }
    setScannedOrder(res.order);
  };

  const handleConfirmDeliveryClick = async () => {
    if (!scannedOrder) return;
    setConfirmingDelivery(true);
    try {
      await onConfirmQrPickup(scannedOrder, recordSaleOnDelivery);
      setJustConfirmedOrder({
        ...scannedOrder,
        status: 'entregado',
        qrLocked: true,
        paymentStatus: 'pagado',
      });
      setScannedOrder(null);
      setQrInput('');
    } finally {
      setConfirmingDelivery(false);
    }
  };

  const handleAddCourier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourierName.trim() || !newCourierPhone.trim()) {
      onToast('error', 'Indica nombre y WhatsApp del motorizado.');
      return;
    }
    const nextCourier: CourierProfile = {
      id: makeDocId('mot'),
      name: newCourierName.trim().slice(0, 60),
      phone: newCourierPhone.trim().slice(0, 32),
      ...(newCourierVehicle.trim() ? { vehicle: newCourierVehicle.trim().slice(0, 40) } : {}),
      active: true,
    };
    await onSaveSettings({
      ...settings,
      couriers: [...settings.couriers, nextCourier],
    });
    setNewCourierName('');
    setNewCourierPhone('');
    setNewCourierVehicle('');
    onToast('success', `Motorizado ${nextCourier.name} agregado.`);
  };

  const handleDeleteCourier = async (id: string) => {
    await onSaveSettings({
      ...settings,
      couriers: settings.couriers.filter((c) => c.id !== id),
    });
  };

  const handleAddZone = async (e: React.FormEvent) => {
    e.preventDefault();
    const fee = Math.max(0, Number(newZoneFee.replace(',', '.')) || 0);
    if (!newZoneName.trim()) {
      onToast('error', 'Escribe el nombre de la zona de delivery.');
      return;
    }
    const nextZone: DeliveryZone = {
      id: makeDocId('zn'),
      name: newZoneName.trim().slice(0, 60),
      feeUsd: +fee.toFixed(2),
    };
    await onSaveSettings({
      ...settings,
      deliveryZones: [...settings.deliveryZones, nextZone],
    });
    setNewZoneName('');
    setNewZoneFee('');
    onToast('success', `Zona "${nextZone.name}" agregada.`);
  };

  const handleAssignCourierSubmit = async () => {
    if (!assigningOrder) return;
    const courier = settings.couriers.find((c) => c.id === selectedCourierId);
    if (!courier) {
      onToast('error', 'Selecciona un motorizado.');
      return;
    }
    const zone = settings.deliveryZones.find((z) => z.id === selectedZoneId);
    const feeUsd = zone ? zone.feeUsd : assigningOrder.deliveryFeeUsd;
    const nextTotal = +(assigningOrder.subtotalUsd + feeUsd).toFixed(2);
    await onUpdateOrderStatus(assigningOrder, 'en_camino', {
      fulfillmentType: 'delivery',
      courierId: courier.id,
      courierName: courier.name,
      courierPhone: courier.phone,
      deliveryZoneName: zone?.name || assigningOrder.deliveryZoneName,
      deliveryFeeUsd: feeUsd,
      totalUsd: nextTotal,
    });
    setAssigningOrder(null);
    onToast('success', `Pedido ${assigningOrder.orderCode} asignado a ${courier.name}.`);
  };

  return (
    <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
      {/* Header & Top Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <QrCode className="w-5 h-5 text-blue-600 shrink-0" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Pedidos Remotos, QR Único y Delivery ({activeOrdersCount} activos)
            </h2>
            <p className="text-[11px] text-slate-500">
              Menú autoservicio sin cola, bloqueo antifraude al entregar y cuadre de motorizados
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={onOpenStorefrontModal}
            className="min-h-[38px] px-3 rounded-xl theme-btn-primary text-xs font-bold inline-flex items-center gap-1.5"
          >
            <QrCode className="w-4 h-4" />
            <span>Cartel y Link QR</span>
          </button>
          <div className="inline-flex rounded-xl border theme-pill-group p-0.5">
            <button
              type="button"
              onClick={() => setSubTab('orders')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                subTab === 'orders' ? 'theme-pill-active' : 'theme-pill'
              }`}
            >
              Pedidos y QR
            </button>
            <button
              type="button"
              onClick={() => setSubTab('delivery')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 ${
                subTab === 'delivery' ? 'theme-pill-active' : 'theme-pill'
              }`}
            >
              <Bike className="w-3.5 h-3.5" />
              <span>Motorizados ({reconciliationList.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Single-Use QR Pickup Lock Verifier Bar */}
      <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-blue-700 shrink-0" />
            <p className="text-xs font-bold text-blue-950">
              Validar Ticket QR de Retiro (Uso Único Antifraude)
            </p>
          </div>
          <div className="flex flex-wrap sm:flex-nowrap gap-1.5 flex-1 sm:max-w-md min-w-0">
            <input
              type="text"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCheckQrCode(qrInput);
                }
              }}
              placeholder="Ej. PED-104 o pega token QR…"
              className="flex-1 min-w-[140px] min-h-[38px] px-3 py-1.5 rounded-xl border border-blue-200 bg-white text-xs font-mono-num"
            />
            <button
              type="button"
              onClick={() => handleCheckQrCode(qrInput)}
              className="min-h-[38px] px-3 rounded-xl bg-blue-700 text-white text-xs font-bold hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              Validar
            </button>
            <button
              type="button"
              onClick={() => setShowCameraQr(true)}
              aria-label="Escanear QR con cámara"
              className="min-h-[38px] px-3 rounded-xl border border-blue-300 bg-white text-blue-700 text-xs font-bold hover:bg-blue-100 inline-flex items-center gap-1 shrink-0"
            >
              <ScanLine className="w-4 h-4" />
              <span>Cámara</span>
            </button>
          </div>
        </div>

        {/* BOLD RED FRAUD WARNING on duplicate scan */}
        {fraudWarningOrder && (
          <div
            role="alert"
            className="rounded-2xl border-2 border-red-600 bg-red-600 text-white p-4 shadow-lg space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-6 h-6 shrink-0" />
                <p className="text-sm font-black uppercase tracking-wide">
                  ALERTA DE SEGURIDAD: QR YA UTILIZADO (ENTREGADO)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFraudWarningOrder(null)}
                className="text-white/80 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs font-semibold">
              El pedido <span className="font-mono-num underline">{fraudWarningOrder.orderCode}</span>{' '}
              de <strong>{fraudWarningOrder.customerName}</strong> ya fue marcado como{' '}
              <strong>ENTREGADO</strong>
              {fraudWarningOrder.deliveredAtTs
                ? ` el ${new Date(fraudWarningOrder.deliveredAtTs).toLocaleString('es-VE')}`
                : ''}
              {fraudWarningOrder.deliveredBy ? ` por ${fraudWarningOrder.deliveredBy}` : ''}.
              Bloquea entregas duplicadas.
            </p>
          </div>
        )}

        {/* Valid QR Packing List */}
        {scannedOrder && (
          <div className="rounded-2xl border-2 border-emerald-400 bg-white p-4 space-y-3 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-black font-mono-num text-slate-900">
                    {scannedOrder.orderCode}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                    {scannedOrder.paymentStatus === 'pago_al_retirar'
                      ? 'PAGO AL RETIRAR'
                      : 'YA PAGADO'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Cliente: <strong>{scannedOrder.customerName}</strong> · Tel:{' '}
                  {scannedOrder.customerPhone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScannedOrder(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 space-y-1 text-xs">
              <p className="font-bold text-slate-800">Lista de empaque:</p>
              {scannedOrder.items.map((it, idx) => (
                <div key={idx} className="flex justify-between gap-2">
                  <span className="text-slate-700">
                    • {it.qty} {it.unit} × {it.name}
                    {it.note ? ` (${it.note})` : ''}
                  </span>
                  <span className="font-mono-num font-semibold">{formatUsd(it.subtotal)}</span>
                </div>
              ))}
              <div className="pt-1.5 border-t border-slate-200 flex justify-between font-black text-blue-800 font-mono-num">
                <span>Total a cobrar / entregar:</span>
                <span>
                  {formatUsd(scannedOrder.totalUsd)} ({formatBs(scannedOrder.totalUsd, rate)})
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recordSaleOnDelivery}
                  onChange={(e) => setRecordSaleOnDelivery(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-600"
                />
                <span>Registrar cobro en Caja y descontar inventario</span>
              </label>
              <button
                type="button"
                disabled={confirmingDelivery}
                onClick={() => void handleConfirmDeliveryClick()}
                className="min-h-[42px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700 inline-flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {confirmingDelivery
                    ? 'Bloqueando QR…'
                    : 'Confirmar Entrega (Bloquear QR)'}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Post-delivery 1-tap WhatsApp confirmation prompt */}
        {justConfirmedOrder && (
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="text-xs text-emerald-900">
              <p className="font-bold">
                ✅ {justConfirmedOrder.orderCode} marcado como ENTREGADO y QR bloqueado.
              </p>
              <p className="text-[11px] text-emerald-800">
                Envía la confirmación y encuesta de satisfacción al cliente por WhatsApp:
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href={buildWhatsappUrl(
                  justConfirmedOrder.customerPhone,
                  buildOrderDeliveredWhatsappText({
                    businessName,
                    order: justConfirmedOrder,
                    rate,
                  })
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 inline-flex items-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Confirmar WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={() => setJustConfirmedOrder(null)}
                className="min-h-[36px] px-2.5 rounded-xl border border-emerald-300 text-emerald-800 text-xs"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}
      </div>

      {subTab === 'orders' ? (
        <div className="space-y-3">
          <div className="flex items-center gap-1.5">
            {(
              [
                ['active', `Activos (${activeOrdersCount})`],
                ['entregado', 'Entregados'],
                ['all', `Todos (${orders.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setStatusFilter(id)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                  statusFilter === id ? 'theme-pill-active' : 'theme-btn-outline'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredOrders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-2">
              <p className="text-xs font-semibold text-slate-600">
                No hay pedidos remotos en esta vista.
              </p>
              <p className="text-[11px] text-slate-500">
                Comparte tu Cartel QR para que los clientes pidan directo desde su teléfono sin hacer cola.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredOrders.map((order) => {
                const badge = STATUS_BADGE[order.status];
                return (
                  <div
                    key={order.id}
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black font-mono-num text-slate-900">
                            {order.orderCode}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                            {order.fulfillmentType === 'delivery' ? 'Delivery' : 'Retiro en Tienda'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">
                          <strong>{order.customerName}</strong> · {order.customerPhone} ·{' '}
                          {order.dateStr} {order.timeStr}
                        </p>
                        {order.deliveryAddress && (
                          <p className="text-[11px] text-slate-500">
                            📍 {order.deliveryAddress}
                            {order.courierName ? ` · Motorizado: ${order.courierName}` : ''}
                          </p>
                        )}
                      </div>

                      <div className="text-right font-mono-num shrink-0">
                        <p className="text-sm font-black text-slate-900">
                          {formatUsd(order.totalUsd)}
                        </p>
                        <p className="text-[11px] text-blue-700 font-semibold">
                          {formatBs(order.totalUsd, rate)}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 text-[11px] text-slate-700 flex flex-wrap gap-x-3 gap-y-1">
                      {order.items.map((it, i) => (
                        <span key={i}>
                          • {it.qty} {it.unit} {it.name}
                          {it.note ? ` (${it.note})` : ''}
                        </span>
                      ))}
                    </div>

                    {order.status !== 'entregado' && order.status !== 'cancelado' && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {order.status === 'recibido' && (
                          <button
                            type="button"
                            onClick={() => void onUpdateOrderStatus(order, 'listo')}
                            className="min-h-[34px] px-3 rounded-lg bg-amber-500 text-white text-[11px] font-bold hover:bg-amber-600"
                          >
                            Marcar Listo para Retirar
                          </button>
                        )}
                        {(order.status === 'listo' || order.status === 'recibido') && (
                          <a
                            href={buildWhatsappUrl(
                              order.customerPhone,
                              buildOrderReadyWhatsappText({ businessName, order, rate })
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[34px] px-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Avisar Listo</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setAssigningOrder(order);
                            setSelectedCourierId(settings.couriers[0]?.id || '');
                            setSelectedZoneId(settings.deliveryZones[0]?.id || '');
                          }}
                          className="min-h-[34px] px-2.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-800 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>Asignar Motorizado</span>
                        </button>
                        {order.courierName && (
                          <>
                            <a
                              href={buildWhatsappUrl(
                                order.courierPhone,
                                buildCourierDispatchWhatsappText({ businessName, order, rate })
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[34px] px-2.5 rounded-lg border border-slate-300 bg-slate-100 text-slate-800 text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <Bike className="w-3.5 h-3.5" />
                              <span>Enviar a Motorizado</span>
                            </a>
                            <a
                              href={buildWhatsappUrl(
                                order.customerPhone,
                                buildCustomerOnTheWayWhatsappText({ businessName, order, rate })
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[34px] px-2.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>Avisar En Camino</span>
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setQrInput(order.orderCode);
                            handleCheckQrCode(order.orderCode);
                          }}
                          className="min-h-[34px] px-3 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 inline-flex items-center gap-1"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Entregar y Bloquear QR</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Delivery / Motorizado Module */
        <div className="space-y-4">
          {/* End-of-day Courier Reconciliation */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <ClipboardCheck className="w-4 h-4 text-emerald-600" />
              <span>Cuadre de Motorizados del Día</span>
            </h3>
            {reconciliationList.length === 0 ? (
              <p className="text-xs text-slate-500 rounded-xl border border-slate-200 p-4 text-center">
                Sin viajes pendientes por cuadrar. Registra motorizados abajo y asigna pedidos.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {reconciliationList.map((rec) => (
                  <div
                    key={rec.courierId}
                    className="rounded-xl border border-slate-200 bg-white p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-slate-900">{rec.courierName}</p>
                        <p className="text-[10px] text-slate-500">
                          {rec.tripsCount} viaje(s) · {rec.deliveredCount} entregados ·{' '}
                          {rec.activeCount} en ruta
                        </p>
                      </div>
                      <div className="text-right font-mono-num">
                        <p className="text-xs font-black text-emerald-700">
                          Cobrar: {formatUsd(rec.totalCashToCollectUsd)}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          Envíos: {formatUsd(rec.totalDeliveryFeesUsd)}
                        </p>
                      </div>
                    </div>
                    {rec.orderIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void onReconcileCourier(rec.courierId, rec.orderIds)}
                        className="w-full min-h-[34px] rounded-lg bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800"
                      >
                        Cerrar Cuadre del Motorizado ({rec.orderIds.length} viajes)
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {isAdmin && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
              {/* Couriers CRUD */}
              <div className="space-y-2.5">
                <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 text-blue-600" />
                  <span>Motorizados ({settings.couriers.length})</span>
                </p>
                <form onSubmit={handleAddCourier} className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newCourierName}
                      onChange={(e) => setNewCourierName(e.target.value)}
                      placeholder="Nombre motorizado"
                      className="min-h-[38px] px-3 py-1.5 rounded-xl border theme-input text-xs"
                    />
                    <input
                      type="tel"
                      value={newCourierPhone}
                      onChange={(e) => setNewCourierPhone(e.target.value)}
                      placeholder="WhatsApp"
                      className="min-h-[38px] px-3 py-1.5 rounded-xl border theme-input text-xs"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newCourierVehicle}
                      onChange={(e) => setNewCourierVehicle(e.target.value)}
                      placeholder="Moto / Placa (opcional)"
                      className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl border theme-input text-xs"
                    />
                    <button
                      type="submit"
                      className="min-h-[38px] px-3 rounded-xl theme-btn-primary text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar</span>
                    </button>
                  </div>
                </form>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                  {settings.couriers.map((c) => (
                    <div key={c.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{c.name}</p>
                        <p className="text-[10px] text-slate-500">
                          {c.phone} {c.vehicle ? `· ${c.vehicle}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteCourier(c.id)}
                        className="text-slate-400 hover:text-red-600 p-1"
                        aria-label={`Eliminar motorizado ${c.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {settings.couriers.length === 0 && (
                    <p className="p-3 text-[11px] text-slate-400 text-center">Sin motorizados.</p>
                  )}
                </div>
              </div>

              {/* Delivery Zones CRUD */}
              <div className="space-y-2.5">
                <p className="text-xs font-bold text-slate-800">
                  Zonas y Tarifas de Delivery ({settings.deliveryZones.length})
                </p>
                <form onSubmit={handleAddZone} className="flex gap-2">
                  <input
                    type="text"
                    value={newZoneName}
                    onChange={(e) => setNewZoneName(e.target.value)}
                    placeholder="Nombre zona (ej. Norte)"
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl border theme-input text-xs"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    value={newZoneFee}
                    onChange={(e) => setNewZoneFee(e.target.value)}
                    placeholder="Tarifa $"
                    className="w-24 min-h-[38px] px-2.5 py-1.5 rounded-xl border theme-input text-xs font-mono-num"
                  />
                  <button
                    type="submit"
                    className="min-h-[38px] px-3 rounded-xl theme-btn-primary text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                  {settings.deliveryZones.map((z) => (
                    <div key={z.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">{z.name}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-bold text-blue-700">
                          {formatUsd(z.feeUsd)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void onSaveSettings({
                              ...settings,
                              deliveryZones: settings.deliveryZones.filter((x) => x.id !== z.id),
                            })
                          }
                          className="text-slate-400 hover:text-red-600 p-1"
                          aria-label={`Eliminar zona ${z.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Assign Courier Modal */}
      {assigningOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md theme-modal rounded-2xl border p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                Asignar Motorizado a {assigningOrder.orderCode}
              </h3>
              <button type="button" onClick={() => setAssigningOrder(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            {settings.couriers.length === 0 ? (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                Primero agrega un motorizado en la pestaña "Motorizados".
              </p>
            ) : (
              <>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Motorizado
                  </label>
                  <select
                    value={selectedCourierId}
                    onChange={(e) => setSelectedCourierId(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border theme-input text-xs"
                  >
                    {settings.couriers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Zona / Tarifa Delivery
                  </label>
                  <select
                    value={selectedZoneId}
                    onChange={(e) => setSelectedZoneId(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border theme-input text-xs"
                  >
                    {settings.deliveryZones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name} (+{formatUsd(z.feeUsd)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAssigningOrder(null)}
                    className="min-h-[38px] px-3 rounded-xl border theme-btn-outline text-xs font-semibold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAssignCourierSubmit()}
                    className="min-h-[38px] px-4 rounded-xl theme-btn-primary text-xs font-bold"
                  >
                    Despachar Pedido
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {showCameraQr && (
        <BarcodeScannerModal
          title="Escanear Ticket QR de Pedido"
          subtitle="Apunta al código QR del cliente para verificar entrega única."
          onDetected={(code) => {
            setShowCameraQr(false);
            setQrInput(code);
            handleCheckQrCode(code);
          }}
          onClose={() => setShowCameraQr(false)}
        />
      )}
    </div>
  );
};
