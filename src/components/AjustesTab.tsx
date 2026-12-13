/**
 * ============================================================================
 * [BLOCK 6: Admin, Shifts & Payables (Administración)]
 * Hosts [BLOCK 1: Brand Identity & Mascot], [BLOCK 2: Operational Mode],
 * Fiscal Profile, Bluetooth Printer, Staff & Shifts, Rate Logs & Backups.
 * ============================================================================
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bluetooth,
  BookUser,
  Calendar,
  CheckCircle2,
  Cloud,
  Copy,
  Crown,
  Download,
  FileSpreadsheet,
  FileText,
  Gift,
  GraduationCap,
  HelpCircle,
  KeyRound,
  Mail,
  MessageSquare,
  Palette,
  Pencil,
  Phone,
  Printer,
  Receipt,
  RefreshCw,
  Scale,
  Search,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
  UploadCloud,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { AppUpdateStatus, formatBuildLabel } from '../services/appUpdateService';
import {
  buildEscPosTestBytes,
  connectThermalBluetoothPrinter,
  disconnectThermalBluetoothPrinter,
  isAndroidDevice,
  setThermalPrinterWidth,
  subscribeThermalPrinterStatus,
  ThermalPrinterStatus,
  triggerRawBtPrint,
  writeEscPosBytesToBluetooth,
} from '../services/thermalPrinterService';
import {
  APP_PROMO_MAX_ACCOUNTS,
  APP_PROMO_PRICE_USD,
  APP_REGULAR_PRICE_USD,
  buildReferralLink,
  MAINTENANCE_PRICE_USD,
} from '../services/licenseService';
import {
  encodeSecurityQuestions,
  parseSecurityQuestions,
  SECURITY_QUESTIONS,
} from '../services/recoveryService';
import {
  AppThemeId,
  CustomerRecord,
  HolidayId,
  OperationalMode,
  RateLog,
  StaffMember,
  StaffRole,
  StaffShift,
  SupplierPayable,
} from '../types';
import {
  formatBs,
  formatNum,
  formatUsd,
  getShiftShortLabel,
  normalizeStaffShift,
  nowStr,
  parseNum,
  STAFF_SHIFTS,
} from '../utils/format';
import {
  buildWhatsappUrl,
  encodeFiscalProfile,
  parseFiscalProfile,
} from '../utils/invoiceUtils';
import { BrandingPatch, BrandingStudioPanel } from './blocks/Block1BrandingEngine';
import { ThemeAndHolidaySettingsCard } from './blocks/Block1ThemeAndHolidays';
import { ModeSwitcherPanel } from './blocks/Block2ModeSwitcher';
import { Modal } from './Modal';

interface AjustesTabProps {
  businessName: string;
  logoData?: string;
  mascotName?: string;
  mascotData?: string;
  mascotAlertData?: string;
  mascotActionData?: string;
  mascotCelebrationData?: string;
  opMode: OperationalMode;
  onChangeOpMode: (next: OperationalMode) => Promise<void> | void;
  onSaveBranding: (patch: BrandingPatch) => Promise<void>;
  themeId: AppThemeId;
  onChangeTheme: (id: AppThemeId) => Promise<void> | void;
  holidayAuto: boolean;
  onToggleHolidayAuto: (enabled: boolean) => Promise<void> | void;
  holidayPreview: HolidayId;
  onChangeHolidayPreview: (id: HolidayId) => void;
  effectiveHoliday: HolidayId;
  rate: number;
  currentStaff: StaffMember;
  isLocalMode: boolean;
  isBusinessOwner?: boolean;
  firebaseEmail?: string | null;
  deviceCode: string;
  masterPin: string;
  recoveryData?: string;
  fiscalData?: string;
  rateLogs: RateLog[];
  staff: StaffMember[];
  customers?: CustomerRecord[];
  onUpsertCustomer?: (params: {
    existingId?: string;
    name: string;
    rif?: string;
    phone?: string;
    address?: string;
    notes?: string;
  }) => Promise<void>;
  onDeleteCustomer?: (id: string) => Promise<void>;
  payables?: SupplierPayable[];
  onCreatePayable?: (params: {
    supplierName: string;
    invoiceNo?: string;
    description: string;
    amountUsd: number;
    paidUsd?: number;
    dueDate?: string;
    notes?: string;
  }) => Promise<void>;
  onPayPayable?: (payable: SupplierPayable, paymentUsd: number) => Promise<void>;
  onDeletePayable?: (id: string) => Promise<void>;
  keepSessionOpen: boolean;
  onToggleKeepSession: (next: boolean) => void;
  appUpdateStatus: AppUpdateStatus;
  onCheckUpdate: () => Promise<void>;
  onApplyUpdate: () => Promise<void>;
  onClearRateLogs: (scope: 'before_today' | 'all') => Promise<number>;
  onLinkLocalToCloud: () => Promise<void>;
  onChangeMasterPin: (newPin: string) => Promise<void>;
  onChangeStaffPin: (staffId: string, newPin: string) => Promise<void>;
  onUpdateRecoveryData: (encoded: string) => Promise<void>;
  onUpdateFiscalData: (encoded: string) => Promise<void>;
  onCreateStaff: (
    name: string,
    pin: string,
    role: StaffRole,
    linkedEmail?: string,
    shift?: StaffShift
  ) => Promise<void>;
  onUpdateStaff: (
    staffMember: StaffMember,
    patch: { linkedEmail?: string; shift?: StaffShift; role?: StaffRole }
  ) => Promise<void>;
  onDeleteStaff: (staffId: string) => Promise<void>;
  onBuildBackup: () => string;
  onBuildCsv?: () => string;
  onImportBackup: (rawJson: string) => Promise<void>;
  trainingMode?: boolean;
  onToggleTrainingMode?: (next: boolean) => void;
  onOpenLegal?: (tab: 'privacy' | 'terms') => void;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

export const AjustesTab: React.FC<AjustesTabProps> = ({
  businessName,
  logoData,
  mascotName,
  mascotData,
  mascotAlertData,
  mascotActionData,
  mascotCelebrationData,
  opMode,
  onChangeOpMode,
  onSaveBranding,
  themeId,
  onChangeTheme,
  holidayAuto,
  onToggleHolidayAuto,
  holidayPreview,
  onChangeHolidayPreview,
  effectiveHoliday,
  rate,
  currentStaff,
  isLocalMode,
  isBusinessOwner = true,
  firebaseEmail,
  deviceCode,
  masterPin,
  recoveryData,
  fiscalData,
  rateLogs,
  staff,
  customers = [],
  onUpsertCustomer,
  onDeleteCustomer,
  payables = [],
  onCreatePayable,
  onPayPayable,
  onDeletePayable,
  keepSessionOpen,
  onToggleKeepSession,
  appUpdateStatus,
  onCheckUpdate,
  onApplyUpdate,
  onClearRateLogs,
  onLinkLocalToCloud,
  onChangeMasterPin,
  onChangeStaffPin,
  onUpdateRecoveryData,
  onUpdateFiscalData,
  onCreateStaff,
  onUpdateStaff,
  onDeleteStaff,
  onBuildBackup,
  onBuildCsv,
  onImportBackup,
  trainingMode = false,
  onToggleTrainingMode,
  onOpenLegal,
  onToast,
}) => {
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const [linkingCloud, setLinkingCloud] = useState(false);

  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');

  const [ownOldPin, setOwnOldPin] = useState('');
  const [ownNewPin, setOwnNewPin] = useState('');
  const [ownConfirmPin, setOwnConfirmPin] = useState('');
  const [savingOwnPin, setSavingOwnPin] = useState(false);

  const [editingStaffPinId, setEditingStaffPinId] = useState<string | null>(null);
  const [staffNewPinDraft, setStaffNewPinDraft] = useState('');
  const [editingStaffEmailId, setEditingStaffEmailId] = useState<string | null>(null);
  const [staffEmailDraft, setStaffEmailDraft] = useState('');
  const [editingStaffShiftId, setEditingStaffShiftId] = useState<string | null>(null);
  const [staffShiftDraft, setStaffShiftDraft] = useState<StaffShift>('completo');

  const configuredQuestions = useMemo(() => parseSecurityQuestions(recoveryData), [recoveryData]);
  const [secQ1, setSecQ1] = useState<string>(SECURITY_QUESTIONS[0]);
  const [secA1, setSecA1] = useState('');
  const [secQ2, setSecQ2] = useState<string>(SECURITY_QUESTIONS[1]);
  const [secA2, setSecA2] = useState('');
  const [savingSec, setSavingSec] = useState(false);

  useEffect(() => {
    if (configuredQuestions[0]?.question) {
      setSecQ1(configuredQuestions[0].question);
    }
    if (configuredQuestions[1]?.question) {
      setSecQ2(configuredQuestions[1].question);
    }
  }, [configuredQuestions]);

  const [uName, setUName] = useState('');
  const [uPass, setUPass] = useState('');
  const [uRole, setURole] = useState<StaffRole>('cajero');
  const [uShift, setUShift] = useState<StaffShift>('manana');
  const [uEmail, setUEmail] = useState('');

  const [backupText, setBackupText] = useState('');
  const [importing, setImporting] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{
    rawJson: string;
    sourceLabel: string;
    invCount: number;
    txCount: number;
    fiCount: number;
    custCount: number;
    payCount: number;
    drwCount: number;
    loadoutCount: number;
    totalEntities: number;
  } | null>(null);

  const [clearScopePending, setClearScopePending] = useState<'before_today' | 'all' | null>(null);
  const [clearMasterPin, setClearMasterPin] = useState('');
  const [clearingLogs, setClearingLogs] = useState(false);

  // [BLOCK 6] Cuentas por Pagar (Proveedores)
  const [paySupplier, setPaySupplier] = useState('');
  const [payInvoiceNo, setPayInvoiceNo] = useState('');
  const [payDesc, setPayDesc] = useState('');
  const [payAmountStr, setPayAmountStr] = useState('');
  const [payPaidStr, setPayPaidStr] = useState('');
  const [payDueDate, setPayDueDate] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [savingPayable, setSavingPayable] = useState(false);
  const [payableFilter, setPayableFilter] = useState<'pending' | 'paid' | 'all'>('pending');
  const [abonoPayableId, setAbonoPayableId] = useState<string | null>(null);
  const [abonoPayableStr, setAbonoPayableStr] = useState('');
  const [payingPayableId, setPayingPayableId] = useState<string | null>(null);

  // [BLOCK 5/6] Directorio de Clientes CRM
  const [custSearch, setCustSearch] = useState('');
  const [editingCustId, setEditingCustId] = useState<string | undefined>(undefined);
  const [custName, setCustName] = useState('');
  const [custRif, setCustRif] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custNotes, setCustNotes] = useState('');
  const [savingCustomer, setSavingCustomer] = useState(false);

  const parsedFiscal = useMemo(() => parseFiscalProfile(fiscalData), [fiscalData]);
  const [fiscRif, setFiscRif] = useState(parsedFiscal.rif);
  const [fiscAddress, setFiscAddress] = useState(parsedFiscal.address);
  const [fiscPhone, setFiscPhone] = useState(parsedFiscal.phone);
  const [fiscEmergencyPhone, setFiscEmergencyPhone] = useState(parsedFiscal.emergencyPhone || '');
  const [fiscEmail, setFiscEmail] = useState(parsedFiscal.email);
  const [fiscIvaStr, setFiscIvaStr] = useState(String(parsedFiscal.ivaPercent || 0));

  const [printerStatus, setPrinterStatus] = useState<ThermalPrinterStatus | null>(null);
  const [connectingPrinter, setConnectingPrinter] = useState(false);
  const [testingPrinter, setTestingPrinter] = useState(false);

  useEffect(() => {
    return subscribeThermalPrinterStatus(setPrinterStatus);
  }, []);
  const [fiscPrefix, setFiscPrefix] = useState(parsedFiscal.controlPrefix || '00-');
  const [fiscFooter, setFiscFooter] = useState(parsedFiscal.footerNote || '¡Gracias por su compra!');
  const [savingFiscal, setSavingFiscal] = useState(false);

  useEffect(() => {
    setFiscRif(parsedFiscal.rif);
    setFiscAddress(parsedFiscal.address);
    setFiscPhone(parsedFiscal.phone);
    setFiscEmergencyPhone(parsedFiscal.emergencyPhone || '');
    setFiscEmail(parsedFiscal.email);
    setFiscIvaStr(String(parsedFiscal.ivaPercent || 0));
    setFiscPrefix(parsedFiscal.controlPrefix || '00-');
    setFiscFooter(parsedFiscal.footerNote || '¡Gracias por su compra!');
  }, [parsedFiscal]);

  const todayDt = nowStr().dt;
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const oldLogsCount = rateLogs.filter((l) => l.dateStr !== todayDt).length;

  const payablesSummary = useMemo(() => {
    let totalDebtUsd = 0;
    let pendingCount = 0;
    let overdueCount = 0;
    for (const p of payables) {
      const rem = Math.max(0, +(p.amountUsd - p.paidUsd).toFixed(2));
      if (p.status !== 'paid' && rem > 0.009) {
        totalDebtUsd += rem;
        pendingCount++;
        if (p.dueDate && p.dueDate < todayIso) {
          overdueCount++;
        }
      }
    }
    return {
      totalDebtUsd: +totalDebtUsd.toFixed(2),
      pendingCount,
      overdueCount,
    };
  }, [payables, todayIso]);

  const filteredPayables = useMemo(() => {
    if (payableFilter === 'pending') {
      return payables.filter((p) => p.status !== 'paid');
    }
    if (payableFilter === 'paid') {
      return payables.filter((p) => p.status === 'paid');
    }
    return payables;
  }, [payables, payableFilter]);

  const filteredCustomers = useMemo(() => {
    const q = custSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.rif || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q)
    );
  }, [customers, custSearch]);

  const handleLinkToCloudClick = async () => {
    setLinkingCloud(true);
    try {
      await onLinkLocalToCloud();
    } finally {
      setLinkingCloud(false);
    }
  };

  const handleSaveSecurityQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (secA1.trim().length < 2) {
      onToast('error', 'Escribe la respuesta a la Pregunta 1 (mínimo 2 caracteres)');
      return;
    }
    const encoded = encodeSecurityQuestions([
      { question: secQ1, answer: secA1 },
      ...(secA2.trim() ? [{ question: secQ2, answer: secA2 }] : []),
    ]);
    if (!encoded) {
      onToast('error', 'Completa al menos una pregunta de seguridad');
      return;
    }
    setSavingSec(true);
    try {
      await onUpdateRecoveryData(encoded);
      setSecA1('');
      setSecA2('');
    } finally {
      setSavingSec(false);
    }
  };

  const handleUpdateMasterPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (oldPin !== masterPin) {
      onToast('error', 'Clave actual incorrecta');
      return;
    }
    if (!newPin.trim()) {
      onToast('error', 'Escribe la nueva clave');
      return;
    }
    await onChangeMasterPin(newPin.trim());
    setOldPin('');
    setNewPin('');
  };

  const handleUpdateOwnAccessPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ownOldPin !== currentStaff.pin) {
      onToast('error', 'Tu contraseña actual no coincide');
      return;
    }
    if (ownNewPin.trim().length < 2) {
      onToast('error', 'La nueva contraseña debe tener al menos 2 caracteres');
      return;
    }
    if (ownNewPin.trim() !== ownConfirmPin.trim()) {
      onToast('error', 'Las contraseñas nuevas no coinciden');
      return;
    }
    setSavingOwnPin(true);
    try {
      await onChangeStaffPin(currentStaff.id, ownNewPin.trim());
      setOwnOldPin('');
      setOwnNewPin('');
      setOwnConfirmPin('');
    } finally {
      setSavingOwnPin(false);
    }
  };

  const handleSaveStaffPinInline = async (staffId: string) => {
    if (staffNewPinDraft.trim().length < 2) {
      onToast('error', 'La nueva clave debe tener al menos 2 caracteres');
      return;
    }
    await onChangeStaffPin(staffId, staffNewPinDraft.trim());
    setEditingStaffPinId(null);
    setStaffNewPinDraft('');
  };

  const handleSaveStaffEmailInline = async (staffMember: StaffMember) => {
    const clean = staffEmailDraft.trim().toLowerCase();
    if (clean && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      onToast('error', 'Ingresa un correo electrónico válido o déjalo vacío para quitarlo');
      return;
    }
    await onUpdateStaff(staffMember, { linkedEmail: clean });
    setEditingStaffEmailId(null);
    setStaffEmailDraft('');
  };

  const handleSaveStaffShiftInline = async (staffMember: StaffMember) => {
    await onUpdateStaff(staffMember, { shift: staffShiftDraft });
    setEditingStaffShiftId(null);
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uName.trim() || !uPass.trim()) {
      onToast('error', 'Completa nombre y clave');
      return;
    }
    const cleanEmail = uEmail.trim().toLowerCase();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      onToast('error', 'El correo Google del usuario no es válido');
      return;
    }
    try {
      await onCreateStaff(uName.trim(), uPass.trim(), uRole, cleanEmail || undefined, uShift);
      setUName('');
      setUPass('');
      setUEmail('');
    } catch {
      // handled by caller toast
    }
  };

  const handleCopyBackup = async () => {
    const json = onBuildBackup();
    setBackupText(json);
    try {
      await navigator.clipboard.writeText(json);
      onToast('success', 'Respaldo copiado al portapapeles');
    } catch {
      onToast('info', 'Respaldo generado en el cuadro; cópialo manualmente.');
    }
  };

  const handleDownloadBackup = () => {
    const json = onBuildBackup();
    setBackupText(json);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mi-negocio-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('success', 'Archivo de respaldo descargado');
  };

  const handleDownloadExcelCsv = () => {
    if (!onBuildCsv) return;
    const csv = onBuildCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mi-negocio-excel-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('success', 'Reporte Excel (.CSV) descargado');
  };

  const prepareBackupPreview = (rawText: string, sourceLabel: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      onToast('error', 'Pega el código JSON o carga un archivo .JSON primero');
      return null;
    }
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') {
        onToast('error', 'El respaldo no tiene una estructura JSON válida');
        return null;
      }
      const invCount = Array.isArray(parsed.iv) ? parsed.iv.length : 0;
      const txCount = Array.isArray(parsed.tx) ? parsed.tx.length : 0;
      const fiCount = Array.isArray(parsed.fi) ? parsed.fi.length : 0;
      const custCount = Array.isArray(parsed.cust) ? parsed.cust.length : 0;
      const payCount = Array.isArray(parsed.pay) ? parsed.pay.length : 0;
      const drwCount = Array.isArray(parsed.drw) ? parsed.drw.length : 0;
      const loadoutCount = Array.isArray(parsed.rlLoadouts) ? parsed.rlLoadouts.length : 0;
      const shkCount = Array.isArray(parsed.shk) ? parsed.shk.length : 0;
      const tkCount = Array.isArray(parsed.tk) ? parsed.tk.length : 0;
      const rlCount = Array.isArray(parsed.rl) ? parsed.rl.length : 0;
      const hasRecognized =
        Array.isArray(parsed.iv) ||
        Array.isArray(parsed.tx) ||
        Array.isArray(parsed.fi) ||
        Array.isArray(parsed.cust) ||
        Array.isArray(parsed.pay) ||
        Array.isArray(parsed.shk) ||
        Array.isArray(parsed.tk) ||
        Array.isArray(parsed.rl) ||
        Array.isArray(parsed.drw) ||
        Array.isArray(parsed.rlLoadouts);

      if (!hasRecognized) {
        onToast('error', 'El código de respaldo no coincide con el formato de Mi Negocio');
        return null;
      }

      return {
        rawJson: trimmed,
        sourceLabel,
        invCount,
        txCount,
        fiCount,
        custCount,
        payCount,
        drwCount,
        loadoutCount,
        totalEntities:
          invCount +
          txCount +
          fiCount +
          custCount +
          payCount +
          drwCount +
          loadoutCount +
          shkCount +
          tkCount +
          rlCount,
      };
    } catch {
      onToast('error', 'El archivo o texto pegado no es un JSON válido');
      return null;
    }
  };

  const handleRestoreBackup = () => {
    const preview = prepareBackupPreview(backupText, 'Código JSON pegado');
    if (preview) {
      setPendingRestore(preview);
    }
  };

  const handleRestoreBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      if (!text.trim()) {
        onToast('error', 'El archivo seleccionado está vacío');
        return;
      }
      setBackupText(text);
      const preview = prepareBackupPreview(text, file.name);
      if (preview) {
        setPendingRestore(preview);
      }
    } catch {
      onToast('error', 'No se pudo leer el archivo .JSON seleccionado');
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!pendingRestore) return;
    setImporting(true);
    try {
      await onImportBackup(pendingRestore.rawJson);
      setBackupText('');
      setPendingRestore(null);
    } finally {
      setImporting(false);
    }
  };

  const scrollToBlock = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      {/* Quick-jump navigation across modular blocks */}
      <nav
        aria-label="Secciones de Ajustes"
        className="lg:col-span-2 flex items-center gap-1.5 overflow-x-auto pb-1"
      >
        {[
          ...(isBusinessOwner ? [{ id: 'block-1-branding', label: 'Marca y Mascota' }] : []),
          { id: 'block-1-appearance', label: 'Apariencia' },
          { id: 'block-2-opmode', label: 'Modo de Operación' },
          ...(onCreatePayable ? [{ id: 'block-6-payables', label: 'Cuentas por Pagar' }] : []),
          ...(onUpsertCustomer ? [{ id: 'ajustes-customers', label: 'Clientes CRM' }] : []),
          ...(isBusinessOwner ? [{ id: 'ajustes-fiscal', label: 'Facturación' }] : []),
          { id: 'ajustes-printer', label: 'Impresora' },
          { id: 'ajustes-staff', label: 'Personal y Turnos' },
          { id: 'ajustes-backup', label: 'Respaldos' },
        ].map((sec) => (
          <button
            key={sec.id}
            type="button"
            onClick={() => scrollToBlock(sec.id)}
            className="min-h-[36px] px-3 py-1.5 rounded-xl border theme-btn-outline text-xs font-semibold whitespace-nowrap shrink-0 tap-feedback"
          >
            {sec.label}
          </button>
        ))}
      </nav>

      {/* [BLOCK 1: Brand Identity & Mascot Engine] */}
      {isBusinessOwner && (
        <div className="lg:col-span-2">
          <BrandingStudioPanel
            businessName={businessName}
            logoData={logoData}
            mascotName={mascotName}
            mascotData={mascotData}
            mascotAlertData={mascotAlertData}
            mascotActionData={mascotActionData}
            mascotCelebrationData={mascotCelebrationData}
            onSaveBranding={onSaveBranding}
            onToast={onToast}
          />
        </div>
      )}

      {/* [BLOCK 1: Appearance, Themes & Holidays] */}
      <div
        id="block-1-appearance"
        className="surface-card rounded-2xl p-4 sm:p-5 space-y-3 lg:col-span-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-blue-600 shrink-0" />
            <h2 className="text-base font-bold text-slate-900">
              Apariencia, Temas y Festividades
            </h2>
          </div>
          {!isBusinessOwner && (
            <span className="text-[11px] font-medium text-slate-500">
              Preferencia visual aplicada en este dispositivo
            </span>
          )}
        </div>
        <ThemeAndHolidaySettingsCard
          themeId={themeId}
          onChangeTheme={(id) => void onChangeTheme(id)}
          holidayAuto={holidayAuto}
          onToggleHolidayAuto={(enabled) => void onToggleHolidayAuto(enabled)}
          holidayPreview={holidayPreview}
          onChangeHolidayPreview={onChangeHolidayPreview}
          effectiveHoliday={effectiveHoliday}
        />
      </div>

      {/* [BLOCK 2: Operational Mode Switcher] */}
      <div className="lg:col-span-2">
        <ModeSwitcherPanel
          opMode={opMode}
          onChangeMode={(next) => void onChangeOpMode(next)}
          canSyncCloudDefault={isBusinessOwner && !isLocalMode}
        />
      </div>

      {/* Modo Capacitación / Prueba (Staff Sandbox) */}
      {onToggleTrainingMode && (
        <div
          id="block-1-training-mode"
          className={`surface-card rounded-2xl p-4 sm:p-5 space-y-3 lg:col-span-2 border ${
            trainingMode ? 'border-amber-400 ring-2 ring-amber-400/40' : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                <GraduationCap className="w-5 h-5 text-amber-600" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Modo Capacitación / Prueba (Staff)
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                      trainingMode
                        ? 'bg-amber-500 text-white'
                        : 'bg-[var(--bg-card-muted)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                    }`}
                  >
                    {trainingMode ? 'Activo (Simulador)' : 'Inactivo'}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed mt-1">
                  Crea una copia segura en memoria de tu inventario, caja y fiados para que nuevos cajeros practiquen ventas, escáner, pagos mixtos, vueltos y abonos sin alterar los datos reales ni la nube.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onToggleTrainingMode(!trainingMode)}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 tap-feedback ${
                trainingMode
                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                  : 'theme-btn-primary'
              }`}
            >
              {trainingMode ? 'Salir de Capacitación' : 'Iniciar Capacitación'}
            </button>
          </div>
        </div>
      )}

      {/* [BLOCK 6: Supplier Payables (Cuentas por Pagar)] */}
      {onCreatePayable && (
        <div
          id="block-6-payables"
          className="surface-card rounded-2xl p-4 sm:p-5 space-y-4 lg:col-span-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-blue-600 shrink-0" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Cuentas por Pagar a Proveedores
                </h2>
                <p className="text-xs text-slate-500">
                  Controla facturas a crédito de distribuidores, abonos y fechas de vencimiento.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-right">
                <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                  Deuda Pendiente ({payablesSummary.pendingCount})
                </p>
                <p className="text-sm font-extrabold font-mono-num text-slate-900">
                  {formatUsd(payablesSummary.totalDebtUsd)}{' '}
                  <span className="text-xs font-semibold text-slate-500">
                    ({formatBs(payablesSummary.totalDebtUsd, rate)})
                  </span>
                </p>
              </div>
              {payablesSummary.overdueCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{payablesSummary.overdueCount} vencida(s)</span>
                </span>
              )}
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!paySupplier.trim()) {
                onToast('error', 'Ingresa el nombre del proveedor');
                return;
              }
              const amt = parseNum(payAmountStr);
              if (!amt || amt <= 0) {
                onToast('error', 'Ingresa el monto total de la factura en $');
                return;
              }
              const paid = Math.max(0, Math.min(amt, parseNum(payPaidStr)));
              setSavingPayable(true);
              try {
                await onCreatePayable({
                  supplierName: paySupplier.trim(),
                  invoiceNo: payInvoiceNo.trim() || undefined,
                  description: payDesc.trim() || 'Mercancía / Factura',
                  amountUsd: amt,
                  paidUsd: paid,
                  dueDate: payDueDate || undefined,
                  notes: payNotes.trim() || undefined,
                });
                setPaySupplier('');
                setPayInvoiceNo('');
                setPayDesc('');
                setPayAmountStr('');
                setPayPaidStr('');
                setPayDueDate('');
                setPayNotes('');
              } finally {
                setSavingPayable(false);
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs bg-slate-50/80 border border-slate-200 rounded-xl p-3"
          >
            <div className="sm:col-span-4 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">Proveedor *</label>
              <input
                type="text"
                value={paySupplier}
                onChange={(e) => setPaySupplier(e.target.value)}
                maxLength={80}
                placeholder="Ej. Distribuidora Polar"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">N° Factura</label>
              <input
                type="text"
                value={payInvoiceNo}
                onChange={(e) => setPayInvoiceNo(e.target.value)}
                maxLength={32}
                placeholder="FAC-104"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-6 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">Concepto / Mercancía</label>
              <input
                type="text"
                value={payDesc}
                onChange={(e) => setPayDesc(e.target.value)}
                maxLength={200}
                placeholder="Ej. 20 bultos de harina y aceite"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">Monto Total ($) *</label>
              <input
                type="text"
                inputMode="decimal"
                value={payAmountStr}
                onChange={(e) => setPayAmountStr(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-mono-num font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">Abono Inicial ($)</label>
              <input
                type="text"
                inputMode="decimal"
                value={payPaidStr}
                onChange={(e) => setPayPaidStr(e.target.value)}
                placeholder="0.00"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">Fecha Vencimiento</label>
              <input
                type="date"
                value={payDueDate}
                onChange={(e) => setPayDueDate(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">Notas (opcional)</label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                maxLength={200}
                placeholder="Ej. Pagar los viernes"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-12 flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="inline-flex items-center gap-1 p-1 theme-pill-group rounded-xl">
                {([
                  { id: 'pending', label: 'Pendientes' },
                  { id: 'paid', label: 'Pagadas' },
                  { id: 'all', label: 'Todas' },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPayableFilter(tab.id)}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold ${
                      payableFilter === tab.id ? 'theme-pill-active' : 'theme-pill'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={savingPayable}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>{savingPayable ? 'Guardando…' : 'Registrar Cuenta por Pagar'}</span>
              </button>
            </div>
          </form>

          {filteredPayables.length === 0 ? (
            <p className="text-xs text-slate-500 py-3 text-center">
              {payableFilter === 'pending'
                ? 'No hay facturas pendientes por pagar a proveedores.'
                : 'Sin registros en esta vista.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto pr-1">
              {filteredPayables.map((p) => {
                const remaining = Math.max(0, +(p.amountUsd - p.paidUsd).toFixed(2));
                const isOverdue = Boolean(
                  p.status !== 'paid' && remaining > 0.009 && p.dueDate && p.dueDate < todayIso
                );
                const isAbonoOpen = abonoPayableId === p.id;
                return (
                  <div key={p.id} className="py-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm text-slate-900">{p.supplierName}</span>
                          {p.invoiceNo && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono-num text-[10px] font-semibold">
                              #{p.invoiceNo}
                            </span>
                          )}
                          {p.status === 'paid' ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Pagada
                            </span>
                          ) : isOverdue ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-bold">
                              <AlertTriangle className="w-3 h-3" />
                              Vencida ({p.dueDate})
                            </span>
                          ) : p.status === 'partial' ? (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                              Abono parcial
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">
                              Pendiente
                            </span>
                          )}
                        </div>
                        <p className="text-slate-700">{p.description}</p>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          <span>Registrada: {p.createdDateStr}</span>
                          {p.dueDate && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              Vence: {p.dueDate}
                            </span>
                          )}
                          {p.notes && <span>· {p.notes}</span>}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <div className="text-right">
                          <p className="font-mono-num font-extrabold text-sm text-slate-900">
                            {p.status === 'paid' ? formatUsd(p.amountUsd) : `Debe: ${formatUsd(remaining)}`}
                          </p>
                          <p className="text-[11px] font-mono-num text-slate-500">
                            Total: {formatUsd(p.amountUsd)} · Pagado: {formatUsd(p.paidUsd)}
                          </p>
                          {p.status !== 'paid' && rate > 0 && (
                            <p className="text-[10.5px] font-mono-num text-blue-700 font-semibold">
                              {formatBs(remaining, rate)}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {p.status !== 'paid' && onPayPayable && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  if (isAbonoOpen) {
                                    setAbonoPayableId(null);
                                    setAbonoPayableStr('');
                                  } else {
                                    setAbonoPayableId(p.id);
                                    setAbonoPayableStr(String(remaining));
                                  }
                                }}
                                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 transition-colors"
                              >
                                Abonar
                              </button>
                              <button
                                type="button"
                                disabled={payingPayableId === p.id}
                                onClick={async () => {
                                  setPayingPayableId(p.id);
                                  try {
                                    await onPayPayable(p, remaining);
                                    setAbonoPayableId(null);
                                  } finally {
                                    setPayingPayableId(null);
                                  }
                                }}
                                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100 disabled:opacity-60 transition-colors"
                              >
                                Pagar todo
                              </button>
                            </>
                          )}
                          {onDeletePayable && (
                            <button
                              type="button"
                              onClick={() => void onDeletePayable(p.id)}
                              aria-label={`Eliminar cuenta ${p.supplierName}`}
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {isAbonoOpen && onPayPayable && p.status !== 'paid' && (
                      <div className="flex flex-wrap items-center gap-2 bg-emerald-50/70 border border-emerald-200 rounded-xl p-2.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={abonoPayableStr}
                          onChange={(e) => setAbonoPayableStr(e.target.value)}
                          placeholder="Monto abono $"
                          className="w-32 min-h-[36px] px-2.5 py-1 rounded-lg border border-emerald-300 bg-white font-mono-num text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                        <button
                          type="button"
                          disabled={payingPayableId === p.id}
                          onClick={async () => {
                            const val = parseNum(abonoPayableStr);
                            if (!val || val <= 0) {
                              onToast('error', 'Ingresa un abono mayor a 0');
                              return;
                            }
                            setPayingPayableId(p.id);
                            try {
                              await onPayPayable(p, Math.min(remaining, val));
                              setAbonoPayableId(null);
                              setAbonoPayableStr('');
                            } finally {
                              setPayingPayableId(null);
                            }
                          }}
                          className="min-h-[36px] px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {payingPayableId === p.id ? 'Guardando…' : 'Confirmar Abono'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAbonoPayableId(null);
                            setAbonoPayableStr('');
                          }}
                          className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* [BLOCK 5/6: Directorio de Clientes CRM] */}
      {onUpsertCustomer && (
        <div
          id="ajustes-customers"
          className="surface-card rounded-2xl p-4 sm:p-5 space-y-4 lg:col-span-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookUser className="w-4 h-4 text-blue-600 shrink-0" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Directorio de Clientes CRM ({customers.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Guarda RIF/Cédula, WhatsApp y dirección para autocompletar en Caja y Fiados al instante.
                </p>
              </div>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={custSearch}
                onChange={(e) => setCustSearch(e.target.value)}
                placeholder="Buscar cliente, RIF o teléfono…"
                className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!custName.trim()) {
                onToast('error', 'Ingresa el nombre del cliente');
                return;
              }
              setSavingCustomer(true);
              try {
                await onUpsertCustomer({
                  existingId: editingCustId,
                  name: custName.trim(),
                  rif: custRif.trim() || undefined,
                  phone: custPhone.trim() || undefined,
                  address: custAddress.trim() || undefined,
                  notes: custNotes.trim() || undefined,
                });
                setEditingCustId(undefined);
                setCustName('');
                setCustRif('');
                setCustPhone('');
                setCustAddress('');
                setCustNotes('');
              } finally {
                setSavingCustomer(false);
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs bg-slate-50/80 border border-slate-200 rounded-xl p-3"
          >
            <div className="sm:col-span-4 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                Nombre / Razón Social *
              </label>
              <input
                type="text"
                value={custName}
                onChange={(e) => setCustName(e.target.value)}
                maxLength={80}
                placeholder="Ej. María González"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-4 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">Cédula / RIF</label>
              <input
                type="text"
                value={custRif}
                onChange={(e) => setCustRif(e.target.value)}
                maxLength={32}
                placeholder="Ej. V-18456123"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-4 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">Teléfono / WhatsApp</label>
              <input
                type="tel"
                value={custPhone}
                onChange={(e) => setCustPhone(e.target.value)}
                maxLength={32}
                placeholder="Ej. 0414-1234567"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-6 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">Dirección (opcional)</label>
              <input
                type="text"
                value={custAddress}
                onChange={(e) => setCustAddress(e.target.value)}
                maxLength={240}
                placeholder="Sector, calle o referencia de entrega"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-6 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">Notas / Preferencias</label>
              <input
                type="text"
                value={custNotes}
                onChange={(e) => setCustNotes(e.target.value)}
                maxLength={240}
                placeholder="Ej. Compra al mayor los lunes"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-12 flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={savingCustomer}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors"
              >
                <BookUser className="w-3.5 h-3.5" />
                <span>
                  {savingCustomer
                    ? 'Guardando…'
                    : editingCustId
                    ? 'Guardar Cambios del Cliente'
                    : 'Agregar Cliente al Directorio'}
                </span>
              </button>
              {editingCustId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCustId(undefined);
                    setCustName('');
                    setCustRif('');
                    setCustPhone('');
                    setCustAddress('');
                    setCustNotes('');
                  }}
                  className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                >
                  Cancelar edición
                </button>
              )}
            </div>
          </form>

          {filteredCustomers.length === 0 ? (
            <p className="text-xs text-slate-500 py-3 text-center">
              {custSearch.trim()
                ? 'Ningún cliente coincide con tu búsqueda.'
                : 'Aún no hay clientes guardados en tu directorio CRM.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto pr-1">
              {filteredCustomers.map((c) => (
                <div
                  key={c.id}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900">{c.name}</span>
                      {c.rif && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono-num text-[10.5px] font-semibold">
                          {c.rif}
                        </span>
                      )}
                      {c.phone && (
                        <span className="inline-flex items-center gap-1 text-slate-600 font-mono-num text-[11px]">
                          <Phone className="w-3 h-3 text-emerald-600" />
                          {c.phone}
                        </span>
                      )}
                    </div>
                    {(c.address || c.notes) && (
                      <p className="text-[11px] text-slate-500 truncate max-w-xl">
                        {[c.address, c.notes].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {c.phone && (
                      <a
                        href={buildWhatsappUrl(
                          c.phone,
                          `Hola ${c.name}, te saludamos de ${businessName}.`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[32px] px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold hover:bg-emerald-100 inline-flex items-center gap-1"
                      >
                        <MessageSquare className="w-3 h-3" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCustId(c.id);
                        setCustName(c.name);
                        setCustRif(c.rif || '');
                        setCustPhone(c.phone || '');
                        setCustAddress(c.address || '');
                        setCustNotes(c.notes || '');
                        scrollToBlock('ajustes-customers');
                      }}
                      aria-label={`Editar ${c.name}`}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-50 inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Editar</span>
                    </button>
                    {onDeleteCustomer && (
                      <button
                        type="button"
                        onClick={() => void onDeleteCustomer(c.id)}
                        aria-label={`Eliminar ${c.name}`}
                        className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Vincular Correo Google y Subir/Fusionar desde Modo Sin Conexión */}
      {isLocalMode && (
        <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4 sm:p-5 space-y-3 lg:col-span-2">
          <div className="flex items-center gap-2">
            <UploadCloud className="w-5 h-5 text-blue-600 shrink-0" />
            <h2 className="text-base font-bold text-slate-900">
              Vincular Correo Google y Subir / Fusionar a la Nube
            </h2>
          </div>
          <p className="text-xs text-slate-700 leading-relaxed">
            Ahora estás en <strong>Modo Sin Conexión</strong> (solo guardado en este equipo). Si deseas respaldar tus inventarios, ventas y fiados en la nube o usar el portal multi-acceso desde una PC y tu teléfono, vincula tu cuenta Google aquí. Si esa cuenta ya tenía un negocio, los datos se fusionarán sin duplicarse.
          </p>
          <button
            type="button"
            disabled={linkingCloud}
            onClick={handleLinkToCloudClick}
            className="min-h-[46px] px-4 py-2.5 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60 transition-colors"
          >
            <Cloud className="w-4 h-4 shrink-0" />
            <span>
              {linkingCloud
                ? 'Vinculando y subiendo datos…'
                : 'Vincular Correo Google y Sincronizar Ahora'}
            </span>
          </button>
        </div>
      )}

      {/* 1. Datos del Negocio para Facturas (Fiscal y POS) — Prioridad atención al cliente */}
      {isBusinessOwner && (
        <div
          id="ajustes-fiscal"
          className="surface-card rounded-2xl p-4 sm:p-5 space-y-3 lg:col-span-2"
        >
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-blue-600 shrink-0" />
            <h2 className="text-base font-bold text-slate-900">
              Datos del Negocio para Facturas (Ticket POS y Factura Fiscal)
            </h2>
          </div>
          <p className="text-xs text-slate-600">
            Estos datos aparecerán en la vista previa y los PDF de tus facturas (Ticket de punto de venta, Factura fiscal tamaño carta y Cuadre de caja).
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingFiscal(true);
              try {
                const encoded = encodeFiscalProfile({
                  rif: fiscRif,
                  address: fiscAddress,
                  phone: fiscPhone,
                  emergencyPhone: fiscEmergencyPhone,
                  email: fiscEmail,
                  ivaPercent: Math.max(0, Math.min(50, Number(fiscIvaStr.replace(',', '.')) || 0)),
                  controlPrefix: fiscPrefix || '00-',
                  footerNote: fiscFooter || '¡Gracias por su compra!',
                });
                await onUpdateFiscalData(encoded);
              } finally {
                setSavingFiscal(false);
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs"
          >
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                RIF / Cédula del Negocio
              </label>
              <input
                type="text"
                value={fiscRif}
                onChange={(e) => setFiscRif(e.target.value)}
                maxLength={32}
                placeholder="Ej. J-12345678-9"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                Teléfono / WhatsApp
              </label>
              <input
                type="text"
                value={fiscPhone}
                onChange={(e) => setFiscPhone(e.target.value)}
                maxLength={40}
                placeholder="Ej. 0414-1234567"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                Tlf. Emergencia / Alertas
              </label>
              <input
                type="text"
                value={fiscEmergencyPhone}
                onChange={(e) => setFiscEmergencyPhone(e.target.value)}
                maxLength={32}
                placeholder="Ej. 0414-9998877 (Dueño)"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                Correo (opcional)
              </label>
              <input
                type="text"
                value={fiscEmail}
                onChange={(e) => setFiscEmail(e.target.value)}
                maxLength={80}
                placeholder="Ej. ventas@minegocio.com"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-12 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                Domicilio Fiscal / Dirección / Sucursal
              </label>
              <input
                type="text"
                value={fiscAddress}
                onChange={(e) => setFiscAddress(e.target.value)}
                maxLength={240}
                placeholder="Ej. Av. Bolívar, Edif. Centro, Local 2, Caracas"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                % IVA por defecto
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={fiscIvaStr}
                onChange={(e) => setFiscIvaStr(e.target.value)}
                placeholder="0 ó 16"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                Prefijo N° Control
              </label>
              <input
                type="text"
                value={fiscPrefix}
                onChange={(e) => setFiscPrefix(e.target.value)}
                maxLength={16}
                placeholder="00-"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-6 space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                Nota / Pie de factura
              </label>
              <input
                type="text"
                value={fiscFooter}
                onChange={(e) => setFiscFooter(e.target.value)}
                maxLength={200}
                placeholder="¡Gracias por su compra!"
                className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-12 pt-1">
              <button
                type="submit"
                disabled={savingFiscal}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60 transition-colors"
              >
                {savingFiscal ? 'Guardando datos…' : 'Guardar Datos de Facturación'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 2. Impresora Térmica Bluetooth (58mm / 80mm) — Prioridad despacho en mostrador */}
      <div
        id="ajustes-printer"
        className="surface-card rounded-2xl p-4 sm:p-5 space-y-3 lg:col-span-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Printer className="w-4 h-4 text-blue-600 shrink-0" />
            <h2 className="text-base font-bold text-slate-900">
              Impresora Térmica Bluetooth (ESC/POS · 58mm / 80mm)
            </h2>
          </div>
          <span
            className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
              printerStatus?.connected
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {printerStatus?.connected
              ? `Conectada: ${printerStatus.deviceName || 'Impresora BT'}`
              : printerStatus?.deviceName
              ? `Última: ${printerStatus.deviceName} (Desconectada)`
              : 'Sin conectar'}
          </span>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Conecta impresoras térmicas portátiles Bluetooth BLE directamente desde Android/Chrome o usa RawBT como respaldo para modelos Bluetooth Clásico.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 theme-pill-group rounded-xl text-xs font-semibold">
            {([58, 80] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setThermalPrinterWidth(w)}
                className={`min-h-[36px] px-3 py-1 rounded-lg whitespace-nowrap ${
                  (printerStatus?.paperWidth || 58) === w
                    ? 'theme-pill-active'
                    : 'theme-pill'
                }`}
              >
                Papel {w}mm
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={connectingPrinter}
            onClick={async () => {
              setConnectingPrinter(true);
              try {
                const res = await connectThermalBluetoothPrinter();
                onToast(res.ok ? 'success' : 'warning', res.message);
              } finally {
                setConnectingPrinter(false);
              }
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-xl theme-btn-primary text-xs font-semibold disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Bluetooth className="w-4 h-4 text-sky-200" />
            <span>
              {connectingPrinter
                ? 'Buscando…'
                : printerStatus?.connected
                ? 'Cambiar Impresora'
                : 'Conectar Bluetooth'}
            </span>
          </button>

          <button
            type="button"
            disabled={testingPrinter}
            onClick={async () => {
              const width = printerStatus?.paperWidth || 58;
              const bytes = buildEscPosTestBytes('MI NEGOCIO', width);
              if (printerStatus?.connected) {
                setTestingPrinter(true);
                try {
                  const res = await writeEscPosBytesToBluetooth(bytes);
                  onToast(res.ok ? 'success' : 'error', res.message);
                } finally {
                  setTestingPrinter(false);
                }
              } else if (isAndroidDevice() && triggerRawBtPrint(bytes)) {
                onToast('info', `Enviando ticket de prueba ${width}mm a RawBT`);
              } else {
                onToast('warning', 'Conecta primero tu impresora Bluetooth para imprimir la prueba.');
              }
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border theme-btn-outline text-xs font-semibold disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>{testingPrinter ? 'Imprimiendo…' : 'Imprimir Prueba'}</span>
          </button>

          {printerStatus?.connected && (
            <button
              type="button"
              onClick={() => {
                disconnectThermalBluetoothPrinter();
                onToast('info', 'Impresora Bluetooth desconectada');
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 whitespace-nowrap transition-colors"
            >
              Desconectar
            </button>
          )}
        </div>
      </div>

      {/* 3. Persistencia de Sesión en este Dispositivo — Rapidez de caja en mostrador */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-600 shrink-0" />
              <h2 className="text-base font-bold text-slate-900">
                Sesión de Turno en Este Dispositivo
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {keepSessionOpen
                ? 'Activado: tu turno y tu pestaña activa permanecen abiertos aunque recargues la página o cierres y vuelvas a abrir la app, hasta que pulses «Salir / Cerrar turno».'
                : 'Desactivado (modo equipo compartido): cada vez que recargues la página o reabras la app se solicitará nuevamente la clave del usuario.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={keepSessionOpen}
            onClick={() => onToggleKeepSession(!keepSessionOpen)}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 ${
              keepSessionOpen
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border theme-btn-outline'
            }`}
          >
            {keepSessionOpen ? 'Sesión Abierta: SÍ' : 'Sesión Abierta: NO'}
          </button>
        </div>
      </div>

      {/* 4. Usuarios de Acceso y Portal Web Multi-Dispositivo */}
      <div id="ajustes-staff" className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-blue-600 shrink-0" />
            <h2 className="text-base font-bold text-slate-900">
              Usuarios de Acceso y Portal Multi-Dispositivo
            </h2>
          </div>
          {!isLocalMode && firebaseEmail && (
            <span className="text-[11px] font-medium text-emerald-700 truncate max-w-[160px]">
              {firebaseEmail}
            </span>
          )}
        </div>

        {!isBusinessOwner ? (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-600 leading-relaxed">
            Iniciaste sesión mediante acceso vinculado de equipo. Solo el dueño principal de la cuenta Google puede crear, editar o eliminar usuarios de acceso.
          </div>
        ) : (
          <>
            {!isLocalMode && (
              <p className="text-xs text-slate-600 leading-relaxed">
                Para que un empleado o socio abra este negocio desde su teléfono o PC web y vea las ventas sincronizadas al día en tiempo real, escribe su <strong>Correo Google</strong> al crearlo o pulsa «Correo Web» junto a su nombre.
              </p>
            )}

            <form onSubmit={handleAddStaff} className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={uName}
                  onChange={(e) => setUName(e.target.value)}
                  placeholder="Nombre"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <input
                  type="password"
                  value={uPass}
                  onChange={(e) => setUPass(e.target.value)}
                  placeholder="Clave"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={uRole}
                  onChange={(e) => setURole(e.target.value as StaffRole)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="cajero">Cajero (Solo ventas, caja, fiados y ver inv.)</option>
                  <option value="admin">Administrador (Control total)</option>
                </select>
                <select
                  value={uShift}
                  onChange={(e) => setUShift(e.target.value as StaffShift)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {STAFF_SHIFTS.map((sh) => (
                    <option key={sh.id} value={sh.id}>
                      {sh.label}
                    </option>
                  ))}
                </select>
              </div>

              {!isLocalMode && (
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={uEmail}
                    onChange={(e) => setUEmail(e.target.value)}
                    placeholder="Correo Google para portal PC/teléfono (opcional)"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
              >
                Crear Usuario
              </button>
            </form>

            <div className="divide-y divide-slate-100">
              {staff.map((u) => (
                <div key={u.id} className="py-2.5 space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span className="font-semibold text-slate-900">{u.name}</span>
                        <span className="text-xs text-slate-500">
                          · {u.role === 'admin' ? 'Admin' : 'Cajero'}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                          {getShiftShortLabel(u.shift)}
                        </span>
                      </div>
                      {u.linkedEmail && (
                        <p className="text-[11px] text-blue-700 truncate">
                          Portal: {u.linkedEmail}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          if (editingStaffShiftId === u.id) {
                            setEditingStaffShiftId(null);
                          } else {
                            setEditingStaffShiftId(u.id);
                            setStaffShiftDraft(normalizeStaffShift(u.shift));
                            setEditingStaffEmailId(null);
                            setEditingStaffPinId(null);
                          }
                        }}
                        className="min-h-[32px] px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition-colors"
                      >
                        Turno
                      </button>
                      {!isLocalMode && !u.isOwner && (
                        <button
                          type="button"
                          onClick={() => {
                            if (editingStaffEmailId === u.id) {
                              setEditingStaffEmailId(null);
                              setStaffEmailDraft('');
                            } else {
                              setEditingStaffEmailId(u.id);
                              setStaffEmailDraft(u.linkedEmail || '');
                              setEditingStaffPinId(null);
                              setEditingStaffShiftId(null);
                            }
                          }}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition-colors"
                        >
                          Correo Web
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (editingStaffPinId === u.id) {
                            setEditingStaffPinId(null);
                            setStaffNewPinDraft('');
                          } else {
                            setEditingStaffPinId(u.id);
                            setStaffNewPinDraft('');
                            setEditingStaffEmailId(null);
                            setEditingStaffShiftId(null);
                          }
                        }}
                        className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        Cambiar clave
                      </button>
                      {u.isOwner ? (
                        <Crown className="w-4 h-4 text-amber-500 ml-1" aria-label="Dueño principal" />
                      ) : (
                        <button
                          type="button"
                          onClick={() => onDeleteStaff(u.id)}
                          aria-label={`Eliminar ${u.name}`}
                          className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {editingStaffShiftId === u.id && (
                    <div className="flex items-center gap-2 pt-1">
                      <select
                        value={staffShiftDraft}
                        onChange={(e) => setStaffShiftDraft(e.target.value as StaffShift)}
                        className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        {STAFF_SHIFTS.map((sh) => (
                          <option key={sh.id} value={sh.id}>
                            {sh.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleSaveStaffShiftInline(u)}
                        className="min-h-[38px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
                      >
                        Guardar
                      </button>
                    </div>
                  )}

                  {editingStaffPinId === u.id && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="password"
                        value={staffNewPinDraft}
                        onChange={(e) => setStaffNewPinDraft(e.target.value)}
                        placeholder={`Nueva clave para ${u.name}`}
                        className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveStaffPinInline(u.id)}
                        className="min-h-[38px] px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors"
                      >
                        Guardar
                      </button>
                    </div>
                  )}

                  {editingStaffEmailId === u.id && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="email"
                        value={staffEmailDraft}
                        onChange={(e) => setStaffEmailDraft(e.target.value)}
                        placeholder="empleado@gmail.com (vacío para quitar)"
                        className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveStaffEmailInline(u)}
                        className="min-h-[38px] px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors"
                      >
                        Guardar
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* 5. Historial de Tasas e Inicios por Turno */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Historial de Tasas e Inicios por Turno
            </h2>
            <p className="text-[11px] text-slate-500">
              {rateLogs.length} {rateLogs.length === 1 ? 'registro' : 'registros'} en total
              {oldLogsCount > 0 ? ` · ${oldLogsCount} anteriores a hoy` : ''}
            </p>
          </div>

          {isBusinessOwner && rateLogs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {oldLogsCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setClearScopePending('before_today');
                    setClearMasterPin('');
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-semibold hover:bg-amber-100 transition-colors"
                >
                  Limpiar anteriores ({oldLogsCount})
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setClearScopePending('all');
                  setClearMasterPin('');
                }}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 text-red-700 text-[11px] font-semibold hover:bg-red-100 transition-colors inline-flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Vaciar todo</span>
              </button>
            </div>
          )}
        </div>

        {clearScopePending && isBusinessOwner && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (clearMasterPin !== masterPin) {
                onToast('error', 'Clave Maestra incorrecta');
                return;
              }
              setClearingLogs(true);
              try {
                await onClearRateLogs(clearScopePending);
                setClearScopePending(null);
                setClearMasterPin('');
              } finally {
                setClearingLogs(false);
              }
            }}
            className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2"
          >
            <p className="text-xs font-semibold text-amber-950">
              {clearScopePending === 'all'
                ? `¿Vaciar los ${rateLogs.length} registros del historial?`
                : `¿Eliminar los ${oldLogsCount} registros de días anteriores y conservar solo los de hoy?`}
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="password"
                value={clearMasterPin}
                onChange={(e) => setClearMasterPin(e.target.value)}
                placeholder="Clave Maestra para confirmar"
                className="flex-1 min-w-[160px] min-h-[38px] px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <button
                type="submit"
                disabled={clearingLogs}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-60"
              >
                {clearingLogs ? 'Limpiando…' : 'Confirmar'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setClearScopePending(null);
                  setClearMasterPin('');
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}

        {rateLogs.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">Sin registros de tasa todavía.</p>
        ) : (
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto pr-1">
            {rateLogs.map((log) => (
              <div
                key={log.id}
                className="py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">
                    {log.staffName} ({log.staffRole}
                    {log.staffShift ? ` · ${getShiftShortLabel(log.staffShift)}` : ''})
                  </p>
                  <p className="text-slate-500">
                    {log.dateStr} · {log.timeStr} · {log.reason}
                  </p>
                </div>
                <span className="font-mono-num font-bold text-blue-700 shrink-0">
                  {formatNum(log.rate, 2)} Bs
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 6. Copia de Seguridad (JSON / Excel CSV) */}
      <div id="ajustes-backup" className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          Respaldo Instantáneo (.JSON / Excel .CSV)
        </h2>
        <p className="text-xs text-slate-500">
          {isLocalMode
            ? 'Tus datos se guardan directo en este dispositivo sin conexión. Descarga copias .JSON o reportes Excel (.CSV) semanales.'
            : 'Exporta un respaldo completo en .JSON o descarga tu hoja de Excel (.CSV), y restaura copias anteriores sin duplicar registros.'}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl theme-btn-primary text-xs font-semibold transition-colors"
          >
            <Download className="w-4 h-4" />
            Exportar Respaldo (.JSON)
          </button>
          {onBuildCsv && (
            <button
              type="button"
              onClick={handleDownloadExcelCsv}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Exportar Excel (.CSV)
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyBackup}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
          >
            <Copy className="w-4 h-4" />
            Copiar Respaldo JSON
          </button>
          <button
            type="button"
            disabled={importing}
            onClick={() => backupFileInputRef.current?.click()}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border theme-btn-outline text-xs font-semibold disabled:opacity-60 transition-colors"
          >
            <Upload className="w-4 h-4" />
            Restaurar Archivo .JSON
          </button>
        </div>
        <input
          ref={backupFileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleRestoreBackupFile}
          className="hidden"
        />
        <textarea
          rows={3}
          value={backupText}
          onChange={(e) => setBackupText(e.target.value)}
          placeholder={
            isLocalMode
              ? 'O pega aquí el código JSON para restaurar en este dispositivo…'
              : 'O pega aquí el código JSON para importar a la nube…'
          }
          className="w-full p-3 rounded-xl border theme-input text-xs font-mono-num"
        />
        <button
          type="button"
          disabled={importing}
          onClick={handleRestoreBackup}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl theme-btn-primary text-sm font-semibold disabled:opacity-60 transition-colors"
        >
          <Upload className="w-4 h-4" />
          {importing
            ? isLocalMode
              ? 'Importando datos…'
              : 'Importando a la nube…'
            : 'Restaurar / Importar desde Texto'}
        </button>
      </div>

      {/* 7. Cambiar Mi Contraseña de Acceso */}
      <form
        onSubmit={handleUpdateOwnAccessPin}
        className="surface-card rounded-2xl p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-emerald-600 shrink-0" />
          <h2 className="text-base font-bold text-slate-900">
            Mi Contraseña de Acceso ({currentStaff.name})
          </h2>
        </div>
        <p className="text-xs text-slate-500">
          Cambia la clave con la que inicias tu turno en cualquier momento.
        </p>
        <input
          type="password"
          value={ownOldPin}
          onChange={(e) => setOwnOldPin(e.target.value)}
          placeholder="Contraseña actual"
          className="w-full min-h-[44px] px-3 py-2 rounded-xl border theme-input text-sm"
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="password"
            value={ownNewPin}
            onChange={(e) => setOwnNewPin(e.target.value)}
            placeholder="Nueva contraseña"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border theme-input text-sm"
          />
          <input
            type="password"
            value={ownConfirmPin}
            onChange={(e) => setOwnConfirmPin(e.target.value)}
            placeholder="Confirmar contraseña"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border theme-input text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={savingOwnPin}
          className="w-full min-h-[44px] rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors"
        >
          {savingOwnPin ? 'Guardando…' : 'Actualizar Mi Contraseña'}
        </button>
      </form>

      {/* 8. Clave Maestra (Dueño) */}
      {isBusinessOwner && (
        <form
          onSubmit={handleUpdateMasterPin}
          className="surface-card rounded-2xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-600 shrink-0" />
            <h2 className="text-base font-bold text-slate-900">Clave Maestra (Borrar Registros)</h2>
          </div>
          <input
            type="password"
            value={oldPin}
            onChange={(e) => setOldPin(e.target.value)}
            placeholder="Clave actual"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border theme-input text-sm"
          />
          <input
            type="password"
            value={newPin}
            onChange={(e) => setNewPin(e.target.value)}
            placeholder="Nueva clave"
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border theme-input text-sm"
          />
          <button
            type="submit"
            className="w-full min-h-[44px] rounded-xl theme-btn-primary text-sm font-semibold transition-colors"
          >
            Actualizar Clave
          </button>
        </form>
      )}

      {/* 9. Preguntas de Seguridad (Dueño) */}
      {isBusinessOwner && (
        <form
          onSubmit={handleSaveSecurityQuestions}
          className="surface-card rounded-2xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-blue-600 shrink-0" />
              <h2 className="text-base font-bold text-slate-900">Preguntas de Seguridad</h2>
            </div>
            <span
              className={`text-[11px] font-semibold ${
                configuredQuestions.length > 0 ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {configuredQuestions.length > 0
                ? `${configuredQuestions.length} activa${configuredQuestions.length > 1 ? 's' : ''}`
                : 'Sin configurar'}
            </span>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Permiten recuperar tu contraseña o Clave Maestra al instante si las olvidas al iniciar turno.
          </p>

          <div>
            <select
              value={secQ1}
              onChange={(e) => setSecQ1(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border theme-input text-xs"
            >
              {SECURITY_QUESTIONS.map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={secA1}
              onChange={(e) => setSecA1(e.target.value)}
              placeholder="Nueva respuesta 1 (obligatoria)"
              className="mt-1.5 w-full min-h-[42px] px-3 py-2 rounded-xl border theme-input text-sm"
            />
          </div>

          <div>
            <select
              value={secQ2}
              onChange={(e) => setSecQ2(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border theme-input text-xs"
            >
              {SECURITY_QUESTIONS.map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={secA2}
              onChange={(e) => setSecA2(e.target.value)}
              placeholder="Nueva respuesta 2 (opcional)"
              className="mt-1.5 w-full min-h-[42px] px-3 py-2 rounded-xl border theme-input text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={savingSec}
            className="w-full min-h-[44px] rounded-xl theme-btn-primary text-sm font-semibold disabled:opacity-60 transition-colors"
          >
            {savingSec ? 'Guardando…' : 'Guardar Preguntas de Seguridad'}
          </button>
        </form>
      )}

      {/* 10. Actualizaciones de la App (Web y APK) */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Download className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Actualizaciones de la App (Web y APK)
              </h2>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                  appUpdateStatus.updateAvailable
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {appUpdateStatus.updateAvailable ? 'Nueva versión lista' : 'Al día'}
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Las mejoras publicadas en la nube se descargan directo en tu Web instalada o APK sin necesidad de reinstalarla (ni borrar tus datos). Compilación activa:{' '}
              <strong className="text-[var(--text-primary)]">
                {formatBuildLabel(appUpdateStatus.currentBuiltAt)}
              </strong>
              .
            </p>
          </div>
          {appUpdateStatus.updateAvailable ? (
            <button
              type="button"
              disabled={appUpdateStatus.applying}
              onClick={() => void onApplyUpdate()}
              className="min-h-[42px] px-4 py-2 rounded-xl theme-btn-primary text-xs font-bold disabled:opacity-60 inline-flex items-center gap-1.5 shrink-0 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>{appUpdateStatus.applying ? 'Actualizando…' : 'Actualizar Ahora'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={appUpdateStatus.checking || appUpdateStatus.applying}
              onClick={() => void onCheckUpdate()}
              className="min-h-[42px] px-4 py-2 rounded-xl border theme-btn-outline text-xs font-semibold disabled:opacity-60 inline-flex items-center gap-1.5 shrink-0 transition-colors"
            >
              <RefreshCw
                className={`w-4 h-4 text-[var(--accent-text)] ${appUpdateStatus.checking ? 'animate-spin' : ''}`}
              />
              <span>
                {appUpdateStatus.checking ? 'Buscando…' : 'Buscar Actualización'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Recomendar App / Enlace de Referidos */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gift className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Recomendar la App (Enlace de Referidos)
            </h2>
          </div>
          <span className="text-xs font-mono-num font-bold text-[var(--accent-text)]">
            Código: {deviceCode}
          </span>
        </div>

        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Comparte tu enlace personal con otros comercios o conocidos para que prueben la app gratis por 7 días (licencia regular ${APP_REGULAR_PRICE_USD} · promo ${APP_PROMO_PRICE_USD} primeras {APP_PROMO_MAX_ACCOUNTS} cuentas · mantenimiento opcional ${MAINTENANCE_PRICE_USD}/mes).
        </p>

        <div className="rounded-xl bg-[var(--bg-card-muted)] border border-[var(--border-subtle)] px-3 py-2.5 text-xs font-mono-num text-[var(--text-primary)] break-all select-all">
          {buildReferralLink(deviceCode)}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={async () => {
              const link = buildReferralLink(deviceCode);
              try {
                await navigator.clipboard.writeText(link);
                onToast('success', 'Enlace de referido copiado');
              } catch {
                onToast('info', link);
              }
            }}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl theme-btn-primary text-xs font-semibold transition-colors"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copiar Enlace</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              const link = buildReferralLink(deviceCode);
              const msg = `Te recomiendo *Mi Negocio* (Caja, Inventarios y Fiados). Tienes 7 días de prueba gratis. Descárgala aquí: ${link}`;
              try {
                await navigator.clipboard.writeText(msg);
                onToast('success', 'Invitación copiada para WhatsApp');
              } catch {
                onToast('info', link);
              }
            }}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Copiar para WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              const link = buildReferralLink(deviceCode);
              const msg = `Te recomiendo Mi Negocio (Caja, Inventarios y Fiados). Pruébala gratis 7 días aquí: ${link}`;
              if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                try {
                  await navigator.share({
                    title: 'Recomendar Mi Negocio',
                    text: msg,
                    url: link,
                  });
                  return;
                } catch (err) {
                  if ((err as { name?: string })?.name === 'AbortError') return;
                }
              }
              try {
                await navigator.clipboard.writeText(msg);
                onToast('success', 'Invitación copiada');
              } catch {
                onToast('info', link);
              }
            }}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors"
          >
            <Share2 className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            <span>Compartir</span>
          </button>
        </div>
      </div>

      {/* Información Legal, Privacidad y Términos */}
      {onOpenLegal && (
        <div className="lg:col-span-2 surface-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Política de Privacidad y Términos de Uso
            </h2>
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Consulta en cualquier momento cómo protegemos la información de tu negocio en Modo Local y en Google Nube, y las condiciones comerciales de tu licencia.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onOpenLegal('privacy')}
              className="min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <span>Ver Política de Privacidad</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenLegal('terms')}
              className="min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl border theme-btn-outline text-xs font-semibold transition-colors"
            >
              <FileText className="w-4 h-4 text-[var(--accent-text)]" />
              <span>Ver Términos y Condiciones</span>
            </button>
          </div>
        </div>
      )}

      {/* Modal de Confirmación de Seguridad para Restaurar Respaldo */}
      <Modal
        open={!!pendingRestore}
        onClose={() => {
          if (!importing) setPendingRestore(null);
        }}
        title="Confirmar Restauración de Respaldo"
      >
        {pendingRestore && (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 leading-relaxed flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">Verificación de seguridad antes de importar</p>
                <p>
                  Se agregarán los registros nuevos sin duplicar los que ya existen. La tasa del dólar, las categorías personalizadas y la clave maestra del respaldo podrían actualizar la configuración actual.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Origen:</span>
                <strong className="text-[var(--text-primary)] truncate max-w-[210px]">
                  {pendingRestore.sourceLabel}
                </strong>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Destino:</span>
                <strong className="text-[var(--text-primary)]">
                  {isLocalMode ? 'Este dispositivo (Modo Local)' : 'Tu cuenta en la Nube'}
                </strong>
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[var(--border-subtle)] text-[11px]">
                <span className="text-[var(--text-secondary)]">
                  Productos: <strong className="font-mono-num text-[var(--text-primary)]">{pendingRestore.invCount}</strong>
                </span>
                <span className="text-[var(--text-secondary)]">
                  Movimientos: <strong className="font-mono-num text-[var(--text-primary)]">{pendingRestore.txCount}</strong>
                </span>
                <span className="text-[var(--text-secondary)]">
                  Fiados: <strong className="font-mono-num text-[var(--text-primary)]">{pendingRestore.fiCount}</strong>
                </span>
                <span className="text-[var(--text-secondary)]">
                  Clientes CRM: <strong className="font-mono-num text-[var(--text-primary)]">{pendingRestore.custCount}</strong>
                </span>
                <span className="text-[var(--text-secondary)]">
                  Cuentas x Pagar: <strong className="font-mono-num text-[var(--text-primary)]">{pendingRestore.payCount}</strong>
                </span>
                <span className="text-[var(--text-secondary)]">
                  Turnos / Rutas: <strong className="font-mono-num text-[var(--text-primary)]">{pendingRestore.drwCount + pendingRestore.loadoutCount}</strong>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={importing}
                onClick={() => setPendingRestore(null)}
                className="min-h-[44px] rounded-xl border theme-btn-outline text-xs font-semibold disabled:opacity-60 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={handleConfirmRestoreBackup}
                className="min-h-[44px] rounded-xl theme-btn-primary text-xs font-semibold disabled:opacity-60 transition-colors"
              >
                {importing ? 'Restaurando…' : `Confirmar (${pendingRestore.totalEntities})`}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
