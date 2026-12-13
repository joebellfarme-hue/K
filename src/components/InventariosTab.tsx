/**
 * ============================================================================
 * [BLOCK 4: Unit/Case Inventory & Loadout Manager (Inventarios)]
 * Manages product catalog, multi-unit packaging (Unid./Kg/Litro & Caja/Bulto/Saco),
 * cost/margin calculations, and quick launch for daily route loadouts.
 * ============================================================================
 */
import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  BarChart3,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  ClipboardList,
  CopyPlus,
  ImagePlus,
  Layers,
  Lock,
  MessageCircle,
  Minus,
  Package,
  PackageMinus,
  PackagePlus,
  Plus,
  Printer,
  ScanLine,
  Search,
  Star,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  CategoryType,
  InventoryItem,
  QualityTier,
  ReturnableLoan,
  ReturnablePartyType,
  RouteLoadout,
  ShrinkageLog,
  ShrinkageReason,
  StaffMember,
  Transaction,
  UnitType,
} from '../types';
import {
  computeReturnablesSummary,
  findDeadStockItems,
  getDaysUntilIsoDate,
  getEarliestFifoLot,
  QUALITY_TIER_META,
} from '../utils/block4Logic';
import {
  compareEs,
  DEFAULT_CATEGORIES,
  formatBs,
  formatNum,
  formatPackBreakdown,
  formatQtyWithUnit,
  formatUsd,
  parseMathQty,
  parseNum,
  sortCategoriesAlpha,
  sortInventoryByCategoryAndName,
  unitDecimalPlaces,
} from '../utils/format';
import { buildRestockOrderWhatsappText, buildWhatsappUrl } from '../utils/invoiceUtils';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { MascotAssistantBanner } from './blocks/Block1BrandingEngine';
import { ProductThumbnail } from './ProductIconBadge';
import { Block4ProductImageFinder } from './blocks/Block4ProductImageFinder';
import { Block4ReturnablesModal } from './blocks/Block4ReturnablesModal';
import { Block4ShelfTagsModal } from './blocks/Block4ShelfTagsModal';

