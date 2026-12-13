/**
 * ============================================================================
 * [BLOCK 5: Credits & CRM (Fiados & Clientes)]
 * Customer credit accounts, instant balance lookup, WhatsApp account
 * statements, and inventory-linked multi-unit credit sales.
 * ============================================================================
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Handshake,
  MessageCircle,
  Package,
  Phone,
  Plus,
  ReceiptText,
  ScanLine,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  CartLine,
  CustomerRecord,
  FiadoAccount,
  InventoryItem,
  PayableKind,
  StaffMember,
  StorefrontOrder,
  StorefrontOrderStatus,
  StorefrontSettings,
  SupplierPayable,
  Transaction,
  UnitType,
} from '../types';
import {
  buildFiadoDueReminderWhatsappText,
  classifyDueDateTrafficLight,
} from '../utils/block5Logic';
import {
  formatBs,
  formatNum,
  formatUsd,
  parseMathQty,
  parseNum,
  sortInventoryByCategoryAndName,
  unitDecimalPlaces,
} from '../utils/format';
import { buildWhatsappUrl } from '../utils/invoiceUtils';
import { BarcodeScannerModal, BatchScannedLine } from './BarcodeScannerModal';
import { MascotAssistantBanner } from './blocks/Block1BrandingEngine';
import { Block5FinancialRadar } from './blocks/Block5FinancialRadar';
import { Block5OrdersAndDeliveryPanel } from './blocks/Block5OrdersAndDeliveryPanel';
import { Block5StorefrontModal } from './blocks/Block5StorefrontModal';
import { Modal } from './Modal';
import { ProductIconBadge, ProductThumbnail } from './ProductIconBadge';

interface FiadosTabProps {
  businessName?: string;
  logoData?: string;
  mascotName?: string;
  mascotData?: string;
  mascotAlertData?: string;
  mascotActionData?: string;
  mascotCelebrationData?: string;
  currentStaff: StaffMember;
  rate: number;
  inventory: InventoryItem[];
  fiados: FiadoAccount[];
  customers?: CustomerRecord[];
  payables?: SupplierPayable[];
  orders?: StorefrontOrder[];
  transactions?: Transaction[];
  storefrontSettings?: StorefrontSettings;
  storefrontUrl?: string;
  onSaveStorefrontSettings?: (next: StorefrontSettings) => Promise<void>;
  onUpdateOrderStatus?: (
    order: StorefrontOrder,
    status: StorefrontOrderStatus,
    extra?: Partial<StorefrontOrder>
  ) => Promise<void>;
  onConfirmQrPickup?: (order: StorefrontOrder, recordSaleInCaja: boolean) => Promise<void>;
  onReconcileCourier?: (courierId: string, orderIds: string[]) => Promise<void>;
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
  onOpenPublicPreview?: () => void;
  onCommitFiado: (params: {
    lines: CartLine[];
    clientName: string;
    customerPhone?: string;
    dueDate?: string;
  }) => Promise<void>;
  onAddItemsToFiado: (fiado: FiadoAccount, lines: CartLine[]) => Promise<void>;
  onRequestPayFiado: (fiado: FiadoAccount) => void;
  onRequestDeleteFiado: (fiado: FiadoAccount) => void;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

export const FiadosTab: React.FC<FiadosTabProps> = ({
  businessName = 'Mi Negocio',
  logoData,
  mascotName,
  mascotData,
  mascotAlertData,
  mascotActionData,
  mascotCelebrationData,
  currentStaff,
  rate,
  inventory,
  fiados,
  customers = [],
  payables = [],
  orders = [],
  transactions = [],
  storefrontSettings,
  storefrontUrl = '',
  onSaveStorefrontSettings,
  onUpdateOrderStatus,
  onConfirmQrPickup,
  onReconcileCourier,
  onPayPayable,
  onCreatePayable,
  onOpenPublicPreview,
  onCommitFiado,
  onAddItemsToFiado,
  onRequestPayFiado,
  onRequestDeleteFiado,
  onToast,
}) => {
  const [clientName, setClientName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [dueDateStr, setDueDateStr] = useState('');
  const [showStorefrontModal, setShowStorefrontModal] = useState(false);
  const [prodSearch, setProdSearch] = useState('');
  const [selectedProd, setSelectedProd] = useState('');
  const [prodDropdownOpen, setProdDropdownOpen] = useState(false);
  const [dropdownFilter, setDropdownFilter] = useState('');
  const prodDropdownRef = useRef<HTMLDivElement | null>(null);
  const newFiadoFormRef = useRef<HTMLDivElement | null>(null);
  const clientInputRef = useRef<HTMLInputElement | null>(null);

  const [customName, setCustomName] = useState('');
  const [qtyStr, setQtyStr] = useState('1');
  const [priceStr, setPriceStr] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [clientSearch, setClientSearch] = useState('');

  // Barcode scanner target ('new' fiado cart or 'append' to existing fiado modal)
  const [scannerTarget, setScannerTarget] = useState<'new' | 'append' | null>(null);

  // Add-items-to-existing-fiado modal state
  const [appendFiadoTarget, setAppendFiadoTarget] = useState<FiadoAccount | null>(null);
  const [appendCart, setAppendCart] = useState<CartLine[]>([]);
  const [appendProdId, setAppendProdId] = useState('');
  const [appendCustomName, setAppendCustomName] = useState('');
  const [appendQtyStr, setAppendQtyStr] = useState('1');
  const [appendPriceStr, setAppendPriceStr] = useState('');
  const [appendSaving, setAppendSaving] = useState(false);

  useEffect(() => {
    if (!prodDropdownOpen) return;
    const handlePointerDown = (ev: MouseEvent | TouchEvent) => {
      if (prodDropdownRef.current && !prodDropdownRef.current.contains(ev.target as Node)) {
        setProdDropdownOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setProdDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [prodDropdownOpen]);

  const sortedInventory = useMemo(() => sortInventoryByCategoryAndName(inventory), [inventory]);

  const quickFilteredInventory = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    if (!q) return [];
    return sortedInventory
      .filter(
        (x) =>
          x.name.toLowerCase().includes(q) ||
          x.category.toLowerCase().includes(q) ||
          (x.barcode || '').toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [sortedInventory, prodSearch]);

  const dropdownFilteredInventory = useMemo(() => {
    const q = dropdownFilter.trim().toLowerCase();
    if (!q) return sortedInventory;
    return sortedInventory.filter(
      (x) =>
        x.name.toLowerCase().includes(q) ||
        x.category.toLowerCase().includes(q) ||
        (x.barcode || '').toLowerCase().includes(q)
    );
  }, [sortedInventory, dropdownFilter]);

  const crmPhoneByName = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of customers) {
      if (c.name.trim() && c.phone?.trim()) {
        map.set(c.name.trim().toLowerCase(), c.phone.trim());
      }
    }
    for (const f of fiados) {
      if (f.clientName.trim() && f.customerPhone?.trim() && !map.has(f.clientName.trim().toLowerCase())) {
        map.set(f.clientName.trim().toLowerCase(), f.customerPhone.trim());
      }
    }
    return map;
  }, [customers, fiados]);

  const knownClients = useMemo(() => {
    const seen = new Map<string, { name: string; phone?: string }>();
    for (const c of customers) {
      const clean = c.name.trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.set(clean.toLowerCase(), { name: clean, phone: c.phone });
      }
    }
    for (const f of fiados) {
      const clean = f.clientName.trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.set(clean.toLowerCase(), { name: clean, phone: f.customerPhone });
      }
    }
    return Array.from(seen.values()).slice(0, 8);
  }, [customers, fiados]);

  const selectedProductObj = useMemo(
    () => sortedInventory.find((x) => x.id === selectedProd),
    [sortedInventory, selectedProd]
  );
  const activeUnit: UnitType = selectedProductObj?.unit || 'Unid.';

  const handleSelectProduct = (val: string) => {
    setSelectedProd(val);
    setProdDropdownOpen(false);
    setDropdownFilter('');
    const found = sortedInventory.find((x) => x.id === val);
    if (found && found.salePrice > 0) {
      setPriceStr(formatNum(found.salePrice, 2));
    } else if (val !== 'unk') {
      setPriceStr('');
    }
  };

  const buildFiadoLine = (): CartLine | null => {
    const q = parseMathQty(qtyStr);
    const p = parseNum(priceStr);
    if (!selectedProd || q <= 0 || p <= 0) {
      onToast('error', 'Completa artículo, cantidad y precio');
      return null;
    }
    if (selectedProd === 'unk' && !customName.trim()) {
      onToast('error', 'Escribe el nombre del producto');
      return null;
    }
    const qFmt = formatNum(q, unitDecimalPlaces(q, activeUnit));
    const pFmt = formatUsd(p);
    const description =
      selectedProd === 'unk'
        ? `❓ ${customName.trim()} (${qFmt} x ${pFmt})`
        : `${selectedProductObj?.name || ''} (${qFmt} ${activeUnit} x ${pFmt})`;

    return {
      productId: selectedProd,
      customName: customName.trim(),
      description,
      quantity: q,
      unitPrice: p,
      subtotal: +(q * p).toFixed(2),
      unit: activeUnit,
    };
  };

  const resetLineInputs = () => {
    setProdSearch('');
    setSelectedProd('');
    setDropdownFilter('');
    setCustomName('');
    setQtyStr('1');
    setPriceStr('');
  };

  const handleAddToCart = () => {
    const line = buildFiadoLine();
    if (!line) return;
    setCart((prev) => [...prev, line]);
    resetLineInputs();
  };

  const handleSaveFiado = async () => {
    if (!clientName.trim()) {
      onToast('error', 'Escribe el nombre del cliente');
      return;
    }
    if (cart.length > 0 && selectedProd) {
      onToast(
        'warning',
        'Tienes un producto seleccionado sin añadir a la lista. Toca "Añadir artículo" o limpia la selección.'
      );
      return;
    }

    let linesToCommit = [...cart];
    if (linesToCommit.length === 0) {
      const single = buildFiadoLine();
      if (!single) return;
      linesToCommit = [single];
    }

    setSubmitting(true);
    try {
      await onCommitFiado({
        lines: linesToCommit,
        clientName,
        customerPhone: customerPhone.trim(),
        dueDate: dueDateStr.trim() || undefined,
      });
      setCart([]);
      setClientName('');
      setCustomerPhone('');
      setDueDateStr('');
      resetLineInputs();
    } catch {
      // handled by caller toast
    } finally {
      setSubmitting(false);
    }
  };

  const mergeBatchIntoCart = (
    items: BatchScannedLine[],
    setter: React.Dispatch<React.SetStateAction<CartLine[]>>
  ) => {
    const valid = items.filter((it) => it.product && it.quantity > 0);
    if (valid.length === 0) return;

    setter((prev) => {
      const next = [...prev];
      for (const entry of valid) {
        const prod = entry.product!;
        const unitPrice = prod.salePrice > 0 ? prod.salePrice : 0;
        const idx = next.findIndex((l) => l.productId === prod.id);
        if (idx >= 0) {
          const cur = next[idx];
          const newQty = +(cur.quantity + entry.quantity).toFixed(3);
          const qFmt = formatNum(newQty, unitDecimalPlaces(newQty, prod.unit));
          next[idx] = {
            ...cur,
            quantity: newQty,
            subtotal: +(newQty * cur.unitPrice).toFixed(2),
            description: `${prod.name} (${qFmt} ${prod.unit} x ${formatUsd(cur.unitPrice)})`,
          };
        } else {
          const qFmt = formatNum(entry.quantity, unitDecimalPlaces(entry.quantity, prod.unit));
          next.push({
            productId: prod.id,
            customName: '',
            description: `${prod.name} (${qFmt} ${prod.unit} x ${formatUsd(unitPrice)})`,
            quantity: entry.quantity,
            unitPrice,
            subtotal: +(entry.quantity * unitPrice).toFixed(2),
            unit: prod.unit,
            category: prod.category,
          });
        }
      }
      return next;
    });

    const totalAdded = valid.reduce((s, e) => s + e.quantity, 0);
    onToast('success', `${formatNum(totalAdded, totalAdded % 1 !== 0 ? 2 : 0)} producto(s) escaneados.`);
  };

  const handleOpenAppendModal = (fiado: FiadoAccount) => {
    setAppendFiadoTarget(fiado);
    setAppendCart([]);
    setAppendProdId('');
    setAppendCustomName('');
    setAppendQtyStr('1');
    setAppendPriceStr('');
  };

  const handleAddManualToAppendCart = () => {
    const q = parseMathQty(appendQtyStr);
    const p = parseNum(appendPriceStr);
    const found = sortedInventory.find((x) => x.id === appendProdId);
    if (!appendProdId || q <= 0 || p <= 0) {
      onToast('error', 'Selecciona artículo, cantidad y precio válido');
      return;
    }
    if (appendProdId === 'unk' && !appendCustomName.trim()) {
      onToast('error', 'Escribe el nombre del artículo');
      return;
    }
    const unit: UnitType = found?.unit || 'Unid.';
    const qFmt = formatNum(q, unitDecimalPlaces(q, unit));
    const description =
      appendProdId === 'unk'
        ? `❓ ${appendCustomName.trim()} (${qFmt} x ${formatUsd(p)})`
        : `${found?.name || ''} (${qFmt} ${unit} x ${formatUsd(p)})`;
    setAppendCart((prev) => [
      ...prev,
      {
        productId: appendProdId,
        customName: appendCustomName.trim(),
        description,
        quantity: q,
        unitPrice: p,
        subtotal: +(q * p).toFixed(2),
        unit,
        category: found?.category,
      },
    ]);
    setAppendProdId('');
    setAppendCustomName('');
    setAppendQtyStr('1');
    setAppendPriceStr('');
  };

  const handleSaveAppendFiado = async () => {
    if (!appendFiadoTarget) return;
    let toCommit = [...appendCart];
    if (toCommit.length === 0 && appendProdId) {
      const q = parseMathQty(appendQtyStr);
      const p = parseNum(appendPriceStr);
      const found = sortedInventory.find((x) => x.id === appendProdId);
      if (q > 0 && p > 0 && (appendProdId !== 'unk' || appendCustomName.trim())) {
        const unit: UnitType = found?.unit || 'Unid.';
        const qFmt = formatNum(q, unitDecimalPlaces(q, unit));
        toCommit = [
          {
            productId: appendProdId,
            customName: appendCustomName.trim(),
            description:
              appendProdId === 'unk'
                ? `❓ ${appendCustomName.trim()} (${qFmt} x ${formatUsd(p)})`
                : `${found?.name || ''} (${qFmt} ${unit} x ${formatUsd(p)})`,
            quantity: q,
            unitPrice: p,
            subtotal: +(q * p).toFixed(2),
            unit,
            category: found?.category,
          },
        ];
      }
    }
    if (toCommit.length === 0) {
      onToast('error', 'Escanea o añade al menos 1 artículo para cargar a la cuenta.');
      return;
    }
    setAppendSaving(true);
    try {
      await onAddItemsToFiado(appendFiadoTarget, toCommit);
      setAppendFiadoTarget(null);
      setAppendCart([]);
    } finally {
      setAppendSaving(false);
    }
  };

  const jumpToNewFiado = (prefillName?: string, prefillPhone?: string) => {
    if (prefillName) {
      setClientName(prefillName);
      const resolvedPhone =
        prefillPhone || crmPhoneByName.get(prefillName.trim().toLowerCase()) || '';
      if (resolvedPhone) setCustomerPhone(resolvedPhone);
    }
    newFiadoFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => {
      clientInputRef.current?.focus();
    }, 250);
  };

  const filteredFiados = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    const list = !q
      ? fiados
      : fiados.filter(
          (f) =>
            f.clientName.toLowerCase().includes(q) ||
            f.description.toLowerCase().includes(q)
        );
    return [...list].sort((a, b) => b.amountUsd - a.amountUsd);
  }, [fiados, clientSearch]);

  const handleCopyStatement = async (fiado: FiadoAccount) => {
    const { daysLeft } = classifyDueDateTrafficLight(fiado.dueDate, fiado.dateStr);
    const msg = buildFiadoDueReminderWhatsappText({
      businessName,
      fiado,
      rate,
      daysLeft,
    });
    try {
      await navigator.clipboard.writeText(msg);
      onToast('success', 'Estado de cuenta copiado para enviar por WhatsApp');
    } catch {
      onToast('info', `${fiado.clientName}: ${formatUsd(fiado.amountUsd)}`);
    }
  };

  const cartTotal = cart.reduce((sum, x) => sum + x.subtotal, 0);
  const totalOwed = fiados.reduce((sum, x) => sum + x.amountUsd, 0);
  const uniqueClientsCount = useMemo(() => {
    const names = new Set(
      fiados.map((f) => f.clientName.trim().toLowerCase()).filter(Boolean)
    );
    return names.size;
  }, [fiados]);

  return (
    <div className="space-y-5">
      <MascotAssistantBanner
        mascotName={mascotName}
        mascotData={mascotData}
        mascotAlertData={mascotAlertData}
        mascotActionData={mascotActionData}
        mascotCelebrationData={mascotCelebrationData}
        businessName={businessName}
        contextTab="fia"
        inventory={sortedInventory}
        fiadosCount={fiados.length}
      />

      {storefrontSettings && onSaveStorefrontSettings && onUpdateOrderStatus && onConfirmQrPickup && onReconcileCourier && (
        <Block5OrdersAndDeliveryPanel
          businessName={businessName}
          rate={rate}
          orders={orders}
          settings={storefrontSettings}
          isAdmin={currentStaff.role === 'admin'}
          onSaveSettings={onSaveStorefrontSettings}
          onUpdateOrderStatus={onUpdateOrderStatus}
          onConfirmQrPickup={onConfirmQrPickup}
          onReconcileCourier={onReconcileCourier}
          onOpenStorefrontModal={() => setShowStorefrontModal(true)}
          onToast={onToast}
        />
      )}

      <Block5FinancialRadar
        businessName={businessName}
        rate={rate}
        fiados={fiados}
        payables={payables}
        orders={orders}
        customers={customers}
        transactions={transactions}
        onRequestPayFiado={onRequestPayFiado}
        onPayPayable={onPayPayable}
        onCreatePayable={onCreatePayable}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Customer-Service Priority: Cuentas Pendientes FIRST on mobile (order-1 lg:order-2) for instant balance lookup & payments */}
      <div className="order-1 lg:order-2 lg:col-span-7 surface-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Cuentas Pendientes ({filteredFiados.length})
            </h2>
            <p className="text-xs font-bold font-mono-num text-blue-700 mt-0.5">
              Total por cobrar: {formatUsd(totalOwed)} / {formatBs(totalOwed, rate)}
              {uniqueClientsCount > 0 ? (
                <span className="font-sans font-medium text-slate-500">
                  {' '}· {uniqueClientsCount} {uniqueClientsCount === 1 ? 'cliente' : 'clientes'}
                </span>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={() => jumpToNewFiado()}
            className="lg:hidden inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nuevo Fiado</span>
          </button>
        </div>

        {fiados.length > 0 && (
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={clientSearch}
              onChange={(e) => setClientSearch(e.target.value)}
              placeholder="Buscar cliente o producto fiado…"
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </div>
        )}

        {filteredFiados.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            {fiados.length === 0
              ? 'No hay cuentas pendientes.'
              : 'No hay coincidencias para esa búsqueda.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredFiados.map((fiado) => {
              const phone =
                fiado.customerPhone ||
                crmPhoneByName.get(fiado.clientName.trim().toLowerCase()) ||
                '';
              const { light, daysLeft } = classifyDueDateTrafficLight(
                fiado.dueDate,
                fiado.dateStr
              );
              const paidUsd = +(fiado.paidUsd || 0).toFixed(2);
              const waHref = buildWhatsappUrl(
                phone,
                buildFiadoDueReminderWhatsappText({
                  businessName,
                  fiado,
                  rate,
                  daysLeft,
                })
              );
              const lightPillCls =
                light === 'red'
                  ? 'bg-red-100 text-red-700 border-red-200'
                  : light === 'amber'
                  ? 'bg-amber-100 text-amber-800 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200';
              const lightLabel =
                daysLeft !== null
                  ? daysLeft < 0
                    ? `Vencido (${Math.abs(daysLeft)}d)`
                    : daysLeft === 0
                    ? 'Vence hoy'
                    : `Vence en ${daysLeft}d`
                  : fiado.dueDate || 'Al día';
              return (
                <div
                  key={fiado.id}
                  className="py-3 flex flex-wrap sm:flex-nowrap items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-slate-900">{fiado.clientName}</p>
                      <span
                        className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${lightPillCls}`}
                      >
                        {lightLabel}
                      </span>
                      {phone && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono-num text-slate-500">
                          <Phone className="w-3 h-3" />
                          <span>{phone}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 break-words">
                      {fiado.dateStr}
                      {fiado.dueDate ? ` · Límite: ${fiado.dueDate}` : ''} — {fiado.description}
                    </p>
                    {paidUsd > 0 && (
                      <p className="text-[11px] font-mono-num text-emerald-700 font-semibold">
                        Abonado: {formatUsd(paidUsd)} · Restante: {formatUsd(fiado.amountUsd)}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <div className="text-right font-mono-num mr-1">
                      <p className="text-sm font-bold text-slate-900">{formatUsd(fiado.amountUsd)}</p>
                      <p className="text-[11px] text-slate-500">{formatBs(fiado.amountUsd, rate)}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenAppendModal(fiado)}
                      title={`Agregar artículos / escanear a cuenta de ${fiado.clientName}`}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors inline-flex items-center gap-1 text-xs font-semibold"
                    >
                      <ScanLine className="w-3.5 h-3.5" />
                      <span>+ Ítems</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => jumpToNewFiado(fiado.clientName, phone)}
                      title={`Anotar nuevo fiado a ${fiado.clientName}`}
                      aria-label={`Anotar fiado a ${fiado.clientName}`}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition-colors"
                    >
                      <UserPlus className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyStatement(fiado)}
                      title="Copiar estado de cuenta"
                      aria-label="Copiar estado de cuenta"
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition-colors"
                    >
                      <ReceiptText className="w-4 h-4" />
                    </button>

                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Enviar aviso de cobro por WhatsApp"
                      aria-label="Cobrar por WhatsApp"
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                    </a>

                    <button
                      type="button"
                      onClick={() => onRequestPayFiado(fiado)}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
                    >
                      Abonar
                    </button>

                    {currentStaff.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => onRequestDeleteFiado(fiado)}
                        title="Eliminar cuenta fiada (requiere clave maestra)"
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Form: Nuevo Fiado */}
      <div
        ref={newFiadoFormRef}
        className="order-2 lg:order-1 lg:col-span-5 surface-card rounded-2xl p-4 sm:p-5 space-y-3.5"
      >
        <div className="flex items-center gap-2">
          <Handshake className="w-4 h-4 text-blue-600 shrink-0" />
          <h2 className="text-base font-bold text-slate-900">
            Nuevo Fiado (Descuenta Inventario)
          </h2>
        </div>

        <div className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              ref={clientInputRef}
              type="text"
              value={clientName}
              onChange={(e) => {
                const v = e.target.value;
                setClientName(v);
                const knownPh = crmPhoneByName.get(v.trim().toLowerCase());
                if (knownPh && !customerPhone) setCustomerPhone(knownPh);
              }}
              placeholder="Nombre del cliente (ej. Mateo)"
              className="sm:col-span-7 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="WhatsApp (opc.)"
              className="sm:col-span-5 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center gap-2">
            <label className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">
              Fecha límite (opc.):
            </label>
            <input
              type="date"
              value={dueDateStr}
              onChange={(e) => setDueDateStr(e.target.value)}
              className="flex-1 min-h-[38px] px-2.5 py-1 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {knownClients.length > 0 && !clientName.trim() && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Clientes:</span>
              {knownClients.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => {
                    setClientName(c.name);
                    if (c.phone) setCustomerPhone(c.phone);
                  }}
                  className="px-2 py-0.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-[11px] font-medium text-slate-700 transition-colors"
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={prodSearch}
                onChange={(e) => setProdSearch(e.target.value)}
                placeholder="Buscar producto o código…"
                className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerTarget('new')}
              title="Escanear varios productos seguidos"
              className="min-h-[42px] px-3 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <ScanLine className="w-4 h-4" />
              <span>Escanear</span>
            </button>
          </div>

          {prodSearch.trim() && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 space-y-1.5">
              {quickFilteredInventory.length === 0 ? (
                <p className="text-xs text-slate-500 px-1 py-1">Sin coincidencias.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {quickFilteredInventory.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        handleSelectProduct(item.id);
                        setProdSearch('');
                      }}
                      className="min-h-[50px] px-2.5 py-2 rounded-xl theme-option-card text-left flex items-center gap-2.5"
                    >
                      <ProductThumbnail item={item} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 truncate">{item.name}</p>
                        <p className="text-[11px] font-mono-num text-slate-500 truncate">
                          {item.category} ·{' '}
                          {formatNum(item.quantity, unitDecimalPlaces(item.quantity, item.unit))}{' '}
                          {item.unit}
                          {item.salePrice > 0 && (
                            <span className="text-[var(--accent-text)] font-bold">
                              {' '}· {formatUsd(item.salePrice)}
                            </span>
                          )}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Custom Product Dropdown with Real Photos & Fallback Icons */}
          <div ref={prodDropdownRef} className="relative">
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={prodDropdownOpen}
              onClick={() => setProdDropdownOpen((prev) => !prev)}
              className="w-full min-h-[46px] px-3 py-2 rounded-xl theme-input text-left flex items-center justify-between gap-2.5 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                {selectedProductObj ? (
                  <>
                    <ProductThumbnail item={selectedProductObj} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {selectedProductObj.name}
                      </p>
                      <p className="text-[11px] font-mono-num text-slate-500 truncate">
                        {selectedProductObj.category} ·{' '}
                        {formatNum(
                          selectedProductObj.quantity,
                          unitDecimalPlaces(selectedProductObj.quantity, selectedProductObj.unit)
                        )}{' '}
                        {selectedProductObj.unit}
                        {selectedProductObj.salePrice > 0
                          ? ` · ${formatUsd(selectedProductObj.salePrice)}`
                          : ''}
                      </p>
                    </div>
                  </>
                ) : selectedProd === 'unk' ? (
                  <>
                    <ProductIconBadge specialId="unk" size="sm" />
                    <span className="text-sm font-medium text-slate-900 truncate">
                      Producto fuera de inventario
                    </span>
                  </>
                ) : (
                  <>
                    <span
                      aria-hidden="true"
                      className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 inline-flex items-center justify-center shrink-0 text-slate-400"
                    >
                      <Package className="w-4 h-4" />
                    </span>
                    <span className="text-sm text-slate-500 truncate">
                      -- Selecciona producto --
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {selectedProd && (
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label="Limpiar selección"
                    onClick={(e) => {
                      e.stopPropagation();
                      resetLineInputs();
                      setProdDropdownOpen(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        resetLineInputs();
                        setProdDropdownOpen(false);
                      }
                    }}
                    className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </span>
                )}
                <ChevronDown
                  className={`w-4 h-4 text-slate-500 transition-transform ${
                    prodDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </div>
            </button>

            {prodDropdownOpen && (
              <div
                role="listbox"
                className="absolute left-0 right-0 z-30 mt-1.5 rounded-2xl border theme-modal shadow-xl overflow-hidden"
              >
                <div className="p-2 border-b border-[var(--border-subtle)] bg-[var(--bg-card-muted)]">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={dropdownFilter}
                      onChange={(e) => setDropdownFilter(e.target.value)}
                      placeholder="Filtrar productos o categorías…"
                      className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-xl border theme-input text-xs"
                    />
                  </div>
                </div>

                <div className="max-h-[260px] overflow-y-auto divide-y divide-[var(--border-subtle)]">
                  {dropdownFilteredInventory.map((x) => {
                    const isSel = selectedProd === x.id;
                    const dec = unitDecimalPlaces(x.quantity, x.unit);
                    const isLow = x.quantity <= 3;
                    return (
                      <button
                        key={x.id}
                        type="button"
                        role="option"
                        aria-selected={isSel}
                        onClick={() => handleSelectProduct(x.id)}
                        className={`w-full min-h-[48px] px-3 py-2 flex items-center gap-2.5 text-left transition-colors ${
                          isSel
                            ? 'bg-[var(--bg-selected)] text-[var(--text-primary)]'
                            : 'hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <ProductThumbnail item={x} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                            {x.name}
                          </p>
                          <p className="text-[11px] font-mono-num text-slate-500 truncate">
                            {x.category} ·{' '}
                            <span
                              className={
                                x.quantity <= 0
                                  ? 'text-red-600 font-semibold'
                                  : isLow
                                  ? 'text-amber-600 font-semibold'
                                  : ''
                              }
                            >
                              {formatNum(x.quantity, dec)} {x.unit}
                            </span>
                          </p>
                        </div>
                        <div className="text-right font-mono-num shrink-0 flex items-center gap-1.5">
                          {x.salePrice > 0 && (
                            <span className="text-xs font-bold text-slate-800">
                              {formatUsd(x.salePrice)}
                            </span>
                          )}
                          {isSel && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                        </div>
                      </button>
                    );
                  })}

                  {dropdownFilteredInventory.length === 0 && (
                    <p className="px-3 py-3 text-xs text-slate-500 text-center">
                      No hay productos con ese filtro.
                    </p>
                  )}

                  <button
                    type="button"
                    role="option"
                    aria-selected={selectedProd === 'unk'}
                    onClick={() => handleSelectProduct('unk')}
                    className={`w-full min-h-[48px] px-3 py-2 flex items-center gap-2.5 text-left transition-colors ${
                      selectedProd === 'unk' ? 'bg-amber-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <ProductIconBadge specialId="unk" size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-semibold text-slate-900">
                        Producto fuera de inventario
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Artículo sin registro previo
                      </p>
                    </div>
                    {selectedProd === 'unk' && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {selectedProd === 'unk' && (
          <input
            type="text"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder="Producto no registrado"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        )}

        {selectedProductObj?.unitsPerPack && selectedProductObj.unitsPerPack > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(() => {
              const upp = selectedProductObj.unitsPerPack!;
              const pName = selectedProductObj.packName || 'Caja';
              const unitP = selectedProductObj.salePrice;
              const packUnitP =
                selectedProductObj.packPrice && selectedProductObj.packPrice > 0
                  ? +(selectedProductObj.packPrice / upp).toFixed(4)
                  : unitP;
              return (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setQtyStr('1');
                      if (unitP > 0) setPriceStr(formatNum(unitP, 2));
                    }}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 bg-slate-50 hover:bg-blue-50 text-xs font-semibold text-slate-800 tap-feedback"
                  >
                    1 {selectedProductObj.unit}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const half = +(upp / 2).toFixed(2);
                      setQtyStr(String(half));
                      if (packUnitP > 0) setPriceStr(formatNum(packUnitP, 2));
                    }}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-xs font-semibold text-blue-800 tap-feedback"
                  >
                    ½ {pName} ({upp / 2})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQtyStr(String(upp));
                      if (packUnitP > 0) setPriceStr(formatNum(packUnitP, 2));
                    }}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-blue-300 bg-blue-100/80 hover:bg-blue-200 text-xs font-bold text-blue-900 tap-feedback"
                  >
                    1 {pName} ({upp})
                  </button>
                </>
              );
            })()}
          </div>
        )}

        <div className="grid grid-cols-12 gap-2">
          <input
            type="text"
            inputMode="decimal"
            value={qtyStr}
            onChange={(e) => setQtyStr(e.target.value)}
            placeholder="Cant."
            className="col-span-4 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <div className="col-span-3 min-h-[44px] px-2 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-semibold text-slate-700">
            {activeUnit}
          </div>
          <input
            type="text"
            inputMode="decimal"
            value={priceStr}
            onChange={(e) => setPriceStr(e.target.value)}
            placeholder="Precio ($)"
            className="col-span-5 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <button
          type="button"
          onClick={handleAddToCart}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl theme-btn-primary text-sm font-semibold transition-colors"
        >
          <Plus className="w-4 h-4" />
          Añadir artículo a la lista
        </button>

        {cart.length > 0 && (
          <div className="rounded-xl bg-[var(--bg-card-muted)] border border-[var(--border-subtle)] p-3 space-y-2 text-xs">
            <p className="font-bold text-[var(--text-primary)]">Artículos a anotar:</p>
            <ul className="space-y-1.5">
              {cart.map((item, idx) => (
                <li key={idx} className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                  <span className="truncate">
                    {item.description} ={' '}
                    <strong className="font-mono-num text-[var(--text-primary)]">{formatUsd(item.subtotal)}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-red-600 hover:underline font-semibold shrink-0"
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
            <div className="pt-2 border-t border-[var(--border-subtle)] font-bold text-[var(--text-primary)] font-mono-num">
              Total Fiado: {formatUsd(cartTotal)} ({formatBs(cartTotal, rate)})
            </div>
          </div>
        )}

        <button
          type="button"
          disabled={submitting}
          onClick={handleSaveFiado}
          className="w-full min-h-[46px] rounded-xl theme-btn-primary text-sm font-semibold disabled:opacity-60 transition-colors"
        >
          {submitting ? 'Guardando…' : 'Guardar Cuenta Fiada'}
        </button>
      </div>

      {/* Add-items-to-existing-fiado Modal (supports barcode batch scan + manual add) */}
      <Modal
        open={Boolean(appendFiadoTarget)}
        onClose={() => setAppendFiadoTarget(null)}
        title={
          appendFiadoTarget
            ? `Agregar artículos a ${appendFiadoTarget.clientName}`
            : 'Agregar artículos'
        }
      >
        {appendFiadoTarget && (
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs flex items-center justify-between gap-2">
              <span className="text-slate-600">Saldo actual de la cuenta:</span>
              <strong className="font-mono-num text-slate-900">
                {formatUsd(appendFiadoTarget.amountUsd)} ({formatBs(appendFiadoTarget.amountUsd, rate)})
              </strong>
            </div>

            <button
              type="button"
              onClick={() => setScannerTarget('append')}
              className="w-full min-h-[44px] rounded-xl border border-blue-300 bg-blue-50 text-blue-800 text-xs font-bold hover:bg-blue-100 inline-flex items-center justify-center gap-2 transition-colors"
            >
              <ScanLine className="w-4 h-4" />
              <span>Escanear Productos con Cámara / Pistola</span>
            </button>

            <div className="space-y-2 border-t border-slate-200 pt-2.5">
              <p className="text-[11px] font-bold text-slate-700">O agregar producto manual:</p>
              <select
                value={appendProdId}
                onChange={(e) => {
                  const id = e.target.value;
                  setAppendProdId(id);
                  const found = sortedInventory.find((x) => x.id === id);
                  if (found && found.salePrice > 0) {
                    setAppendPriceStr(formatNum(found.salePrice, 2));
                  }
                }}
                className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
              >
                <option value="">-- Selecciona producto --</option>
                {sortedInventory.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} ({formatNum(x.quantity, unitDecimalPlaces(x.quantity, x.unit))} {x.unit} · {formatUsd(x.salePrice)})
                  </option>
                ))}
                <option value="unk">❓ Producto fuera de inventario</option>
              </select>

              {appendProdId === 'unk' && (
                <input
                  type="text"
                  value={appendCustomName}
                  onChange={(e) => setAppendCustomName(e.target.value)}
                  placeholder="Nombre del producto"
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                />
              )}

              <div className="grid grid-cols-12 gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={appendQtyStr}
                  onChange={(e) => setAppendQtyStr(e.target.value)}
                  placeholder="Cant."
                  className="col-span-4 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono-num text-slate-900"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={appendPriceStr}
                  onChange={(e) => setAppendPriceStr(e.target.value)}
                  placeholder="Precio $"
                  className="col-span-4 min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono-num text-slate-900"
                />
                <button
                  type="button"
                  onClick={handleAddManualToAppendCart}
                  className="col-span-4 min-h-[40px] rounded-xl theme-btn-primary text-xs font-semibold"
                >
                  + Añadir
                </button>
              </div>
            </div>

            {appendCart.length > 0 && (
              <div className="rounded-xl bg-[var(--bg-card-muted)] border border-[var(--border-subtle)] p-3 space-y-1.5 text-xs">
                <p className="font-bold text-[var(--text-primary)]">Por sumar a la cuenta:</p>
                <ul className="space-y-1">
                  {appendCart.map((line, i) => (
                    <li key={i} className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                      <span className="truncate">
                        {line.description} ={' '}
                        <strong className="font-mono-num text-[var(--text-primary)]">{formatUsd(line.subtotal)}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setAppendCart((prev) => prev.filter((_, idx) => idx !== i))}
                        className="text-red-600 font-semibold shrink-0"
                      >
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="pt-1.5 border-t border-[var(--border-subtle)] font-bold font-mono-num text-[var(--text-primary)]">
                  Nuevo cargo: +{formatUsd(appendCart.reduce((s, l) => s + l.subtotal, 0))}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAppendFiadoTarget(null)}
                className="min-h-[42px] rounded-xl border theme-btn-outline text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={appendSaving}
                onClick={() => void handleSaveAppendFiado()}
                className="min-h-[42px] rounded-xl theme-btn-primary text-xs font-bold disabled:opacity-60"
              >
                {appendSaving ? 'Sumando…' : 'Sumar a Cuenta Fiada'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {scannerTarget && (
        <BarcodeScannerModal
          title={
            scannerTarget === 'append' && appendFiadoTarget
              ? `Escanear para ${appendFiadoTarget.clientName}`
              : 'Escáner Múltiple de Fiados'
          }
          subtitle="Escanea varios productos seguidos; el mismo código suma cantidad automáticamente."
          batchMode
          inventory={sortedInventory}
          rate={rate}
          onConfirmBatch={(items) => {
            if (scannerTarget === 'append') {
              mergeBatchIntoCart(items, setAppendCart);
            } else {
              mergeBatchIntoCart(items, setCart);
            }
            setScannerTarget(null);
          }}
          onClose={() => setScannerTarget(null)}
        />
      )}
      </div>

      {showStorefrontModal && storefrontSettings && onSaveStorefrontSettings && (
        <Block5StorefrontModal
          open={showStorefrontModal}
          businessName={businessName}
          logoData={logoData}
          mascotName={mascotName}
          mascotData={mascotData}
          storefrontUrl={storefrontUrl}
          settings={storefrontSettings}
          onSaveSettings={onSaveStorefrontSettings}
          onOpenPublicPreview={() => {
            setShowStorefrontModal(false);
            if (onOpenPublicPreview) onOpenPublicPreview();
          }}
          onClose={() => setShowStorefrontModal(false)}
          onToast={onToast}
        />
      )}
    </div>
  );
};
