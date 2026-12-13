export type CategoryType = string;

export type UnitType = 'Unid.' | 'Kg' | 'Litro';

export type OperationalMode = 'store' | 'street';

export type StaffRole = 'admin' | 'encargado' | 'cajero';

export type StaffShift = 'manana' | 'tarde' | 'noche' | 'completo';

export type TransactionType = 'income' | 'expense';

export type PeriodFilter = 'day' | 'week' | 'month' | 'all';

export type ActiveTab = 'caja' | 'inv' | 'fia' | 'set' | 'creator';

export type LicenseStatus = 'trial' | 'active' | 'suspended';

export interface LicenseRecord {
  id: string;
  ownerId: string;
  email: string;
  businessName: string;
  status: LicenseStatus;
  trialEndsAtMs: number;
  maintenanceUntilMs?: number;
  deviceCode: string;
  notes: string;
}

export type DeveloperMessageCategory = 'activacion' | 'sugerencia' | 'consulta' | 'queja' | 'aviso';
export type DeveloperMessageStatus = 'unread' | 'read' | 'resolved';

export interface MessageAttachmentPayload {
  name: string;
  mimeType: string;
  dataUrl: string;
}

export interface DeveloperMessage {
  id: string;
  senderUid: string;
  senderEmail: string;
  businessName: string;
  senderName: string;
  deviceCode: string;
  category: DeveloperMessageCategory;
  message: string;
  status: DeveloperMessageStatus;
  reply: string;
  dateTimeStr: string;
  recipientUid?: string;
  fromCreator?: boolean;
  targetBusinessName?: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentData?: string;
}

export interface CreatorPaymentSettings {
  creatorWhatsapp: string;
  pagoMovil: string;
  bankTransfer: string;
  binance: string;
  extraNotes: string;
  activatedCount?: number;
}

export type SoldAccountMode = 'cloud' | 'offline';

export interface SoldAccountRecord {
  id: string;
  ownerId: string;
  licenseId: string;
  clientName: string;
  businessName: string;
  contact: string;
  accessMode: SoldAccountMode;
  deviceCode: string;
  activationKey: string;
  amountUsd: number;
  paymentMethod: string;
  saleDate: string;
  notes: string;
}

export interface SecurityQuestionItem {
  question: string;
  answerHash: string;
}

export type PaymentMethodName =
  | 'Divisas ($)'
  | 'Pago Móvil'
  | 'Efectivo (Bs)'
  | 'Biopago'
  | 'Punto de Venta'
  | 'Transferencia'
  | 'Zelle / Binance';

export interface PaymentEntry {
  method: PaymentMethodName;
  currency: 'USD' | 'VES';
  enteredAmount: number;
  amountUsd: number;
  reference?: string;
}

export interface InvoiceLineRecord {
  name: string;
  category: string;
  qty: number;
  unit: UnitType;
  unitPrice: number;
  subtotal: number;
}

export type AppThemeId = 'light' | 'dark' | 'dawn' | 'twilight' | 'pro';

export type HolidayId =
  | 'none'
  | 'new_year'
  | 'reyes'
  | 'lunar_new_year'
  | 'valentines'
  | 'carnival'
  | 'easter'
  | 'halloween'
  | 'day_of_dead'
  | 'christmas'
  | 'innocents';

export interface InvoiceMetadata {
  invoiceNo?: string;
  controlNo?: string;
  condition?: 'Contado' | 'Crédito';
  ivaPercent?: number;
  subtotalUsd?: number;
  ivaUsd?: number;
  receivedUsd?: number;
  changeUsd?: number;
  changePayments?: PaymentEntry[];
  clientRif?: string;
  clientPhone?: string;
  clientAddress?: string;
  expenseKind?: 'venta' | 'compra' | 'gasto' | 'retiro';
  withdrawalRecipient?: string;
  withdrawalCategory?: WithdrawalCategory;
  withdrawalReason?: string;
  abonoFiadoId?: string;
  lines?: InvoiceLineRecord[];
  payments?: PaymentEntry[];
}