interface InventariosTabProps {
  currentStaff: StaffMember;
  isBusinessOwner?: boolean;
  businessName?: string;
  mascotName?: string;
  mascotData?: string;
  mascotAlertData?: string;
  mascotActionData?: string;
  mascotCelebrationData?: string;
  rate: number;
  inventory: InventoryItem[];
  transactions?: Transaction[];
  returnables?: ReturnableLoan[];
  shrinkageLogs?: ShrinkageLog[];
  customCategories: string[];
  activeRouteLoadout?: RouteLoadout | null;
  privacyMode?: boolean;
  onOpenRouteLoadout?: () => void;
  onSaveCustomCategories: (next: string[]) => Promise<void>;
  onSaveInventory: (params: {
    selectedId: string;
    category: CategoryType;
    newName: string;
    barcode?: string;
    quantityToAdd: number;
    unit: UnitType;
    salePrice: number;
    unitCost: number;
    wholesalePrice?: number;
    packName?: string;
    unitsPerPack?: number;
    packPrice?: number;
    imageData?: string;
    imageUrl?: string;
    expirationDate?: string;
    qualityTier?: QualityTier;
    pinnedBestSeller?: boolean;
    totalInvestment: number;
    recordAsExpense: boolean;
  }) => Promise<void>;
  onUpdateItemDetails: (
    item: InventoryItem,
    patch: {
      imageData?: string;
      imageUrl?: string;
      wholesalePrice?: number;
      expirationDate?: string;
      qualityTier?: QualityTier;
      pinnedBestSeller?: boolean;
    }
  ) => Promise<void>;
  onRecordShrinkage: (params: {
    item?: InventoryItem;
    productName: string;
    quantity: number;
    unit: UnitType;
    costUsd: number;
    reason: ShrinkageReason;
    notes?: string;
  }) => Promise<void>;
  onDeleteShrinkage?: (log: ShrinkageLog) => Promise<void>;
  onCreateReturnable?: (params: {
    partyType: ReturnablePartyType;
    partyName: string;
    phone?: string;
    itemType: string;
    qtyLoaned: number;
    depositUsd?: number;
    notes?: string;
  }) => Promise<void>;
  onRecordReturnableReturn?: (loan: ReturnableLoan, addReturnedQty: number) => Promise<void>;
  onDeleteReturnable?: (id: string) => Promise<void>;
  onAdjustQuantity: (item: InventoryItem, delta: number) => Promise<void>;
  onRequestDeleteProduct: (item: InventoryItem) => void;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

export const InventariosTab: React.FC<InventariosTabProps> = ({
  currentStaff,
  isBusinessOwner = true,
  businessName = 'Mi Negocio',
  mascotName,
  mascotData,
  mascotAlertData,
  mascotActionData,
  mascotCelebrationData,
  rate,
  inventory,
  transactions = [],
  returnables = [],
  shrinkageLogs = [],
  customCategories,
  activeRouteLoadout,
  privacyMode = false,
  onOpenRouteLoadout,
  onSaveCustomCategories,
  onSaveInventory,
  onUpdateItemDetails,
  onRecordShrinkage,
  onDeleteShrinkage,
  onCreateReturnable,
  onRecordReturnableReturn,
  onDeleteReturnable,
  onAdjustQuantity,
  onRequestDeleteProduct,
  onToast,
}) => {
  const isAdmin = currentStaff.role === 'admin';
  const [catFilter, setCatFilter] = useState<'Todos' | CategoryType>('Todos');
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [expiringOnly, setExpiringOnly] = useState(false);
  const [deadStockOnly, setDeadStockOnly] = useState(false);
  const [showValuationSummary, setShowValuationSummary] = useState(false);
  const addFormRef = useRef<HTMLFormElement | null>(null);

  // Custom category manager state
  const [showCatManager, setShowCatManager] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');
  const [savingCats, setSavingCats] = useState(false);

  // Form state
  const [category, setCategory] = useState<CategoryType>('Víveres');
  const [selectedId, setSelectedId] = useState<string>('new');
  const [newName, setNewName] = useState('');
  const [barcodeStr, setBarcodeStr] = useState('');
  const [scannerTarget, setScannerTarget] = useState<'form' | 'search' | null>(null);
  const [mode, setMode] = useState<'bulk' | 'single'>('bulk');
  const [bultosStr, setBultosStr] = useState('');
  const [xbultoStr, setXbultoStr] = useState('');
  const [qtyStr, setQtyStr] = useState('');
  const [unit, setUnit] = useState<UnitType>('Unid.');
  const [costCurrency, setCostCurrency] = useState<'USD' | 'BS'>('USD');
  const [bulkPackCostStr, setBulkPackCostStr] = useState('');
  const [costStr, setCostStr] = useState('');
  const [lastEditedCostField, setLastEditedCostField] = useState<'pack' | 'total'>('pack');
  const [saleStr, setSaleStr] = useState('');
  const [wholesaleStr, setWholesaleStr] = useState('');
  const [expirationDateStr, setExpirationDateStr] = useState('');
  const [qualityTier, setQualityTier] = useState<QualityTier | ''>('');
  const [pinnedBestSeller, setPinnedBestSeller] = useState(false);
  const [imageDataStr, setImageDataStr] = useState('');
  const [imageUrlStr, setImageUrlStr] = useState('');
  const [showPackConfig, setShowPackConfig] = useState(false);
  const [packNameStr, setPackNameStr] = useState('Caja');
  const [unitsPerPackStr, setUnitsPerPackStr] = useState('');
  const [packPriceStr, setPackPriceStr] = useState('');
  const [recordAsExpense, setRecordAsExpense] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Real product photo picker state (either 'form' or editing an existing inventory item directly)
  const [imageFinderTarget, setImageFinderTarget] = useState<'form' | InventoryItem | null>(null);

  // Restock order generator modal
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [orderPhone, setOrderPhone] = useState('');
  const [orderQtys, setOrderQtys] = useState<Record<string, string>>({});

  // Shrinkage / Internal consumption modal
  const [showShrinkageModal, setShowShrinkageModal] = useState(false);
  const [shrinkageItemId, setShrinkageItemId] = useState<string>('');
  const [shrinkageQtyStr, setShrinkageQtyStr] = useState('1');
  const [shrinkageReason, setShrinkageReason] = useState<ShrinkageReason>('damaged');
  const [shrinkageNotes, setShrinkageNotes] = useState('');
  const [savingShrinkage, setSavingShrinkage] = useState(false);

  // Returnables & Shelf Price Tags modals
  const [showReturnablesModal, setShowReturnablesModal] = useState(false);
  const [shelfTagsModal, setShelfTagsModal] = useState<{ open: boolean; initialIds?: string[] }>({
    open: false,
  });

  const toInputDec = (val: number, maxDec = 2): string => {
    if (!Number.isFinite(val) || val <= 0) return '';
    return String(+val.toFixed(maxDec));
  };

  const toUsdFromCostInput = (val: number, curr: 'USD' | 'BS'): number => {
    if (!Number.isFinite(val) || val <= 0) return 0;
    if (curr === 'BS') {
      return rate > 0 ? val / rate : 0;
    }
    return val;
  };

  const fromUsdToCostInput = (usdVal: number, curr: 'USD' | 'BS'): number => {
    if (!Number.isFinite(usdVal) || usdVal <= 0) return 0;
    return curr === 'BS' && rate > 0 ? usdVal * rate : usdVal;
  };

  const sortedInventory = useMemo(() => sortInventoryByCategoryAndName(inventory), [inventory]);

  // Categories available for creating/editing products (excludes zombie deleted categories)
  const formCategories = useMemo(
    () => sortCategoriesAlpha([...DEFAULT_CATEGORIES, ...customCategories]),
    [customCategories]
  );

  // Categories shown in filter bar (includes any category from existing inventory + active ones, sorted A-Z)
  const allCategories = useMemo(() => {
    const base = [...DEFAULT_CATEGORIES, ...customCategories];
    const seen = new Set(base.map((c) => c.toLowerCase()));
    for (const item of sortedInventory) {
      const cat = (item.category || '').trim();
      if (cat && !seen.has(cat.toLowerCase())) {
        seen.add(cat.toLowerCase());
        base.push(cat);
      }
    }
    return sortCategoriesAlpha(base);
  }, [customCategories, sortedInventory]);

  const categoryProducts = useMemo(
    () =>
      sortedInventory
        .filter((x) => x.category === category)
        .sort((a, b) => compareEs(a.name, b.name)),
    [sortedInventory, category]
  );

  const selectedExistingProduct = useMemo(
    () => (selectedId !== 'new' ? sortedInventory.find((x) => x.id === selectedId) || null : null),
    [selectedId, sortedInventory]
  );

  const handleCategoryChange = (newCat: CategoryType) => {
    setCategory(newCat);
    setSelectedId('new');
    setBarcodeStr('');
    const isCharc = newCat === 'Charcutería';
    setUnit(isCharc ? 'Kg' : 'Unid.');
    setMode(isCharc ? 'single' : 'bulk');
    setBultosStr('');
    setXbultoStr('');
    setQtyStr('');
    setBulkPackCostStr('');
    setCostStr('');
    setLastEditedCostField('pack');
    setSaleStr('');
    setWholesaleStr('');
    setExpirationDateStr('');
    setQualityTier('');
    setPinnedBestSeller(false);
    setImageDataStr('');
    setImageUrlStr('');
    setPackNameStr('Caja');
    setUnitsPerPackStr('');
    setPackPriceStr('');
    setShowPackConfig(false);
  };

  const handleAddCustomCategory = async () => {
    const clean = newCatInput.trim().slice(0, 40);
    if (clean.length < 2) {
      onToast('error', 'Escribe un nombre de categoría (mínimo 2 caracteres)');
      return;
    }
    const exists = formCategories.some((c) => c.toLowerCase() === clean.toLowerCase());
    if (exists) {
      onToast('warning', 'Esa categoría ya existe');
      return;
    }
    setSavingCats(true);
    try {
      await onSaveCustomCategories([...customCategories, clean]);
      setNewCatInput('');
      handleCategoryChange(clean);
    } catch {
      // handled by caller toast
    } finally {
      setSavingCats(false);
    }
  };

  const handleDeleteCustomCategory = async (catToDelete: string) => {
    setSavingCats(true);
    try {
      const next = customCategories.filter((c) => c !== catToDelete);
      await onSaveCustomCategories(next);
      if (category === catToDelete) {
        handleCategoryChange('Víveres');
      }
      if (catFilter === catToDelete) {
        setCatFilter('Todos');
      }
    } catch {
      // handled by caller toast
    } finally {
      setSavingCats(false);
    }
  };

  const handleSelectExisting = (val: string) => {
    setSelectedId(val);
    if (val === 'new') {
      setBarcodeStr('');
    setSaleStr('');
      setWholesaleStr('');
      setExpirationDateStr('');
      setQualityTier('');
      setPinnedBestSeller(false);
      setImageDataStr('');
      setImageUrlStr('');
      setBulkPackCostStr('');
      setCostStr('');
      setLastEditedCostField('pack');
      setBultosStr('');
      setXbultoStr('');
      setQtyStr('');
      setPackNameStr('Caja');
      setUnitsPerPackStr('');
      setPackPriceStr('');
      setShowPackConfig(false);
      return;
    }
    const p = sortedInventory.find((x) => x.id === val);
    if (p) {
      setBarcodeStr(p.barcode || '');
      setUnit(p.unit);
      setSaleStr(p.salePrice > 0 ? toInputDec(p.salePrice, 2) : '');
      setWholesaleStr(p.wholesalePrice && p.wholesalePrice > 0 ? toInputDec(p.wholesalePrice, 2) : '');
      setExpirationDateStr(p.expirationDate || '');
      setQualityTier(p.qualityTier || '');
      setPinnedBestSeller(Boolean(p.pinnedBestSeller));
      setImageDataStr(p.imageData || '');
      setImageUrlStr(p.imageUrl || '');
      setBulkPackCostStr('');
      setLastEditedCostField('pack');
      setPackNameStr(p.packName || 'Caja');
      setUnitsPerPackStr(p.unitsPerPack && p.unitsPerPack > 1 ? String(p.unitsPerPack) : '');
      setPackPriceStr(p.packPrice && p.packPrice > 0 ? toInputDec(p.packPrice, 2) : '');
      setShowPackConfig(Boolean(p.unitsPerPack && p.unitsPerPack > 1));
      if (mode === 'single' && p.costPrice > 0) {
        setCostStr(toInputDec(fromUsdToCostInput(p.costPrice, costCurrency), 2));
      } else {
        setCostStr('');
      }
    }
  };

  const handleCreateQualityVariant = () => {
    if (!selectedExistingProduct) return;
    const baseName = selectedExistingProduct.name.replace(/\s*\((Económico|Estándar|Premium)\)\s*$/i, '').trim();
    const nextTier: QualityTier =
      selectedExistingProduct.qualityTier === 'estandar'
        ? 'premium'
        : selectedExistingProduct.qualityTier === 'premium'
        ? 'economico'
        : 'premium';
    setSelectedId('new');
    setNewName(`${baseName} (${QUALITY_TIER_META[nextTier].label})`);
    setBarcodeStr('');
    setQualityTier(nextTier);
    setUnit(selectedExistingProduct.unit);
    setSaleStr(selectedExistingProduct.salePrice > 0 ? toInputDec(selectedExistingProduct.salePrice, 2) : '');
    setWholesaleStr('');
    setQtyStr('1');
    setImageDataStr(selectedExistingProduct.imageData || '');
    setImageUrlStr(selectedExistingProduct.imageUrl || '');
    onToast('info', `Preparada variante "${QUALITY_TIER_META[nextTier].label}". Ajusta su precio ($) y guarda.`);
  };

  const applyBarcodeForForm = (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) return;
    const matched = sortedInventory.find(
      (x) => (x.barcode || '').trim().toLowerCase() === clean.toLowerCase()
    );
    if (matched) {
      setCategory(matched.category);
      setSelectedId(matched.id);
      setBarcodeStr(matched.barcode || clean);
      setUnit(matched.unit);
      setSaleStr(matched.salePrice > 0 ? toInputDec(matched.salePrice, 2) : '');
      setWholesaleStr(
        matched.wholesalePrice && matched.wholesalePrice > 0
          ? toInputDec(matched.wholesalePrice, 2)
          : ''
      );
      setExpirationDateStr(matched.expirationDate || '');
      setQualityTier(matched.qualityTier || '');
      setPinnedBestSeller(Boolean(matched.pinnedBestSeller));
      setImageDataStr(matched.imageData || '');
      setImageUrlStr(matched.imageUrl || '');
      setBulkPackCostStr('');
      setLastEditedCostField('pack');
      setPackNameStr(matched.packName || 'Caja');
      setUnitsPerPackStr(
        matched.unitsPerPack && matched.unitsPerPack > 1 ? String(matched.unitsPerPack) : ''
      );
      setPackPriceStr(
        matched.packPrice && matched.packPrice > 0 ? toInputDec(matched.packPrice, 2) : ''
      );
      setShowPackConfig(Boolean(matched.unitsPerPack && matched.unitsPerPack > 1));
      if (mode === 'single' && matched.costPrice > 0) {
        setCostStr(toInputDec(fromUsdToCostInput(matched.costPrice, costCurrency), 2));
      } else {
        setCostStr('');
      }
      onToast(
        'success',
        `Producto detectado: ${matched.name}. Indica los bultos o cantidad a sumar.`
      );
    } else {
      setSelectedId('new');
      setBarcodeStr(clean);
      onToast(
        'info',
        `Código nuevo (${clean}) asignado. Completa nombre y precios para registrarlo.`
      );
    }
  };

