import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Store,
  Truck,
} from 'lucide-react';
import {
  InventoryItem,
  StorefrontOrder,
  StorefrontOrderItem,
  StorefrontSettings,
} from '../types';
import { QUALITY_TIER_META } from '../utils/block4Logic';
import { formatBs, formatUsd, sortCategoriesAlpha } from '../utils/format';
import { buildWhatsappUrl } from '../utils/invoiceUtils';
import { ProductThumbnail } from './ProductIconBadge';
import { QrCodeSvg } from './QrCodeSvg';

interface PublicStorefrontViewProps {
  businessName: string;
  logoData?: string;
  mascotName?: string;
  mascotData?: string;
  rate: number;
  inventory: InventoryItem[];
  settings: StorefrontSettings;
  onSubmitOrder: (params: {
    fulfillmentType: 'pickup' | 'delivery';
    customerName: string;
    customerPhone: string;
    deliveryAddress?: string;
    deliveryZoneId?: string;
    items: StorefrontOrderItem[];
    notes?: string;
  }) => Promise<StorefrontOrder>;
  onBackToApp?: () => void;
}

export const PublicStorefrontView: React.FC<PublicStorefrontViewProps> = ({
  businessName,
  logoData,
  mascotName = 'Koda Max',
  mascotData,
  rate,
  inventory,
  settings,
  onSubmitOrder,
  onBackToApp,
}) => {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('Todos');
  const [cart, setCart] = useState<Record<string, { item: InventoryItem; qty: number; note: string }>>({});
  const [fulfillmentType, setFulfillmentType] = useState<'pickup' | 'delivery'>('pickup');
  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    settings.deliveryZones[0]?.id || ''
  );
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedOrder, setSubmittedOrder] = useState<StorefrontOrder | null>(null);

  const inStockItems = useMemo(
    () => inventory.filter((x) => x.quantity > 0 && x.salePrice > 0),
    [inventory]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of inStockItems) {
      if (item.category.trim()) set.add(item.category.trim());
    }
    return ['Todos', ...sortCategoriesAlpha(Array.from(set))];
  }, [inStockItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inStockItems.filter((item) => {
      if (catFilter !== 'Todos' && item.category !== catFilter) return false;
      if (q) {
        return (
          item.name.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          (item.barcode || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [inStockItems, catFilter, search]);

  const cartEntries = useMemo(() => Object.values(cart), [cart]);
  const subtotalUsd = useMemo(
    () =>
      +cartEntries
        .reduce((s, entry) => s + entry.qty * entry.item.salePrice, 0)
        .toFixed(2),
    [cartEntries]
  );

  const activeZone = useMemo(
    () => settings.deliveryZones.find((z) => z.id === selectedZoneId),
    [settings.deliveryZones, selectedZoneId]
  );
  const deliveryFeeUsd =
    fulfillmentType === 'delivery' && settings.deliveryEnabled ? activeZone?.feeUsd || 0 : 0;
  const totalUsd = +(subtotalUsd + deliveryFeeUsd).toFixed(2);

  const updateCartQty = (item: InventoryItem, delta: number) => {
    setCart((prev) => {
      const curr = prev[item.id];
      const nextQty = +((curr?.qty || 0) + delta).toFixed(3);
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      }
      return {
        ...prev,
        [item.id]: {
          item,
          qty: Math.min(item.quantity, nextQty),
          note: curr?.note || '',
        },
      };
    });
  };

  const updateCartNote = (itemId: string, note: string) => {
    setCart((prev) => {
      const curr = prev[itemId];
      if (!curr) return prev;
      return { ...prev, [itemId]: { ...curr, note: note.slice(0, 120) } };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (cartEntries.length === 0) {
      setErrorMsg('Agrega al menos un producto al pedido.');
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      setErrorMsg('Ingresa tu nombre y número de WhatsApp para avisarte cuando esté listo.');
      return;
    }
    if (fulfillmentType === 'delivery' && !deliveryAddress.trim()) {
      setErrorMsg('Indica tu dirección o punto de referencia para el delivery.');
      return;
    }

    const orderItems: StorefrontOrderItem[] = cartEntries.map((entry) => ({
      productId: entry.item.id,
      name: entry.item.name,
      category: entry.item.category,
      unit: entry.item.unit,
      qty: entry.qty,
      unitPrice: entry.item.salePrice,
      subtotal: +(entry.qty * entry.item.salePrice).toFixed(2),
      ...(entry.note.trim() ? { note: entry.note.trim() } : {}),
      ...(entry.item.qualityTier ? { qualityTier: entry.item.qualityTier } : {}),
    }));

    setSubmitting(true);
    try {
      const created = await onSubmitOrder({
        fulfillmentType,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryAddress: fulfillmentType === 'delivery' ? deliveryAddress.trim() : undefined,
        deliveryZoneId: fulfillmentType === 'delivery' ? selectedZoneId : undefined,
        items: orderItems,
        notes: orderNotes.trim() || undefined,
      });
      setSubmittedOrder(created);
      setCart({});
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo enviar tu pedido. Intenta de nuevo.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-12">
      {/* Header */}
      <header className="bg-blue-700 text-white shadow-md sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {logoData ? (
              <img
                src={logoData}
                alt={businessName}
                className="w-10 h-10 rounded-xl bg-white object-contain p-1 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center font-black text-sm shrink-0">
                {businessName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-base font-extrabold truncate">{businessName}</h1>
              <p className="text-[11px] text-blue-100 truncate">
                Pedidos sin cola · Tasa del día: {rate.toFixed(2)} Bs/$
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onBackToApp && (
              <button
                type="button"
                onClick={onBackToApp}
                className="min-h-[36px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Volver al POS</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 pt-5 space-y-5">
        {!settings.active ? (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-6 text-center space-y-2">
            <Store className="w-8 h-8 text-amber-600 mx-auto" />
            <h2 className="text-base font-bold text-amber-900">
              Tienda en pausa temporal
            </h2>
            <p className="text-xs text-amber-800">
              En este momento no estamos recibiendo pedidos remotos. Intenta nuevamente en unos minutos.
            </p>
          </div>
        ) : submittedOrder ? (
          /* Order QR Ticket Confirmation */
          <section className="max-w-md mx-auto rounded-3xl border-2 border-emerald-300 bg-white p-6 shadow-xl text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div>
              <span className="inline-block px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold uppercase tracking-wide">
                {submittedOrder.paymentStatus === 'pago_al_retirar'
                  ? 'PAGO AL RETIRAR'
                  : 'PAGADO'}
              </span>
              <h2 className="mt-2 text-2xl font-black font-mono-num text-slate-900">
                {submittedOrder.orderCode}
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                ¡Pedido enviado directo a Caja! Presenta este código QR al retirar.
              </p>
            </div>

            <div className="inline-block p-3 rounded-2xl border border-slate-200 bg-white shadow-xs">
              <QrCodeSvg
                value={submittedOrder.qrToken}
                size={190}
                label={`Ticket QR ${submittedOrder.orderCode}`}
              />
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 text-left space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Cliente:</span>
                <strong className="text-slate-900">{submittedOrder.customerName}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Modalidad:</span>
                <strong className="text-slate-900">
                  {submittedOrder.fulfillmentType === 'delivery'
                    ? 'Delivery a domicilio'
                    : 'Retiro en tienda'}
                </strong>
              </div>
              <div className="border-t border-slate-200 pt-1.5 space-y-1">
                {submittedOrder.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between gap-2 text-[11px]">
                    <span className="text-slate-700 truncate">
                      {it.qty} {it.unit} x {it.name}
                      {it.note ? ` (${it.note})` : ''}
                    </span>
                    <span className="font-mono-num font-semibold text-slate-900">
                      {formatUsd(it.subtotal)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="border-t border-slate-200 pt-1.5 flex justify-between font-extrabold text-sm font-mono-num">
                <span>Total:</span>
                <span className="text-blue-700">
                  {formatUsd(submittedOrder.totalUsd)} ({formatBs(submittedOrder.totalUsd, rate)})
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {settings.whatsappPhone && (
                <a
                  href={buildWhatsappUrl(
                    settings.whatsappPhone,
                    `Hola ${businessName}, acabo de enviar mi pedido *${submittedOrder.orderCode}* por ${formatUsd(
                      submittedOrder.totalUsd
                    )} (${submittedOrder.fulfillmentType === 'delivery' ? 'Delivery' : 'Retiro'}).`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 inline-flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Confirmar por WhatsApp</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setSubmittedOrder(null)}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50"
              >
                Hacer Otro Pedido
              </button>
            </div>
          </section>
        ) : (
          <>
            {/* Welcome strip */}
            <div className="rounded-2xl bg-white border border-slate-200 p-3.5 flex items-center gap-3 shadow-xs">
              {mascotData && (
                <img
                  src={mascotData}
                  alt={mascotName}
                  className="w-11 h-11 rounded-full object-cover border border-blue-200 shrink-0"
                />
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900">
                  {settings.welcomeNote || 'Haz tu pedido sin hacer cola'}
                </p>
                <p className="text-[11px] text-slate-500">
                  Mostrando {inStockItems.length} productos disponibles · Precios en $ y Bs
                </p>
              </div>
            </div>

            {/* Search & Category filters */}
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar producto…"
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-2xl border border-slate-300 bg-white text-sm"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCatFilter(cat)}
                    className={`min-h-[34px] px-3.5 py-1 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                      catFilter === cat
                        ? 'bg-blue-700 text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Product Grid + Cart */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredItems.map((item) => {
                  const inCart = cart[item.id];
                  const tier = item.qualityTier ? QUALITY_TIER_META[item.qualityTier] : null;
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-slate-200 bg-white p-3 flex flex-col justify-between gap-2.5 shadow-xs"
                    >
                      <div className="flex items-start gap-2.5">
                        <ProductThumbnail item={item} size="md" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 flex-wrap">
                            <p className="text-xs font-bold text-slate-900 line-clamp-2">
                              {item.name}
                            </p>
                          </div>
                          {tier && (
                            <span
                              className={`inline-block mt-0.5 px-1.5 py-0.5 rounded border text-[9px] font-bold ${tier.badgeClass}`}
                            >
                              {tier.label}
                            </span>
                          )}
                          <p className="mt-1 text-sm font-black font-mono-num text-slate-900">
                            {formatUsd(item.salePrice)}{' '}
                            <span className="text-[10px] font-normal text-slate-500">
                              / {item.unit}
                            </span>
                          </p>
                          <p className="text-[11px] font-bold font-mono-num text-blue-700">
                            {formatBs(item.salePrice, rate)}
                          </p>
                        </div>
                      </div>

                      {inCart ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 bg-blue-50 border border-blue-200 rounded-xl p-1">
                            <button
                              type="button"
                              onClick={() => updateCartQty(item, -1)}
                              aria-label={`Quitar 1 ${item.name}`}
                              className="w-8 h-8 rounded-lg bg-white text-slate-800 flex items-center justify-center shadow-xs"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-xs font-extrabold font-mono-num text-blue-900">
                              {inCart.qty} {item.unit}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(item, 1)}
                              aria-label={`Agregar 1 ${item.name}`}
                              className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shadow-xs"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            value={inCart.note}
                            onChange={(e) => updateCartNote(item.id, e.target.value)}
                            placeholder="Nota (ej. bien maduro / picado fino)…"
                            className="w-full min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px]"
                          />
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => updateCartQty(item, 1)}
                          className="w-full min-h-[38px] rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Agregar</span>
                        </button>
                      )}
                    </div>
                  );
                })}
                {filteredItems.length === 0 && (
                  <p className="col-span-full py-10 text-center text-xs text-slate-500">
                    No hay productos disponibles con esa búsqueda.
                  </p>
                )}
              </div>

              {/* Order Checkout Form */}
              <form
                onSubmit={handleSubmit}
                className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 space-y-3.5 shadow-sm lg:sticky lg:top-20"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                    <ShoppingBag className="w-4 h-4 text-blue-700" />
                    <span>Tu Pedido ({cartEntries.length})</span>
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                    PAGO AL RETIRAR
                  </span>
                </div>

                {cartEntries.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    Toca "Agregar" en los productos que deseas pedir.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-[200px] overflow-y-auto text-xs">
                    {cartEntries.map((entry) => (
                      <div key={entry.item.id} className="py-1.5 flex justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 truncate">
                            {entry.qty} × {entry.item.name}
                          </p>
                          {entry.note && (
                            <p className="text-[10px] text-slate-500 italic">"{entry.note}"</p>
                          )}
                        </div>
                        <span className="font-mono-num font-bold text-slate-900 shrink-0">
                          {formatUsd(entry.qty * entry.item.salePrice)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {settings.deliveryEnabled && (
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
                    <button
                      type="button"
                      onClick={() => setFulfillmentType('pickup')}
                      className={`min-h-[36px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                        fulfillmentType === 'pickup'
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      <Store className="w-3.5 h-3.5" />
                      <span>Retirar en Tienda</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFulfillmentType('delivery')}
                      className={`min-h-[36px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                        fulfillmentType === 'delivery'
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>Delivery</span>
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Tu nombre completo"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                  />
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Tu WhatsApp (ej. 04141234567)"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                  />
                  {fulfillmentType === 'delivery' && settings.deliveryEnabled && (
                    <>
                      {settings.deliveryZones.length > 0 && (
                        <select
                          value={selectedZoneId}
                          onChange={(e) => setSelectedZoneId(e.target.value)}
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                        >
                          {settings.deliveryZones.map((z) => (
                            <option key={z.id} value={z.id}>
                              {z.name} (+{formatUsd(z.feeUsd)})
                            </option>
                          ))}
                        </select>
                      )}
                      <div className="relative">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                        <input
                          type="text"
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          placeholder="Dirección exacta, edificio o coordenadas GPS"
                          className="w-full min-h-[40px] pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                        />
                      </div>
                    </>
                  )}
                  <input
                    type="text"
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    placeholder="Nota general del pedido (opcional)"
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                  />
                </div>

                <div className="rounded-xl bg-blue-50 border border-blue-100 p-3 space-y-1 text-xs font-mono-num">
                  <div className="flex justify-between text-slate-700">
                    <span>Subtotal productos:</span>
                    <span>{formatUsd(subtotalUsd)}</span>
                  </div>
                  {deliveryFeeUsd > 0 && (
                    <div className="flex justify-between text-slate-700">
                      <span>Delivery ({activeZone?.name}):</span>
                      <span>+{formatUsd(deliveryFeeUsd)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-black text-blue-900 pt-1 border-t border-blue-200">
                    <span>Total a pagar:</span>
                    <span>
                      {formatUsd(totalUsd)} · {formatBs(totalUsd, rate)}
                    </span>
                  </div>
                </div>

                {errorMsg && (
                  <p className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-semibold">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || cartEntries.length === 0}
                  className="w-full min-h-[46px] rounded-xl bg-blue-700 text-white text-sm font-extrabold hover:bg-blue-800 disabled:opacity-50"
                >
                  {submitting ? 'Enviando pedido…' : 'Enviar Pedido (Pago al Retirar)'}
                </button>
              </form>
            </div>
          </>
        )}
      </main>
    </div>
  );
};