export type WithdrawalCategory = 'owner' | 'personal' | 'service' | 'other';

export type ThermalPaperWidth = 58 | 80;

export interface DrawerSession {
  id: string;
  ownerId: string;
  status: 'open' | 'closed';
  staffId: string;
  staffName: string;
  staffShift?: StaffShift;
  openedAtTs: number;
  openedDateStr: string;
  openedTimeStr: string;
  openingCashUsd: number;
  openingCashBs: number;
  handoffFrom?: string;
  openingNote?: string;
  closedAtTs?: number;
  closedDateStr?: string;
  closedTimeStr?: string;
  declaredCashUsd?: number;
  declaredCashBs?: number;
  declaredPosBs?: number;
  declaredPosCount?: number;
  expectedCashUsd?: number;
  expectedCashBs?: number;
  expectedPosBs?: number;
  diffUsd?: number;
  diffBs?: number;
  closingNotes?: string;
  blindCount?: boolean;
}

export interface DrawerExpectation {
  openingCashUsd: number;
  openingCashBs: number;
  cashInUsd: number;
  cashInBs: number;
  cashOutUsd: number;
  cashOutBs: number;
  withdrawalsUsd: number;
  withdrawalsBs: number;
  expectedCashUsd: number;
  expectedCashBs: number;
  expectedPosBs: number;
  expectedDigitalBs: number;
  expectedZelleUsd: number;
  periodTxCount: number;
  withdrawals: Array<{
    id: string;
    dateStr: string;
    timeStr: string;
    staffName: string;
    recipient: string;
    reason: string;
    usd: number;
    bs: number;
    totalUsdEq: number;
  }>;
}

export interface ArqueoSummary {
  openingCashUsd: number;
  openingCashBs: number;
  expectedCashUsd: number;
  expectedCashBs: number;
  expectedPosBs: number;
  withdrawalsUsd: number;
  withdrawalsBs: number;
  declaredCashUsd: number;
  declaredCashBs: number;
  declaredPosBs: number;
  declaredPosCount: number;
  diffUsd: number;
  diffBs: number;
  diffPosBs: number;
  notes?: string;
}

export interface BusinessFiscalProfile {
  rif: string;
  address: string;
  phone: string;
  emergencyPhone?: string;
  email: string;
  ivaPercent: number;
  controlPrefix: string;
  footerNote: string;
}

export type MascotPose = 'normal' | 'alert' | 'action' | 'celebration';

export interface BusinessConfig {
  ownerId: string;
  name: string;
  rate: number;
  masterPin: string;
  recoveryData?: string;
  customCategoriesData?: string;
  fiscalData?: string;
  opMode?: OperationalMode;
  logoData?: string;
  mascotName?: string;
  mascotData?: string;
  mascotAlertData?: string;
  mascotActionData?: string;
  mascotCelebrationData?: string;
  themeId?: AppThemeId;
  holidayEffectsEnabled?: boolean;
  storefrontData?: string;
  partnersData?: string;
  securityCamerasData?: string;
}

export interface StaffMember {
  id: string;
  ownerId: string;
  name: string;
  pin: string;
  role: StaffRole;
  shift?: StaffShift;
  isOwner: boolean;
  linkedEmail?: string;
  phone?: string;
  baseSalaryUsd?: number;
  creditLimitUsd?: number;
}

export interface StaffAccessInvite {
  id: string;
  ownerId: string;
  businessName: string;
  staffId: string;
  staffName: string;
  role: StaffRole;
  shift?: StaffShift;
  memberEmail: string;
}

export type QualityTier = 'economico' | 'estandar' | 'premium';

export interface InventoryLot {
  id: string;
  qty: number;
  expirationDate: string;
  addedDateStr: string;
  costUsd?: number;
}