  const handleScannerDetected = (code: string) => {
    const target = scannerTarget;
    setScannerTarget(null);
    if (target === 'search') {
      setSearch(code);
      const matched = sortedInventory.find(
        (x) => (x.barcode || '').trim().toLowerCase() === code.trim().toLowerCase()
      );
      if (matched) {
        onToast(
          'success',
          `${matched.name}: ${formatQtyWithUnit(matched.quantity, matched.unit)}`
        );
      } else {
        onToast('warning', `Sin productos asociados al código ${code}`);
      }
      return;
    }
    applyBarcodeForForm(code);
  };

  const handleModeChange = (nextMode: 'bulk' | 'single') => {
    setMode(nextMode);
    setBultosStr('');
    setXbultoStr('');
    setQtyStr('');
    setBulkPackCostStr('');
    setLastEditedCostField('pack');
    if (nextMode === 'single' && selectedExistingProduct && selectedExistingProduct.costPrice > 0) {
      setCostStr(
        toInputDec(fromUsdToCostInput(selectedExistingProduct.costPrice, costCurrency), 2)
      );
    } else {
      setCostStr('');
    }
  };

  const handleCostCurrencyChange = (nextCurr: 'USD' | 'BS') => {
    if (nextCurr === costCurrency) return;
    if (nextCurr === 'BS' && rate <= 0) {
      onToast('warning', 'Configura una tasa mayor a 0 para ingresar costos en Bs');
      return;
    }
    const convertStr = (raw: string) => {
      const n = parseNum(raw);
      if (n <= 0) return '';
      const usd = toUsdFromCostInput(n, costCurrency);
      return toInputDec(fromUsdToCostInput(usd, nextCurr), 2);
    };
    setBulkPackCostStr((prev) => convertStr(prev));
    setCostStr((prev) => convertStr(prev));
    setCostCurrency(nextCurr);
  };

  const handleBulkChange = (newBultos: string, newXbulto: string) => {
    setBultosStr(newBultos);
    setXbultoStr(newXbulto);
    const b = parseNum(newBultos);
    const xb = parseNum(newXbulto);
    if (b > 0 && xb > 0) {
      setQtyStr(String(+(b * xb).toFixed(3)));
    } else if (!newBultos.trim() || !newXbulto.trim()) {
      setQtyStr('');
    }

    if (b > 0) {
      if (lastEditedCostField === 'pack') {
        const pack = parseNum(bulkPackCostStr);
        setCostStr(pack > 0 ? toInputDec(pack * b, 2) : '');
      } else {
        const tot = parseNum(costStr);
        setBulkPackCostStr(tot > 0 ? toInputDec(tot / b, 2) : '');
      }
    }
  };

  const handlePackCostChange = (val: string) => {
    setBulkPackCostStr(val);
    setLastEditedCostField('pack');
    const pack = parseNum(val);
    const b = parseNum(bultosStr);
    if (pack > 0 && b > 0) {
      setCostStr(toInputDec(pack * b, 2));
    } else if (!val.trim()) {
      setCostStr('');
    }
  };

  const handleTotalOrSingleCostChange = (val: string) => {
    setCostStr(val);
    if (mode === 'bulk') {
      setLastEditedCostField('total');
      const tot = parseNum(val);
      const b = parseNum(bultosStr);
      if (tot > 0 && b > 0) {
        setBulkPackCostStr(toInputDec(tot / b, 2));
      } else if (!val.trim()) {
        setBulkPackCostStr('');
      }
    }
  };

  const q = parseMathQty(qtyStr);
  const bultos = parseNum(bultosStr);
  const rawPackInput = parseNum(bulkPackCostStr);
  const rawCostInput = parseNum(costStr);
  const salePrice = parseNum(saleStr);

  const packCostUsd = useMemo(() => {
    if (mode !== 'bulk') return 0;
    if (lastEditedCostField === 'pack') {
      return toUsdFromCostInput(rawPackInput, costCurrency);
    }
    const totUsd = toUsdFromCostInput(rawCostInput, costCurrency);
    return bultos > 0 ? totUsd / bultos : 0;
  }, [mode, lastEditedCostField, rawPackInput, rawCostInput, costCurrency, bultos, rate]);

  const totalInv = useMemo(() => {
    if (mode === 'bulk') {
      if (bultos > 0) {
        const rawTotalUsd =
          lastEditedCostField === 'pack'
            ? packCostUsd * bultos
            : toUsdFromCostInput(rawCostInput, costCurrency);
        return +rawTotalUsd.toFixed(2);
      }
      if (lastEditedCostField === 'total') {
        return +toUsdFromCostInput(rawCostInput, costCurrency).toFixed(2);
      }
      return 0;
    }
    const unitUsd = toUsdFromCostInput(rawCostInput, costCurrency);
    return +(unitUsd * q).toFixed(2);
  }, [mode, bultos, lastEditedCostField, packCostUsd, rawCostInput, costCurrency, q, rate]);

  const unitCost = useMemo(() => {
    if (mode === 'bulk') {
      return q > 0 && totalInv > 0 ? +(totalInv / q).toFixed(4) : 0;
    }
    return +toUsdFromCostInput(rawCostInput, costCurrency).toFixed(4);
  }, [mode, q, totalInv, rawCostInput, costCurrency, rate]);

  const totalSale = +(salePrice * q).toFixed(2);
  const batchProfit = +(totalSale - totalInv).toFixed(2);
  const unitProfit = +(salePrice - unitCost).toFixed(2);
  const marginPct = unitCost > 0 && salePrice > 0 ? ((salePrice - unitCost) / unitCost) * 100 : null;

  const handleApplyMargin = (pct: number) => {
    if (unitCost <= 0) return;
    const suggested = +(unitCost * (1 + pct / 100)).toFixed(2);
    setSaleStr(toInputDec(suggested, 2));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (q < 0 || (selectedId === 'new' && q <= 0)) {
      onToast(
        'error',
        selectedId === 'new'
          ? 'Ingresa una cantidad válida mayor a 0'
          : 'La cantidad a sumar no puede ser negativa'
      );
      return;
    }
    if (selectedId === 'new' && !newName.trim()) {
      onToast('error', 'Escribe el nombre del producto');
      return;
    }
    if (mode === 'bulk' && q === 0 && (rawPackInput > 0 || rawCostInput > 0)) {
      onToast(
        'error',
        'Para cambiar costo sin sumar stock, usa "Por Unidades / Kilos sueltos" o indica los bultos'
      );
      return;
    }
    if (mode === 'bulk' && rawPackInput > 0 && bultos <= 0) {
      onToast('error', 'Indica la cantidad de bultos para calcular el total de la compra');
      return;
    }
    if (costCurrency === 'BS' && (rawPackInput > 0 || rawCostInput > 0) && rate <= 0) {
      onToast('error', 'La tasa de cambio debe ser mayor a 0 para calcular costos en Bs');
      return;
    }
    if (rawCostInput < 0 || rawPackInput < 0 || unitCost < 0) {
      onToast('error', 'El costo no puede ser negativo');
      return;
    }
    if (salePrice <= 0) {
      onToast('error', 'Ingresa un precio de venta válido mayor a 0');
      return;
    }

    const parsedPackUnits = Math.max(0, parseNum(unitsPerPackStr));
    const parsedPackPrice = Math.max(0, parseNum(packPriceStr));
    const parsedWholesale = Math.max(0, parseNum(wholesaleStr));

    setSubmitting(true);
    try {
      await onSaveInventory({
        selectedId,
        category,
        newName,
        barcode: barcodeStr.trim(),
        quantityToAdd: q,
        unit,
        salePrice,
        unitCost,
        wholesalePrice: parsedWholesale > 0 ? parsedWholesale : 0,
        packName: parsedPackUnits > 1 ? packNameStr.trim() || 'Caja' : '',
        unitsPerPack: parsedPackUnits > 1 ? parsedPackUnits : 0,
        packPrice: parsedPackUnits > 1 && parsedPackPrice > 0 ? parsedPackPrice : 0,
        imageData: imageDataStr,
        imageUrl: imageUrlStr,
        expirationDate: expirationDateStr.trim(),
        ...(qualityTier ? { qualityTier } : {}),
        pinnedBestSeller,
        totalInvestment: totalInv,
        recordAsExpense,
      });
      setNewName('');
      setBarcodeStr('');
      setBultosStr('');
      setXbultoStr('');
      setQtyStr('');
      setBulkPackCostStr('');
      setCostStr('');
      setLastEditedCostField('pack');
      setSaleStr('');
      setWholesaleStr('');
      setExpirationDateStr('');
      setQualityTier('');
      setPinnedBestSeller(false);
      setImageDataStr('');
      setImageUrlStr('');
      setPackNameStr('Caja');
      setUnitsPerPackStr('');
      setPackPriceStr('');
      setShowPackConfig(false);
      setRecordAsExpense(false);
      setSelectedId('new');
    } catch {
      // handled by caller toast
    } finally {
      setSubmitting(false);
    }
  };

