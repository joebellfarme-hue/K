/**
 * ============================================================================
 * [BLOCK 3: Sales & Quick-Checkout Engine (Caja)]
 * Mobile-first POS register, [BLOCK 1] MascotAssistantBanner, 1-tap
 * unit/half-pack/pack selectors, Street Mode 2-tap quick checkout, split
 * payment up to 5 methods, batch barcode scanner, and cash drawer closing.
 * ============================================================================
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  Banknote,
  BarChart3,
  Calculator,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  FileBarChart2,
  Flame,
  Handshake,
  Hash,
  Package,
  Plus,
  QrCode,
  ReceiptText,
  Save,
  Scale,
  ScanLine,
  Search,
  ShieldAlert,
  ShoppingCart,
  Split,
  Trash2,
  Truck,
  UserCheck,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {
  BusinessFiscalProfile,
  CartLine,
  CounterfeitBillDenomination,
  CounterfeitBillRecord,
  CustomerRecord,
  DrawerExpectation,
  DrawerSession,
  FiadoAccount,
  InventoryAudit,
  InventoryItem,
  InvoiceLineRecord,
  InvoiceMetadata,
  OperationalMode,
  PaymentEntry,
  PaymentMethodName,
  PeriodFilter,
  RestockTask,
  RouteLoadout,
  StaffMember,
  StorefrontOrder,
  StorefrontOrderStatus,
  Transaction,
  TransactionType,
  UnitType,
  WithdrawalCategory,
} from '../types';
import { OrderQrValidationResult, validateOrderQrScan } from '../utils/block5Logic';
import {
  formatBs,
  formatNum,
  formatPackBreakdown,
  formatQtyWithUnit,
  formatUsd,
  getShiftLabel,
  getShiftShortLabel,
  parseMathQty,
  parseNum,
  sortInventoryByCategoryAndName,
  truncate,
  unitDecimalPlaces,
} from '../utils/format';
import {
  buildResolvedInvoiceFromDraft,
  buildResolvedInvoiceFromTx,
  computeDrawerExpectation,
  encodeInvoiceMetadata,
  findDuplicateReference,
  formatPaymentSummary,
  generateInvoiceNo,
  parseInvoiceMetadata,
  PAYMENT_METHODS,
  ResolvedInvoiceData,
} from '../utils/invoiceUtils';
import { BarcodeScannerModal, BatchScannedLine } from './BarcodeScannerModal';
import { MascotAssistantBanner } from './blocks/Block1BrandingEngine';
import {
  compressReceiptPhotoToDataUrl,
  CounterfeitBillsModal,
  DiscreetPanicModal,
  parseVoiceDictation,
  VoiceSearchButton,
} from './blocks/Block3CajaTools';
import { CashClosingModal } from './CashClosingModal';
import { InvoicePreviewModal } from './InvoicePreviewModal';
import { Modal } from './Modal';
import { ProductIconBadge, ProductThumbnail } from './ProductIconBadge';

interface CajaTabProps {
  uid: string;
  businessName: string;
  logoData?: string;
  mascotName?: string;
  mascotData?: string;
  mascotAlertData?: string;
  mascotActionData?: string;
  mascotCelebrationData?: string;
  opMode: OperationalMode;
  fiscalProfile: BusinessFiscalProfile;
  currentStaff: StaffMember;
  staffList?: StaffMember[];
  rate: number;
  inventory: InventoryItem[];
  transactions: Transaction[];
  fiados?: FiadoAccount[];
  customers?: CustomerRecord[];
  tasks: RestockTask[];
  audits: InventoryAudit[];
  activeDrawerSession?: DrawerSession | null;
  activeRouteLoadout?: RouteLoadout | null;
  pendingPayablesCount?: number;
  counterfeitBills?: CounterfeitBillRecord[];
  privacyMode?: boolean;
  onOpenRouteLoadout?: () => void;
  onGoToInventarios?: () => void;
  onGoToFiados?: () => void;
  onSaveArqueo?: (params: {
    declaredCashUsd: number;
    declaredCashBs: number;
    declaredPosBs: number;
    declaredPosCount: number;
    expectation: DrawerExpectation;
    blindCount?: boolean;
    notes?: string;
  }) => Promise<void>;
  onCommitInvoice: (params: {
    lines: CartLine[];
    type: TransactionType;
    clientName: string;
    ivaPercent?: number;
    invoiceNo?: string;
    paymentSummary?: string;
    invoiceData?: string;
    receiptPhotoData?: string;
  }) => Promise<Transaction | null>;
  onPayFiado?: (params: {
    fiado: FiadoAccount;
    amountUsd: number;
    paymentSummary: string;
    invoiceData: string;
    invoiceNo: string;
    receiptPhotoData?: string;
  }) => Promise<void>;
  onAddCounterfeitBill?: (payload: {
    denomination: CounterfeitBillDenomination;
    serial: string;
    notes?: string;
  }) => Promise<void>;
  onDeleteCounterfeitBill?: (billId: string) => Promise<void>;
  onTriggerPanicAlert?: (note: string) => Promise<void>;
  onUpsertCustomer?: (params: {
    name: string;
    rif?: string;
    phone?: string;
    address?: string;
  }) => Promise<void>;
  onRequestDeleteTx: (tx: Transaction) => void;
  onAddTask: (text: string) => Promise<void>;
  onToggleTask: (task: RestockTask) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onResolveAudit: (auditId: string, reason: string) => Promise<void>;
  orders?: StorefrontOrder[];
  onUpdateOrderStatus?: (
    order: StorefrontOrder,
    status: StorefrontOrderStatus,
    extra?: Partial<StorefrontOrder>
  ) => Promise<void>;
  onConfirmQrPickup?: (order: StorefrontOrder, recordSaleInCaja: boolean) => Promise<void>;
  onRateTransaction?: (txId: string, rating: number) => Promise<void>;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

interface SplitPaymentRow {
  id: number;
  method: PaymentMethodName;
  currency: 'USD' | 'VES';
  amountStr: string;
  reference: string;
}

const MAX_SPLIT_METHODS = 5;

export const CajaTab: React.FC<CajaTabProps> = ({
  businessName,
  logoData,
  mascotName,
  mascotData,
  mascotAlertData,
  mascotActionData,
  mascotCelebrationData,
  opMode,
  fiscalProfile,
  currentStaff,
  staffList = [],
  rate,
  inventory,
  transactions,
  fiados = [],
  customers = [],
  tasks,
  audits,
  activeDrawerSession,
  activeRouteLoadout,
  pendingPayablesCount = 0,
  counterfeitBills = [],
  privacyMode = false,
  onOpenRouteLoadout,
  onGoToInventarios,
  onGoToFiados,
  onSaveArqueo,
  onCommitInvoice,
  onPayFiado,
  onAddCounterfeitBill,
  onDeleteCounterfeitBill,
  onTriggerPanicAlert,
  onUpsertCustomer,
  onRequestDeleteTx,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onResolveAudit,
  orders = [],
  onUpdateOrderStatus,
  onConfirmQrPickup,
  onRateTransaction,
  onToast,
}) => {
  const [period, setPeriod] = useState<PeriodFilter>('day');
  const [searchTerm, setSearchTerm] = useState('');
  const [showRemoteOrdersBanner, setShowRemoteOrdersBanner] = useState(false);
  const [cajaQrInput, setCajaQrInput] = useState('');
  const [cajaQrResult, setCajaQrResult] = useState<OrderQrValidationResult | null>(null);
  const [confirmingCajaQr, setConfirmingCajaQr] = useState(false);

  // Form state
  const [clientName, setClientName] = useState('');
  const [showClientFiscal, setShowClientFiscal] = useState(false);
  const [clientRif, setClientRif] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [condition, setCondition] = useState<'Contado' | 'Crédito'>('Contado');
  const [ivaPercentStr, setIvaPercentStr] = useState(
    fiscalProfile.ivaPercent > 0 ? String(fiscalProfile.ivaPercent) : '0'
  );

  useEffect(() => {
    setIvaPercentStr(fiscalProfile.ivaPercent > 0 ? String(fiscalProfile.ivaPercent) : '0');
  }, [fiscalProfile.ivaPercent]);

  const [prodSearch, setProdSearch] = useState('');
  const [selectedProd, setSelectedProd] = useState('');
  const [prodDropdownOpen, setProdDropdownOpen] = useState(false);
  const [dropdownFilter, setDropdownFilter] = useState('');
  const prodDropdownRef = useRef<HTMLDivElement | null>(null);
  const [customName, setCustomName] = useState('');
  const [qtyStr, setQtyStr] = useState('1');
  const [priceStr, setPriceStr] = useState('');
  const [txType, setTxType] = useState<TransactionType>('income');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [justCompletedSale, setJustCompletedSale] = useState(false);
  const [showFinancialSummary, setShowFinancialSummary] = useState(false);

  // Deli / Scale weight mode for Kg products
  const [scaleMode, setScaleMode] = useState<'weight' | 'amount'>('weight');
  const [scaleAmountStr, setScaleAmountStr] = useState('');
  const [scaleCurrency, setScaleCurrency] = useState<'USD' | 'VES'>('USD');

  // Wholesale / Retail & quick discount state
  const [priceTier, setPriceTier] = useState<'retail' | 'wholesale'>('retail');
  const [discountStr, setDiscountStr] = useState('');
  const [discountType, setDiscountType] = useState<'pct' | 'usd'>('pct');

  // CRM client dropdown state
  const [showClientSuggestions, setShowClientSuggestions] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);

  // Payment methods & mobile receipt photo state
  const [singleMethod, setSingleMethod] = useState<PaymentMethodName>('Divisas ($)');
  const [singleRef, setSingleRef] = useState('');
  const [splitMode, setSplitMode] = useState(false);
  const [splitRows, setSplitRows] = useState<SplitPaymentRow[]>([]);
  const [receiptPhotoData, setReceiptPhotoData] = useState('');

  // Quick change / Vuelto calculator & mixed change split state
  const [showChangeCalc, setShowChangeCalc] = useState(false);
  const [paidStr, setPaidStr] = useState('');
  const [paidCurrency, setPaidCurrency] = useState<'USD' | 'VES'>('USD');
  const [splitChangeMode, setSplitChangeMode] = useState(false);
  const [changeRows, setChangeRows] = useState<SplitPaymentRow[]>([]);

  // Modals
  const [previewInvoice, setPreviewInvoice] = useState<ResolvedInvoiceData | null>(null);
  const [showClosingModal, setShowClosingModal] = useState(false);
  const [justClosedShift, setJustClosedShift] = useState(false);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const [showWithdrawalModal, setShowWithdrawalModal] = useState(false);
  const [showAbonoModal, setShowAbonoModal] = useState(false);
  const [showCounterfeitModal, setShowCounterfeitModal] = useState(false);
  const [showPanicModal, setShowPanicModal] = useState(false);

  // Quick Cobrar / Abonar Fiado inside Caja state
  const [abonoFiadoId, setAbonoFiadoId] = useState('');
  const [abonoAmountStr, setAbonoAmountStr] = useState('');
  const [abonoSplitMode, setAbonoSplitMode] = useState(false);
  const [abonoMethod, setAbonoMethod] = useState<PaymentMethodName>('Divisas ($)');
  const [abonoRef, setAbonoRef] = useState('');
  const [abonoSplitRows, setAbonoSplitRows] = useState<SplitPaymentRow[]>([]);
  const [abonoReceiptPhotoData, setAbonoReceiptPhotoData] = useState('');
  const [abonoSubmitting, setAbonoSubmitting] = useState(false);

  // Cash/Divisas withdrawal modal state
  const [wdCategory, setWdCategory] = useState<WithdrawalCategory>('owner');
  const [wdRecipient, setWdRecipient] = useState('');
  const [wdUsdStr, setWdUsdStr] = useState('');
  const [wdBsStr, setWdBsStr] = useState('');
  const [wdReason, setWdReason] = useState('');
  const [wdSubmitting, setWdSubmitting] = useState(false);

  // Task input
  const [taskInput, setTaskInput] = useState('');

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
      .slice(0, 8);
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

  const bestSellerItems = useMemo(() => {
    const pinned = sortedInventory.filter((x) => x.pinnedBestSeller);
    const freqMap = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type !== 'income') continue;
      const lowerDesc = tx.description.toLowerCase();
      for (const item of sortedInventory) {
        if (lowerDesc.includes(item.name.toLowerCase())) {
          freqMap.set(item.id, (freqMap.get(item.id) || 0) + 1);
        }
      }
    }
    const nonPinned = sortedInventory
      .filter((x) => !x.pinnedBestSeller)
      .sort((a, b) => (freqMap.get(b.id) || 0) - (freqMap.get(a.id) || 0));
    return [...pinned, ...nonPinned].slice(0, 8);
  }, [sortedInventory, transactions]);

  const matchingCustomers = useMemo(() => {
    const q = clientName.trim().toLowerCase();
    const sorted = [...customers].sort((a, b) => (b.updatedAtTs || 0) - (a.updatedAtTs || 0));
    if (!q) return sorted.slice(0, 6);
    return sorted
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.rif || '').toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [customers, clientName]);

  const selectedProductObj = useMemo(
    () => sortedInventory.find((x) => x.id === selectedProd),
    [sortedInventory, selectedProd]
  );

  const activeUnit: UnitType = selectedProductObj?.unit || 'Unid.';

  const resolveEffectiveUnitPrice = (item: InventoryItem): number => {
    if (priceTier === 'wholesale' && item.wholesalePrice && item.wholesalePrice > 0) {
      return item.wholesalePrice;
    }
    return item.salePrice;
  };

  const parsedQty = parseMathQty(qtyStr);
  const parsedPrice = parseNum(priceStr);
  const rawLineSubtotal = +(parsedQty * parsedPrice).toFixed(2);
  const parsedDiscountVal = Math.max(0, parseNum(discountStr));
  const computedDiscountUsd =
    parsedDiscountVal <= 0
      ? 0
      : discountType === 'pct'
      ? +(rawLineSubtotal * Math.min(100, parsedDiscountVal) / 100).toFixed(2)
      : +Math.min(rawLineSubtotal, parsedDiscountVal).toFixed(2);
  const currentSubtotal = +Math.max(0, rawLineSubtotal - computedDiscountUsd).toFixed(2);
  const ivaPercent = Math.max(0, Math.min(50, parseNum(ivaPercentStr)));

  const cartTotal = +cart.reduce((sum, item) => sum + item.subtotal, 0).toFixed(2);
  const subtotalToChargeUsd = cart.length > 0 ? cartTotal : currentSubtotal;
  const ivaToChargeUsd =
    txType === 'income' && ivaPercent > 0
      ? +((subtotalToChargeUsd * ivaPercent) / 100).toFixed(2)
      : 0;
  const billToChargeUsd = +(subtotalToChargeUsd + ivaToChargeUsd).toFixed(2);

  const paidNum = parseNum(paidStr);
  const paidUsd =
    paidCurrency === 'USD' ? paidNum : rate > 0 ? +(paidNum / rate).toFixed(2) : 0;
  const changeUsd = +(paidUsd - billToChargeUsd).toFixed(2);

  // Split payment totals
  const splitTotals = useMemo(() => {
    let sumUsd = 0;
    const entries: PaymentEntry[] = [];
    for (const row of splitRows) {
      const amt = parseNum(row.amountStr);
      const usd =
        amt <= 0
          ? 0
          : row.currency === 'VES'
          ? rate > 0
            ? +(amt / rate).toFixed(2)
            : 0
          : +amt.toFixed(2);
      sumUsd += usd;
      if (usd > 0) {
        entries.push({
          method: row.method,
          currency: row.currency,
          enteredAmount: +amt.toFixed(2),
          amountUsd: usd,
          ...(row.reference.trim() ? { reference: truncate(row.reference.trim(), 24) } : {}),
        });
      }
    }
    const totalPaid = +sumUsd.toFixed(2);
    const diff = +(billToChargeUsd - totalPaid).toFixed(2);
    return { totalPaid, remainingUsd: diff, entries };
  }, [splitRows, rate, billToChargeUsd]);

  const handleToggleSplitMode = () => {
    if (!splitMode) {
      const def1 =
        PAYMENT_METHODS.find((m) => m.id === singleMethod)?.defaultCurrency || 'USD';
      const altMethod: PaymentMethodName =
        singleMethod === 'Divisas ($)' ? 'Pago Móvil' : 'Divisas ($)';
      const def2 =
        PAYMENT_METHODS.find((m) => m.id === altMethod)?.defaultCurrency || 'VES';
      setSplitRows([
        {
          id: Date.now(),
          method: singleMethod,
          currency: def1,
          amountStr: '',
          reference: singleRef,
        },
        {
          id: Date.now() + 1,
          method: altMethod,
          currency: def2,
          amountStr: '',
          reference: '',
        },
      ]);
      setSplitMode(true);
    } else {
      setSplitMode(false);
    }
  };

  const handleAddSplitRow = () => {
    if (splitRows.length >= MAX_SPLIT_METHODS) return;
    const used = new Set(splitRows.map((r) => r.method));
    const nextMeta = PAYMENT_METHODS.find((m) => !used.has(m.id)) || PAYMENT_METHODS[0];
    const rem = Math.max(0, splitTotals.remainingUsd);
    const prefillVal =
      rem > 0
        ? nextMeta.defaultCurrency === 'VES'
          ? String(+(rem * rate).toFixed(2))
          : String(+rem.toFixed(2))
        : '';
    setSplitRows((prev) => {
      if (prev.length >= MAX_SPLIT_METHODS) return prev;
      return [
        ...prev,
        {
          id: Date.now() + Math.floor(Math.random() * 1000),
          method: nextMeta.id,
          currency: nextMeta.defaultCurrency,
          amountStr: prefillVal,
          reference: '',
        },
      ];
    });
  };

  const handleFillRemainingOnRow = (rowId: number) => {
    setSplitRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        const otherSum = prev
          .filter((o) => o.id !== rowId)
          .reduce((acc, o) => {
            const amt = parseNum(o.amountStr);
            const usd = o.currency === 'VES' ? (rate > 0 ? +(amt / rate).toFixed(2) : 0) : +amt.toFixed(2);
            return acc + usd;
          }, 0);
        const rem = Math.max(0, +(billToChargeUsd - otherSum).toFixed(2));
        const val = r.currency === 'VES' ? +(rem * rate).toFixed(2) : rem;
        return { ...r, amountStr: val > 0 ? String(val) : '' };
      })
    );
  };

  // Mixed change / Vuelto totals
  const changeTotals = useMemo(() => {
    let sumUsd = 0;
    const entries: PaymentEntry[] = [];
    for (const row of changeRows) {
      const amt = parseNum(row.amountStr);
      const usd =
        amt <= 0
          ? 0
          : row.currency === 'VES'
          ? rate > 0
            ? +(amt / rate).toFixed(2)
            : 0
          : +amt.toFixed(2);
      sumUsd += usd;
      if (usd > 0) {
        entries.push({
          method: row.method,
          currency: row.currency,
          enteredAmount: +amt.toFixed(2),
          amountUsd: usd,
          ...(row.reference.trim() ? { reference: truncate(row.reference.trim(), 24) } : {}),
        });
      }
    }
    return { totalGivenUsd: +sumUsd.toFixed(2), entries };
  }, [changeRows, rate]);

  // Duplicate reference detection
  const duplicateRefWarnings = useMemo(() => {
    const warnings: Array<{ label: string; ref: string; match: NonNullable<ReturnType<typeof findDuplicateReference>> }> = [];
    if (!splitMode) {
      const m = findDuplicateReference(transactions, singleRef);
      if (m) warnings.push({ label: singleMethod, ref: singleRef.trim(), match: m });
    } else {
      splitRows.forEach((r, idx) => {
        const m = findDuplicateReference(transactions, r.reference);
        if (m) warnings.push({ label: `#${idx + 1} ${r.method}`, ref: r.reference.trim(), match: m });
      });
    }
    return warnings;
  }, [transactions, splitMode, singleRef, singleMethod, splitRows]);

  const handleToggleSplitChangeMode = (targetChangeUsd: number) => {
    if (!splitChangeMode) {
      setChangeRows([
        {
          id: Date.now(),
          method: 'Divisas ($)',
          currency: 'USD',
          amountStr: '',
          reference: '',
        },
        {
          id: Date.now() + 1,
          method: 'Efectivo (Bs)',
          currency: 'VES',
          amountStr: targetChangeUsd > 0 && rate > 0 ? String(+(targetChangeUsd * rate).toFixed(2)) : '',
          reference: '',
        },
      ]);
      setSplitChangeMode(true);
    } else {
      setSplitChangeMode(false);
    }
  };

  const handleFillRemainingChangeRow = (rowId: number, totalChangeUsd: number) => {
    setChangeRows((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        const otherSum = prev
          .filter((o) => o.id !== rowId)
          .reduce((acc, o) => {
            const amt = parseNum(o.amountStr);
            const usd =
              o.currency === 'VES' ? (rate > 0 ? +(amt / rate).toFixed(2) : 0) : +amt.toFixed(2);
            return acc + usd;
          }, 0);
        const rem = Math.max(0, +(totalChangeUsd - otherSum).toFixed(2));
        const val = r.currency === 'VES' ? +(rem * rate).toFixed(2) : rem;
        return { ...r, amountStr: val > 0 ? String(val) : '' };
      })
    );
  };

  const handleSelectProduct = (val: string) => {
    setSelectedProd(val);
    setProdDropdownOpen(false);
    setDropdownFilter('');
    setScaleMode('weight');
    setScaleAmountStr('');
    const found = sortedInventory.find((x) => x.id === val);
    if (found) {
      const p = resolveEffectiveUnitPrice(found);
      setPriceStr(p > 0 ? formatNum(p, 2) : '');
    } else if (val !== 'c' && val !== 'unk') {
      setPriceStr('');
    }
  };

  const handleScaleAmountInput = (rawVal: string, curr: 'USD' | 'VES') => {
    setScaleAmountStr(rawVal);
    setScaleCurrency(curr);
    const num = Math.max(0, parseNum(rawVal));
    const unitPrice =
      parsedPrice > 0
        ? parsedPrice
        : selectedProductObj
        ? resolveEffectiveUnitPrice(selectedProductObj)
        : 0;
    if (num <= 0 || unitPrice <= 0) {
      if (num <= 0) setQtyStr('');
      return;
    }
    const usdTarget = curr === 'VES' ? (rate > 0 ? num / rate : 0) : num;
    if (usdTarget <= 0) return;
    const exactKg = Math.max(0.001, +(usdTarget / unitPrice).toFixed(3));
    setQtyStr(String(exactKg));
  };

  const handleVoiceSearchResult = (transcript: string) => {
    const res = parseVoiceDictation(transcript, sortedInventory);
    if (res.items.length > 0) {
      setCart((prev) => {
        const next = [...prev];
        for (const entry of res.items) {
          const item = entry.item;
          const qty = Math.max(0.001, +entry.qty.toFixed(3));
          const unitPrice = resolveEffectiveUnitPrice(item);
          const tierTag =
            priceTier === 'wholesale' && item.wholesalePrice && item.wholesalePrice > 0
              ? ' [Mayor]'
              : '';
          const idx = next.findIndex((l) => l.productId === item.id);
          if (idx >= 0) {
            const cur = next[idx];
            const newQty = +(cur.quantity + qty).toFixed(3);
            const qFmt = formatNum(newQty, unitDecimalPlaces(newQty, item.unit));
            next[idx] = {
              ...cur,
              quantity: newQty,
              subtotal: +(newQty * cur.unitPrice).toFixed(2),
              description: `${item.name}${tierTag} (${qFmt} ${item.unit} x ${formatUsd(cur.unitPrice)})`,
            };
          } else {
            const qFmt = formatNum(qty, unitDecimalPlaces(qty, item.unit));
            next.push({
              productId: item.id,
              customName: '',
              description: `${item.name}${tierTag} (${qFmt} ${item.unit} x ${formatUsd(unitPrice)})`,
              quantity: qty,
              unitPrice,
              subtotal: +(qty * unitPrice).toFixed(2),
              unit: item.unit,
              category: item.category,
            });
          }
        }
        return next;
      });
      setTxType('income');
      const summary = res.items
        .map(
          (m) =>
            `${formatNum(m.qty, unitDecimalPlaces(m.qty, m.item.unit))} ${m.item.name}`
        )
        .join(', ');
      onToast('success', `Dictado agregado: ${summary}`);
      if (res.searchQuery) {
        setProdSearch(res.searchQuery);
      }
      return;
    }

    const q = res.searchQuery || transcript;
    setProdSearch(q);
    onToast('info', `Buscando por voz: "${q}"`);
  };

  const handleReceiptPhotoSelect = async (
    file: File | undefined,
    target: 'sale' | 'abono'
  ) => {
    if (!file) return;
    try {
      const compressed = await compressReceiptPhotoToDataUrl(file);
      if (target === 'sale') {
        setReceiptPhotoData(compressed);
      } else {
        setAbonoReceiptPhotoData(compressed);
      }
      onToast('success', 'Comprobante adjuntado y optimizado.');
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'No se pudo adjuntar la foto del comprobante.';
      onToast('error', msg);
    }
  };

  const handleQuickAddBestSeller = (item: InventoryItem) => {
    const unitPrice = resolveEffectiveUnitPrice(item);
    const isWholesale =
      priceTier === 'wholesale' && Boolean(item.wholesalePrice && item.wholesalePrice > 0);
    const tierTag = isWholesale ? ' [Mayor]' : '';
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.productId === item.id);
      if (idx >= 0) {
        const cur = prev[idx];
        const nextQty = +(cur.quantity + 1).toFixed(3);
        const qFmt = formatNum(nextQty, unitDecimalPlaces(nextQty, item.unit));
        const next = [...prev];
        next[idx] = {
          ...cur,
          quantity: nextQty,
          subtotal: +(nextQty * cur.unitPrice).toFixed(2),
          description: `${item.name}${tierTag} (${qFmt} ${item.unit} x ${formatUsd(cur.unitPrice)})`,
        };
        return next;
      }
      return [
        ...prev,
        {
          productId: item.id,
          customName: '',
          description: `${item.name}${tierTag} (1 ${item.unit} x ${formatUsd(unitPrice)})`,
          quantity: 1,
          unitPrice,
          subtotal: +unitPrice.toFixed(2),
          unit: item.unit,
          category: item.category,
        },
      ];
    });
    setTxType('income');
    onToast('success', `+1 ${item.name}${tierTag} (${formatUsd(unitPrice)})`);
  };

  const handleSwitchPriceTier = (nextTier: 'retail' | 'wholesale') => {
    setPriceTier(nextTier);
    if (selectedProductObj) {
      const p =
        nextTier === 'wholesale' && selectedProductObj.wholesalePrice && selectedProductObj.wholesalePrice > 0
          ? selectedProductObj.wholesalePrice
          : selectedProductObj.salePrice;
      if (p > 0) setPriceStr(formatNum(p, 2));
    }
  };

  const handleBarcodeMatchInCaja = (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) return false;
    const exact = sortedInventory.find(
      (x) => (x.barcode || '').trim().toLowerCase() === clean.toLowerCase()
    );
    if (exact) {
      handleSelectProduct(exact.id);
      setProdSearch('');
      onToast(
        'success',
        `Escaneado: ${exact.name} (${formatUsd(exact.salePrice)} · Stock ${formatQtyWithUnit(
          exact.quantity,
          exact.unit
        )})`
      );
      return true;
    }
    setProdSearch(clean);
    onToast('warning', `Código ${clean} no encontrado en el inventario`);
    return false;
  };

  const handleConfirmBatchScan = (items: BatchScannedLine[]) => {
    const validItems = items.filter((entry) => entry.product && entry.quantity > 0);
    if (validItems.length === 0) {
      setShowBarcodeScanner(false);
      return;
    }

    let addedUnits = 0;
    let missingPriceCount = 0;

    setCart((prev) => {
      const next = [...prev];
      for (const entry of validItems) {
        const prod = entry.product!;
        const unitPrice = prod.salePrice > 0 ? prod.salePrice : 0;
        if (unitPrice <= 0) missingPriceCount++;
        const existingIdx = next.findIndex((line) => line.productId === prod.id);
        if (existingIdx >= 0) {
          const cur = next[existingIdx];
          const newQty = +(cur.quantity + entry.quantity).toFixed(3);
          const qFmt = formatNum(newQty, unitDecimalPlaces(newQty, prod.unit));
          next[existingIdx] = {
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
        addedUnits += entry.quantity;
      }
      return next;
    });

    setTxType('income');
    setShowBarcodeScanner(false);
    const unitsFmt = formatNum(addedUnits, addedUnits % 1 !== 0 ? 2 : 0);
    if (missingPriceCount > 0) {
      onToast(
        'warning',
        `Se agregaron ${unitsFmt} producto(s). ${missingPriceCount} producto(s) tenían precio $0,00.`
      );
    } else {
      onToast(
        'success',
        `Se agregaron ${unitsFmt} ${addedUnits === 1 ? 'producto' : 'productos'} a la factura`
      );
    }
  };

  const buildCartLine = (): CartLine | null => {
    if (!selectedProd) {
      onToast('error', 'Selecciona un producto o concepto');
      return null;
    }
    if (parsedQty <= 0 || parsedPrice <= 0) {
      onToast('error', 'Completa cantidad y precio válidos');
      return null;
    }
    if ((selectedProd === 'c' || selectedProd === 'unk') && !customName.trim()) {
      onToast('error', 'Escribe el nombre del producto o concepto');
      return null;
    }

    const qFmt = formatNum(parsedQty, unitDecimalPlaces(parsedQty, activeUnit));
    const effectiveUnitPrice =
      computedDiscountUsd > 0 && parsedQty > 0
        ? +(currentSubtotal / parsedQty).toFixed(4)
        : parsedPrice;
    const pFmt = formatUsd(effectiveUnitPrice);
    const tierSuffix =
      priceTier === 'wholesale' && selectedProductObj?.wholesalePrice ? ' [Mayor]' : '';
    const discSuffix =
      computedDiscountUsd > 0 ? ` [-${formatUsd(computedDiscountUsd)} desc.]` : '';
    let description = '';
    if (selectedProd === 'c' || selectedProd === 'unk') {
      description = `${selectedProd === 'unk' ? '❓ ' : ''}${customName.trim()} (${qFmt} x ${pFmt})${discSuffix}`;
    } else if (selectedProductObj) {
      description = `${selectedProductObj.name}${tierSuffix} (${qFmt} ${activeUnit} x ${pFmt})${discSuffix}`;
    }

    return {
      productId: selectedProd,
      customName: customName.trim(),
      description,
      quantity: parsedQty,
      unitPrice: effectiveUnitPrice,
      subtotal: currentSubtotal,
      unit: activeUnit,
      category:
        selectedProductObj?.category ||
        (selectedProd === 'unk' ? 'Fuera de inventario' : 'Otros / Conceptos'),
    };
  };

  const resetLineInputs = () => {
    setProdSearch('');
    setSelectedProd('');
    setCustomName('');
    setQtyStr('1');
    setPriceStr('');
    setDiscountStr('');
    setScaleMode('weight');
    setScaleAmountStr('');
  };

  const handleAddToCart = () => {
    const line = buildCartLine();
    if (!line) return;
    setCart((prev) => [...prev, line]);
    resetLineInputs();
  };

  const resolveActiveLines = (): CartLine[] | null => {
    if (cart.length > 0 && selectedProd) {
      onToast(
        'warning',
        'Tienes un producto seleccionado sin añadir a la factura. Toca "Añadir artículo" o cambia el selector a "-- Selecciona producto --".'
      );
      return null;
    }
    if (cart.length > 0) return [...cart];
    const single = buildCartLine();
    if (!single) return null;
    return [single];
  };

  const buildPaymentsForCommit = (
    grandTotalUsd: number,
    overrideMethod?: PaymentMethodName
  ): {
    payments: PaymentEntry[];
    receivedUsd: number;
    changeUsd: number;
    changePayments?: PaymentEntry[];
  } | null => {
    const useSplit = overrideMethod ? false : splitMode;
    if (useSplit) {
      if (splitTotals.entries.length === 0) {
        onToast('error', 'Ingresa al menos un monto en los métodos de pago');
        return null;
      }
      if (splitTotals.entries.length < 2) {
        onToast(
          'error',
          'En Pago Mixto ingresa montos en al menos 2 métodos (o desactiva Pago Mixto para pago único)'
        );
        return null;
      }
      if (txType === 'income' && splitTotals.remainingUsd > 0.02) {
        onToast(
          'error',
          `Falta por cubrir ${formatUsd(splitTotals.remainingUsd)} (${formatBs(
            splitTotals.remainingUsd,
            rate
          )}) entre los métodos de pago`
        );
        return null;
      }
      const rec = splitTotals.totalPaid;
      const chg = +Math.max(0, rec - grandTotalUsd).toFixed(2);
      return {
        payments: splitTotals.entries,
        receivedUsd: rec,
        changeUsd: chg,
        ...(chg > 0 && splitChangeMode && changeTotals.entries.length > 0
          ? { changePayments: changeTotals.entries }
          : {}),
      };
    }

    const chosenMethod = overrideMethod || singleMethod;
    const meta = PAYMENT_METHODS.find((m) => m.id === chosenMethod) || PAYMENT_METHODS[0];
    const entered =
      meta.defaultCurrency === 'VES'
        ? +(grandTotalUsd * rate).toFixed(2)
        : +grandTotalUsd.toFixed(2);
    const singleEntry: PaymentEntry = {
      method: chosenMethod,
      currency: meta.defaultCurrency,
      enteredAmount: entered,
      amountUsd: +grandTotalUsd.toFixed(2),
      ...(singleRef.trim() ? { reference: truncate(singleRef.trim(), 24) } : {}),
    };
    const rec =
      txType === 'income' && showChangeCalc && paidUsd > grandTotalUsd
        ? paidUsd
        : +grandTotalUsd.toFixed(2);
    const chg = +Math.max(0, rec - grandTotalUsd).toFixed(2);
    return {
      payments: [singleEntry],
      receivedUsd: rec,
      changeUsd: chg,
      ...(chg > 0 && splitChangeMode && changeTotals.entries.length > 0
        ? { changePayments: changeTotals.entries }
        : {}),
    };
  };

  const buildInvoicePayloadStrings = (
    linesToCommit: CartLine[],
    paymentsInfo: {
      payments: PaymentEntry[];
      receivedUsd: number;
      changeUsd: number;
      changePayments?: PaymentEntry[];
    }
  ) => {
    const subtotalUsd = +linesToCommit.reduce((s, l) => s + l.subtotal, 0).toFixed(2);
    const effIvaPct = txType === 'income' ? ivaPercent : 0;
    const ivaUsd = effIvaPct > 0 ? +((subtotalUsd * effIvaPct) / 100).toFixed(2) : 0;
    const invoiceNo = generateInvoiceNo(Date.now());
    const controlNo = `${fiscalProfile.controlPrefix || '00-'}${invoiceNo}`;

    const invoiceLines: InvoiceLineRecord[] = linesToCommit.map((l) => {
      const found = sortedInventory.find((x) => x.id === l.productId);
      const name =
        l.productId === 'c' || l.productId === 'unk'
          ? l.customName || l.description
          : found?.name || l.description;
      const category =
        l.category ||
        found?.category ||
        (l.productId === 'unk' ? 'Fuera de inventario' : 'Otros / Conceptos');
      return {
        name,
        category,
        qty: l.quantity,
        unit: l.unit,
        unitPrice: l.unitPrice,
        subtotal: l.subtotal,
      };
    });

    const meta: InvoiceMetadata = {
      invoiceNo,
      controlNo,
      condition,
      ivaPercent: effIvaPct,
      subtotalUsd,
      ivaUsd,
      receivedUsd: paymentsInfo.receivedUsd,
      changeUsd: paymentsInfo.changeUsd,
      ...(paymentsInfo.changePayments && paymentsInfo.changePayments.length > 0
        ? { changePayments: paymentsInfo.changePayments }
        : {}),
      ...(clientRif.trim() ? { clientRif: truncate(clientRif.trim(), 32) } : {}),
      ...(clientPhone.trim() ? { clientPhone: truncate(clientPhone.trim(), 32) } : {}),
      ...(clientAddress.trim() ? { clientAddress: truncate(clientAddress.trim(), 120) } : {}),
      lines: invoiceLines,
      payments: paymentsInfo.payments,
    };

    return {
      invoiceNo,
      paymentSummary: formatPaymentSummary(paymentsInfo.payments),
      invoiceData: encodeInvoiceMetadata(meta),
      effIvaPct,
    };
  };

  const handleOpenDraftPreview = () => {
    const lines = resolveActiveLines();
    if (!lines) return;
    const subtotal = +lines.reduce((s, l) => s + l.subtotal, 0).toFixed(2);
    const effIvaPct = txType === 'income' ? ivaPercent : 0;
    const grandTotal = +(subtotal + (effIvaPct > 0 ? (subtotal * effIvaPct) / 100 : 0)).toFixed(2);

    const previewPayments: PaymentEntry[] =
      splitMode && splitTotals.entries.length > 0
        ? splitTotals.entries
        : [
            {
              method: singleMethod,
              currency:
                PAYMENT_METHODS.find((m) => m.id === singleMethod)?.defaultCurrency || 'USD',
              enteredAmount:
                (PAYMENT_METHODS.find((m) => m.id === singleMethod)?.defaultCurrency || 'USD') ===
                'VES'
                  ? +(grandTotal * rate).toFixed(2)
                  : grandTotal,
              amountUsd: grandTotal,
              ...(singleRef.trim() ? { reference: truncate(singleRef.trim(), 24) } : {}),
            },
          ];

    const draft = buildResolvedInvoiceFromDraft({
      lines,
      type: txType,
      businessName,
      logoData,
      mascotData,
      fiscal: fiscalProfile,
      inventory: sortedInventory,
      rate,
      staffName: currentStaff.name,
      staffShift: currentStaff.shift,
      clientName,
      clientRif,
      clientPhone,
      clientAddress,
      condition,
      ivaPercent: effIvaPct,
      payments: previewPayments,
      changePayments: splitChangeMode && changeTotals.entries.length > 0 ? changeTotals.entries : undefined,
      receivedUsd: splitMode
        ? splitTotals.totalPaid
        : showChangeCalc && paidUsd > grandTotal
        ? paidUsd
        : grandTotal,
      ...(receiptPhotoData ? { receiptPhotoData } : {}),
    });
    setPreviewInvoice(draft);
  };

  const handleSubmitInvoice = async (overrideMethod?: PaymentMethodName) => {
    const linesToCommit = resolveActiveLines();
    if (!linesToCommit) return;

    const subtotal = +linesToCommit.reduce((s, l) => s + l.subtotal, 0).toFixed(2);
    const effIvaPct = txType === 'income' ? ivaPercent : 0;
    const grandTotal = +(subtotal + (effIvaPct > 0 ? (subtotal * effIvaPct) / 100 : 0)).toFixed(2);

    const paymentsInfo = buildPaymentsForCommit(grandTotal, overrideMethod);
    if (!paymentsInfo) return;

    const { invoiceNo, paymentSummary, invoiceData } = buildInvoicePayloadStrings(
      linesToCommit,
      paymentsInfo
    );

    setSubmitting(true);
    try {
      const createdTx = await onCommitInvoice({
        lines: linesToCommit,
        type: txType,
        clientName,
        ivaPercent: effIvaPct,
        invoiceNo,
        paymentSummary,
        invoiceData,
        ...(receiptPhotoData ? { receiptPhotoData } : {}),
      });

      setCart([]);
      setClientName('');
      setClientRif('');
      setClientPhone('');
      setClientAddress('');
      setCondition('Contado');
      setIvaPercentStr(fiscalProfile.ivaPercent > 0 ? String(fiscalProfile.ivaPercent) : '0');
      setSingleRef('');
      setSplitMode(false);
      setSplitRows([]);
      setReceiptPhotoData('');
      setPaidStr('');
      setSplitChangeMode(false);
      setChangeRows([]);
      resetLineInputs();

      if (createdTx && createdTx.type === 'income') {
        setJustCompletedSale(true);
        setTimeout(() => setJustCompletedSale(false), 1500);
        setPreviewInvoice(
          buildResolvedInvoiceFromTx({
            tx: createdTx,
            businessName,
            logoData,
            mascotData,
            fiscal: fiscalProfile,
            inventory: sortedInventory,
            fallbackRate: rate,
          })
        );
      } else {
        setPreviewInvoice(null);
      }
    } catch {
      // handled by caller toast
    } finally {
      setSubmitting(false);
    }
  };

  // Cobrar / Abonar Fiado helpers inside Caja
  const selectedAbonoFiado = useMemo(
    () => fiados.find((f) => f.id === abonoFiadoId) || fiados[0] || null,
    [fiados, abonoFiadoId]
  );

  const abonoTargetUsd = Math.max(
    0,
    +Math.min(selectedAbonoFiado?.amountUsd || 0, parseNum(abonoAmountStr)).toFixed(2)
  );

  const abonoSplitTotals = useMemo(() => {
    let sumUsd = 0;
    const entries: PaymentEntry[] = [];
    for (const row of abonoSplitRows) {
      const amt = parseNum(row.amountStr);
      const usd =
        amt <= 0
          ? 0
          : row.currency === 'VES'
          ? rate > 0
            ? +(amt / rate).toFixed(2)
            : 0
          : +amt.toFixed(2);
      sumUsd += usd;
      if (usd > 0) {
        entries.push({
          method: row.method,
          currency: row.currency,
          enteredAmount: +amt.toFixed(2),
          amountUsd: usd,
          ...(row.reference.trim() ? { reference: truncate(row.reference.trim(), 24) } : {}),
        });
      }
    }
    const totalPaid = +sumUsd.toFixed(2);
    return {
      totalPaid,
      remainingUsd: +(abonoTargetUsd - totalPaid).toFixed(2),
      entries,
    };
  }, [abonoSplitRows, rate, abonoTargetUsd]);

  const abonoDuplicateWarning = useMemo(() => {
    if (!abonoSplitMode) {
      return findDuplicateReference(transactions, abonoRef);
    }
    for (const r of abonoSplitRows) {
      const m = findDuplicateReference(transactions, r.reference);
      if (m) return m;
    }
    return null;
  }, [transactions, abonoSplitMode, abonoRef, abonoSplitRows]);

  const handleOpenAbonoModal = () => {
    const first = fiados[0] || null;
    setAbonoFiadoId(first?.id || '');
    setAbonoAmountStr(first ? String(+first.amountUsd.toFixed(2)) : '');
    setAbonoSplitMode(false);
    setAbonoRef('');
    setAbonoSplitRows([]);
    setAbonoReceiptPhotoData('');
    setShowAbonoModal(true);
  };

  const handleSubmitAbonoInCaja = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onPayFiado || !selectedAbonoFiado) return;
    if (abonoTargetUsd <= 0) {
      onToast('error', 'Ingresa un monto válido a cobrar / abonar.');
      return;
    }

    let payments: PaymentEntry[];
    if (abonoSplitMode) {
      if (abonoSplitTotals.entries.length === 0) {
        onToast('error', 'Ingresa al menos un método de pago para el abono.');
        return;
      }
      if (Math.abs(abonoSplitTotals.totalPaid - abonoTargetUsd) > 0.05) {
        onToast(
          'error',
          `Los métodos sumados (${formatUsd(abonoSplitTotals.totalPaid)}) deben igualar el abono (${formatUsd(abonoTargetUsd)}).`
        );
        return;
      }
      payments = abonoSplitTotals.entries;
    } else {
      const meta = PAYMENT_METHODS.find((m) => m.id === abonoMethod) || PAYMENT_METHODS[0];
      payments = [
        {
          method: abonoMethod,
          currency: meta.defaultCurrency,
          enteredAmount:
            meta.defaultCurrency === 'VES'
              ? +(abonoTargetUsd * rate).toFixed(2)
              : abonoTargetUsd,
          amountUsd: abonoTargetUsd,
          ...(abonoRef.trim() ? { reference: truncate(abonoRef.trim(), 24) } : {}),
        },
      ];
    }

    const invoiceNo = generateInvoiceNo(Date.now());
    const controlNo = `${fiscalProfile.controlPrefix || '00-'}${invoiceNo}`;
    const meta: InvoiceMetadata = {
      invoiceNo,
      controlNo,
      condition: 'Contado',
      ivaPercent: 0,
      subtotalUsd: abonoTargetUsd,
      ivaUsd: 0,
      receivedUsd: abonoTargetUsd,
      changeUsd: 0,
      abonoFiadoId: selectedAbonoFiado.id,
      lines: [
        {
          name: `Abono Fiado — ${selectedAbonoFiado.clientName}`,
          category: 'Cobranza Fiados',
          qty: 1,
          unit: 'Unid.',
          unitPrice: abonoTargetUsd,
          subtotal: abonoTargetUsd,
        },
      ],
      payments,
    };

    setAbonoSubmitting(true);
    try {
      await onPayFiado({
        fiado: selectedAbonoFiado,
        amountUsd: abonoTargetUsd,
        paymentSummary: formatPaymentSummary(payments),
        invoiceData: encodeInvoiceMetadata(meta),
        invoiceNo,
        ...(abonoReceiptPhotoData ? { receiptPhotoData: abonoReceiptPhotoData } : {}),
      });
      setAbonoReceiptPhotoData('');
      setShowAbonoModal(false);
    } finally {
      setAbonoSubmitting(false);
    }
  };

  const staffShiftByName = useMemo(() => {
    const map = new Map<string, StaffMember['shift']>();
    for (const s of staffList) {
      if (s.shift) map.set(s.name.trim().toLowerCase(), s.shift);
    }
    return map;
  }, [staffList]);

  const filteredTx = useMemo(() => {
    const now = new Date();
    const sod = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const sow = sod - 6 * 86400000;
    const som = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const q = searchTerm.trim().toLowerCase();

    return transactions
      .filter((x) => {
        const t = x.ts;
        if (period === 'day' && t < sod) return false;
        if (period === 'week' && t < sow) return false;
        if (period === 'month' && t < som) return false;
        if (q) {
          const resolvedShift =
            x.staffShift || staffShiftByName.get(x.staffName.trim().toLowerCase());
          const shiftText = resolvedShift
            ? `${getShiftLabel(resolvedShift)} ${getShiftShortLabel(resolvedShift)}`.toLowerCase()
            : '';
          return (
            x.description.toLowerCase().includes(q) ||
            x.staffName.toLowerCase().includes(q) ||
            x.clientName.toLowerCase().includes(q) ||
            (x.paymentSummary || '').toLowerCase().includes(q) ||
            (x.invoiceNo || '').toLowerCase().includes(q) ||
            shiftText.includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => b.ts - a.ts);
  }, [transactions, period, searchTerm, staffShiftByName]);

  const totals = useMemo(() => {
    let inc = 0;
    let exp = 0;
    let incBs = 0;
    let expBs = 0;
    let prof = 0;

    for (const x of filteredTx) {
      const bVal = Number.isFinite(x.amountBs) ? x.amountBs : +(x.amountUsd * rate).toFixed(2);
      if (x.type === 'income') {
        inc += x.amountUsd;
        incBs += bVal;
        prof += x.profitUsd || 0;
      } else {
        exp += x.amountUsd;
        expBs += bVal;
      }
    }
    return { inc, exp, incBs, expBs, bal: inc - exp, balBs: incBs - expBs, prof };
  }, [filteredTx, rate]);

  const liveDrawerExpectation = useMemo(() => {
    const now = new Date();
    const sod = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const scopedTxs = activeDrawerSession
      ? transactions.filter((t) => t.ts >= activeDrawerSession.openedAtTs)
      : transactions.filter((t) => t.ts >= sod);
    return computeDrawerExpectation({
      openingCashUsd: activeDrawerSession?.openingCashUsd || 0,
      openingCashBs: activeDrawerSession?.openingCashBs || 0,
      transactions: scopedTxs,
      fallbackRate: rate,
    });
  }, [activeDrawerSession, transactions, rate]);

  const lowChangeAlert = Boolean(
    activeDrawerSession &&
      (liveDrawerExpectation.expectedCashUsd <= 10 ||
        (rate > 0 && liveDrawerExpectation.expectedCashBs <= rate * 5))
  );

  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    const usdAmt = Math.max(0, +parseNum(wdUsdStr).toFixed(2));
    const bsAmt = Math.max(0, +parseNum(wdBsStr).toFixed(2));
    if (usdAmt <= 0 && bsAmt <= 0) {
      onToast('error', 'Ingresa el monto retirado en Divisas ($) y/o Bolívares (Bs)');
      return;
    }
    if (bsAmt > 0 && rate <= 0) {
      onToast('error', 'Configura una tasa del día mayor a 0 para registrar montos en Bs');
      return;
    }
    const cleanRecipient = truncate(wdRecipient.trim() || 'Dueño / Jefe', 80);
    const cleanReason = truncate(wdReason.trim() || 'Retiro / compra externa sin factura', 140);
    const catLabel =
      wdCategory === 'owner'
        ? 'Dueño / Jefe'
        : wdCategory === 'personal'
        ? 'Compra Personal'
        : wdCategory === 'service'
        ? 'Pago de Servicio'
        : 'Otro Retiro';

    const bsInUsd = bsAmt > 0 && rate > 0 ? +(bsAmt / rate).toFixed(2) : 0;
    const totalUsdEq = +(usdAmt + bsInUsd).toFixed(2);

    const payments: PaymentEntry[] = [];
    if (usdAmt > 0) {
      payments.push({
        method: 'Divisas ($)',
        currency: 'USD',
        enteredAmount: usdAmt,
        amountUsd: usdAmt,
        reference: truncate(cleanRecipient, 24),
      });
    }
    if (bsAmt > 0) {
      payments.push({
        method: 'Efectivo (Bs)',
        currency: 'VES',
        enteredAmount: bsAmt,
        amountUsd: bsInUsd,
        reference: truncate(cleanRecipient, 24),
      });
    }

    const partsDesc: string[] = [];
    if (usdAmt > 0) partsDesc.push(formatUsd(usdAmt));
    if (bsAmt > 0) partsDesc.push(`${formatNum(bsAmt, 2)} Bs`);
    const summaryLabel = `Retiro (${partsDesc.join(' + ')}) · ${catLabel}: ${cleanRecipient} — ${cleanReason}`;

    const invoiceNo = generateInvoiceNo(Date.now());
    const controlNo = `${fiscalProfile.controlPrefix || '00-'}${invoiceNo}`;

    const meta: InvoiceMetadata = {
      invoiceNo,
      controlNo,
      condition: 'Contado',
      ivaPercent: 0,
      subtotalUsd: totalUsdEq,
      ivaUsd: 0,
      receivedUsd: totalUsdEq,
      changeUsd: 0,
      expenseKind: 'retiro',
      withdrawalRecipient: cleanRecipient,
      withdrawalCategory: wdCategory,
      withdrawalReason: cleanReason,
      lines: [
        {
          name: summaryLabel,
          category: 'Retiro de Caja',
          qty: 1,
          unit: 'Unid.',
          unitPrice: totalUsdEq,
          subtotal: totalUsdEq,
        },
      ],
      payments,
    };

    const line: CartLine = {
      productId: 'c',
      customName: summaryLabel,
      description: summaryLabel,
      quantity: 1,
      unitPrice: totalUsdEq,
      subtotal: totalUsdEq,
      unit: 'Unid.',
      category: 'Retiro de Caja',
    };

    setWdSubmitting(true);
    try {
      await onCommitInvoice({
        lines: [line],
        type: 'expense',
        clientName: cleanRecipient,
        ivaPercent: 0,
        invoiceNo,
        paymentSummary: formatPaymentSummary(payments),
        invoiceData: encodeInvoiceMetadata(meta),
      });
      setWdUsdStr('');
      setWdBsStr('');
      setWdRecipient('');
      setWdReason('');
      setShowWithdrawalModal(false);
    } catch {
      // handled by caller toast
    } finally {
      setWdSubmitting(false);
    }
  };

  const periodLabel =
    period === 'day'
      ? 'Hoy'
      : period === 'week'
      ? 'Últimos 7 días'
      : period === 'month'
      ? 'Mes actual'
      : 'Todo el historial';

  const todaySalesSummary = useMemo(() => {
    const now = new Date();
    const sod = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    let count = 0;
    let usd = 0;
    for (const t of transactions) {
      if (t.type === 'income' && t.ts >= sod) {
        count++;
        usd += t.amountUsd;
      }
    }
    return { count, usd: +usd.toFixed(2) };
  }, [transactions]);

  const handleOpenTxInvoice = (tx: Transaction) => {
    setPreviewInvoice(
      buildResolvedInvoiceFromTx({
        tx,
        businessName,
        logoData,
        mascotData,
        fiscal: fiscalProfile,
        inventory: sortedInventory,
        fallbackRate: rate,
      })
    );
  };

  return (
    <div className={`${opMode === 'street' ? 'street-mode ' : ''}space-y-5`}>
      {/* [BLOCK 1: Contextual Brand Mascot Tip Banner] */}
      <MascotAssistantBanner
        mascotName={mascotName}
        mascotData={mascotData}
        mascotAlertData={mascotAlertData}
        mascotActionData={mascotActionData}
        mascotCelebrationData={mascotCelebrationData}
        businessName={businessName}
        contextTab="caja"
        opMode={opMode}
        inventory={sortedInventory}
        todaySalesCount={todaySalesSummary.count}
        todaySalesUsd={todaySalesSummary.usd}
        fiadosCount={fiados.length}
        pendingPayablesCount={pendingPayablesCount}
        lowChangeAlert={lowChangeAlert}
        hasDuplicateRef={duplicateRefWarnings.length > 0 || Boolean(abonoDuplicateWarning)}
        justClosedShift={justClosedShift}
        activeRouteLoadout={activeRouteLoadout}
        onOpenRouteLoadout={onOpenRouteLoadout}
        onGoToInventarios={onGoToInventarios}
        onGoToFiados={onGoToFiados}
        onOpenAbonoModal={fiados.length > 0 && onPayFiado ? handleOpenAbonoModal : undefined}
      />

      {currentStaff.role === 'admin' && audits.length > 0 && (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <h2 className="text-sm font-bold">
              Auditoría de Inventario ({audits.length} {audits.length === 1 ? 'alerta' : 'alertas'})
            </h2>
          </div>
          <div className="space-y-2.5">
            {audits.map((a) => (
              <div
                key={a.id}
                className="bg-white border border-amber-200 rounded-xl p-3.5 text-xs space-y-2.5"
              >
                <p className="text-slate-700 leading-relaxed">
                  <strong className="text-amber-800">{a.dateTimeStr}:</strong> {a.message}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onResolveAudit(a.id, 'Mercancía llegó sin cargar')}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
                  >
                    Llegó sin cargar
                  </button>
                  <button
                    type="button"
                    onClick={() => onResolveAudit(a.id, 'Novedad / Procedencia desconocida')}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors"
                  >
                    Novedad / Investigar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {(orders.length > 0 || onConfirmQrPickup) && (() => {
        const activeOrders = orders.filter(
          (o) => o.status !== 'entregado' && o.status !== 'cancelado'
        );
        const handleValidateCajaQr = (raw: string) => {
          const res = validateOrderQrScan(raw, orders);
          setCajaQrResult(res);
          if (res.status === 'already_delivered') {
            onToast('error', `ALERTA: QR ${res.order.orderCode} ya fue entregado y bloqueado.`);
          } else if (res.status === 'not_found') {
            onToast('warning', 'Código de pedido no encontrado.');
          }
        };
        const handleLoadOrderIntoCart = (order: StorefrontOrder) => {
          const mapped: CartLine[] = order.items.map((it) => {
            const inv = sortedInventory.find((x) => x.id === it.productId);
            const unit = inv?.unit || it.unit || 'Unid.';
            const qFmt = formatNum(it.qty, unitDecimalPlaces(it.qty, unit));
            return {
              productId: inv ? inv.id : 'unk',
              customName: inv ? '' : it.name,
              description: inv
                ? `${inv.name} (${qFmt} ${unit} x ${formatUsd(it.unitPrice)})`
                : `❓ ${it.name} (${qFmt} x ${formatUsd(it.unitPrice)})`,
              quantity: it.qty,
              unitPrice: it.unitPrice,
              subtotal: it.subtotal,
              unit,
              category: inv?.category,
            };
          });
          setTxType('income');
          setCart(mapped);
          setClientName(order.customerName);
          setClientPhone(order.customerPhone || '');
          onToast('info', `Pedido ${order.orderCode} cargado en Caja. Verifica el pago o confirma QR.`);
        };
        return (
          <section className="surface-card rounded-2xl p-3 sm:px-4 space-y-2.5 border border-indigo-200 bg-indigo-50/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <QrCode className="w-4 h-4 text-indigo-700 shrink-0" />
                <p className="text-xs font-bold text-slate-900 truncate">
                  Pedidos Remotos &amp; Retiro QR
                </p>
                {activeOrders.length > 0 ? (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                    {activeOrders.length} activo{activeOrders.length === 1 ? '' : 's'}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500">Sin pedidos en cola</span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {onGoToFiados && (
                  <button
                    type="button"
                    onClick={onGoToFiados}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-indigo-200 bg-white text-indigo-700 text-[11px] font-semibold hover:bg-indigo-50"
                  >
                    Ver módulo completo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowRemoteOrdersBanner((v) => !v)}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold hover:bg-indigo-700 inline-flex items-center gap-1"
                >
                  <span>{showRemoteOrdersBanner ? 'Ocultar' : 'Validar QR / Ver Cola'}</span>
                  {showRemoteOrdersBanner ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {showRemoteOrdersBanner && (
              <div className="space-y-2.5 pt-2 border-t border-indigo-200/70">
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={cajaQrInput}
                    onChange={(e) => setCajaQrInput(e.target.value)}
                    placeholder="Escanea o escribe código QR (ej. PED-104 o MN-PED:...)"
                    className="flex-1 min-w-[200px] min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() => handleValidateCajaQr(cajaQrInput)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
                  >
                    Validar QR
                  </button>
                </div>

                {cajaQrResult && (
                  <div
                    className={`rounded-xl border p-3 text-xs space-y-2 ${
                      cajaQrResult.status === 'already_delivered'
                        ? 'bg-red-600 text-white border-red-700'
                        : cajaQrResult.status === 'valid'
                        ? 'bg-emerald-50 border-emerald-300 text-slate-900'
                        : 'bg-amber-50 border-amber-300 text-amber-900'
                    }`}
                  >
                    {cajaQrResult.status === 'already_delivered' ? (
                      <div className="flex items-start gap-2">
                        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-extrabold uppercase">
                            ⚠️ ALERTA FRAUDE / QR BLOQUEADO — {cajaQrResult.order.orderCode}
                          </p>
                          <p className="text-[11px] opacity-95">
                            Este ticket ya fue entregado a {cajaQrResult.order.customerName}
                            {cajaQrResult.order.deliveredBy ? ` por ${cajaQrResult.order.deliveredBy}` : ''}. No volver a despachar.
                          </p>
                        </div>
                      </div>
                    ) : cajaQrResult.status === 'not_found' ? (
                      <p className="font-semibold">No se encontró ningún pedido con ese código.</p>
                    ) : cajaQrResult.status === 'cancelled' ? (
                      <p className="font-semibold">Pedido {cajaQrResult.order.orderCode} está cancelado.</p>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-extrabold text-emerald-900">
                              ✓ Ticket Válido: {cajaQrResult.order.orderCode} · {cajaQrResult.order.customerName}
                            </p>
                            <p className="text-[11px] text-slate-600">
                              {cajaQrResult.order.items.map((it) => `${it.qty} ${it.unit} ${it.name}`).join(' · ')}
                            </p>
                          </div>
                          <span className="font-mono-num font-extrabold text-sm text-emerald-800">
                            {formatUsd(cajaQrResult.order.totalUsd)} ({formatBs(cajaQrResult.order.totalUsd, rate)})
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleLoadOrderIntoCart(cajaQrResult.order)}
                            className="min-h-[34px] px-3 py-1 rounded-lg border border-blue-300 bg-white text-blue-800 font-bold"
                          >
                            Cargar en Carrito
                          </button>
                          {onConfirmQrPickup && (
                            <button
                              type="button"
                              disabled={confirmingCajaQr}
                              onClick={async () => {
                                setConfirmingCajaQr(true);
                                try {
                                  await onConfirmQrPickup(cajaQrResult.order, true);
                                  setCajaQrResult(null);
                                  setCajaQrInput('');
                                } finally {
                                  setConfirmingCajaQr(false);
                                }
                              }}
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-60"
                            >
                              {confirmingCajaQr ? 'Confirmando…' : 'Cobrar, Entregar y Bloquear QR'}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeOrders.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {activeOrders.slice(0, 6).map((ord) => (
                      <div
                        key={ord.id}
                        className="rounded-xl bg-white border border-indigo-200 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-slate-900 truncate">
                            {ord.orderCode} · {ord.customerName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {ord.status === 'recibido'
                              ? 'Recibido'
                              : ord.status === 'listo'
                              ? 'Listo para Retirar'
                              : 'En Camino'}{' '}
                            · {formatUsd(ord.totalUsd)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {ord.status === 'recibido' && onUpdateOrderStatus && (
                            <button
                              type="button"
                              onClick={() => void onUpdateOrderStatus(ord, 'listo')}
                              className="min-h-[30px] px-2 py-1 rounded-lg bg-amber-100 text-amber-900 font-bold text-[11px]"
                            >
                              Listo
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleLoadOrderIntoCart(ord)}
                            className="min-h-[30px] px-2 py-1 rounded-lg bg-blue-600 text-white font-bold text-[11px]"
                          >
                            A Caja
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })()}

      {/* Mobile-First Workspace Grid: Factura is FIRST on mobile (order-1), LEFT on desktop (lg:order-2 lg:col-span-5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Non-Checkout Summary & Operations Accordion: BELOW checkout on mobile (order-2), TOP on desktop (lg:order-1 lg:col-span-12) */}
        <section className="order-2 lg:order-1 lg:col-span-12 space-y-3">
          <div className="surface-card rounded-2xl p-3 sm:px-4 flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setShowFinancialSummary((prev) => !prev)}
              aria-expanded={showFinancialSummary}
              className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-between sm:justify-start gap-2.5 px-3 py-2 rounded-xl border theme-btn-outline transition-colors text-left"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <BarChart3 className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                  Resumen financiero ({periodLabel})
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] font-mono-num font-semibold text-[var(--text-secondary)]">
                  Bal. {formatUsd(totals.bal)}
                </span>
                {showFinancialSummary ? (
                  <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
                )}
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenRouteLoadout && (
                <button
                  type="button"
                  onClick={onOpenRouteLoadout}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold transition-colors shrink-0 whitespace-nowrap tap-feedback ${
                    activeRouteLoadout
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : opMode === 'street'
                      ? 'bg-blue-700 text-white hover:bg-blue-800'
                      : 'border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                  }`}
                >
                  <Truck className="w-4 h-4" />
                  <span>{activeRouteLoadout ? 'Ruta Activa / Liquidar' : 'Carga del Día / Ruta'}</span>
                </button>
              )}
              {onPayFiado && (
                <button
                  type="button"
                  onClick={handleOpenAbonoModal}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-semibold hover:bg-emerald-100 transition-colors shrink-0 whitespace-nowrap tap-feedback"
                >
                  <Handshake className="w-4 h-4 text-emerald-700" />
                  <span>Cobrar Fiado {fiados.length > 0 ? `(${fiados.length})` : ''}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowWithdrawalModal(true)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold hover:bg-amber-100 transition-colors shrink-0 whitespace-nowrap tap-feedback"
              >
                <ArrowDownRight className="w-4 h-4 text-amber-700" />
                <span>Salida / Retiro</span>
              </button>
              {onAddCounterfeitBill && (
                <button
                  type="button"
                  onClick={() => setShowCounterfeitModal(true)}
                  title="Verificar seriales o reportar billetes sospechosos ($)"
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors shrink-0 whitespace-nowrap tap-feedback"
                >
                  <Banknote className="w-4 h-4 text-amber-500" />
                  <span>Billetes ($)</span>
                  {counterfeitBills.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-500 font-mono-num text-[10px] font-bold">
                      {counterfeitBills.length}
                    </span>
                  )}
                </button>
              )}
              {onTriggerPanicAlert && (
                <button
                  type="button"
                  onClick={() => setShowPanicModal(true)}
                  title="Verificación de seguridad silenciosa"
                  aria-label="Verificación de seguridad silenciosa"
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 py-2 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors shrink-0 whitespace-nowrap tap-feedback"
                >
                  <ShieldAlert className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span className="hidden sm:inline">Seguridad</span>
                </button>
              )}
              {onAddCounterfeitBill && (
                <button
                  type="button"
                  onClick={() => setShowCounterfeitModal(true)}
                  title="Verificar seriales o reportar billetes sospechosos ($)"
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors shrink-0 whitespace-nowrap tap-feedback"
                >
                  <Banknote className="w-4 h-4 text-amber-500" />
                  <span>Billetes ($)</span>
                  {counterfeitBills.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-500 font-mono-num text-[10px] font-bold">
                      {counterfeitBills.length}
                    </span>
                  )}
                </button>
              )}
              {onTriggerPanicAlert && (
                <button
                  type="button"
                  onClick={() => setShowPanicModal(true)}
                  title="Verificación de seguridad silenciosa"
                  aria-label="Verificación de seguridad silenciosa"
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 py-2 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors shrink-0 whitespace-nowrap tap-feedback"
                >
                  <ShieldAlert className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span className="hidden sm:inline">Seguridad</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowClosingModal(true)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl theme-btn-primary text-xs font-semibold transition-colors shrink-0 whitespace-nowrap tap-feedback"
              >
                <FileBarChart2 className="w-4 h-4 text-emerald-300" />
                <span>Arqueo / Cuadre PDF</span>
              </button>
            </div>
          </div>

          {lowChangeAlert && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/12 px-3.5 py-2 text-xs text-amber-500 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Alerta de sencillo bajo en gaveta: esperado {formatUsd(liveDrawerExpectation.expectedCashUsd)} y{' '}
                  {formatNum(liveDrawerExpectation.expectedCashBs, 2)} Bs.
                </span>
              </span>
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                Prepara cambio o usa vuelto mixto ($ y Bs).
              </span>
            </div>
          )}

          {lowChangeAlert && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/12 px-3.5 py-2 text-xs text-amber-500 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Alerta de sencillo bajo en gaveta: esperado {formatUsd(liveDrawerExpectation.expectedCashUsd)} y{' '}
                  {formatNum(liveDrawerExpectation.expectedCashBs, 2)} Bs.
                </span>
              </span>
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                Prepara cambio o usa vuelto mixto ($ y Bs).
              </span>
            </div>
          )}

          {showFinancialSummary && (
            <div className="space-y-3 pt-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="inline-flex items-center gap-1 p-1 border theme-pill-group rounded-xl">
                  {(
                    [
                      { id: 'day', label: 'Hoy' },
                      { id: 'week', label: 'Semana' },
                      { id: 'month', label: 'Mes' },
                      { id: 'all', label: 'Todo' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPeriod(item.id)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        period === item.id ? 'theme-pill-active' : 'theme-pill'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-[var(--text-secondary)] font-mono-num">
                  {filteredTx.length} {filteredTx.length === 1 ? 'movimiento' : 'movimientos'}
                </span>
              </div>

              {/* Active Drawer Cash Strip */}
              <div className="surface-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Wallet className="w-4 h-4 text-blue-600 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-bold text-slate-800">Gaveta del Turno:</span>{' '}
                    <span className="text-slate-500">
                      Fondo inicial{' '}
                      <strong className="font-mono-num text-slate-700">
                        {formatUsd(liveDrawerExpectation.openingCashUsd)} +{' '}
                        {formatNum(liveDrawerExpectation.openingCashBs, 2)} Bs
                      </strong>
                      {(liveDrawerExpectation.withdrawalsUsd > 0 ||
                        liveDrawerExpectation.withdrawalsBs > 0) && (
                        <>
                          {' '}
                          · Retiros{' '}
                          <strong className="font-mono-num text-red-600">
                            -{formatUsd(liveDrawerExpectation.withdrawalsUsd)} / -
                            {formatNum(liveDrawerExpectation.withdrawalsBs, 2)} Bs
                          </strong>
                        </>
                      )}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 font-mono-num shrink-0">
                  <span className="text-[11px] font-sans font-semibold text-slate-500">
                    Esperado en caja:
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-bold text-emerald-800">
                    {formatUsd(liveDrawerExpectation.expectedCashUsd)}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 font-bold text-blue-800">
                    {formatNum(liveDrawerExpectation.expectedCashBs, 2)} Bs
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="surface-card rounded-2xl p-4">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">Ingresos (Ventas)</p>
                  <p className="mt-1 text-lg sm:text-xl font-bold font-mono-num text-emerald-600">
                    {formatUsd(totals.inc)}
                  </p>
                  <p className="text-xs font-mono-num text-[var(--text-muted)] mt-0.5">
                    {formatNum(totals.incBs, 2)} Bs
                  </p>
                </div>

                <div className="surface-card rounded-2xl p-4">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">Gastos / Compras</p>
                  <p className="mt-1 text-lg sm:text-xl font-bold font-mono-num text-red-600">
                    {formatUsd(totals.exp)}
                  </p>
                  <p className="text-xs font-mono-num text-[var(--text-muted)] mt-0.5">
                    {formatNum(totals.expBs, 2)} Bs
                  </p>
                </div>

                <div className="surface-card rounded-2xl p-4">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">Balance Caja</p>
                  <p
                    className={`mt-1 text-lg sm:text-xl font-bold font-mono-num ${
                      totals.bal >= 0 ? 'text-[var(--text-primary)]' : 'text-red-600'
                    }`}
                  >
                    {formatUsd(totals.bal)}
                  </p>
                  <p className="text-xs font-mono-num text-[var(--text-muted)] mt-0.5">
                    {formatNum(totals.balBs, 2)} Bs
                  </p>
                </div>

                <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4">
                  <p className="text-xs font-medium text-emerald-800">Ganancia Neta Real</p>
                  <p
                    className={`mt-1 text-lg sm:text-xl font-bold font-mono-num text-emerald-700 ${
                      privacyMode ? 'privacy-blur select-none' : ''
                    }`}
                  >
                    {formatUsd(totals.prof)}
                  </p>
                  <p
                    className={`text-xs font-mono-num text-emerald-700/80 mt-0.5 ${
                      privacyMode ? 'privacy-blur select-none' : ''
                    }`}
                  >
                    {formatBs(totals.prof, rate)}
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>

        <div
          className={`order-1 lg:order-2 lg:col-span-5 surface-card rounded-2xl p-4 sm:p-5 space-y-3.5 ${
            justCompletedSale ? 'animate-sale-flash' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              {opMode === 'street' ? 'Caja Rápida / Ruta' : 'Factura / Registro de Caja'}
            </h2>
            <div className="flex items-center gap-2 shrink-0">
              <div className="inline-flex rounded-lg border theme-pill-group p-0.5">
                <button
                  type="button"
                  onClick={() => handleSwitchPriceTier('retail')}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                    priceTier === 'retail' ? 'theme-pill-active' : 'theme-pill'
                  }`}
                >
                  Detal
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchPriceTier('wholesale')}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                    priceTier === 'wholesale'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'theme-pill'
                  }`}
                >
                  Mayor
                </button>
              </div>
              {onPayFiado && (
                <button
                  type="button"
                  onClick={handleOpenAbonoModal}
                  title="Cobrar o abonar cuenta fiada desde Caja"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[10px] font-bold hover:bg-emerald-100 transition-colors"
                >
                  <Handshake className="w-3 h-3" />
                  <span>Fiado{fiados.length > 0 ? ` (${fiados.length})` : ''}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowClientFiscal((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
              >
                <span>Fiscal/IVA</span>
                {showClientFiscal ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* CRM Client Input with Quick Autocomplete */}
          <div className="relative space-y-1">
            <div className="flex gap-1.5">
              <input
                type="text"
                value={clientName}
                onFocus={() => {
                  if (customers.length > 0) setShowClientSuggestions(true);
                }}
                onChange={(e) => {
                  setClientName(e.target.value);
                  if (customers.length > 0) setShowClientSuggestions(true);
                }}
                placeholder="Cliente o Razón Social (opcional)"
                className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {customers.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowClientSuggestions((prev) => !prev)}
                  title="Buscar en directorio de clientes"
                  className="min-h-[44px] px-2.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 shrink-0"
                >
                  <UserCheck className="w-4 h-4" />
                </button>
              )}
            </div>

            {showClientSuggestions && matchingCustomers.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white shadow-lg p-1.5 space-y-1 z-20">
                <div className="flex items-center justify-between px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                  <span>Clientes guardados</span>
                  <button
                    type="button"
                    onClick={() => setShowClientSuggestions(false)}
                    className="hover:text-slate-700"
                  >
                    Cerrar
                  </button>
                </div>
                {matchingCustomers.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setClientName(c.name);
                      setClientRif(c.rif || '');
                      setClientPhone(c.phone || '');
                      setClientAddress(c.address || '');
                      setShowClientSuggestions(false);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg hover:bg-blue-50 text-left flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-semibold text-slate-900 truncate">{c.name}</span>
                    <span className="text-[10px] font-mono-num text-slate-500 shrink-0">
                      {[c.rif, c.phone].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {showClientFiscal && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={clientRif}
                  onChange={(e) => setClientRif(e.target.value)}
                  placeholder="RIF / Cédula (ej. V-12345678)"
                  className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <input
                  type="text"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="Teléfono cliente"
                  className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <input
                type="text"
                value={clientAddress}
                onChange={(e) => setClientAddress(e.target.value)}
                placeholder="Domicilio fiscal / dirección cliente"
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as 'Contado' | 'Crédito')}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="Contado">Condición: Contado</option>
                  <option value="Crédito">Condición: Crédito</option>
                </select>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-600 shrink-0">IVA %:</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={ivaPercentStr}
                    onChange={(e) => setIvaPercentStr(e.target.value)}
                    placeholder="0 ó 16"
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
              {onUpsertCustomer && clientName.trim() && (
                <button
                  type="button"
                  disabled={savingCustomer}
                  onClick={async () => {
                    setSavingCustomer(true);
                    try {
                      await onUpsertCustomer({
                        name: clientName,
                        rif: clientRif,
                        phone: clientPhone,
                        address: clientAddress,
                      });
                    } finally {
                      setSavingCustomer(false);
                    }
                  }}
                  className="w-full min-h-[36px] rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-[11px] font-semibold hover:bg-blue-100 inline-flex items-center justify-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingCustomer ? 'Guardando…' : 'Guardar en Directorio de Clientes'}</span>
                </button>
              )}
            </div>
          )}

          {/* Quick-Tap Best Sellers Bar */}
          {bestSellerItems.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                  <Flame className="w-3.5 h-3.5 text-amber-500" />
                  <span>Acceso Rápido (1 Toque)</span>
                </span>
                <span className="text-slate-400">Toca para sumar a factura</span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {bestSellerItems.map((item) => {
                  const p = resolveEffectiveUnitPrice(item);
                  const isWholesale =
                    priceTier === 'wholesale' && Boolean(item.wholesalePrice && item.wholesalePrice > 0);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleQuickAddBestSeller(item)}
                      className="min-w-[118px] max-w-[146px] shrink-0 rounded-xl border theme-option-card p-2 text-left flex items-center gap-2 transition-colors tap-feedback"
                    >
                      <ProductThumbnail item={item} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold text-[var(--text-primary)] truncate leading-tight">
                          {item.name}
                        </p>
                        <div className="flex items-center gap-1 mt-0.5">
                          <span className="text-[11px] font-bold font-mono-num text-[var(--accent-text)]">
                            {formatUsd(p)}
                          </span>
                          {isWholesale && (
                            <span className="px-1 rounded bg-indigo-500/20 text-[9px] font-bold text-indigo-400">
                              Mayor
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex gap-1.5 sm:gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && prodSearch.trim()) {
                      const exactBarcode = sortedInventory.find(
                        (x) =>
                          (x.barcode || '').trim().toLowerCase() ===
                          prodSearch.trim().toLowerCase()
                      );
                      if (exactBarcode) {
                        e.preventDefault();
                        handleBarcodeMatchInCaja(prodSearch);
                      }
                    }
                  }}
                  placeholder="Buscar nombre, código o dicta por voz…"
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border theme-input text-xs sm:text-sm"
                />
              </div>
              <VoiceSearchButton
                onTranscript={handleVoiceSearchResult}
                onError={(msg) => onToast('warning', msg)}
              />
              <button
                type="button"
                onClick={() => setShowBarcodeScanner(true)}
                title="Escáner múltiple de códigos de barras con cámara"
                aria-label="Escanear códigos de barras"
                className="min-h-[44px] px-3 rounded-xl border theme-btn-outline text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <ScanLine className="w-4 h-4 text-[var(--accent-text)]" />
                <span className="hidden xs:inline sm:inline">Escanear</span>
              </button>
            </div>

            {prodSearch.trim() && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 space-y-1.5">
                {quickFilteredInventory.length === 0 ? (
                  <p className="text-xs text-slate-500 px-1 py-1">
                    Sin coincidencias. Puedes usar «Producto fuera de inventario».
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {quickFilteredInventory.map((item) => {
                      const isLow = item.quantity <= 3;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            handleSelectProduct(item.id);
                            setProdSearch('');
                          }}
                          className="min-h-[52px] px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50/40 text-left transition-colors flex items-center gap-2.5"
                        >
                          <ProductThumbnail item={item} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {item.name}
                            </p>
                            <p className="text-[11px] font-mono-num text-slate-500 truncate">
                              {item.category} ·{' '}
                              <span className={isLow ? 'text-amber-600 font-semibold' : ''}>
                                {formatQtyWithUnit(item.quantity, item.unit)}
                              </span>
                            </p>
                          </div>
                          {resolveEffectiveUnitPrice(item) > 0 && (
                            <span className="text-xs font-bold font-mono-num text-slate-800 shrink-0">
                              {formatUsd(resolveEffectiveUnitPrice(item))}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Custom Product Dropdown with Real Photos & Category Icons */}
            <div ref={prodDropdownRef} className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={prodDropdownOpen}
                onClick={() => setProdDropdownOpen((prev) => !prev)}
                className="w-full min-h-[46px] px-3 py-2 rounded-xl border theme-input text-left flex items-center justify-between gap-2.5 transition-colors"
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
                          {formatQtyWithUnit(
                            selectedProductObj.quantity,
                            selectedProductObj.unit
                          )}
                          {resolveEffectiveUnitPrice(selectedProductObj) > 0
                            ? ` · ${formatUsd(resolveEffectiveUnitPrice(selectedProductObj))}`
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
                  ) : selectedProd === 'c' ? (
                    <>
                      <ProductIconBadge specialId="c" size="sm" />
                      <span className="text-sm font-medium text-slate-900 truncate">
                        Otro gasto o concepto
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

                  <div className="max-h-[290px] overflow-y-auto divide-y divide-[var(--border-subtle)]">
                    {dropdownFilteredInventory.map((x) => {
                      const isSel = selectedProd === x.id;
                      const isLow = x.quantity <= 3;
                      return (
                        <button
                          key={x.id}
                          type="button"
                          role="option"
                          aria-selected={isSel}
                          onClick={() => handleSelectProduct(x.id)}
                          className={`w-full min-h-[50px] px-3 py-2 flex items-center gap-2.5 text-left transition-colors ${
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
                                {formatQtyWithUnit(x.quantity, x.unit)}
                              </span>
                            </p>
                          </div>
                          <div className="text-right font-mono-num shrink-0 flex items-center gap-1.5">
                            {resolveEffectiveUnitPrice(x) > 0 && (
                              <span className="text-xs font-bold text-slate-800">
                                {formatUsd(resolveEffectiveUnitPrice(x))}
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
                          Venta rápida de artículo sin registro previo
                        </p>
                      </div>
                      {selectedProd === 'unk' && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                    </button>

                    <button
                      type="button"
                      role="option"
                      aria-selected={selectedProd === 'c'}
                      onClick={() => handleSelectProduct('c')}
                      className={`w-full min-h-[48px] px-3 py-2 flex items-center gap-2.5 text-left transition-colors ${
                        selectedProd === 'c' ? 'bg-slate-100' : 'hover:bg-slate-50'
                      }`}
                    >
                      <ProductIconBadge specialId="c" size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs sm:text-sm font-semibold text-slate-900">
                          Otro gasto o concepto
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Ingreso o egreso manual personalizado
                        </p>
                      </div>
                      {selectedProd === 'c' && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {(selectedProd === 'c' || selectedProd === 'unk') && (
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Nombre del producto o concepto"
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          )}

          {selectedProductObj &&
            selectedProductObj.unitsPerPack &&
            selectedProductObj.unitsPerPack > 1 && (() => {
              const packLabel = selectedProductObj.packName || 'Caja';
              const upp = selectedProductObj.unitsPerPack;
              const halfQty = +(upp / 2).toFixed(2);
              const unitRetPrice = selectedProductObj.salePrice > 0 ? selectedProductObj.salePrice : 0;
              const packUnitPrice =
                selectedProductObj.packPrice && selectedProductObj.packPrice > 0
                  ? +(selectedProductObj.packPrice / upp).toFixed(4)
                  : unitRetPrice;
              const packBreakdown = formatPackBreakdown(
                selectedProductObj.quantity,
                selectedProductObj.unit,
                upp,
                packLabel
              );
              return (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-slate-700">Venta rápida por presentación</span>
                    {packBreakdown && (
                      <span className="font-mono-num text-slate-500 truncate">{packBreakdown}</span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setQtyStr('1');
                        if (unitRetPrice > 0) setPriceStr(formatNum(unitRetPrice, 2));
                      }}
                      className="min-h-[42px] px-2 py-1 rounded-lg border theme-btn-outline text-xs font-semibold tap-feedback"
                    >
                      1 {selectedProductObj.unit}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQtyStr(String(halfQty));
                        if (packUnitPrice > 0) setPriceStr(formatNum(packUnitPrice, 2));
                      }}
                      className="min-h-[42px] px-2 py-1 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-xs font-semibold text-blue-800 tap-feedback"
                    >
                      ½ {packLabel} ({formatNum(halfQty, unitDecimalPlaces(halfQty, selectedProductObj.unit))})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQtyStr(String(upp));
                        if (packUnitPrice > 0) setPriceStr(formatNum(packUnitPrice, 2));
                      }}
                      className="min-h-[42px] px-2 py-1 rounded-lg theme-btn-primary text-xs font-semibold tap-feedback"
                    >
                      1 {packLabel} ({formatNum(upp, unitDecimalPlaces(upp, selectedProductObj.unit))})
                    </button>
                  </div>
                </div>
              );
            })()}

          {/* Deli / Scale Weight Mode when selected product is sold by Kg */}
          {activeUnit === 'Kg' && selectedProductObj && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-primary)]">
                  <Scale className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  <span>Balanza / Venta al Peso ({formatUsd(parsedPrice)}/Kg)</span>
                </span>
                <div className="inline-flex rounded-lg border theme-pill-group p-0.5">
                  <button
                    type="button"
                    onClick={() => setScaleMode('weight')}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                      scaleMode === 'weight' ? 'theme-pill-active' : 'theme-pill'
                    }`}
                  >
                    Por Peso (g / Kg)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setScaleMode('amount');
                      if (currentSubtotal > 0 && !scaleAmountStr) {
                        setScaleAmountStr(
                          scaleCurrency === 'VES'
                            ? String(+(currentSubtotal * rate).toFixed(2))
                            : String(+currentSubtotal.toFixed(2))
                        );
                      }
                    }}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                      scaleMode === 'amount' ? 'theme-pill-active' : 'theme-pill'
                    }`}
                  >
                    Por Monto ($ / Bs)
                  </button>
                </div>
              </div>

              {scaleMode === 'weight' ? (
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { label: '100 g', kg: '0.1' },
                    { label: '250 g', kg: '0.25' },
                    { label: '500 g', kg: '0.5' },
                    { label: '1 Kg', kg: '1' },
                  ].map((preset) => (
                    <button
                      key={preset.kg}
                      type="button"
                      onClick={() => setQtyStr(preset.kg)}
                      className={`min-h-[34px] rounded-lg border text-[11px] font-bold font-mono-num transition-colors ${
                        parseNum(qtyStr) === Number(preset.kg)
                          ? 'theme-pill-active border-[var(--accent-primary)]'
                          : 'theme-btn-outline'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex gap-1.5 items-center">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={scaleAmountStr}
                      onChange={(e) => handleScaleAmountInput(e.target.value, scaleCurrency)}
                      placeholder={
                        scaleCurrency === 'USD'
                          ? 'Cliente pide monto en $ (ej. 2.50)'
                          : 'Cliente pide monto en Bs (ej. 150)'
                      }
                      className="flex-1 min-h-[38px] px-2.5 py-1 rounded-lg border theme-input text-xs font-mono-num"
                    />
                    <div className="inline-flex rounded-lg border theme-pill-group overflow-hidden shrink-0">
                      <button
                        type="button"
                        onClick={() => handleScaleAmountInput(scaleAmountStr, 'USD')}
                        className={`px-2.5 min-h-[36px] text-[11px] font-bold ${
                          scaleCurrency === 'USD' ? 'theme-pill-active' : 'theme-pill'
                        }`}
                      >
                        $
                      </button>
                      <button
                        type="button"
                        onClick={() => handleScaleAmountInput(scaleAmountStr, 'VES')}
                        className={`px-2.5 min-h-[36px] text-[11px] font-bold ${
                          scaleCurrency === 'VES' ? 'theme-pill-active' : 'theme-pill'
                        }`}
                      >
                        Bs
                      </button>
                    </div>
                  </div>
                  {parsedQty > 0 && (
                    <p className="text-[11px] font-mono-num text-[var(--accent-text)] font-semibold">
                      Despachar: <strong>{formatNum(parsedQty, 3)} Kg</strong> (
                      {Math.round(parsedQty * 1000)} g) · Descuenta exacto del stock
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-12 gap-2">
            <input
              type="text"
              inputMode="decimal"
              value={qtyStr}
              onChange={(e) => {
                setQtyStr(e.target.value);
                if (scaleMode === 'amount') setScaleAmountStr('');
              }}
              placeholder={activeUnit === 'Kg' ? 'Kg (ej. 0.35)' : 'Cant.'}
              className="col-span-4 min-h-[44px] px-3 py-2 rounded-xl border theme-input text-sm font-mono-num"
            />
            <div className="col-span-3 min-h-[44px] px-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] flex items-center justify-center text-xs font-semibold text-[var(--text-primary)]">
              {activeUnit}
            </div>
            <input
              type="text"
              inputMode="decimal"
              value={priceStr}
              onChange={(e) => setPriceStr(e.target.value)}
              placeholder="Precio ($)"
              className="col-span-5 min-h-[44px] px-3 py-2 rounded-xl border theme-input text-sm font-mono-num"
            />
          </div>

          <div className="grid grid-cols-12 gap-2 items-center">
            <select
              value={txType}
              onChange={(e) => setTxType(e.target.value as TransactionType)}
              className="col-span-6 min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="income">Venta (+)</option>
              <option value="expense">Gasto / Compra (-)</option>
            </select>
            <div className="col-span-6 flex gap-1 items-center">
              <input
                type="text"
                inputMode="decimal"
                value={discountStr}
                onChange={(e) => setDiscountStr(e.target.value)}
                placeholder={discountType === 'pct' ? 'Desc. %' : 'Desc. $'}
                className="flex-1 min-w-0 min-h-[42px] px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <div className="inline-flex rounded-lg border theme-pill-group overflow-hidden shrink-0">
                <button
                  type="button"
                  onClick={() => setDiscountType('pct')}
                  className={`px-2 min-h-[40px] text-[11px] font-bold transition-colors ${
                    discountType === 'pct' ? 'theme-pill-active' : 'theme-pill'
                  }`}
                >
                  %
                </button>
                <button
                  type="button"
                  onClick={() => setDiscountType('usd')}
                  className={`px-2 min-h-[40px] text-[11px] font-bold transition-colors ${
                    discountType === 'usd' ? 'theme-pill-active' : 'theme-pill'
                  }`}
                >
                  $
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-blue-50 border border-blue-100 px-3 py-2.5 text-center text-xs font-semibold text-blue-800 font-mono-num">
            Subtotal ítem: {formatUsd(currentSubtotal)} · {formatBs(currentSubtotal, rate)}
          </div>

          <button
            type="button"
            onClick={handleAddToCart}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl theme-btn-primary text-sm font-semibold transition-colors"
          >
            <ShoppingCart className="w-4 h-4" />
            Añadir artículo a la factura
          </button>

          {cart.length > 0 && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-slate-900">
                  Artículos en factura ({cart.length}):
                </p>
                <button
                  type="button"
                  onClick={handleOpenDraftPreview}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Vista previa</span>
                </button>
              </div>
              <ul className="space-y-1.5">
                {cart.map((item, idx) => (
                  <li key={idx} className="flex items-center justify-between gap-2 text-slate-700">
                    <span className="truncate">
                      {item.description} ={' '}
                      <strong className="font-mono-num">{formatUsd(item.subtotal)}</strong>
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
              <div className="pt-2 border-t border-slate-200 font-bold text-slate-900 font-mono-num space-y-0.5">
                {ivaToChargeUsd > 0 && (
                  <p className="text-[11px] font-normal text-slate-600">
                    Subtotal: {formatUsd(subtotalToChargeUsd)} · IVA ({formatNum(ivaPercent, 0)}%):{' '}
                    {formatUsd(ivaToChargeUsd)}
                  </p>
                )}
                <p>
                  Total Factura: {formatUsd(billToChargeUsd)} ({formatBs(billToChargeUsd, rate)})
                </p>
              </div>
            </div>
          )}

          {/* Payment Methods (Single OR Split Multi-Method up to 5) */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--text-primary)]">
                {txType === 'income' ? 'Medios de Pago' : 'Método de Egreso'}
                {splitMode ? ` (${splitRows.length}/${MAX_SPLIT_METHODS})` : ''}
              </span>
              <button
                type="button"
                onClick={handleToggleSplitMode}
                className={`inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                  splitMode
                    ? 'theme-pill-active border-[var(--accent-primary)]'
                    : 'theme-btn-outline'
                }`}
              >
                <Split className="w-3.5 h-3.5" />
                <span>{splitMode ? 'Pago mixto activo' : '+ Pago mixto (2 a 5)'}</span>
              </button>
            </div>

            {!splitMode ? (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {PAYMENT_METHODS.map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setSingleMethod(pm.id)}
                      className={`min-h-[36px] px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                        singleMethod === pm.id
                          ? 'theme-pill-active border-[var(--accent-primary)]'
                          : 'theme-btn-outline'
                      }`}
                    >
                      {pm.shortLabel}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={singleRef}
                  onChange={(e) => setSingleRef(e.target.value)}
                  maxLength={24}
                  placeholder="N° Referencia / Nota de pago (opcional)"
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            ) : (
              <div className="space-y-2.5">
                {splitRows.map((row, idx) => {
                  const rowAmt = parseNum(row.amountStr);
                  const convertedLabel =
                    rowAmt > 0
                      ? row.currency === 'VES'
                        ? `≈ ${formatUsd(rate > 0 ? rowAmt / rate : 0)}`
                        : `≈ ${formatBs(rowAmt, rate)}`
                      : '';
                  return (
                    <div
                      key={row.id}
                      className="rounded-xl bg-white border border-slate-200 p-2.5 space-y-2"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="w-6 h-6 rounded-md bg-slate-100 text-slate-700 font-mono-num text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <select
                          value={row.method}
                          onChange={(e) => {
                            const nextMethod = e.target.value as PaymentMethodName;
                            const defCurr =
                              PAYMENT_METHODS.find((m) => m.id === nextMethod)?.defaultCurrency ||
                              'USD';
                            setSplitRows((prev) =>
                              prev.map((r) =>
                                r.id === row.id
                                  ? { ...r, method: nextMethod, currency: defCurr }
                                  : r
                              )
                            );
                          }}
                          className="flex-1 min-h-[40px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        >
                          {PAYMENT_METHODS.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleFillRemainingOnRow(row.id)}
                          title="Completar con el saldo restante"
                          className="px-2.5 py-1 min-h-[38px] rounded-lg bg-blue-50 border border-blue-200 text-[11px] font-bold text-blue-700 hover:bg-blue-100 shrink-0"
                        >
                          Completar
                        </button>
                        {splitRows.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSplitRows((prev) => prev.filter((r) => r.id !== row.id))
                            }
                            aria-label="Quitar método"
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-7 relative">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={row.amountStr}
                            onChange={(e) =>
                              setSplitRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, amountStr: e.target.value } : r
                                )
                              )
                            }
                            placeholder={row.currency === 'VES' ? 'Monto en Bs' : 'Monto en $'}
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div className="col-span-5 inline-flex rounded-lg border theme-pill-group overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              setSplitRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, currency: 'USD' } : r
                                )
                              )
                            }
                            className={`flex-1 min-h-[38px] text-xs font-bold transition-colors ${
                              row.currency === 'USD' ? 'theme-pill-active' : 'theme-pill'
                            }`}
                          >
                            $ USD
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSplitRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, currency: 'VES' } : r
                                )
                              )
                            }
                            className={`flex-1 min-h-[38px] text-xs font-bold transition-colors ${
                              row.currency === 'VES' ? 'theme-pill-active' : 'theme-pill'
                            }`}
                          >
                            Bs
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                        <div className="relative flex-1">
                          <Hash className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={row.reference}
                            maxLength={24}
                            onChange={(e) =>
                              setSplitRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, reference: e.target.value } : r
                                )
                              )
                            }
                            placeholder={`N° Referencia ${row.method} (opcional)`}
                            className="w-full min-h-[38px] pl-7 pr-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                          />
                        </div>
                        {convertedLabel && (
                          <span className="text-[11px] font-mono-num font-semibold text-slate-500 px-1 shrink-0">
                            {convertedLabel}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  {splitRows.length < MAX_SPLIT_METHODS ? (
                    <button
                      type="button"
                      onClick={handleAddSplitRow}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>
                        Agregar método ({splitRows.length}/{MAX_SPLIT_METHODS})
                      </span>
                    </button>
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-500">
                      Máximo {MAX_SPLIT_METHODS} métodos simultáneos
                    </span>
                  )}
                  <span className="text-[11px] font-mono-num text-slate-600">
                    Abonado: <strong>{formatUsd(splitTotals.totalPaid)}</strong> /{' '}
                    {formatUsd(billToChargeUsd)}
                  </span>
                </div>

                <div
                  className={`rounded-xl px-3 py-2 text-xs font-mono-num space-y-1 border ${
                    billToChargeUsd <= 0
                      ? 'bg-slate-100 border-slate-200 text-slate-600'
                      : splitTotals.remainingUsd > 0.02
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-sans font-semibold">Abonado total:</span>
                    <span className="font-bold">
                      {formatUsd(splitTotals.totalPaid)} · {formatBs(splitTotals.totalPaid, rate)}
                    </span>
                  </div>
                  {billToChargeUsd > 0 && (
                    <div className="flex items-center justify-between gap-2 font-bold">
                      <span className="font-sans">
                        {splitTotals.remainingUsd > 0.02
                          ? 'Saldo restante:'
                          : splitTotals.remainingUsd < -0.01
                          ? 'Cambio / Vuelto:'
                          : 'Estado:'}
                      </span>
                      <span>
                        {splitTotals.remainingUsd > 0.02
                          ? `${formatUsd(splitTotals.remainingUsd)} · ${formatBs(
                              splitTotals.remainingUsd,
                              rate
                            )}`
                          : splitTotals.remainingUsd < -0.01
                          ? `${formatUsd(Math.abs(splitTotals.remainingUsd))} · ${formatBs(
                              Math.abs(splitTotals.remainingUsd),
                              rate
                            )}`
                          : 'Pago completo exacto ✓'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Split change / Vuelto UI when split payments exceed invoice total */}
                {txType === 'income' && splitTotals.remainingUsd < -0.01 && (
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-emerald-900">
                        Vuelto a entregar: {formatUsd(Math.abs(splitTotals.remainingUsd))}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleSplitChangeMode(Math.abs(splitTotals.remainingUsd))
                        }
                        className="px-2 py-1 rounded-lg bg-white border border-emerald-300 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100"
                      >
                        {splitChangeMode ? 'Ocultar desglose' : 'Dividir vuelto ($ y Bs)'}
                      </button>
                    </div>
                    {splitChangeMode && (
                      <div className="space-y-1.5">
                        {changeRows.map((row) => (
                          <div key={row.id} className="grid grid-cols-12 gap-1.5 items-center">
                            <select
                              value={row.method}
                              onChange={(e) => {
                                const m = e.target.value as PaymentMethodName;
                                const curr =
                                  PAYMENT_METHODS.find((x) => x.id === m)?.defaultCurrency || 'USD';
                                setChangeRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id ? { ...r, method: m, currency: curr } : r
                                  )
                                );
                              }}
                              className="col-span-5 min-h-[34px] px-1.5 py-1 rounded-lg border border-slate-300 bg-white text-[11px] text-slate-800"
                            >
                              {PAYMENT_METHODS.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.shortLabel}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={row.amountStr}
                              onChange={(e) =>
                                setChangeRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id ? { ...r, amountStr: e.target.value } : r
                                  )
                                )
                              }
                              placeholder={row.currency === 'VES' ? 'Bs' : '$'}
                              className="col-span-4 min-h-[34px] px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-mono-num text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleFillRemainingChangeRow(
                                  row.id,
                                  Math.abs(splitTotals.remainingUsd)
                                )
                              }
                              className="col-span-3 min-h-[34px] px-1.5 rounded-lg bg-blue-50 border border-blue-200 text-[10px] font-bold text-blue-700"
                            >
                              Completar
                            </button>
                          </div>
                        ))}
                        <div className="flex items-center justify-between text-[10px] font-mono-num pt-1 text-emerald-900">
                          <span>Asignado: <strong>{formatUsd(changeTotals.totalGivenUsd)}</strong></span>
                          <span>
                            {Math.abs(Math.abs(splitTotals.remainingUsd) - changeTotals.totalGivenUsd) <= 0.02
                              ? 'Vuelto cuadrado ✓'
                              : `Por asignar: ${formatUsd(Math.max(0, Math.abs(splitTotals.remainingUsd) - changeTotals.totalGivenUsd))}`}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Mobile Payment / Transfer Receipt Photo Attachment */}
            {txType === 'income' && (
              <div className="pt-1 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 flex-wrap">
                {receiptPhotoData ? (
                  <div className="flex items-center gap-2.5 w-full">
                    <img
                      src={receiptPhotoData}
                      alt="Comprobante de pago adjunto"
                      className="w-11 h-11 rounded-lg object-cover border border-[var(--border-subtle)] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold text-emerald-500">
                        Foto de comprobante lista
                      </p>
                      <p className="text-[10px] text-[var(--text-secondary)] truncate">
                        Se guardará junto a esta factura
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReceiptPhotoData('')}
                      aria-label="Quitar foto del comprobante"
                      className="min-h-[34px] min-w-[34px] rounded-lg border theme-btn-outline inline-flex items-center justify-center text-red-500"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-dashed border-[var(--border-subtle)] hover:border-[var(--accent-primary)] cursor-pointer inline-flex items-center justify-center gap-2 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors">
                    <Camera className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                    <span>Adjuntar foto del comprobante (Pago Móvil / Transferencia)</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        void handleReceiptPhotoSelect(f, 'sale');
                      }}
                    />
                  </label>
                )}
              </div>
            )}

            {/* Mobile Payment / Transfer Receipt Photo Attachment */}
            {txType === 'income' && (
              <div className="pt-1 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 flex-wrap">
                {receiptPhotoData ? (
                  <div className="flex items-center gap-2.5 w-full">
                    <img
                      src={receiptPhotoData}
                      alt="Comprobante de pago adjunto"
                      className="w-11 h-11 rounded-lg object-cover border border-[var(--border-subtle)] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold text-emerald-500">
                        Foto de comprobante lista
                      </p>
                      <p className="text-[10px] text-[var(--text-secondary)] truncate">
                        Se guardará junto a esta factura
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReceiptPhotoData('')}
                      aria-label="Quitar foto del comprobante"
                      className="min-h-[34px] min-w-[34px] rounded-lg border theme-btn-outline inline-flex items-center justify-center text-red-500"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-dashed border-[var(--border-subtle)] hover:border-[var(--accent-primary)] cursor-pointer inline-flex items-center justify-center gap-2 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors">
                    <Camera className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                    <span>Adjuntar foto del comprobante (Pago Móvil / Transferencia)</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        void handleReceiptPhotoSelect(f, 'sale');
                      }}
                    />
                  </label>
                )}
              </div>
            )}

            {/* Duplicate Reference Guard Warning */}
            {duplicateRefWarnings.length > 0 && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-2.5 space-y-1 text-xs text-amber-900">
                {duplicateRefWarnings.map((w, i) => (
                  <p key={i} className="flex items-start gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Referencia repetida ({w.ref}):</strong> ya fue registrada el{' '}
                      {w.match.dateStr} ({formatUsd(w.match.amountUsd)}
                      {w.match.clientName ? ` · ${w.match.clientName}` : ''}). Verifica antes de cobrar.
                    </span>
                  </p>
                ))}
              </div>
            )}
          </div>

          {txType === 'income' && !splitMode && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3 space-y-2">
              <button
                type="button"
                onClick={() => setShowChangeCalc((prev) => !prev)}
                className="w-full flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Calculator className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  Calculadora rápida de vuelto
                </span>
                <span className="text-[11px] text-[var(--accent-text)]">
                  {showChangeCalc ? 'Ocultar' : 'Abrir'}
                </span>
              </button>

              {showChangeCalc && (
                <div className="space-y-2 pt-1">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={paidStr}
                      onChange={(e) => setPaidStr(e.target.value)}
                      placeholder={
                        paidCurrency === 'USD'
                          ? 'Cliente paga con ($)…'
                          : 'Cliente paga con (Bs)…'
                      }
                      className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <div className="inline-flex rounded-lg border theme-pill-group overflow-hidden shrink-0">
                      <button
                        type="button"
                        onClick={() => setPaidCurrency('USD')}
                        className={`px-3 min-h-[40px] text-xs font-semibold transition-colors ${
                          paidCurrency === 'USD' ? 'theme-pill-active' : 'theme-pill'
                        }`}
                      >
                        $
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaidCurrency('VES')}
                        className={`px-3 min-h-[40px] text-xs font-semibold transition-colors ${
                          paidCurrency === 'VES' ? 'theme-pill-active' : 'theme-pill'
                        }`}
                      >
                        Bs
                      </button>
                    </div>
                  </div>

                  {billToChargeUsd > 0 && paidNum > 0 && (
                    <div
                      className={`rounded-lg px-3 py-2 text-xs font-mono-num space-y-2 ${
                        changeUsd >= 0
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                          : 'bg-amber-50 border border-amber-200 text-amber-800'
                      }`}
                    >
                      {changeUsd >= 0 ? (
                        <div className="flex items-center justify-between gap-2 font-semibold">
                          <span>
                            Vuelto: {formatUsd(changeUsd)} · {formatBs(changeUsd, rate)}
                          </span>
                          {changeUsd > 0.01 && (
                            <button
                              type="button"
                              onClick={() => handleToggleSplitChangeMode(changeUsd)}
                              className="px-2 py-1 rounded-md bg-white border border-emerald-300 text-[10px] font-sans font-bold text-emerald-800 hover:bg-emerald-100 shrink-0"
                            >
                              {splitChangeMode ? 'Ocultar' : 'Dividir $ y Bs'}
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="font-semibold">
                          Falta por cubrir: {formatUsd(Math.abs(changeUsd))} ·{' '}
                          {formatBs(Math.abs(changeUsd), rate)}
                        </span>
                      )}

                      {changeUsd > 0.01 && splitChangeMode && (
                        <div className="space-y-1.5 pt-1 border-t border-emerald-200 font-sans">
                          {changeRows.map((row) => (
                            <div key={row.id} className="grid grid-cols-12 gap-1.5 items-center">
                              <select
                                value={row.method}
                                onChange={(e) => {
                                  const m = e.target.value as PaymentMethodName;
                                  const curr =
                                    PAYMENT_METHODS.find((x) => x.id === m)?.defaultCurrency || 'USD';
                                  setChangeRows((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id ? { ...r, method: m, currency: curr } : r
                                    )
                                  );
                                }}
                                className="col-span-5 min-h-[34px] px-1.5 py-1 rounded-lg border border-slate-300 bg-white text-[11px] text-slate-800"
                              >
                                {PAYMENT_METHODS.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.shortLabel}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={row.amountStr}
                                onChange={(e) =>
                                  setChangeRows((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id ? { ...r, amountStr: e.target.value } : r
                                    )
                                  )
                                }
                                placeholder={row.currency === 'VES' ? 'Bs' : '$'}
                                className="col-span-4 min-h-[34px] px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-mono-num text-slate-900"
                              />
                              <button
                                type="button"
                                onClick={() => handleFillRemainingChangeRow(row.id, changeUsd)}
                                className="col-span-3 min-h-[34px] px-1.5 rounded-lg bg-blue-50 border border-blue-200 text-[10px] font-bold text-blue-700"
                              >
                                Completar
                              </button>
                            </div>
                          ))}
                          <div className="flex items-center justify-between text-[10px] font-mono-num pt-1 text-emerald-900">
                            <span>Asignado: <strong>{formatUsd(changeTotals.totalGivenUsd)}</strong></span>
                            <span>
                              {Math.abs(changeUsd - changeTotals.totalGivenUsd) <= 0.02
                                ? 'Vuelto cuadrado ✓'
                                : `Por asignar: ${formatUsd(Math.max(0, changeUsd - changeTotals.totalGivenUsd))}`}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {opMode === 'street' && txType === 'income' && !splitMode && (
            <div className="rounded-xl border-2 border-blue-700/20 bg-blue-50/70 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Zap className="w-3.5 h-3.5 text-blue-700" />
                  <span>Cobro Rápido en Ruta (1 Toque)</span>
                </span>
                <span className="text-[11px] font-mono-num font-bold text-blue-800">
                  {formatUsd(billToChargeUsd)} · {formatBs(billToChargeUsd, rate)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { method: 'Divisas ($)' as PaymentMethodName, label: 'Efectivo $', cls: 'bg-emerald-600 hover:bg-emerald-700 text-white' },
                    { method: 'Pago Móvil' as PaymentMethodName, label: 'Pago Móvil', cls: 'bg-blue-700 hover:bg-blue-800 text-white' },
                    { method: 'Efectivo (Bs)' as PaymentMethodName, label: 'Efectivo Bs', cls: 'bg-slate-900 hover:bg-slate-800 text-white' },
                  ] as const
                ).map((qBtn) => (
                  <button
                    key={qBtn.method}
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setSingleMethod(qBtn.method);
                      void handleSubmitInvoice(qBtn.method);
                    }}
                    className={`min-h-[52px] px-2 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors disabled:opacity-60 tap-feedback ${qBtn.cls}`}
                  >
                    {qBtn.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <button
              type="button"
              onClick={handleOpenDraftPreview}
              className="sm:col-span-5 min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors tap-feedback"
            >
              <Eye className="w-4 h-4 text-[var(--accent-text)]" />
              <span>Vista previa</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmitInvoice()}
              className="sm:col-span-7 min-h-[48px] rounded-xl theme-btn-primary text-sm font-semibold disabled:opacity-60 transition-colors tap-feedback"
            >
              {submitting ? 'Guardando…' : 'Registrar Factura'}
            </button>
          </div>
        </div>

        <div className="order-3 lg:order-3 lg:col-span-7 space-y-6">
          {/* Movimientos */}
          <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">Movimientos de Caja</h2>
                <select
                  aria-label="Filtrar período de movimientos"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value as PeriodFilter)}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="day">Hoy</option>
                  <option value="week">Semana</option>
                  <option value="month">Mes</option>
                  <option value="all">Todo</option>
                </select>
              </div>
              <div className="relative w-full sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar factura, cliente o pago…"
                  className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                />
              </div>
            </div>

            {filteredTx.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Sin movimientos registrados en este período.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredTx.map((tx) => {
                  const bVal = Number.isFinite(tx.amountBs)
                    ? tx.amountBs
                    : +(tx.amountUsd * rate).toFixed(2);
                  const isUnknown = tx.description.includes('❓');
                  const parsedMeta = parseInvoiceMetadata(tx.invoiceData);
                  const isRetiro = parsedMeta?.expenseKind === 'retiro';
                  const txShift =
                    tx.staffShift || staffShiftByName.get(tx.staffName.trim().toLowerCase());
                  return (
                    <div
                      key={tx.id}
                      className="py-3 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-slate-500 flex items-center gap-1.5 flex-wrap">
                          {tx.invoiceNo && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                              #{tx.invoiceNo}
                            </span>
                          )}
                          {isRetiro && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold uppercase">
                              Retiro
                            </span>
                          )}
                          <span className="font-semibold text-slate-700">{tx.dateStr}</span>
                          <span aria-hidden="true">·</span>
                          <span>{tx.timeStr}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-blue-700">{tx.staffName}</span>
                          {txShift && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">
                              {getShiftShortLabel(txShift)}
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-sm leading-snug break-words ${
                            isUnknown
                              ? 'font-semibold text-amber-700'
                              : isRetiro
                              ? 'font-medium text-amber-900'
                              : 'text-slate-900'
                          }`}
                        >
                          {tx.description}
                        </p>
                        {tx.paymentSummary && (
                          <p className="text-[11px] font-medium text-indigo-700 bg-indigo-50/70 border border-indigo-100 rounded-md px-2 py-0.5 inline-block">
                            {tx.paymentSummary}
                          </p>
                        )}
                        {tx.receiptPhotoData && (
                          <button
                            type="button"
                            onClick={() => handleOpenTxInvoice(tx)}
                            className="ml-1 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-1.5 py-0.5 hover:bg-emerald-100 transition-colors"
                          >
                            <Camera className="w-3 h-3" />
                            <span>Comprobante</span>
                          </button>
                        )}
                        {tx.receiptPhotoData && (
                          <button
                            type="button"
                            onClick={() => handleOpenTxInvoice(tx)}
                            className="ml-1 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-1.5 py-0.5 hover:bg-emerald-100 transition-colors"
                          >
                            <Camera className="w-3 h-3" />
                            <span>Comprobante</span>
                          </button>
                        )}
                        <div className="text-slate-500 font-mono-num flex items-center gap-2 flex-wrap">
                          <span>Tasa: {formatNum(tx.rate || rate, 2)} Bs</span>
                          {tx.profitUsd > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`text-emerald-700 font-semibold ${
                                  privacyMode ? 'privacy-blur select-none' : ''
                                }`}
                              >
                                Ganancia: +{formatUsd(tx.profitUsd)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right font-mono-num mr-0.5">
                          <p
                            className={`text-sm font-bold ${
                              tx.type === 'income' ? 'text-emerald-600' : 'text-red-600'
                            }`}
                          >
                            {tx.type === 'income' ? '+' : '-'}
                            {formatUsd(tx.amountUsd)}
                          </p>
                          <p className="text-[11px] text-slate-500">{formatNum(bVal, 2)} Bs</p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleOpenTxInvoice(tx)}
                          title="Ver factura / Ticket POS / PDF"
                          aria-label="Ver factura"
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-blue-600 bg-blue-50/60 hover:bg-blue-100 transition-colors"
                        >
                          <ReceiptText className="w-4 h-4" />
                        </button>

                        {currentStaff.role === 'admin' && (
                          <button
                            type="button"
                            onClick={() => onRequestDeleteTx(tx)}
                            title="Eliminar registro (requiere clave maestra)"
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

          {/* Tareas / Reposición */}
          <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Pendientes de Reposición y Tareas
            </h2>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!taskInput.trim()) return;
                await onAddTask(taskInput);
                setTaskInput('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={taskInput}
                onChange={(e) => setTaskInput(e.target.value)}
                placeholder="Ej. Comprar queso blanco, pedir bultos…"
                className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                aria-label="Agregar pendiente"
                className="min-h-[44px] min-w-[48px] inline-flex items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700 transition-colors"
              >
                <Plus className="w-5 h-5" />
              </button>
            </form>

            {tasks.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">No hay tareas pendientes.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {tasks.map((tk) => (
                  <li key={tk.id} className="py-2.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleTask(tk)}
                      className="flex items-center gap-2.5 text-left flex-1 min-w-0 min-h-[38px]"
                    >
                      {tk.done ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Check className="w-4 h-4 text-slate-300 shrink-0" />
                      )}
                      <span
                        className={`text-sm break-words ${
                          tk.done ? 'line-through text-slate-400' : 'text-slate-800'
                        }`}
                      >
                        {tk.text}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTask(tk.id)}
                      aria-label="Eliminar tarea"
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Invoice Preview Modal */}
      {previewInvoice && (
        <InvoicePreviewModal
          invoice={previewInvoice}
          onClose={() => setPreviewInvoice(null)}
          onToast={onToast}
          onConfirmDraft={
            previewInvoice.isPreviewDraft ? () => handleSubmitInvoice() : undefined
          }
          onRateTransaction={onRateTransaction}
        />
      )}

      {/* Daily / Period Cash Closing Modal */}
      {showClosingModal && (
        <CashClosingModal
          businessName={businessName}
          fiscal={fiscalProfile}
          rate={rate}
          staffName={currentStaff.name}
          staffRole={currentStaff.role}
          staff={staffList}
          periodLabel={periodLabel}
          transactions={filteredTx}
          allTransactions={transactions}
          inventory={sortedInventory}
          activeDrawerSession={activeDrawerSession}
          privacyMode={privacyMode}
          onSaveArqueo={
            onSaveArqueo
              ? async (params) => {
                  await onSaveArqueo(params);
                  setJustClosedShift(true);
                  window.setTimeout(() => setJustClosedShift(false), 18000);
                }
              : undefined
          }
          onClose={() => setShowClosingModal(false)}
          onToast={onToast}
        />
      )}

      {/* Barcode Scanner Modal (Batch Session Mode in Caja) */}
      {showBarcodeScanner && (
        <BarcodeScannerModal
          title="Escáner Múltiple de Caja"
          subtitle="Escanea varios productos seguidos; el mismo código suma cantidad automáticamente."
          batchMode
          inventory={sortedInventory}
          rate={rate}
          onConfirmBatch={handleConfirmBatchScan}
          onClose={() => setShowBarcodeScanner(false)}
        />
      )}

      {/* Salida / Retiro de Efectivo y Divisas Modal */}
      <Modal
        open={showWithdrawalModal}
        onClose={() => setShowWithdrawalModal(false)}
        title="Registrar Salida / Retiro de Caja"
      >
        <form onSubmit={handleSubmitWithdrawal} className="space-y-3.5">
          <p className="text-xs text-slate-600 leading-relaxed">
            Usa esta opción cuando el dueño, jefe o encargado retire efectivo o divisas durante el turno (ej. para compras personales o pagos externos). Se descuenta de la gaveta sin alterar tu ganancia de ventas.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Tipo de salida
              </label>
              <select
                value={wdCategory}
                onChange={(e) => setWdCategory(e.target.value as WithdrawalCategory)}
                className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="owner">Retiro del Dueño / Jefe</option>
                <option value="personal">Compra Personal / Mandado</option>
                <option value="service">Pago de Servicio / Externo</option>
                <option value="other">Otro Retiro de Gaveta</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Quién recibió / retiró
              </label>
              <input
                type="text"
                value={wdRecipient}
                onChange={(e) => setWdRecipient(e.target.value)}
                maxLength={60}
                placeholder="Ej. Jefe Luis"
                className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 space-y-2">
            <p className="text-[11px] font-bold text-amber-900">
              Montos retirados (puedes ingresar $, Bs o ambos a la vez):
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  En Divisas ($ USD)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={wdUsdStr}
                  onChange={(e) => setWdUsdStr(e.target.value)}
                  placeholder="Ej. 50"
                  className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-amber-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  En Efectivo (Bs)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={wdBsStr}
                  onChange={(e) => setWdBsStr(e.target.value)}
                  placeholder="Ej. 4670"
                  className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-amber-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Motivo / Nota del retiro
            </label>
            <input
              type="text"
              value={wdReason}
              onChange={(e) => setWdReason(e.target.value)}
              maxLength={140}
              placeholder="Ej. Compra personal / Pago de servicio"
              className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] font-mono-num text-slate-700">
            Total equivalente:{' '}
            <strong className="text-slate-900">
              {formatUsd(
                +(
                  Math.max(0, parseNum(wdUsdStr)) +
                  (rate > 0 ? Math.max(0, parseNum(wdBsStr)) / rate : 0)
                ).toFixed(2)
              )}
            </strong>{' '}
            (tasa {formatNum(rate, 2)} Bs/$)
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowWithdrawalModal(false)}
              className="min-h-[42px] rounded-xl border theme-btn-outline text-xs font-semibold transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={wdSubmitting}
              className="min-h-[42px] rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-60 transition-colors"
            >
              {wdSubmitting ? 'Registrando…' : 'Registrar Salida'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Cobrar / Abonar Fiado Modal inside Caja */}
      <Modal
        open={showAbonoModal}
        onClose={() => setShowAbonoModal(false)}
        title="Cobrar / Abonar Fiado desde Caja"
      >
        {fiados.length === 0 || !selectedAbonoFiado ? (
          <div className="py-4 text-center text-xs text-slate-600 space-y-2">
            <p>No hay cuentas fiadas pendientes por cobrar.</p>
            <button
              type="button"
              onClick={() => setShowAbonoModal(false)}
              className="min-h-[38px] px-4 rounded-xl border theme-btn-outline font-semibold"
            >
              Cerrar
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmitAbonoInCaja} className="space-y-3.5">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                Seleccionar cuenta pendiente
              </label>
              <select
                value={selectedAbonoFiado.id}
                onChange={(e) => {
                  const id = e.target.value;
                  setAbonoFiadoId(id);
                  const found = fiados.find((f) => f.id === id);
                  if (found) setAbonoAmountStr(String(+found.amountUsd.toFixed(2)));
                }}
                className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900"
              >
                {fiados.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.clientName} — Debe {formatUsd(f.amountUsd)} ({formatBs(f.amountUsd, rate)})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 truncate">
                Detalle: {selectedAbonoFiado.description}
              </p>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <label className="font-semibold text-slate-600">Monto a cobrar ($ USD)</label>
                <button
                  type="button"
                  onClick={() => setAbonoAmountStr(String(+selectedAbonoFiado.amountUsd.toFixed(2)))}
                  className="font-bold text-blue-700 hover:underline"
                >
                  Cobrar todo ({formatUsd(selectedAbonoFiado.amountUsd)})
                </button>
              </div>
              <input
                type="text"
                inputMode="decimal"
                value={abonoAmountStr}
                onChange={(e) => setAbonoAmountStr(e.target.value)}
                className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900"
              />
              {abonoTargetUsd > 0 && (
                <p className="text-[11px] font-mono-num text-slate-500">
                  Equivale a {formatBs(abonoTargetUsd, rate)} · Saldo restante tras abono:{' '}
                  <strong>{formatUsd(Math.max(0, selectedAbonoFiado.amountUsd - abonoTargetUsd))}</strong>
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">Forma de Pago</span>
                <button
                  type="button"
                  onClick={() => {
                    if (!abonoSplitMode) {
                      setAbonoSplitRows([
                        { id: Date.now(), method: abonoMethod, currency: PAYMENT_METHODS.find((m) => m.id === abonoMethod)?.defaultCurrency || 'USD', amountStr: '', reference: abonoRef },
                        { id: Date.now() + 1, method: abonoMethod === 'Divisas ($)' ? 'Pago Móvil' : 'Divisas ($)', currency: abonoMethod === 'Divisas ($)' ? 'VES' : 'USD', amountStr: '', reference: '' },
                      ]);
                      setAbonoSplitMode(true);
                    } else {
                      setAbonoSplitMode(false);
                    }
                  }}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    abonoSplitMode ? 'theme-pill-active border-[var(--accent-primary)]' : 'theme-btn-outline'
                  }`}
                >
                  <Split className="w-3.5 h-3.5" />
                  <span>{abonoSplitMode ? 'Mixto activo' : '+ Pago mixto'}</span>
                </button>
              </div>

              {!abonoSplitMode ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {PAYMENT_METHODS.map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setAbonoMethod(pm.id)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                          abonoMethod === pm.id
                            ? 'theme-pill-active border-[var(--accent-primary)]'
                            : 'theme-btn-outline'
                        }`}
                      >
                        {pm.shortLabel}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={abonoRef}
                    onChange={(e) => setAbonoRef(e.target.value)}
                    maxLength={24}
                    placeholder="N° Referencia (opcional)"
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  {abonoSplitRows.map((row) => (
                    <div key={row.id} className="rounded-lg bg-white border border-slate-200 p-2 space-y-1.5">
                      <div className="flex gap-1.5">
                        <select
                          value={row.method}
                          onChange={(e) => {
                            const m = e.target.value as PaymentMethodName;
                            const c = PAYMENT_METHODS.find((x) => x.id === m)?.defaultCurrency || 'USD';
                            setAbonoSplitRows((prev) =>
                              prev.map((r) => (r.id === row.id ? { ...r, method: m, currency: c } : r))
                            );
                          }}
                          className="flex-1 min-h-[36px] px-2 rounded-lg border border-slate-300 text-xs"
                        >
                          {PAYMENT_METHODS.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={row.amountStr}
                          onChange={(e) =>
                            setAbonoSplitRows((prev) =>
                              prev.map((r) => (r.id === row.id ? { ...r, amountStr: e.target.value } : r))
                            )
                          }
                          placeholder={row.currency === 'VES' ? 'Bs' : '$'}
                          className="w-24 min-h-[36px] px-2 rounded-lg border border-slate-300 text-xs font-mono-num"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setAbonoSplitRows((prev) =>
                              prev.map((r) => (r.id === row.id ? { ...r, currency: r.currency === 'USD' ? 'VES' : 'USD' } : r))
                            )
                          }
                          className="min-h-[36px] px-2 rounded-lg theme-btn-primary text-[11px] font-bold"
                        >
                          {row.currency === 'VES' ? 'Bs' : '$'}
                        </button>
                      </div>
                      <input
                        type="text"
                        value={row.reference}
                        onChange={(e) =>
                          setAbonoSplitRows((prev) =>
                            prev.map((r) => (r.id === row.id ? { ...r, reference: e.target.value } : r))
                          )
                        }
                        maxLength={24}
                        placeholder="N° Referencia (opcional)"
                        className="w-full min-h-[34px] px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs"
                      />
                    </div>
                  ))}
                  {abonoSplitRows.length < MAX_SPLIT_METHODS && (
                    <button
                      type="button"
                      onClick={() =>
                        setAbonoSplitRows((prev) => [
                          ...prev,
                          { id: Date.now(), method: 'Transferencia', currency: 'VES', amountStr: '', reference: '' },
                        ])
                      }
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      + Agregar otro método
                    </button>
                  )}
                  <p className="text-[11px] font-mono-num text-slate-600">
                    Sumado: <strong>{formatUsd(abonoSplitTotals.totalPaid)}</strong> / {formatUsd(abonoTargetUsd)}
                  </p>
                </div>
              )}

              {abonoDuplicateWarning && (
                <p className="rounded-lg bg-amber-100 border border-amber-300 px-2.5 py-1.5 text-[11px] text-amber-900">
                  Referencia repetida: usada el {abonoDuplicateWarning.dateStr} ({formatUsd(abonoDuplicateWarning.amountUsd)}).
                </p>
              )}

              <div className="pt-1 border-t border-[var(--border-subtle)]">
                {abonoReceiptPhotoData ? (
                  <div className="flex items-center gap-2">
                    <img
                      src={abonoReceiptPhotoData}
                      alt="Comprobante de abono"
                      className="w-10 h-10 rounded-lg object-cover border border-[var(--border-subtle)] shrink-0"
                    />
                    <span className="text-[11px] font-semibold text-emerald-600 flex-1 truncate">
                      Comprobante adjunto
                    </span>
                    <button
                      type="button"
                      onClick={() => setAbonoReceiptPhotoData('')}
                      aria-label="Quitar comprobante de abono"
                      className="min-h-[32px] min-w-[32px] rounded-lg border theme-btn-outline inline-flex items-center justify-center text-red-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <label className="w-full min-h-[36px] px-2.5 py-1 rounded-lg border border-dashed border-[var(--border-subtle)] cursor-pointer inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                    <Camera className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                    <span>Adjuntar foto del comprobante</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        void handleReceiptPhotoSelect(f, 'abono');
                      }}
                    />
                  </label>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAbonoModal(false)}
                className="min-h-[42px] rounded-xl border theme-btn-outline text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={abonoSubmitting}
                className="min-h-[42px] rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-60"
              >
                {abonoSubmitting ? 'Cobrando…' : `Registrar Cobro (${formatUsd(abonoTargetUsd)})`}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {showCounterfeitModal && onAddCounterfeitBill && onDeleteCounterfeitBill && (
        <CounterfeitBillsModal
          bills={counterfeitBills}
          isAdmin={currentStaff.role === 'admin'}
          staffName={currentStaff.name}
          onAddBill={onAddCounterfeitBill}
          onDeleteBill={onDeleteCounterfeitBill}
          onClose={() => setShowCounterfeitModal(false)}
        />
      )}

      {showPanicModal && onTriggerPanicAlert && (
        <DiscreetPanicModal
          businessName={businessName}
          staffName={currentStaff.name}
          emergencyPhone={fiscalProfile.emergencyPhone || fiscalProfile.phone}
          onConfirmPanicAlert={onTriggerPanicAlert}
          onClose={() => setShowPanicModal(false)}
        />
      )}
    </div>
  );
};