export interface InventoryItem {
  id: string;
  ownerId: string;
  category: CategoryType;
  name: string;
  barcode?: string;
  quantity: number;
  unit: UnitType;
  salePrice: number;
  wholesalePrice?: number;
  costPrice: number;
  packName?: string;
  unitsPerPack?: number;
  packPrice?: number;
  imageData?: string;
  imageUrl?: string;
  expirationDate?: string;
  lots?: InventoryLot[];
  qualityTier?: QualityTier;
  createdAtTs?: number;
  lastSoldTs?: number;
  pinnedBestSeller?: boolean;
}

export interface RouteLoadoutItem {
  productId: string;
  name: string;
  category: string;
  unit: UnitType;
  packName?: string;
  unitsPerPack?: number;
  loadedQty: number;
  salePrice: number;
  returnedQty?: number;
}

export interface RouteLoadout {
  id: string;
  ownerId: string;
  status: 'active' | 'closed';
  staffId: string;
  staffName: string;
  staffShift?: StaffShift;
  routeLabel: string;
  openedAtTs: number;
  openedDateStr: string;
  openedTimeStr: string;
  items: RouteLoadoutItem[];
  totalLoadedUsd: number;
  closedAtTs?: number;
  closedDateStr?: string;
  closedTimeStr?: string;
  totalSoldUsd?: number;
  totalReturnedUsd?: number;
  cashCollectedUsd?: number;
  notes?: string;
}

export interface Transaction {
  id: string;
  ownerId: string;
  ts: number;
  dateStr: string;
  timeStr: string;
  description: string;
  amountUsd: number;
  amountBs: number;
  profitUsd: number;
  rate: number;
  type: TransactionType;
  staffName: string;
  staffShift?: StaffShift;
  clientName: string;
  invoiceNo?: string;
  paymentSummary?: string;
  invoiceData?: string;
  receiptPhotoData?: string;
  satisfactionRating?: number;
}

export type CounterfeitBillDenomination = 5 | 10 | 20 | 50 | 100;

export interface CounterfeitBillRecord {
  id: string;
  ownerId: string;
  denomination: CounterfeitBillDenomination;
  serial: string;
  notes?: string;
  reportedBy: string;
  ts: number;
  dateStr: string;
}

export interface FiadoAccount {
  id: string;
  ownerId: string;
  dateStr: string;
  dueDate?: string;
  clientName: string;
  customerPhone?: string;
  description: string;
  amountUsd: number;
  initialAmountUsd?: number;
  paidUsd?: number;
  profitUsd: number;
}

export interface CustomerRecord {
  id: string;
  ownerId: string;
  name: string;
  rif?: string;
  phone?: string;
  address?: string;
  notes?: string;
  updatedAtTs?: number;
}

export type PayableStatus = 'pending' | 'partial' | 'paid';
export type PayableKind = 'supplier' | 'fixed_expense';

export interface SupplierPayable {
  id: string;
  ownerId: string;
  kind?: PayableKind;
  supplierName: string;
  invoiceNo?: string;
  description: string;
  amountUsd: number;
  paidUsd: number;
  dueDate?: string;
  status: PayableStatus;
  notes?: string;
  createdDateStr: string;
}

export type ReturnablePartyType = 'client' | 'supplier';

export interface ReturnableLoan {
  id: string;
  ownerId: string;
  partyType: ReturnablePartyType;
  partyName: string;
  phone?: string;
  itemType: string;
  qtyLoaned: number;
  qtyReturned: number;
  depositUsd?: number;
  dateStr: string;
  notes?: string;
  status: 'pending' | 'returned';
  ts: number;
}

export interface DeliveryZone {
  id: string;
  name: string;
  feeUsd: number;
}

export interface CourierProfile {
  id: string;
  name: string;
  phone: string;
  vehicle?: string;
  active: boolean;
}

export interface StorefrontSettings {
  active: boolean;
  whatsappPhone: string;
  welcomeNote?: string;
  deliveryEnabled: boolean;
  deliveryZones: DeliveryZone[];
  couriers: CourierProfile[];
  nextOrderSeq: number;
}

export type StorefrontOrderStatus = 'recibido' | 'listo' | 'en_camino' | 'entregado' | 'cancelado';