  const getExpirationDays = (expDate?: string): number | null => getDaysUntilIsoDate(expDate);

  const deadStockEntries = useMemo(
    () => findDeadStockItems(sortedInventory, transactions),
    [sortedInventory, transactions]
  );
  const deadStockById = useMemo(
    () => new Map(deadStockEntries.map((d) => [d.item.id, d])),
    [deadStockEntries]
  );
  const returnablesSummary = useMemo(
    () => computeReturnablesSummary(returnables),
    [returnables]
  );

  const invSummary = useMemo(() => {
    let costValue = 0;
    let saleValue = 0;
    let lowOrEmpty = 0;
    let expiringOrExpired = 0;
    let expiredCount = 0;
    for (const item of sortedInventory) {
      const qty = Math.max(0, item.quantity);
      costValue += qty * (item.costPrice || 0);
      saleValue += qty * (item.salePrice || 0);
      if (item.quantity <= 3) lowOrEmpty++;
      const earliestLot = getEarliestFifoLot(item);
      const days = getExpirationDays(earliestLot?.expirationDate || item.expirationDate);
      if (days !== null && days <= 14) {
        expiringOrExpired++;
        if (days < 0) expiredCount++;
      }
    }
    return {
      totalItems: sortedInventory.length,
      costValue: +costValue.toFixed(2),
      saleValue: +saleValue.toFixed(2),
      potentialProfit: +(saleValue - costValue).toFixed(2),
      lowOrEmpty,
      expiringOrExpired,
      expiredCount,
    };
  }, [sortedInventory]);

  const lowStockItems = useMemo(
    () => sortedInventory.filter((item) => item.quantity <= 3),
    [sortedInventory]
  );