export interface StorefrontOrderItem {
  productId: string;
  name: string;
  category: string;
  unit: UnitType;
  qty: number;
  unitPrice: number;
  subtotal: number;
  note?: string;
  qualityTier?: QualityTier;
}

export interface StorefrontOrder {
  id: string;
  ownerId: string;
  orderCode: string;
  qrToken: string;
  qrLocked: boolean;
  status: StorefrontOrderStatus;
  paymentStatus: 'pago_al_retirar' | 'pagado';
  fulfillmentType: 'pickup' | 'delivery';
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string;
  deliveryZoneName?: string;
  deliveryFeeUsd: number;
  courierId?: string;
  courierName?: string;
  courierPhone?: string;
  courierReconciled?: boolean;
  items: StorefrontOrderItem[];
  subtotalUsd: number;
  totalUsd: number;
  rateSnapshot: number;
  createdAtTs: number;
  dateStr: string;
  timeStr: string;
  deliveredAtTs?: number;
  deliveredBy?: string;
  satisfactionRating?: number;
  notes?: string;
}

export type ShrinkageReason = 'damaged' | 'expired' | 'internal' | 'other';

export interface ShrinkageLog {
  id: string;
  ownerId: string;
  ts: number;
  dateStr: string;
  timeStr: string;
  productId?: string;
  productName: string;
  quantity: number;
  unit: UnitType;
  costUsd: number;
  reason: ShrinkageReason;
  notes?: string;
  staffName: string;
  staffShift?: StaffShift;
}

export interface RestockTask {
  id: string;
  ownerId: string;
  text: string;
  done: boolean;
}

export interface InventoryAudit {
  id: string;
  ownerId: string;
  dateTimeStr: string;
  message: string;
}

export interface RateLog {
  id: string;
  ownerId: string;
  dateStr: string;
  timeStr: string;
  staffName: string;
  staffRole: 'Admin' | 'Cajero';
  staffShift?: StaffShift;
  rate: number;
  reason: string;
}

export interface CartLine {
  productId: string; // inventory doc id, 'unk', or 'c'
  customName: string;
  description: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  unit: UnitType;
  category?: string;
}

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'warning' | 'info';
  text: string;
}

export type EmployeeLedgerEntryType = 'voucher' | 'advance' | 'bonus' | 'payroll_payment';

export interface EmployeeLedgerEntry {
  id: string;
  ownerId: string;
  staffId: string;
  staffName: string;
  entryType: EmployeeLedgerEntryType;
  amountUsd: number;
  amountBs?: number;
  description: string;
  authorizedBy?: string;
  paymentSummary?: string;
  dateStr: string;
  timeStr: string;
  ts: number;
}

export interface EmployeePayrollBalance {
  staff: StaffMember;
  roleLabel: string;
  baseSalaryUsd: number;
  creditLimitUsd: number;
  vouchersUsd: number;
  advancesUsd: number;
  bonusesUsd: number;
  paidUsd: number;
  netOwedUsd: number;
  remainingCreditUsd: number | null;
}

export type CapitalMovementType =
  | 'owner_injection'
  | 'owner_withdrawal'
  | 'inventory_owner_funded'
  | 'inventory_cash_funded'
  | 'petty_cash'
  | 'generator_fuel'
  | 'transport';

export interface CapitalMovement {
  id: string;
  ownerId: string;
  movementType: CapitalMovementType;
  amountUsd: number;
  amountBs?: number;
  description: string;
  partnerName?: string;
  staffName: string;
  dateStr: string;
  timeStr: string;
  ts: number;
}

export interface PartnerShare {
  id: string;
  name: string;
  sharePercent: number;
  contributedUsd?: number;
  phone?: string;
}

export type SecurityCameraPlatform = 'hik_connect' | 'ezviz' | 'dahua' | 'ip_stream' | 'other';

export interface SecurityCameraLink {
  id: string;
  name: string;
  platform: SecurityCameraPlatform;
  url: string;
  notes?: string;
}