  const filteredList = useMemo(() => {
    const term = search.trim().toLowerCase();
    return sortedInventory.filter((x) => {
      if (catFilter !== 'Todos' && x.category !== catFilter) return false;
      if (lowStockOnly && x.quantity > 3) return false;
      if (expiringOnly) {
        const earliest = getEarliestFifoLot(x);
        const d = getExpirationDays(earliest?.expirationDate || x.expirationDate);
        if (d === null || d > 14) return false;
      }
      if (deadStockOnly && !deadStockById.has(x.id)) return false;
      if (
        term &&
        !x.name.toLowerCase().includes(term) &&
        !x.category.toLowerCase().includes(term) &&
        !(x.barcode || '').toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [sortedInventory, catFilter, lowStockOnly, expiringOnly, deadStockOnly, deadStockById, search]);

  // Group items alphabetically by category when viewing 'Todos' (and inside each category A-Z)
  const groupedSections = useMemo(() => {
    const groups = new Map<string, InventoryItem[]>();
    for (const item of filteredList) {
      const cat = item.category || 'Sin categoría';
      const arr = groups.get(cat);
      if (arr) arr.push(item);
      else groups.set(cat, [item]);
    }
    return Array.from(groups.entries())
      .sort(([catA], [catB]) => compareEs(catA, catB))
      .map(([cat, items]) => ({
        category: cat,
        items: [...items].sort((a, b) => compareEs(a.name, b.name)),
      }));
  }, [filteredList]);

  const openOrderModal = () => {
    const defaults: Record<string, string> = {};
    for (const it of lowStockItems) {
      defaults[it.id] = it.unitsPerPack && it.unitsPerPack > 1 ? `1 ${it.packName || 'Caja'}` : '10';
    }
    setOrderQtys(defaults);
    setShowOrderModal(true);
  };

  const orderPreviewText = useMemo(() => {
    const selectedLow = lowStockItems.filter((it) => {
      const s = (orderQtys[it.id] || '10').trim();
      return s !== '' && s !== '0';
    });
    return buildRestockOrderWhatsappText({
      businessName,
      lowStockItems: selectedLow,
      suggestedQtyById: orderQtys,
    });
  }, [lowStockItems, orderQtys, businessName]);

  const handleSubmitShrinkage = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetItem = sortedInventory.find((x) => x.id === shrinkageItemId);
    if (!targetItem) {
      onToast('error', 'Selecciona el producto afectado.');
      return;
    }
    const qty = parseMathQty(shrinkageQtyStr);
    if (qty <= 0) {
      onToast('error', 'Indica una cantidad válida mayor a 0.');
      return;
    }
    setSavingShrinkage(true);
    try {
      await onRecordShrinkage({
        item: targetItem,
        productName: targetItem.name,
        quantity: qty,
        unit: targetItem.unit,
        costUsd: +(qty * (targetItem.costPrice || 0)).toFixed(2),
        reason: shrinkageReason,
        notes: shrinkageNotes.trim(),
      });
      setShrinkageQtyStr('1');
      setShrinkageNotes('');
    } finally {
      setSavingShrinkage(false);
    }
  };

  const renderItemRow = (item: InventoryItem) => {
    const isNeg = item.quantity < 0;
    const isLow = item.quantity >= 0 && item.quantity <= 3;
    const earliestLot = getEarliestFifoLot(item);
    const activeExpDate = earliestLot?.expirationDate || item.expirationDate;
    const expDays = getExpirationDays(activeExpDate);
    const tierMeta = item.qualityTier ? QUALITY_TIER_META[item.qualityTier] : null;
    const deadEntry = deadStockById.get(item.id);
    const packBreakdown = formatPackBreakdown(
      item.quantity,
      item.unit,
      item.unitsPerPack,
      item.packName
    );
    return (
      <div key={item.id} className="py-3 flex items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1 flex items-start gap-2.5">
          {isAdmin ? (
            <button
              type="button"
              onClick={() => setImageFinderTarget(item)}
              title="Cambiar foto / logo del producto"
              className="relative group shrink-0 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <ProductThumbnail item={item} size="md" />
              <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-white border border-slate-300 text-slate-600 flex items-center justify-center opacity-85 group-hover:opacity-100 shadow-2xs">
                <ImagePlus className="w-2.5 h-2.5" />
              </span>
            </button>
          ) : (
            <ProductThumbnail item={item} size="md" />
          )}
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <p className="text-sm font-semibold text-slate-900 truncate">{item.name}</p>
              {tierMeta && (
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold ${tierMeta.badgeClass}`}
                >
                  {tierMeta.label}
                </span>
              )}
              {item.pinnedBestSeller && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                  <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-600" />
                  <span>Top Caja</span>
                </span>
              )}
              {expDays !== null && expDays <= 14 && (
                <span
                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                    expDays < 0
                      ? 'bg-red-100 text-red-700'
                      : expDays === 0
                      ? 'bg-red-100 text-red-700'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  <CalendarClock className="w-2.5 h-2.5" />
                  <span>
                    {item.lots && item.lots.length > 1 ? 'FIFO ' : ''}
                    {expDays < 0
                      ? `Vencido (${activeExpDate})`
                      : expDays === 0
                      ? 'Vence hoy'
                      : `Vence en ${expDays}d`}
                  </span>
                </span>
              )}
              {item.lots && item.lots.length > 1 && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                  <Layers className="w-2.5 h-2.5" />
                  <span>{item.lots.length} lotes</span>
                </span>
              )}
              {deadEntry && (
                <span
                  title={`Sin ventas en ${deadEntry.daysWithoutSale ?? '30+'} días · Capital detenido: ${formatUsd(
                    deadEntry.lockedCapitalUsd
                  )}`}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-200 text-[10px] font-bold"
                >
                  <span>Hueso · {deadEntry.daysWithoutSale ?? 30}+d</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 font-mono-num flex items-center gap-1.5 flex-wrap">
              <span className="font-sans">{item.category}</span>
              {item.barcode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-600">Cód: {item.barcode}</span>
                </>
              )}
              {item.salePrice > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-slate-800">
                    Detal: {formatUsd(item.salePrice)} ({formatBs(item.salePrice, rate)})
                  </span>
                </>
              )}
              {item.wholesalePrice && item.wholesalePrice > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-indigo-700">
                    Mayor: {formatUsd(item.wholesalePrice)}
                  </span>
                </>
              )}
              {item.unitsPerPack && item.unitsPerPack > 1 && item.packPrice && item.packPrice > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-blue-700 font-semibold">
                    {item.packName || 'Caja'} ({item.unitsPerPack}): {formatUsd(item.packPrice)}
                  </span>
                </>
              )}
              {isAdmin && item.costPrice > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={privacyMode ? 'privacy-blur select-none' : ''}>
                    Costo: {formatUsd(item.costPrice)} (Gan: +
                    {formatUsd(item.salePrice - item.costPrice)})
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="text-right font-mono-num mr-1">
            <span
              className={`text-xs font-bold ${
                isNeg ? 'text-red-600' : isLow ? 'text-amber-600' : 'text-blue-700'
              }`}
            >
              {formatQtyWithUnit(item.quantity, item.unit)}
            </span>
            {packBreakdown && (
              <p className="text-[10px] text-slate-500 font-medium">{packBreakdown}</p>
            )}
            {isNeg ? (
              <p className="text-[10px] font-semibold text-red-600">Por descontar</p>
            ) : item.quantity === 0 ? (
              <p className="text-[10px] font-semibold text-amber-700">Agotado</p>
            ) : isLow ? (
              <p className="text-[10px] font-semibold text-amber-600">Stock bajo</p>
            ) : null}
          </div>

          {item.salePrice > 0 && (
            <button
              type="button"
              onClick={() => setShelfTagsModal({ open: true, initialIds: [item.id] })}
              title="Generar hablador / etiqueta de precio"
              aria-label={`Hablador de ${item.name}`}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-blue-700 hover:border-blue-200 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
            </button>
          )}
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() =>
                  void onUpdateItemDetails(item, {
                    pinnedBestSeller: !item.pinnedBestSeller,
                  })
                }
                title={
                  item.pinnedBestSeller
                    ? 'Quitar de Acceso Rápido en Caja'
                    : 'Fijar en Más Vendidos (Caja)'
                }
                aria-label="Fijar en Más Vendidos"
                className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border transition-colors ${
                  item.pinnedBestSeller
                    ? 'bg-amber-50 border-amber-200 text-amber-600'
                    : 'bg-white border-slate-200 text-slate-400 hover:text-amber-600'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${item.pinnedBestSeller ? 'fill-amber-500' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => onAdjustQuantity(item, -1)}
                aria-label="Restar 1"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onAdjustQuantity(item, 1)}
                aria-label="Sumar 1"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              {isBusinessOwner && (
                <button
                  type="button"
                  onClick={() => onRequestDeleteProduct(item)}
                  title="Eliminar producto (requiere clave maestra)"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <MascotAssistantBanner
        mascotName={mascotName}
        mascotData={mascotData}
        mascotAlertData={mascotAlertData}
        mascotActionData={mascotActionData}
        mascotCelebrationData={mascotCelebrationData}
        businessName={businessName}
        contextTab="inv"
        inventory={sortedInventory}
      />
      {/* Customer-Service Priority: Catalog & Pricing FIRST on mobile (order-1), Admin Entry SECOND (order-2), Valuation KPIs collapsible */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {isAdmin && (
          <form
            ref={addFormRef}
            onSubmit={handleSubmit}
            className="order-2 lg:order-1 lg:col-span-5 surface-card rounded-2xl p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PackagePlus className="w-4 h-4 text-blue-600 shrink-0" />
                <h2 className="text-base font-bold text-slate-900">Agregar / Actualizar Mercancía</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCatManager((prev) => !prev)}
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-semibold hover:bg-blue-100 transition-colors shrink-0"
              >
                <Tag className="w-3 h-3" />
                <span>{showCatManager ? 'Cerrar' : '+ Categorías'}</span>
              </button>
            </div>

            {showCatManager && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-800">
                    Categorías Personalizadas ({customCategories.length})
                  </p>
                  <span className="text-[11px] text-slate-500">Sin límite · Además de las 4 base</span>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newCatInput}
                    onChange={(e) => setNewCatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddCustomCategory();
                      }
                    }}
                    maxLength={40}
                    placeholder="Ej. Bebidas, Limpieza, Carnicería…"
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    disabled={savingCats}
                    onClick={handleAddCustomCategory}
                    className="min-h-[38px] px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 transition-colors shrink-0"
                  >
                    Agregar
                  </button>
                </div>

                {customCategories.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {sortCategoriesAlpha(customCategories).map((c) => (
                      <span
                        key={c}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800"
                      >
                        <span>{c}</span>
                        <button
                          type="button"
                          disabled={savingCats}
                          onClick={() => handleDeleteCustomCategory(c)}
                          aria-label={`Quitar categoría ${c}`}
                          className="text-slate-400 hover:text-red-600 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">Categoría</label>
              <select
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value as CategoryType)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {formCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                Producto a cargar o actualizar
              </label>
              <select
                value={selectedId}
                onChange={(e) => handleSelectExisting(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="new">+ Nuevo producto…</option>
                {categoryProducts.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} ({formatQtyWithUnit(x.quantity, x.unit)})
                  </option>
                ))}
              </select>
            </div>

            {selectedExistingProduct && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-700 font-mono-num space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-sans font-semibold text-slate-800">Referencia actual:</span>
                    <span>
                      Stock:{' '}
                      <strong>
                        {formatQtyWithUnit(
                          selectedExistingProduct.quantity,
                          selectedExistingProduct.unit
                        )}
                      </strong>
                    </span>
                    {selectedExistingProduct.costPrice > 0 && (
                      <span>
                        · Costo ant.: <strong>{formatUsd(selectedExistingProduct.costPrice)}</strong>
                      </span>
                    )}
                    {selectedExistingProduct.salePrice > 0 && (
                      <span>
                        · Venta act.: <strong>{formatUsd(selectedExistingProduct.salePrice)}</strong>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleCreateQualityVariant}
                    className="font-sans px-2 py-0.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-[10px] font-bold hover:bg-blue-100 inline-flex items-center gap-1"
                  >
                    <CopyPlus className="w-3 h-3" />
                    <span>Variante de Calidad</span>
                  </button>
                </div>
                {selectedExistingProduct.lots && selectedExistingProduct.lots.length > 0 && (
                  <div className="font-sans text-[10px] text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg px-2 py-1 flex flex-wrap gap-x-2 gap-y-0.5">
                    <strong>Lotes FIFO ({selectedExistingProduct.lots.length}):</strong>
                    {selectedExistingProduct.lots.slice(0, 3).map((lot, idx) => (
                      <span key={lot.id}>
                        #{idx + 1}: {lot.qty} {selectedExistingProduct.unit} (
                        {lot.expirationDate || 'sin fecha'})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {selectedId === 'new' && (
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-slate-600">
                  Nombre del nuevo producto
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej. Harina PAN 1kg"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            {/* Real Brand Logo / Product Photo Picker */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <ProductThumbnail
                  imageData={imageDataStr}
                  imageUrl={imageUrlStr}
                  category={category}
                  name={selectedExistingProduct ? selectedExistingProduct.name : newName}
                  size="lg"
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800 truncate">
                    {imageDataStr || imageUrlStr ? 'Foto / Logo asignado' : 'Foto real / Logo de marca'}
                  </p>
                  <p className="text-[10px] text-slate-500 truncate">
                    Busca en web, pega o toma foto del empaque
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {(imageDataStr || imageUrlStr) && (
                  <button
                    type="button"
                    onClick={() => {
                      setImageDataStr('');
                      setImageUrlStr('');
                    }}
                    title="Quitar imagen"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setImageFinderTarget('form')}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-semibold hover:bg-blue-100 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>Buscar Imagen</span>
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                Código de barras (opcional · cámara o pistola USB)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={barcodeStr}
                  onChange={(e) => setBarcodeStr(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      applyBarcodeForForm(barcodeStr);
                    }
                  }}
                  maxLength={64}
                  placeholder="Escanea o escribe el código…"
                  className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setScannerTarget('form')}
                  title="Escanear código con cámara"
                  className="min-h-[44px] px-3.5 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <ScanLine className="w-4 h-4" />
                  <span>Escanear</span>
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                Forma de ingreso
              </label>
              <select
                value={mode}
                onChange={(e) => handleModeChange(e.target.value as 'bulk' | 'single')}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="bulk">Por Bultos / Paquetes (Al mayor)</option>
                <option value="single">Por Unidades / Kilos sueltos</option>
              </select>
            </div>

            {mode === 'bulk' && (
              <div className="grid grid-cols-11 gap-2 items-end">
                <div className="col-span-5 space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Cant. bultos
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={bultosStr}
                    onChange={(e) => handleBulkChange(e.target.value, xbultoStr)}
                    placeholder="Ej. 3"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <span className="col-span-1 text-center font-bold text-slate-500 pb-3">×</span>
                <div className="col-span-5 space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Unid. por bulto
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={xbultoStr}
                    onChange={(e) => handleBulkChange(bultosStr, e.target.value)}
                    placeholder="Ej. 20"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-7 space-y-1">
                <label className="block text-[11px] font-semibold text-slate-600">
                  {selectedExistingProduct
                    ? 'Total a sumar al stock (0 = solo actualizar precios)'
                    : 'Total a sumar al stock'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={qtyStr}
                  onChange={(e) => setQtyStr(e.target.value)}
                  placeholder={selectedExistingProduct ? '0 ó cantidad (ej. 60)' : 'Ej. 60 (o 24*1)'}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="col-span-5 space-y-1">
                <label className="block text-[11px] font-semibold text-slate-600">Unidad</label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as UnitType)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="Unid.">Unidades (Unid.)</option>
                  <option value="Kg">Kilos (Kg)</option>
                  <option value="Litro">Litros (Litro)</option>
                </select>
              </div>
            </div>

            {/* Optional Multi-Unit Packaging Configuration */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
              <button
                type="button"
                onClick={() => setShowPackConfig((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 text-xs font-semibold text-slate-800"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-blue-600" />
                  <span>Empaque / Venta por Caja o Bulto (opcional)</span>
                </span>
                <span className="text-[11px] text-blue-700">
                  {showPackConfig ? 'Ocultar' : unitsPerPackStr ? 'Editar' : 'Configurar'}
                </span>
              </button>

              {showPackConfig && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-12 gap-2">
                    <div className="col-span-5 space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Nombre empaque
                      </label>
                      <select
                        value={packNameStr}
                        onChange={(e) => setPackNameStr(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="Caja">Caja</option>
                        <option value="Bulto">Bulto</option>
                        <option value="Saco">Saco</option>
                        <option value="Fardo">Fardo</option>
                        <option value="Paquete">Paquete</option>
                      </select>
                    </div>
                    <div className="col-span-3 space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        {unit} / {packNameStr}
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={unitsPerPackStr}
                        onChange={(e) => setUnitsPerPackStr(e.target.value)}
                        placeholder="Ej. 20"
                        className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div className="col-span-4 space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-600">
                        Precio {packNameStr} ($)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={packPriceStr}
                        onChange={(e) => setPackPriceStr(e.target.value)}
                        placeholder="Opcional $"
                        className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                  {parseNum(xbultoStr) > 1 && parseNum(unitsPerPackStr) !== parseNum(xbultoStr) && (
                    <button
                      type="button"
                      onClick={() => setUnitsPerPackStr(xbultoStr)}
                      className="text-[11px] font-semibold text-blue-700 hover:underline"
                    >
                      Usar {xbultoStr} {unit} del campo superior
                    </button>
                  )}
                  <p className="text-[11px] text-slate-500">
                    Activa botones de venta rápida en Caja: <strong>1 {unit}</strong>,{' '}
                    <strong>½ {packNameStr}</strong> y <strong>1 {packNameStr}</strong>.
                  </p>
                </div>
              )}
            </div>

            {/* Cost & currency section */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-700">
                  {mode === 'bulk' ? 'Costo de la compra (ingresa 1 y calcula el otro)' : 'Costo de compra'}
                </span>
                <div className="inline-flex rounded-lg border theme-pill-group p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCostCurrencyChange('USD')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                      costCurrency === 'USD' ? 'theme-pill-active' : 'theme-pill'
                    }`}
                  >
                    $ USD
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCostCurrencyChange('BS')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                      costCurrency === 'BS' ? 'theme-pill-active' : 'theme-pill'
                    }`}
                  >
                    Bs
                  </button>
                </div>
              </div>

              {mode === 'bulk' ? (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Valor de 1 bulto ({costCurrency === 'BS' ? 'Bs' : '$'})
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={bulkPackCostStr}
                      onChange={(e) => handlePackCostChange(e.target.value)}
                      placeholder={costCurrency === 'BS' ? 'Bs por bulto' : '$ por bulto'}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Total compra ({costCurrency === 'BS' ? 'Bs' : '$'})
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={costStr}
                      onChange={(e) => handleTotalOrSingleCostChange(e.target.value)}
                      placeholder={costCurrency === 'BS' ? 'Bs total lote' : '$ total lote'}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    Costo por {unit} ({costCurrency === 'BS' ? 'Bs' : '$'})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={costStr}
                    onChange={(e) => handleTotalOrSingleCostChange(e.target.value)}
                    placeholder={costCurrency === 'BS' ? `Bs por ${unit}` : `$ por ${unit}`}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              {costCurrency === 'BS' && totalInv > 0 && (
                <p className="text-[11px] font-mono-num text-blue-700">
                  Equivale a {formatUsd(totalInv)} total · {formatUsd(unitCost)}/{unit} (tasa{' '}
                  {formatNum(rate, 2)} Bs/$)
                </p>
              )}
            </div>

            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-7 space-y-1">
                <label className="block text-[11px] font-semibold text-slate-600">
                  Precio Detal / {unit} ($ USD anclado)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={saleStr}
                  onChange={(e) => setSaleStr(e.target.value)}
                  placeholder={`$ venta por ${unit}`}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {salePrice > 0 && (
                  <p className="text-[10px] font-mono-num font-bold text-blue-700">
                    Equiv. en Bs: {formatBs(salePrice, rate)}
                  </p>
                )}
              </div>
              <div className="col-span-5 space-y-1">
                <label className="block text-[11px] font-semibold text-slate-600">
                  Precio Mayor ($) <span className="font-normal text-slate-400">opc.</span>
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={wholesaleStr}
                  onChange={(e) => setWholesaleStr(e.target.value)}
                  placeholder="Opcional $"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {parseNum(wholesaleStr) > 0 && (
                  <p className="text-[10px] font-mono-num font-semibold text-indigo-700">
                    Mayor: {formatBs(parseNum(wholesaleStr), rate)}
                  </p>
                )}
              </div>
            </div>

            {/* Quality Tier Pricing */}
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                Nivel de Calidad / Categoría de Precio (opcional)
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => setQualityTier('')}
                  className={`min-h-[34px] rounded-xl border text-[11px] font-semibold transition-colors ${
                    qualityTier === ''
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Único
                </button>
                {(['economico', 'estandar', 'premium'] as const).map((tierKey) => {
                  const meta = QUALITY_TIER_META[tierKey];
                  const active = qualityTier === tierKey;
                  return (
                    <button
                      key={tierKey}
                      type="button"
                      onClick={() => setQualityTier(tierKey)}
                      className={`min-h-[34px] rounded-xl border text-[11px] font-bold transition-colors ${
                        active ? meta.activeBtnClass : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {meta.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {unitCost > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-slate-500">Sugerir margen:</span>
                {[20, 25, 30, 40].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => handleApplyMargin(pct)}
                    className="px-2 py-0.5 rounded-lg border border-blue-200 bg-blue-50 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 transition-colors font-mono-num"
                  >
                    +{pct}%
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-12 gap-2 items-center">
              <div className="col-span-6 space-y-1">
                <label className="block text-[11px] font-semibold text-slate-600">
                  Vencimiento (opc.)
                </label>
                <input
                  type="date"
                  value={expirationDateStr}
                  onChange={(e) => setExpirationDateStr(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <label className="col-span-6 flex items-center gap-2 pt-4 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pinnedBestSeller}
                  onChange={(e) => setPinnedBestSeller(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500 shrink-0"
                />
                <span>Fijar en Más Vendidos</span>
              </label>
            </div>

            {unitCost > 0 && salePrice > 0 && salePrice < unitCost && (
              <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>
                  Atención: estás vendiendo por debajo del costo ({formatUsd(unitProfit)} por {unit} de pérdida).
                </span>
              </div>
            )}

            {unitCost > 0 && salePrice > 0 && salePrice === unitCost && (
              <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  El precio de venta es igual al costo: este producto no dejará ganancia.
                </span>
              </div>
            )}

            {unitCost > 0 && salePrice > unitCost && marginPct !== null && marginPct < 10 && (
              <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Margen bajo (+{formatNum(marginPct, 1)}% sobre el costo). Verifica si el precio de venta es correcto.
                </span>
              </div>
            )}

            <label className="flex items-center gap-2.5 min-h-[40px] text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={recordAsExpense}
                onChange={(e) => setRecordAsExpense(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0"
              />
              <span>
                Descontar inversión{' '}
                {totalInv > 0 ? (
                  <strong className="font-mono-num text-slate-900">
                    ({formatUsd(totalInv)} · {formatBs(totalInv, rate)})
                  </strong>
                ) : null}{' '}
                como Gasto en Caja
              </span>
            </label>

            <div className="rounded-xl bg-blue-50 border border-blue-100 p-3 text-center text-xs text-blue-900 space-y-1 font-mono-num">
              <p>
                {selectedExistingProduct && q === 0 ? (
                  <strong>Solo actualizando precio / costo (sin sumar stock)</strong>
                ) : (
                  <>
                    Entran: <strong>{formatNum(q, unitDecimalPlaces(q, unit))} {unit}</strong> · Inversión total:{' '}
                    <strong>{formatUsd(totalInv)}</strong> ({formatBs(totalInv, rate)})
                  </>
                )}
              </p>
              <p>
                {mode === 'bulk' && bultos > 0 && (
                  <>
                    Costo/Bulto: <strong>{formatUsd(packCostUsd)}</strong> ·{' '}
                  </>
                )}
                Costo/{unit}: <strong>{formatUsd(unitCost)}</strong> · Venta:{' '}
                <strong>{formatUsd(salePrice)}</strong> ({formatBs(salePrice, rate)})
              </p>
              <p>
                Ganancia/{unit}:{' '}
                <strong className={unitProfit > 0 ? 'text-emerald-700' : 'text-red-600'}>
                  {formatUsd(unitProfit)}
                </strong>{' '}
                · Ganancia lote:{' '}
                <strong className={batchProfit > 0 ? 'text-emerald-700' : 'text-red-600'}>
                  {formatUsd(batchProfit)}
                </strong>{' '}
                ({formatBs(batchProfit, rate)})
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60 transition-colors"
            >
              {submitting ? 'Guardando…' : 'Guardar en Inventario'}
            </button>
          </form>
        )}

        <div
          className={`order-1 lg:order-2 ${
            isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'
          } surface-card rounded-2xl p-4 sm:p-5 space-y-4`}
        >
          {!isAdmin && (
            <div className="flex items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600">
              <Lock className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                Modo consulta (Cajero): consulta precios ($ y Bs) y existencias al instante. Solo el Administrador edita inventario.
              </span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-base font-bold text-slate-900">
                Mis Inventarios ({filteredList.length})
              </h2>
              <div className="flex items-center gap-1.5 flex-wrap">
                {onOpenRouteLoadout && (
                  <button
                    type="button"
                    onClick={onOpenRouteLoadout}
                    className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 tap-feedback ${
                      activeRouteLoadout
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100'
                    }`}
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>{activeRouteLoadout ? 'Ruta Activa' : 'Carga del Día'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!shrinkageItemId && sortedInventory.length > 0) {
                      setShrinkageItemId(sortedInventory[0].id);
                    }
                    setShowShrinkageModal(true);
                  }}
                  className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-semibold hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <PackageMinus className="w-3.5 h-3.5" />
                  <span>Mermas / Consumo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowReturnablesModal(true)}
                  className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-800 text-[11px] font-semibold hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <ArchiveRestore className="w-3.5 h-3.5" />
                  <span>
                    Envases / Cestas
                    {returnablesSummary.pendingRecordsCount > 0
                      ? ` (${returnablesSummary.pendingRecordsCount})`
                      : ''}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShelfTagsModal({ open: true })}
                  className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-800 text-[11px] font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5 text-blue-700" />
                  <span>Habladores</span>
                </button>
                {lowStockItems.length > 0 && (
                  <button
                    type="button"
                    onClick={openOrderModal}
                    className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ClipboardList className="w-3.5 h-3.5" />
                    <span>Lista Pedido ({lowStockItems.length})</span>
                  </button>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => addFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                    className="lg:hidden inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Cargar</span>
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1.5 w-full sm:w-auto flex-wrap">
              <button
                type="button"
                onClick={() => setLowStockOnly((prev) => !prev)}
                className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  lowStockOnly
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {lowStockOnly ? 'Solo bajo stock' : `Bajo (${invSummary.lowOrEmpty})`}
              </button>
              {invSummary.expiringOrExpired > 0 && (
                <button
                  type="button"
                  onClick={() => setExpiringOnly((prev) => !prev)}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                    expiringOnly
                      ? 'border-red-300 bg-red-50 text-red-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  }`}
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>Por vencer FIFO ({invSummary.expiringOrExpired})</span>
                </button>
              )}
              {deadStockEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDeadStockOnly((prev) => !prev)}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                    deadStockOnly
                      ? 'border-orange-400 bg-orange-100 text-orange-900'
                      : 'border-orange-200 bg-orange-50 text-orange-800 hover:bg-orange-100'
                  }`}
                >
                  <span>Hueso 30d+ ({deadStockEntries.length})</span>
                </button>
              )}
              <div className="flex items-center gap-1.5 flex-1 sm:w-52">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar nombre o código…"
                    className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setScannerTarget('search')}
                  title="Buscar producto escaneando código"
                  aria-label="Escanear código para buscar"
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 shrink-0 transition-colors"
                >
                  <ScanLine className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 theme-pill-group rounded-xl overflow-x-auto">
            {(['Todos', ...allCategories] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                  catFilter === cat ? 'theme-pill-active' : 'theme-pill'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {filteredList.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No hay productos registrados en esta categoría.
            </p>
          ) : catFilter === 'Todos' ? (
            <div className="space-y-4">
              {groupedSections.map((group) => (
                <div key={group.category} className="space-y-1">
                  <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-bold text-slate-700">
                    <span>{group.category}</span>
                    <span className="font-mono-num text-slate-500">
                      {group.items.length} {group.items.length === 1 ? 'producto' : 'productos'}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 px-1">
                    {group.items.map(renderItemRow)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredList.map(renderItemRow)}
            </div>
          )}
        </div>
      </div>

      {/* Collapsible Inventory Valuation KPIs (non-customer-facing summary moved below active catalog) */}
      <section className="space-y-3">
        <div className="surface-card rounded-2xl p-3 sm:px-4 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setShowValuationSummary((prev) => !prev)}
            aria-expanded={showValuationSummary}
            className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-between sm:justify-start gap-2.5 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 transition-colors text-left"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <BarChart3 className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="text-xs font-bold text-slate-800 truncate">
                Resumen y Valoración de Inventario
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 shrink-0">
              <span className="text-[11px] font-mono-num font-semibold text-slate-600">
                {invSummary.totalItems} prod. · {allCategories.length} cat.
              </span>
              {showValuationSummary ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </span>
          </button>

          {invSummary.lowOrEmpty > 0 && (
            <button
              type="button"
              onClick={() => {
                setLowStockOnly(true);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold hover:bg-amber-100 transition-colors shrink-0"
            >
              Ver {invSummary.lowOrEmpty} con stock bajo
            </button>
          )}
        </div>

        {showValuationSummary && (
          <div className={`grid grid-cols-2 ${isAdmin ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3`}>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Productos</p>
              <p className="mt-1 text-lg sm:text-xl font-bold font-mono-num text-slate-900">
                {invSummary.totalItems}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {allCategories.length} categorías activas
              </p>
            </div>

            {isAdmin && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <p className="text-xs font-medium text-slate-500">Capital Invertido (Costo)</p>
                <p
                  className={`mt-1 text-lg sm:text-xl font-bold font-mono-num text-slate-900 ${
                    privacyMode ? 'privacy-blur select-none' : ''
                  }`}
                >
                  {formatUsd(invSummary.costValue)}
                </p>
                <p
                  className={`text-[11px] font-mono-num text-slate-500 mt-0.5 ${
                    privacyMode ? 'privacy-blur select-none' : ''
                  }`}
                >
                  {formatBs(invSummary.costValue, rate)}
                </p>
              </div>
            )}

            <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-emerald-800">Valor en Venta</p>
              <p className="mt-1 text-lg sm:text-xl font-bold font-mono-num text-emerald-700">
                {formatUsd(invSummary.saleValue)}
              </p>
              {isAdmin && (
                <p
                  className={`text-[11px] font-mono-num text-emerald-700/80 mt-0.5 ${
                    privacyMode ? 'privacy-blur select-none' : ''
                  }`}
                >
                  Ganancia est.: +{formatUsd(invSummary.potentialProfit)}
                </p>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Stock Bajo / Agotado</p>
              <p
                className={`mt-1 text-lg sm:text-xl font-bold font-mono-num ${
                  invSummary.lowOrEmpty > 0 ? 'text-amber-600' : 'text-slate-900'
                }`}
              >
                {invSummary.lowOrEmpty}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">3 unidades/kg o menos</p>
            </div>
          </div>
        )}
      </section>

      {scannerTarget && (
        <BarcodeScannerModal
          title={
            scannerTarget === 'search'
              ? 'Buscar Producto por Código'
              : 'Escanear Código para Inventario'
          }
          subtitle={
            scannerTarget === 'search'
              ? 'Apunta la cámara al código de barras para ubicar el producto en stock.'
              : 'Si el código ya existe, se seleccionará para sumar bultos al instante.'
          }
          onDetected={handleScannerDetected}
          onClose={() => setScannerTarget(null)}
        />
      )}

      {imageFinderTarget && (
        <Block4ProductImageFinder
          productName={
            imageFinderTarget === 'form'
              ? selectedExistingProduct
                ? selectedExistingProduct.name
                : newName
              : imageFinderTarget.name
          }
          barcode={imageFinderTarget === 'form' ? barcodeStr : imageFinderTarget.barcode}
          initialImageData={
            imageFinderTarget === 'form' ? imageDataStr : imageFinderTarget.imageData
          }
          initialImageUrl={
            imageFinderTarget === 'form' ? imageUrlStr : imageFinderTarget.imageUrl
          }
          onApply={(res) => {
            if (imageFinderTarget === 'form') {
              setImageDataStr(res.imageData || '');
              setImageUrlStr(res.imageUrl || '');
            } else {
              void onUpdateItemDetails(imageFinderTarget, {
                imageData: res.imageData || '',
                imageUrl: res.imageUrl || '',
              });
            }
          }}
          onClose={() => setImageFinderTarget(null)}
          onToast={onToast}
        />
      )}

      {/* 1-Click Restock Order List Modal */}
      {showOrderModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-lg max-h-[90vh] theme-modal rounded-t-3xl sm:rounded-2xl border shadow-2xl overflow-hidden flex flex-col">
            <div className="px-4 py-3.5 theme-modal-header flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <ClipboardList className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">Lista de Pedido al Proveedor</h3>
                  <p className="text-[11px] text-slate-300 truncate">
                    {lowStockItems.length} productos con stock bajo o agotado
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOrderModal(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto flex-1">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                  WhatsApp del proveedor (opcional para envío directo)
                </label>
                <input
                  type="tel"
                  value={orderPhone}
                  onChange={(e) => setOrderPhone(e.target.value)}
                  placeholder="Ej. 04141234567"
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border theme-input text-xs"
                />
              </div>

              <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] max-h-[260px] overflow-y-auto px-3">
                {lowStockItems.map((it) => (
                  <div key={it.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[var(--text-primary)] truncate">{it.name}</p>
                      <p className="text-[10px] font-mono-num text-amber-600">
                        Stock actual: {formatQtyWithUnit(it.quantity, it.unit)}
                      </p>
                    </div>
                    <input
                      type="text"
                      value={orderQtys[it.id] ?? ''}
                      onChange={(e) =>
                        setOrderQtys((prev) => ({ ...prev, [it.id]: e.target.value }))
                      }
                      placeholder="Cant."
                      className="w-24 min-h-[34px] px-2 py-1 rounded-lg border theme-input text-xs font-mono-num text-right"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-card-muted)] flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(orderPreviewText)
                    .then(() => onToast('success', 'Lista de pedido copiada al portapapeles'))
                    .catch(() => onToast('error', 'No se pudo copiar automáticamente'));
                }}
                className="min-h-[42px] px-3.5 rounded-xl border theme-btn-outline text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <ClipboardCopy className="w-4 h-4 text-[var(--accent-text)]" />
                <span>Copiar Texto</span>
              </button>
              <a
                href={buildWhatsappUrl(orderPhone, orderPreviewText)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 inline-flex items-center gap-1.5"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Enviar WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Shrinkage / Internal Consumption Modal */}
      {showShrinkageModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-lg max-h-[92vh] theme-modal rounded-t-3xl sm:rounded-2xl border shadow-2xl overflow-hidden flex flex-col">
            <div className="px-4 py-3.5 theme-modal-header flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <PackageMinus className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">Mermas y Consumo Interno</h3>
                  <p className="text-[11px] text-slate-300 truncate">
                    Descuenta stock dañado, vencido o uso interno sin distorsionar ventas
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowShrinkageModal(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto flex-1">
              <form onSubmit={handleSubmitShrinkage} className="space-y-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">Producto</label>
                  <select
                    value={shrinkageItemId}
                    onChange={(e) => setShrinkageItemId(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border theme-input text-xs"
                  >
                    {sortedInventory.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} ({formatQtyWithUnit(it.quantity, it.unit)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                      Cantidad a descontar
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={shrinkageQtyStr}
                      onChange={(e) => setShrinkageQtyStr(e.target.value)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border theme-input text-sm font-mono-num"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">Motivo</label>
                    <select
                      value={shrinkageReason}
                      onChange={(e) => setShrinkageReason(e.target.value as ShrinkageReason)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border theme-input text-xs"
                    >
                      <option value="damaged">Dañado / Roto</option>
                      <option value="expired">Vencido</option>
                      <option value="internal">Consumo interno / Tienda</option>
                      <option value="other">Otro motivo</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                    Nota (opcional)
                  </label>
                  <input
                    type="text"
                    value={shrinkageNotes}
                    onChange={(e) => setShrinkageNotes(e.target.value)}
                    placeholder="Ej. Bolsa rota al descargar / Café para personal"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border theme-input text-xs"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingShrinkage || sortedInventory.length === 0}
                  className="w-full min-h-[44px] rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{savingShrinkage ? 'Registrando…' : 'Registrar Baja y Descontar Stock'}</span>
                </button>
              </form>

              <div className="border-t border-[var(--border-subtle)] pt-3 space-y-2">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Historial de Mermas ({shrinkageLogs.length})
                </p>
                {shrinkageLogs.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] text-center py-4">
                    Sin bajas o consumos internos registrados todavía.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)] max-h-[200px] overflow-y-auto rounded-xl border border-[var(--border-subtle)] px-3">
                    {shrinkageLogs.map((log) => (
                      <div key={log.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            {log.productName} ({formatQtyWithUnit(log.quantity, log.unit)})
                          </p>
                          <p className="text-[10px] text-[var(--text-secondary)] truncate">
                            {log.dateStr} {log.timeStr} ·{' '}
                            {log.reason === 'damaged'
                              ? 'Dañado'
                              : log.reason === 'expired'
                              ? 'Vencido'
                              : log.reason === 'internal'
                              ? 'Consumo interno'
                              : 'Otro'}
                            {log.costUsd > 0 ? ` · Costo: ${formatUsd(log.costUsd)}` : ''}
                            {log.notes ? ` · ${log.notes}` : ''}
                          </p>
                        </div>
                        {isAdmin && onDeleteShrinkage && (
                          <button
                            type="button"
                            onClick={() => void onDeleteShrinkage(log)}
                            aria-label="Eliminar registro"
                            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {showReturnablesModal && onCreateReturnable && onRecordReturnableReturn && onDeleteReturnable && (
        <Block4ReturnablesModal
          open={showReturnablesModal}
          businessName={businessName}
          loans={returnables}
          isAdmin={isAdmin}
          onCreateLoan={onCreateReturnable}
          onRecordReturn={onRecordReturnableReturn}
          onDeleteLoan={onDeleteReturnable}
          onClose={() => setShowReturnablesModal(false)}
          onToast={onToast}
        />
      )}

      {shelfTagsModal.open && (
        <Block4ShelfTagsModal
          open={shelfTagsModal.open}
          businessName={businessName}
          rate={rate}
          inventory={sortedInventory}
          initialSelectedIds={shelfTagsModal.initialIds}
          onClose={() => setShelfTagsModal({ open: false })}
          onToast={onToast}
        />
      )}
    </div>
  );
};
