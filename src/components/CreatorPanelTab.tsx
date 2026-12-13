import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  BellRing,
  BookOpenCheck,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coins,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  HelpCircle,
  KeyRound,
  Link2,
  MailCheck,
  MessageSquare,
  Pencil,
  PlusCircle,
  RotateCcw,
  Save,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  Wrench,
} from 'lucide-react';
import {
  APP_PROMO_MAX_ACCOUNTS,
  APP_PROMO_PRICE_USD,
  APP_REGULAR_PRICE_USD,
  createSoldAccount,
  CREATOR_EMAIL,
  creatorUpdateLicense,
  deleteDeveloperMessage,
  deleteSoldAccount,
  formatPaymentMethodsSummary,
  generateOfflineActivationKey,
  getEffectiveLicensePricing,
  getLicenseRemainingDays,
  getPublicAppBaseUrl,
  hasAnyPaymentMethod,
  isCreatorEmail,
  isLicenseBlocked,
  MAINTENANCE_PRICE_USD,
  saveCreatorPaymentSettings,
  sendCreatorBroadcastMessage,
  sendCreatorMessageToClient,
  updateDeveloperMessage,
  updateSoldAccount,
} from '../services/licenseService';
import { generateCreatorRecoveryCode } from '../services/recoveryService';
import {
  CreatorPaymentSettings,
  DeveloperMessage,
  DeveloperMessageCategory,
  LicenseRecord,
  LicenseStatus,
  MessageAttachmentPayload,
  SoldAccountMode,
  SoldAccountRecord,
} from '../types';
import { buildWhatsappLink } from '../utils/attachments';
import { formatUsd, nowStr } from '../utils/format';
import {
  AttachmentInput,
  MessageAttachmentViewer,
  PaymentMethodsDisplay,
} from './PaymentAndAttachmentWidgets';

export type CreatorSubView = 'licenses' | 'payments' | 'sold' | 'messages';

interface CreatorPanelTabProps {
  creatorUid: string;
  creatorEmail?: string | null;
  licenses: LicenseRecord[];
  soldAccounts: SoldAccountRecord[];
  developerMessages: DeveloperMessage[];
  paymentSettings: CreatorPaymentSettings;
  onPaymentSettingsSaved: (next: CreatorPaymentSettings) => void;
  subView: CreatorSubView;
  onChangeSubView: (view: CreatorSubView) => void;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

const SHARE_URL_STORAGE_KEY = 'mi_negocio_creator_share_url_v1';

const MSG_CATEGORY_LABELS: Record<DeveloperMessageCategory, string> = {
  activacion: 'Activación / Pago',
  sugerencia: 'Sugerencia',
  consulta: 'Consulta',
  queja: 'Queja / Error',
  aviso: 'Aviso / Comunicado',
};

export const CreatorPanelTab: React.FC<CreatorPanelTabProps> = (props) => {
  if (!isCreatorEmail(props.creatorEmail)) {
    return null;
  }
  return <CreatorPanelInner {...props} />;
};

const CreatorPanelInner: React.FC<CreatorPanelTabProps> = ({
  creatorUid,
  licenses,
  soldAccounts,
  developerMessages,
  paymentSettings,
  onPaymentSettingsSaved,
  subView,
  onChangeSubView,
  onToast,
}) => {
  const [filter, setFilter] = useState<'all' | 'trial' | 'active' | 'suspended'>('all');
  const [search, setSearch] = useState('');
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Share / Install link state
  const [shareUrl, setShareUrl] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(SHARE_URL_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim();
    } catch {
      // ignore
    }
    return getPublicAppBaseUrl();
  });
  const [showApkGuide, setShowApkGuide] = useState(false);

  // Offline key generator state
  const [deviceCodeInput, setDeviceCodeInput] = useState('');
  const [offlinePlan, setOfflinePlan] = useState<'full' | 'trial7'>('full');
  const [generatedKey, setGeneratedKey] = useState('');
  const [showOfflineGuide, setShowOfflineGuide] = useState(true);

  // Password recovery code generator state
  const [recoverDeviceInput, setRecoverDeviceInput] = useState('');
  const [generatedRecoveryCode, setGeneratedRecoveryCode] = useState('');

  // Sold accounts inventory form & filter state
  const [editingSaleId, setEditingSaleId] = useState<string | null>(null);
  const [saleClientName, setSaleClientName] = useState('');
  const [saleBusinessName, setSaleBusinessName] = useState('');
  const [saleContact, setSaleContact] = useState('');
  const [saleMode, setSaleMode] = useState<SoldAccountMode>('offline');
  const [saleDeviceCode, setSaleDeviceCode] = useState('');
  const [saleActivationKey, setSaleActivationKey] = useState('');
  const [saleLicenseId, setSaleLicenseId] = useState('');
  const [saleAmountStr, setSaleAmountStr] = useState(String(APP_PROMO_PRICE_USD));
  const [salePaymentMethod, setSalePaymentMethod] = useState('Pago Móvil');
  const [saleNotes, setSaleNotes] = useState('');
  const [savingSale, setSavingSale] = useState(false);

  const [soldSearch, setSoldSearch] = useState('');
  const [soldFilter, setSoldFilter] = useState<'all' | 'offline' | 'cloud'>('all');

  // Messages inbox & outgoing composer state
  const [msgFilter, setMsgFilter] = useState<'all' | 'unread' | 'sent' | 'activacion' | 'feedback'>('all');
  const [msgSearch, setMsgSearch] = useState('');
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});
  const [msgUpdatingId, setMsgUpdatingId] = useState<string | null>(null);

  const [composerMode, setComposerMode] = useState<'cloud' | 'whatsapp'>('cloud');
  const [composerTargetUid, setComposerTargetUid] = useState<string>('all');
  const [composerCategory, setComposerCategory] = useState<DeveloperMessageCategory>('aviso');
  const [composerText, setComposerText] = useState('');
  const [composerAttachment, setComposerAttachment] =
    useState<MessageAttachmentPayload | null>(null);
  const [sendingComposer, setSendingComposer] = useState(false);

  // Creator Payment Methods form state
  const [payDraft, setPayDraft] = useState<CreatorPaymentSettings>(paymentSettings);
  const [savingPaymentSettings, setSavingPaymentSettings] = useState(false);

  const cloudClientLicenses = useMemo(
    () =>
      licenses.filter(
        (lic) => lic.ownerId && lic.ownerId !== creatorUid && !isCreatorEmail(lic.email)
      ),
    [licenses, creatorUid]
  );

  const distinctActivatedCount = useMemo(() => {
    const seenLicenseIds = new Set<string>();
    const seenDeviceCodes = new Set<string>();
    let count = 0;

    for (const lic of cloudClientLicenses) {
      if (lic.status !== 'active') continue;
      seenLicenseIds.add(lic.id);
      if (lic.deviceCode?.trim()) {
        seenDeviceCodes.add(lic.deviceCode.trim().toUpperCase());
      }
      count++;
    }

    for (const s of soldAccounts) {
      const isMaint =
        s.paymentMethod.toLowerCase().includes('mantenimiento') ||
        (Number(s.amountUsd) > 0 && Number(s.amountUsd) <= MAINTENANCE_PRICE_USD);
      if (isMaint) continue;
      const licId = (s.licenseId || '').trim();
      const dc = (s.deviceCode || '').trim().toUpperCase();
      if (licId && seenLicenseIds.has(licId)) continue;
      if (dc && seenDeviceCodes.has(dc)) continue;
      if (licId) seenLicenseIds.add(licId);
      if (dc) seenDeviceCodes.add(dc);
      count++;
    }

    return count;
  }, [cloudClientLicenses, soldAccounts]);

  const effectiveActivatedCount = Math.max(
    distinctActivatedCount,
    Math.max(0, Math.floor(Number(paymentSettings.activatedCount) || 0))
  );

  const pricing = useMemo(
    () => getEffectiveLicensePricing(effectiveActivatedCount),
    [effectiveActivatedCount]
  );

  useEffect(() => {
    if (!editingSaleId) {
      setSaleAmountStr(String(pricing.currentPriceUsd));
    }
  }, [pricing.currentPriceUsd, editingSaleId]);

  useEffect(() => {
    setPayDraft(paymentSettings);
  }, [paymentSettings]);

  const expiringSoonLicenses = useMemo(
    () =>
      cloudClientLicenses.filter(
        (lic) =>
          lic.status === 'trial' &&
          !isLicenseBlocked(lic) &&
          getLicenseRemainingDays(lic.trialEndsAtMs) <= 2
      ),
    [cloudClientLicenses]
  );

  const unreadMessagesCount = useMemo(
    () => developerMessages.filter((m) => !m.fromCreator && m.status === 'unread').length,
    [developerMessages]
  );

  const counts = useMemo(() => {
    let trial = 0;
    let active = 0;
    let suspended = 0;
    for (const l of cloudClientLicenses) {
      if (l.status === 'active') active++;
      else if (l.status === 'suspended' || isLicenseBlocked(l)) suspended++;
      else trial++;
    }
    return { total: cloudClientLicenses.length, trial, active, suspended };
  }, [cloudClientLicenses]);

  const soldSummary = useMemo(() => {
    let revenue = 0;
    let offlineCount = 0;
    let cloudCount = 0;
    for (const s of soldAccounts) {
      revenue += Number(s.amountUsd) || 0;
      if (s.accessMode === 'offline') offlineCount++;
      else cloudCount++;
    }
    return {
      total: soldAccounts.length,
      revenue: +revenue.toFixed(2),
      offlineCount,
      cloudCount,
    };
  }, [soldAccounts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cloudClientLicenses.filter((l) => {
      const blockedTrial = l.status === 'trial' && isLicenseBlocked(l);
      if (filter === 'active' && l.status !== 'active') return false;
      if (filter === 'trial' && (l.status !== 'trial' || blockedTrial)) return false;
      if (filter === 'suspended' && l.status !== 'suspended' && !blockedTrial) return false;
      if (q) {
        return (
          l.businessName.toLowerCase().includes(q) ||
          l.email.toLowerCase().includes(q) ||
          l.deviceCode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [cloudClientLicenses, filter, search]);

  const filteredSold = useMemo(() => {
    const q = soldSearch.trim().toLowerCase();
    return soldAccounts.filter((s) => {
      if (soldFilter === 'offline' && s.accessMode !== 'offline') return false;
      if (soldFilter === 'cloud' && s.accessMode !== 'cloud') return false;
      if (q) {
        return (
          s.clientName.toLowerCase().includes(q) ||
          s.businessName.toLowerCase().includes(q) ||
          s.contact.toLowerCase().includes(q) ||
          s.deviceCode.toLowerCase().includes(q) ||
          s.activationKey.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [soldAccounts, soldFilter, soldSearch]);

  const filteredMessages = useMemo(() => {
    const q = msgSearch.trim().toLowerCase();
    return developerMessages.filter((m) => {
      if (msgFilter === 'unread' && (m.fromCreator || m.status !== 'unread')) return false;
      if (msgFilter === 'sent' && !m.fromCreator) return false;
      if (msgFilter === 'activacion' && m.category !== 'activacion') return false;
      if (msgFilter === 'feedback' && (m.category === 'activacion' || m.fromCreator)) return false;
      if (q) {
        return (
          m.businessName.toLowerCase().includes(q) ||
          (m.targetBusinessName || '').toLowerCase().includes(q) ||
          m.senderName.toLowerCase().includes(q) ||
          m.senderEmail.toLowerCase().includes(q) ||
          m.deviceCode.toLowerCase().includes(q) ||
          m.message.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [developerMessages, msgFilter, msgSearch]);

  const isLicenseLoggedAsSold = (lic: LicenseRecord) =>
    soldAccounts.some(
      (s) =>
        (s.amountUsd > MAINTENANCE_PRICE_USD ||
          !s.paymentMethod.toLowerCase().includes('mantenimiento')) &&
        ((s.licenseId && s.licenseId === lic.id) ||
          (s.deviceCode && lic.deviceCode && s.deviceCode === lic.deviceCode))
    );

  const syncActivatedCount = async (nextCount: number) => {
    if (!creatorUid) return;
    try {
      const saved = await saveCreatorPaymentSettings(creatorUid, {
        ...paymentSettings,
        activatedCount: nextCount,
      });
      onPaymentSettingsSaved(saved);
    } catch {
      // non-fatal
    }
  };

  const handleAction = async (
    lic: LicenseRecord,
    nextStatus: LicenseStatus,
    nextTrialEndsAtMs: number,
    successMsg: string
  ) => {
    setUpdatingId(lic.id);
    try {
      const note = notesDraft[lic.id] !== undefined ? notesDraft[lic.id] : lic.notes;
      const wasActive = lic.status === 'active';
      await creatorUpdateLicense(lic.id, {
        status: nextStatus,
        trialEndsAtMs: nextTrialEndsAtMs,
        notes: note,
      });

      if (nextStatus === 'active' && creatorUid && !isLicenseLoggedAsSold(lic)) {
        const appliedPrice = pricing.currentPriceUsd;
        await createSoldAccount({
          ownerId: creatorUid,
          licenseId: lic.id,
          clientName: lic.businessName,
          businessName: lic.businessName,
          contact: lic.email,
          accessMode: 'cloud',
          deviceCode: lic.deviceCode,
          activationKey: 'Activación Remota (Nube)',
          amountUsd: appliedPrice,
          paymentMethod: `Confirmado ($${appliedPrice})`,
          notes:
            note ||
            (pricing.isPromoActive
              ? `Liberada desde Control Remoto (Promo primeros ${APP_PROMO_MAX_ACCOUNTS})`
              : 'Liberada desde Control Remoto'),
        });
        if (!wasActive) {
          await syncActivatedCount(effectiveActivatedCount + 1);
        }
        onToast('success', `${successMsg} y registrada en Cuentas Vendidas ($${appliedPrice})`);
      } else {
        if (nextStatus === 'active' && !wasActive) {
          await syncActivatedCount(effectiveActivatedCount + 1);
        }
        onToast('success', successMsg);
      }
    } catch {
      onToast('error', 'No se pudo actualizar la licencia. Revisa tu conexión.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleAddMaintenanceMonth = async (lic: LicenseRecord) => {
    setUpdatingId(lic.id);
    try {
      const baseMs = Math.max(Date.now(), Number(lic.maintenanceUntilMs) || 0);
      const nextMaintMs = baseMs + 30 * 86400 * 1000;
      const note = notesDraft[lic.id] !== undefined ? notesDraft[lic.id] : lic.notes;
      await creatorUpdateLicense(lic.id, {
        status: lic.status,
        trialEndsAtMs: lic.trialEndsAtMs,
        maintenanceUntilMs: nextMaintMs,
        notes: note,
      });
      await createSoldAccount({
        ownerId: creatorUid,
        licenseId: lic.id,
        clientName: lic.businessName,
        businessName: lic.businessName,
        contact: lic.email,
        accessMode: 'cloud',
        deviceCode: lic.deviceCode,
        activationKey: 'Mantenimiento 30 días',
        amountUsd: MAINTENANCE_PRICE_USD,
        paymentMethod: `Mantenimiento ($${MAINTENANCE_PRICE_USD}/mes)`,
        notes: note || 'Renovación mensual de mantenimiento y mejoras',
      });
      onToast(
        'success',
        `Mantenimiento +30 días registrado para ${lic.businessName} ($${MAINTENANCE_PRICE_USD})`
      );
    } catch {
      onToast('error', 'No se pudo registrar el mantenimiento.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handlePrefillSaleFromLicense = (lic: LicenseRecord) => {
    setEditingSaleId(null);
    setSaleLicenseId(lic.id);
    setSaleClientName(lic.businessName);
    setSaleBusinessName(lic.businessName);
    setSaleContact(lic.email || '');
    setSaleMode('cloud');
    setSaleDeviceCode(lic.deviceCode);
    setSaleActivationKey('Activación Remota (Nube)');
    setSaleAmountStr(String(pricing.currentPriceUsd));
    setSalePaymentMethod('Pago Móvil');
    setSaleNotes(notesDraft[lic.id] !== undefined ? notesDraft[lic.id] : lic.notes);
    onChangeSubView('sold');
  };

  const handlePrefillSaleFromOfflineKey = () => {
    setEditingSaleId(null);
    setSaleLicenseId('');
    setSaleClientName('');
    setSaleBusinessName('');
    setSaleContact('');
    setSaleMode('offline');
    setSaleDeviceCode(deviceCodeInput.trim().toUpperCase());
    setSaleActivationKey(generatedKey.trim());
    setSaleAmountStr(String(pricing.currentPriceUsd));
    setSalePaymentMethod('Pago Móvil');
    setSaleNotes(
      pricing.isPromoActive
        ? `Licencia completa sin correo (Promo $${APP_PROMO_PRICE_USD})`
        : 'Licencia completa sin correo'
    );
    onChangeSubView('sold');
  };

  const resetSaleForm = () => {
    setEditingSaleId(null);
    setSaleLicenseId('');
    setSaleClientName('');
    setSaleBusinessName('');
    setSaleContact('');
    setSaleMode('offline');
    setSaleDeviceCode('');
    setSaleActivationKey('');
    setSaleAmountStr(String(pricing.currentPriceUsd));
    setSalePaymentMethod('Pago Móvil');
    setSaleNotes('');
  };

  const handleSubmitSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saleClientName.trim()) {
      onToast('error', 'Ingresa el nombre del cliente');
      return;
    }
    const amt = Number(saleAmountStr.replace(',', '.'));
    if (!Number.isFinite(amt) || amt < 0) {
      onToast('error', 'Ingresa un monto válido en USD');
      return;
    }

    setSavingSale(true);
    try {
      if (editingSaleId) {
        await updateSoldAccount(editingSaleId, {
          clientName: saleClientName.trim(),
          businessName: saleBusinessName.trim() || saleClientName.trim(),
          contact: saleContact.trim(),
          amountUsd: amt,
          paymentMethod: salePaymentMethod.trim() || 'Efectivo',
          notes: saleNotes.trim(),
        });
        onToast('success', 'Registro de venta actualizado');
      } else {
        const cleanDc = saleDeviceCode.trim().toUpperCase();
        const isMaintSale =
          salePaymentMethod.toLowerCase().includes('mantenimiento') ||
          (amt > 0 && amt <= MAINTENANCE_PRICE_USD);
        const alreadyCounted =
          (saleLicenseId &&
            cloudClientLicenses.some((l) => l.id === saleLicenseId && l.status === 'active')) ||
          (cleanDc &&
            soldAccounts.some(
              (s) =>
                s.deviceCode.trim().toUpperCase() === cleanDc &&
                !s.paymentMethod.toLowerCase().includes('mantenimiento') &&
                s.amountUsd > MAINTENANCE_PRICE_USD
            ));

        await createSoldAccount({
          ownerId: creatorUid,
          licenseId: saleLicenseId,
          clientName: saleClientName.trim(),
          businessName: saleBusinessName.trim() || saleClientName.trim(),
          contact: saleContact.trim(),
          accessMode: saleMode,
          deviceCode: cleanDc,
          activationKey: saleActivationKey.trim(),
          amountUsd: amt,
          paymentMethod: salePaymentMethod.trim() || 'Efectivo',
          saleDate: nowStr().dt,
          notes: saleNotes.trim(),
        });
        if (!isMaintSale && !alreadyCounted) {
          await syncActivatedCount(effectiveActivatedCount + 1);
        }
        onToast('success', 'Cuenta vendida agregada al inventario');
      }
      resetSaleForm();
    } catch {
      onToast('error', 'No se pudo guardar el registro de venta');
    } finally {
      setSavingSale(false);
    }
  };

  const handleStartEditSale = (sale: SoldAccountRecord) => {
    setEditingSaleId(sale.id);
    setSaleLicenseId(sale.licenseId);
    setSaleClientName(sale.clientName);
    setSaleBusinessName(sale.businessName);
    setSaleContact(sale.contact);
    setSaleMode(sale.accessMode);
    setSaleDeviceCode(sale.deviceCode);
    setSaleActivationKey(sale.activationKey);
    setSaleAmountStr(String(sale.amountUsd));
    setSalePaymentMethod(sale.paymentMethod || 'Pago Móvil');
    setSaleNotes(sale.notes || '');
  };

  const handleDeleteSale = async (sale: SoldAccountRecord) => {
    try {
      await deleteSoldAccount(sale.id);
      if (editingSaleId === sale.id) resetSaleForm();
      onToast('success', `Registro de ${sale.clientName} eliminado del inventario`);
    } catch {
      onToast('error', 'No se pudo eliminar el registro');
    }
  };

  const handleExportSoldCsv = () => {
    if (soldAccounts.length === 0) {
      onToast('info', 'No hay cuentas vendidas para exportar todavía');
      return;
    }
    const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'Fecha',
      'Cliente',
      'Negocio',
      'Contacto',
      'Modalidad',
      'Codigo_Instalacion',
      'Llave_Activacion',
      'Monto_USD',
      'Metodo_Pago',
      'Notas',
    ];
    const rows = soldAccounts.map((s) =>
      [
        esc(s.saleDate),
        esc(s.clientName),
        esc(s.businessName),
        esc(s.contact),
        esc(s.accessMode === 'cloud' ? 'Con Correo (Nube)' : 'Sin Correo (Offline)'),
        esc(s.deviceCode),
        esc(s.activationKey),
        esc(s.amountUsd.toFixed(2)),
        esc(s.paymentMethod),
        esc(s.notes),
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cuentas-vendidas-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('success', 'Reporte CSV descargado');
  };

  const handleGenerateKey = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deviceCodeInput.trim()) {
      onToast('error', 'Ingresa el código de dispositivo del cliente');
      return;
    }
    const key = generateOfflineActivationKey(deviceCodeInput, offlinePlan);
    setGeneratedKey(key);
    onToast('success', 'Llave generada');
  };

  const handleCopyKey = async () => {
    if (!generatedKey) return;
    try {
      await navigator.clipboard.writeText(generatedKey);
      onToast('success', 'Llave copiada al portapapeles');
    } catch {
      onToast('info', generatedKey);
    }
  };

  const handleGenerateRecoveryCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoverDeviceInput.trim()) {
      onToast('error', 'Ingresa el código de instalación del cliente');
      return;
    }
    const code = generateCreatorRecoveryCode(recoverDeviceInput);
    setGeneratedRecoveryCode(code);
    onToast('success', 'Código de recuperación generado (válido 72h)');
  };

  const handleQuickRecoveryForClient = (lic: LicenseRecord) => {
    const code = generateCreatorRecoveryCode(lic.deviceCode);
    setRecoverDeviceInput(lic.deviceCode);
    setGeneratedRecoveryCode(code);
    onToast('success', `Código de recuperación generado para ${lic.businessName}`);
  };

  const handleCopyRecoveryCode = async () => {
    if (!generatedRecoveryCode) return;
    try {
      await navigator.clipboard.writeText(generatedRecoveryCode);
      onToast('success', 'Código de recuperación copiado');
    } catch {
      onToast('info', generatedRecoveryCode);
    }
  };

  const handleShareUrlChange = (val: string) => {
    setShareUrl(val);
    try {
      localStorage.setItem(SHARE_URL_STORAGE_KEY, val);
    } catch {
      // ignore
    }
  };

  const handleResetShareUrl = () => {
    const def = getPublicAppBaseUrl();
    handleShareUrlChange(def);
    onToast('info', 'Enlace restaurado al link oficial de la app');
  };

  const cleanShareUrl = shareUrl.trim() || getPublicAppBaseUrl();

  const buildInviteText = () =>
    `Hola, aquí tienes el enlace para instalar *Mi Negocio* (Caja, Inventarios y Fiados) con *7 días de prueba gratis*:\n\n${cleanShareUrl}\n\n📲 *Cómo instalarla en tu teléfono:*\n1. Abre el enlace en Google Chrome (Android) o Safari (iPhone).\n2. Toca *"Instalar App"* arriba (o en el menú ⋮ → *Instalar aplicación* / *Agregar a pantalla de inicio*).\n3. Crea tu usuario Administrador (con correo o sin correo).\n\nLuego de la prueba, la licencia completa tiene un pago único regular de $${APP_REGULAR_PRICE_USD} USD${
      pricing.isPromoActive
        ? ` (🎉 *Promoción de lanzamiento a $${APP_PROMO_PRICE_USD} USD* para las primeras ${APP_PROMO_MAX_ACCOUNTS} cuentas — quedan ${pricing.promoRemaining} cupos)`
        : ''
    } y plan opcional de mantenimiento/mejoras de $${MAINTENANCE_PRICE_USD}/mes.`;

  const handleCopyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(cleanShareUrl);
      onToast('success', 'Enlace de instalación copiado');
    } catch {
      onToast('info', cleanShareUrl);
    }
  };

  const handleCopyWhatsappInvite = async () => {
    const msg = buildInviteText();
    try {
      await navigator.clipboard.writeText(msg);
      onToast('success', 'Mensaje con enlace e instrucciones copiado para WhatsApp');
    } catch {
      onToast('info', cleanShareUrl);
    }
  };

  const handleNativeShare = async () => {
    const msg = buildInviteText();
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Instalar Mi Negocio',
          text: msg,
          url: cleanShareUrl,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
    await handleCopyWhatsappInvite();
  };

  const handleMarkMessage = async (
    msg: DeveloperMessage,
    nextStatus: 'read' | 'resolved',
    replyOverride?: string
  ) => {
    const nextReply = (
      replyOverride !== undefined
        ? replyOverride
        : replyDraft[msg.id] !== undefined
        ? replyDraft[msg.id]
        : msg.reply
    ).trim();

    if (nextStatus === 'resolved' && nextReply.length < 2) {
      onToast('error', 'Escribe una respuesta o código de activación antes de resolver');
      return;
    }

    setMsgUpdatingId(msg.id);
    try {
      await updateDeveloperMessage(msg.id, {
        status: nextStatus,
        reply: nextReply,
      });
      onToast(
        'success',
        nextStatus === 'resolved'
          ? 'Respuesta guardada y mensaje resuelto'
          : 'Mensaje marcado como leído'
      );
    } catch {
      onToast('error', 'No se pudo actualizar el mensaje. Verifica tu conexión.');
    } finally {
      setMsgUpdatingId(null);
    }
  };

  const handleDeleteMessage = async (msg: DeveloperMessage) => {
    setMsgUpdatingId(msg.id);
    try {
      await deleteDeveloperMessage(msg.id);
      onToast('success', 'Mensaje eliminado');
    } catch {
      onToast('error', 'No se pudo eliminar el mensaje');
    } finally {
      setMsgUpdatingId(null);
    }
  };

  const handleJumpToLicenseFromMessage = (msg: DeveloperMessage) => {
    setSearch(msg.deviceCode || msg.senderEmail || msg.businessName);
    setFilter('all');
    onChangeSubView('licenses');
  };

  const handleOpenComposerForLicense = (lic: LicenseRecord) => {
    setComposerMode('cloud');
    setComposerTargetUid(lic.ownerId);
    setComposerCategory('aviso');
    onChangeSubView('messages');
  };

  const handleSendComposerMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = composerText.trim();

    if (composerMode === 'whatsapp') {
      if (clean.length < 3) {
        onToast('error', 'Escribe un mensaje de al menos 3 caracteres para WhatsApp');
        return;
      }
      try {
        await navigator.clipboard.writeText(clean);
        onToast('success', 'Mensaje copiado. Ahora puedes pegarlo o abrir WhatsApp.');
      } catch {
        onToast('info', 'Usa el botón de WhatsApp para enviarlo directo.');
      }
      return;
    }

    if (!clean && !composerAttachment) {
      onToast('error', 'Escribe un mensaje o adjunta una imagen/documento');
      return;
    }

    if (clean.length > 0 && clean.length < 3 && !composerAttachment) {
      onToast('error', 'Escribe un mensaje de al menos 3 caracteres');
      return;
    }

    const messageToSend =
      clean || `📎 Archivo adjunto: ${composerAttachment?.name || 'Documento'}`;

    if (cloudClientLicenses.length === 0) {
      onToast('warning', 'Aún no hay clientes registrados con correo en la nube.');
      return;
    }

    setSendingComposer(true);
    try {
      if (composerTargetUid === 'all') {
        const count = await sendCreatorBroadcastMessage({
          creatorUid,
          creatorEmail: CREATOR_EMAIL,
          licenses: cloudClientLicenses,
          category: composerCategory,
          message: messageToSend,
          attachment: composerAttachment,
        });
        setComposerText('');
        setComposerAttachment(null);
        onToast('success', `Mensaje enviado a ${count} clientes en la nube`);
      } else {
        const target = cloudClientLicenses.find((l) => l.ownerId === composerTargetUid);
        if (!target) {
          onToast('error', 'Selecciona un cliente válido');
          return;
        }
        await sendCreatorMessageToClient({
          creatorUid,
          creatorEmail: CREATOR_EMAIL,
          recipientUid: target.ownerId,
          targetBusinessName: target.businessName || target.email || 'Cliente',
          deviceCode: target.deviceCode || '',
          category: composerCategory,
          message: messageToSend,
          attachment: composerAttachment,
        });
        setComposerText('');
        setComposerAttachment(null);
        onToast('success', `Mensaje enviado a ${target.businessName}`);
      }
    } catch {
      onToast('error', 'No se pudo enviar el mensaje. Intenta de nuevo.');
    } finally {
      setSendingComposer(false);
    }
  };

  const handleSavePaymentSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPaymentSettings(true);
    try {
      const saved = await saveCreatorPaymentSettings(creatorUid, {
        ...payDraft,
        activatedCount: effectiveActivatedCount,
      });
      onPaymentSettingsSaved(saved);
      onToast('success', 'Datos de pago guardados. Ya están visibles para tus clientes.');
    } catch {
      onToast('error', 'No se pudieron guardar los datos de pago. Verifica tu conexión.');
    } finally {
      setSavingPaymentSettings(false);
    }
  };

  const handleMarkAllUnreadAsRead = async () => {
    const unread = developerMessages.filter((m) => !m.fromCreator && m.status === 'unread');
    if (unread.length === 0) return;
    setMsgUpdatingId('__all__');
    try {
      await Promise.all(
        unread.map((m) =>
          updateDeveloperMessage(m.id, {
            status: 'read',
            reply: m.reply || '',
          })
        )
      );
      onToast('success', `${unread.length} mensajes marcados como leídos`);
    } catch {
      onToast('error', 'No se pudieron actualizar algunos mensajes');
    } finally {
      setMsgUpdatingId(null);
    }
  };

  const handleGenerateKeyIntoReply = (msg: DeveloperMessage) => {
    if (!msg.deviceCode) {
      onToast('error', 'Este mensaje no incluye código de instalación');
      return;
    }
    const key = generateOfflineActivationKey(msg.deviceCode, 'full');
    setReplyDraft((prev) => ({
      ...prev,
      [msg.id]: `¡Pago confirmado! Tu llave de activación permanente es: ${key}`,
    }));
    onToast('success', `Llave ${key} lista en la respuesta`);
  };

  const handleCopyText = async (text: string, label = 'Texto copiado') => {
    try {
      await navigator.clipboard.writeText(text);
      onToast('success', label);
    } catch {
      onToast('info', text);
    }
  };

  return (
    <div className="space-y-6">
      {/* Promo Counter & Active Pricing Banner */}
      <div
        className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
          pricing.isPromoActive
            ? 'border-emerald-300 bg-emerald-50/70'
            : 'surface-card'
        }`}
      >
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
              {pricing.isPromoActive
                ? `Promoción Primeras ${APP_PROMO_MAX_ACCOUNTS} Cuentas Activa: $${APP_PROMO_PRICE_USD} USD`
                : `Tarifa Regular Activa: $${APP_REGULAR_PRICE_USD} USD`}
            </span>
            <span
              className={`px-2 py-0.5 rounded-md text-[11px] font-bold font-mono-num ${
                pricing.isPromoActive
                  ? 'bg-emerald-600 text-white'
                  : 'bg-blue-600 text-white'
              }`}
            >
              {effectiveActivatedCount} / {APP_PROMO_MAX_ACCOUNTS} cupos usados
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {pricing.isPromoActive
              ? `Quedan ${pricing.promoRemaining} ${
                  pricing.promoRemaining === 1 ? 'cupo promocional' : 'cupos promocionales'
                } de $${APP_PROMO_PRICE_USD} USD. Al completar ${APP_PROMO_MAX_ACCOUNTS} cuentas activas, el precio visible cambiará automáticamente a $${APP_REGULAR_PRICE_USD} USD.`
              : `Se completaron las ${APP_PROMO_MAX_ACCOUNTS} cuentas iniciales de $${APP_PROMO_PRICE_USD} USD. Todas las pantallas muestran ahora el precio regular de $${APP_REGULAR_PRICE_USD} USD (+ $${MAINTENANCE_PRICE_USD}/mes mantenimiento opcional).`}
          </p>
        </div>

        <div className="text-right font-mono-num shrink-0">
          <span className="block text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
            Precio actual
          </span>
          <span className="text-xl font-extrabold text-emerald-600">
            ${pricing.currentPriceUsd} USD
          </span>
        </div>
      </div>

      {/* Sub-navigation between License Control, Payment Methods, Sold Accounts & Messages */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 theme-pill-group border rounded-2xl w-fit">
        <button
          type="button"
          onClick={() => onChangeSubView('licenses')}
          className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
            subView === 'licenses' ? 'theme-pill-active' : 'theme-pill'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Licencias y Enlaces</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeSubView('payments')}
          className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
            subView === 'payments'
              ? 'theme-pill-active'
              : !hasAnyPaymentMethod(paymentSettings)
              ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
              : 'theme-pill'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          <span>Mis Datos de Pago</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeSubView('sold')}
          className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
            subView === 'sold'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'theme-pill'
          }`}
        >
          <BookOpenCheck className="w-4 h-4" />
          <span>Cuentas Vendidas ({soldAccounts.length})</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeSubView('messages')}
          className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
            subView === 'messages'
              ? 'theme-pill-active'
              : unreadMessagesCount > 0
              ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
              : 'theme-pill'
          }`}
        >
          <BellRing className="w-4 h-4" />
          <span>
            Mensajes ({developerMessages.length}
            {unreadMessagesCount > 0 ? ` · ${unreadMessagesCount} nuevos` : ''})
          </span>
        </button>
      </div>

      {subView === 'licenses' ? (
        <>
          {/* Share & Install Link Card for Creator */}
          <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Enlace para Enviar a Clientes (Descarga e Instalación)
                </h2>
              </div>
              <button
                type="button"
                onClick={handleResetShareUrl}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar enlace oficial</span>
              </button>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Envía este enlace a tus clientes para que abran e instalen la app directo en su teléfono con 7 días de prueba gratis (licencia completa ${pricing.currentPriceUsd} · regular ${APP_REGULAR_PRICE_USD} · mantenimiento opcional ${MAINTENANCE_PRICE_USD}/mes).
            </p>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={shareUrl}
                onChange={(e) => handleShareUrlChange(e.target.value)}
                placeholder="https://..."
                className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border theme-input text-xs sm:text-sm font-mono-num"
              />
              <div className="flex flex-wrap sm:flex-nowrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyShareUrl}
                  className="flex-1 sm:flex-initial min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl theme-btn-primary text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar Enlace</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyWhatsappInvite}
                  className="flex-1 sm:flex-initial min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Copiar para WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 transition-colors whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Compartir</span>
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <button
                type="button"
                onClick={() => setShowApkGuide((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 text-left text-xs font-semibold text-slate-800"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  ¿Cómo generar el archivo .APK para Google Drive o Play Store?
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                    showApkGuide ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showApkGuide && (
                <div className="pt-1.5 space-y-2.5 text-xs text-slate-700 leading-relaxed">
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
                    <strong>Importante:</strong> Para que PWABuilder pueda crear el <strong>.APK</strong> (y no dé error 404), la app primero debe estar publicada en una URL pública real.
                  </div>
                  <ol className="space-y-1.5 list-decimal pl-4">
                    <li>
                      <strong>Publica tu app gratis:</strong> en esta plataforma descarga el proyecto (menú superior → Descargar) y súbelo gratis a <strong>Vercel</strong>, <strong>Netlify</strong> o <strong>Firebase Hosting</strong> (o usa el botón <strong>Deploy / Compartir</strong> público arriba si está habilitado en tu cuenta) para obtener tu enlace público tipo <span className="font-mono-num text-slate-900">https://mi-negocio.vercel.app</span>.
                    </li>
                    <li>
                      <strong>Genera el APK en PWABuilder:</strong> entra a <strong>PWABuilder</strong>, pega ese enlace público que ya abre sin error 404, pulsa <strong>Start → Package for Stores → Android → Generate Package</strong> y descarga el archivo <strong>.zip</strong>.
                    </li>
                    <li>
                      <strong>Sube a Google Drive y comparte:</strong> descomprime el <strong>.zip</strong>, sube el archivo <strong>.apk</strong> a tu <strong>Google Drive</strong> con permiso <em>«Cualquier persona con el enlace»</em> y pega ese link de Drive aquí arriba para enviárselo a tus clientes.
                    </li>
                  </ol>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500">
                      El mismo .zip incluye también el archivo .aab para subirla luego a Google Play Store.
                    </span>
                    <a
                      href="https://www.pwabuilder.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Abrir PWABuilder</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* KPI Overview */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="surface-card rounded-2xl p-4">
              <p className="text-xs font-medium text-[var(--text-secondary)]">Clientes Registrados</p>
              <p className="mt-1 text-xl font-bold font-mono-num text-[var(--text-primary)]">{counts.total}</p>
            </div>
            <div className="surface-card rounded-2xl p-4">
              <p className="text-xs font-medium text-[var(--text-secondary)]">En Prueba (7 días)</p>
              <p className="mt-1 text-xl font-bold font-mono-num text-[var(--accent-text)]">{counts.trial}</p>
            </div>
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-emerald-800">
                Licencias Pagas (${pricing.currentPriceUsd})
              </p>
              <p className="mt-1 text-xl font-bold font-mono-num text-emerald-700">{counts.active}</p>
            </div>
            <div className="surface-card rounded-2xl p-4">
              <p className="text-xs font-medium text-[var(--text-secondary)]">Vencidas / Suspendidas</p>
              <p className="mt-1 text-xl font-bold font-mono-num text-red-600">{counts.suspended}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Remote Cloud Licenses List */}
            <div className="lg:col-span-8 surface-card rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Control Remoto de Licencias (Nube)
                  </h2>
                </div>

                <div className="relative w-full sm:w-56">
                  <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar cliente o correo…"
                    className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl border theme-input text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center gap-1 p-1 theme-pill-group rounded-xl overflow-x-auto">
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'trial', label: 'En Prueba' },
                    { id: 'active', label: `Activas (${counts.active})` },
                    { id: 'suspended', label: 'Suspendidas' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                      filter === tab.id ? 'theme-pill-active' : 'theme-pill'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {filtered.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No hay clientes en esta categoría todavía.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filtered.map((lic) => {
                    const daysLeft = getLicenseRemainingDays(lic.trialEndsAtMs);
                    const maintDays = lic.maintenanceUntilMs
                      ? getLicenseRemainingDays(lic.maintenanceUntilMs)
                      : 0;
                    const expired = lic.status === 'trial' && isLicenseBlocked(lic);
                    const noteVal =
                      notesDraft[lic.id] !== undefined ? notesDraft[lic.id] : lic.notes;
                    const busy = updatingId === lic.id;
                    const alreadyLogged = isLicenseLoggedAsSold(lic);

                    return (
                      <div key={lic.id} className="py-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900">{lic.businessName}</p>
                            <p className="text-xs text-slate-500 break-all">
                              {lic.email || 'Sin correo'} · Código:{' '}
                              <span className="font-mono-num font-semibold text-slate-700">
                                {lic.deviceCode}
                              </span>
                            </p>
                          </div>

                          <div className="text-xs font-semibold shrink-0 text-right space-y-0.5">
                            <div>
                              {lic.status === 'active' ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Licencia Completa
                                </span>
                              ) : lic.status === 'suspended' ? (
                                <span className="inline-flex items-center gap-1 text-red-600">
                                  <Ban className="w-3.5 h-3.5" />
                                  Suspendida
                                </span>
                              ) : expired ? (
                                <span className="inline-flex items-center gap-1 text-red-600">
                                  <Clock className="w-3.5 h-3.5" />
                                  Prueba vencida
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-blue-700 font-mono-num">
                                  <Clock className="w-3.5 h-3.5" />
                                  Prueba: {daysLeft} {daysLeft === 1 ? 'día' : 'días'}
                                </span>
                              )}
                            </div>

                            {maintDays > 0 ? (
                              <p className="text-[11px] font-medium text-blue-700 font-mono-num">
                                Mant. activo ({maintDays}d)
                              </p>
                            ) : lic.status === 'active' ? (
                              <p className="text-[11px] font-medium text-slate-400">
                                Sin mant. (${MAINTENANCE_PRICE_USD}/mes)
                              </p>
                            ) : null}
                          </div>
                        </div>

                        <input
                          type="text"
                          value={noteVal}
                          onChange={(e) =>
                            setNotesDraft((prev) => ({ ...prev, [lic.id]: e.target.value }))
                          }
                          placeholder={`Nota interna (ej. Pagó $${pricing.currentPriceUsd} Pago Móvil)`}
                          className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border theme-input text-xs"
                        />

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleAction(
                                lic,
                                'active',
                                lic.trialEndsAtMs,
                                `Licencia completa liberada para ${lic.businessName}`
                              )
                            }
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                          >
                            Liberar Completa (${pricing.currentPriceUsd})
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleAddMaintenanceMonth(lic)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 disabled:opacity-50 transition-colors inline-flex items-center gap-1"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            <span>+30d Mant. (${MAINTENANCE_PRICE_USD})</span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleAction(
                                lic,
                                'trial',
                                Date.now() + 7 * 86400 * 1000,
                                `Prueba extendida +7 días para ${lic.businessName}`
                              )
                            }
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
                          >
                            +7 días prueba
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleAction(
                                lic,
                                'suspended',
                                lic.trialEndsAtMs,
                                `Acceso suspendido para ${lic.businessName}`
                              )
                            }
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50 transition-colors"
                          >
                            Suspender
                          </button>

                          <button
                            type="button"
                            onClick={() => handleQuickRecoveryForClient(lic)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
                          >
                            Código Olvido Clave
                          </button>

                          {lic.ownerId !== creatorUid && !isCreatorEmail(lic.email) && (
                            <button
                              type="button"
                              onClick={() => handleOpenComposerForLicense(lic)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 transition-colors inline-flex items-center gap-1"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>Enviar Mensaje</span>
                            </button>
                          )}

                          {!alreadyLogged && (
                            <button
                              type="button"
                              onClick={() => handlePrefillSaleFromLicense(lic)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors"
                            >
                              + Inventario Vendidas
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Offline Key Generator + Password Recovery + Step-by-Step Guide */}
            <div className="lg:col-span-4 space-y-4">
              <form
                onSubmit={handleGenerateKey}
                className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Llaves Offline (Sin Correo)
                  </h2>
                </div>

                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Si un comprador usa la app sin correo (solo en su teléfono), pídele su{' '}
                  <strong>Código de instalación</strong> y genera aquí su llave única.
                </p>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Código de instalación del cliente
                  </label>
                  <input
                    type="text"
                    value={deviceCodeInput}
                    onChange={(e) => setDeviceCodeInput(e.target.value.toUpperCase())}
                    placeholder="Ej. MN-4A9F-2K8B"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border theme-input text-sm font-mono-num uppercase"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Tipo de licencia
                  </label>
                  <select
                    value={offlinePlan}
                    onChange={(e) => setOfflinePlan(e.target.value as 'full' | 'trial7')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border theme-input text-sm"
                  >
                    <option value="full">
                      Licencia Completa (${pricing.currentPriceUsd} - Permanente)
                    </option>
                    <option value="trial7">Extender Prueba (+7 días)</option>
                  </select>
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl theme-btn-primary text-sm font-semibold transition-colors"
                >
                  Generar Llave de Activación
                </button>

                {generatedKey && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-2">
                    <p className="text-[11px] font-medium text-emerald-800">
                      Envía esta llave al cliente (por WhatsApp o mensaje):
                    </p>
                    <p className="text-sm font-bold font-mono-num text-emerald-950 break-all">
                      {generatedKey}
                    </p>
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={handleCopyKey}
                        className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copiar Llave
                      </button>
                      {offlinePlan === 'full' && (
                        <button
                          type="button"
                          onClick={handlePrefillSaleFromOfflineKey}
                          className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400 bg-white text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          Registrar en Cuentas Vendidas (${pricing.currentPriceUsd})
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </form>

              {/* Password Recovery Code Generator (Forgot Password) */}
              <form
                onSubmit={handleGenerateRecoveryCode}
                className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  <h2 className="text-base font-bold text-slate-900">
                    Recuperar Clave de Cliente
                  </h2>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  Si un cliente olvidó su contraseña (y también sus preguntas secretas), pídele su{' '}
                  <strong>Código de instalación</strong> en «¿Olvidaste tu clave?» y envíale este código temporal (válido 72 horas).
                </p>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Código de instalación del cliente
                  </label>
                  <input
                    type="text"
                    value={recoverDeviceInput}
                    onChange={(e) => setRecoverDeviceInput(e.target.value.toUpperCase())}
                    placeholder="Ej. MN-4A9F-2K8B"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 transition-colors"
                >
                  Generar Código de Recuperación
                </button>

                {generatedRecoveryCode && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2">
                    <p className="text-[11px] font-medium text-amber-900">
                      Envía este código al cliente para restablecer su clave:
                    </p>
                    <p className="text-sm font-bold font-mono-num text-amber-950 break-all">
                      {generatedRecoveryCode}
                    </p>
                    <button
                      type="button"
                      onClick={handleCopyRecoveryCode}
                      className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copiar Código
                    </button>
                  </div>
                )}
              </form>

              {/* Built-in Step-by-Step Guide for Non-Email Users */}
              <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4 sm:p-5 space-y-3">
                <button
                  type="button"
                  onClick={() => setShowOfflineGuide((prev) => !prev)}
                  className="w-full flex items-center justify-between gap-2 text-left"
                >
                  <span className="inline-flex items-center gap-2 text-sm font-bold text-blue-950">
                    <HelpCircle className="w-4 h-4 text-blue-600 shrink-0" />
                    Guía: Cómo activar a un cliente sin correo
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-blue-700 shrink-0 transition-transform ${
                      showOfflineGuide ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {showOfflineGuide && (
                  <ol className="space-y-2.5 text-xs text-slate-700 leading-relaxed pt-1">
                    <li className="bg-white/90 border border-blue-100 rounded-xl p-2.5">
                      <strong className="text-slate-900">1. El cliente busca su código:</strong>
                      <br />
                      Cuando se le acaben los 7 días de prueba (o si toca arriba donde dice{' '}
                      <span className="font-semibold text-amber-800">
                        «Prueba: X días · Activar (${pricing.currentPriceUsd})»
                      </span>
                      ), le aparecerá su{' '}
                      <span className="font-mono-num font-semibold text-slate-900">
                        Código de instalación
                      </span>{' '}
                      (ej. <span className="font-mono-num">MN-4A9F-2K8B</span>).
                    </li>

                    <li className="bg-white/90 border border-blue-100 rounded-xl p-2.5">
                      <strong className="text-slate-900">2. Te envía ese código y te paga:</strong>
                      <br />
                      El cliente toca{' '}
                      <span className="font-semibold">
                        «Copiar mis datos para confirmar pago (${pricing.currentPriceUsd})»
                      </span>{' '}
                      y te lo manda por WhatsApp junto con el pago (${APP_PROMO_PRICE_USD} promo primeras {APP_PROMO_MAX_ACCOUNTS} cuentas / ${APP_REGULAR_PRICE_USD} regular).
                    </li>

                    <li className="bg-white/90 border border-blue-100 rounded-xl p-2.5">
                      <strong className="text-slate-900">3. Tú generas la llave aquí arriba:</strong>
                      <br />
                      Escribes ese código en <strong>Código de instalación del cliente</strong>, eliges{' '}
                      <strong>Licencia Completa (${pricing.currentPriceUsd} - Permanente)</strong> y presionas{' '}
                      <strong>Generar Llave de Activación</strong> (te dará algo como{' '}
                      <span className="font-mono-num font-semibold">FULL-XXXX-XXXX</span>).
                    </li>

                    <li className="bg-white/90 border border-blue-100 rounded-xl p-2.5">
                      <strong className="text-slate-900">4. El cliente pega la llave y listo:</strong>
                      <br />
                      Le envías esa llave; el cliente la pega en{' '}
                      <span className="font-semibold">«Ingresa tu Llave de Activación»</span> y toca{' '}
                      <strong>Activar Licencia</strong>. También puedes pulsar{' '}
                      <strong>Registrar en Cuentas Vendidas</strong> para llevar el control de tus ingresos y mantenimientos mensuales (${MAINTENANCE_PRICE_USD}/mes).
                    </li>
                  </ol>
                )}
              </div>
            </div>
          </div>
        </>
      ) : subView === 'sold' ? (
        /* Sold Accounts Inventory Sub-view */
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Movimientos / Ventas</p>
              <p className="mt-1 text-xl font-bold font-mono-num text-slate-900">
                {soldSummary.total}
              </p>
            </div>
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-emerald-800">Total Recaudado</p>
              <p className="mt-1 text-xl font-bold font-mono-num text-emerald-700">
                {formatUsd(soldSummary.revenue)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Sin Correo (Offline)</p>
              <p className="mt-1 text-xl font-bold font-mono-num text-blue-600">
                {soldSummary.offlineCount}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <p className="text-xs font-medium text-slate-500">Con Correo (Nube)</p>
              <p className="mt-1 text-xl font-bold font-mono-num text-slate-800">
                {soldSummary.cloudCount}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Register / Edit Sold Account Form */}
            <form
              onSubmit={handleSubmitSale}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <PlusCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  <h2 className="text-base font-bold text-slate-900">
                    {editingSaleId ? 'Editar Venta' : 'Registrar Cuenta Vendida'}
                  </h2>
                </div>
                {editingSaleId && (
                  <button
                    type="button"
                    onClick={resetSaleForm}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                  >
                    Cancelar
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Nombre del cliente *
                </label>
                <input
                  type="text"
                  value={saleClientName}
                  onChange={(e) => setSaleClientName(e.target.value)}
                  placeholder="Ej. Luis Pérez"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Nombre del negocio
                </label>
                <input
                  type="text"
                  value={saleBusinessName}
                  onChange={(e) => setSaleBusinessName(e.target.value)}
                  placeholder="Ej. Bodega Luis"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Teléfono / WhatsApp o Correo
                </label>
                <input
                  type="text"
                  value={saleContact}
                  onChange={(e) => setSaleContact(e.target.value)}
                  placeholder="Ej. 0414-0000000 o correo@gmail.com"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {!editingSaleId && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Modalidad
                      </label>
                      <select
                        value={saleMode}
                        onChange={(e) => setSaleMode(e.target.value as SoldAccountMode)}
                        className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="offline">Sin Correo (Offline)</option>
                        <option value="cloud">Con Correo (Nube)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Código instalación
                      </label>
                      <input
                        type="text"
                        value={saleDeviceCode}
                        onChange={(e) => setSaleDeviceCode(e.target.value.toUpperCase())}
                        placeholder="MN-XXXX-XXXX"
                        className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono-num uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Llave entregada (si aplica)
                    </label>
                    <input
                      type="text"
                      value={saleActivationKey}
                      onChange={(e) => setSaleActivationKey(e.target.value)}
                      placeholder="Ej. FULL-XXXX-XXXX o Remota"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Monto ($ USD)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={saleAmountStr}
                    onChange={(e) => setSaleAmountStr(e.target.value)}
                    placeholder={String(pricing.currentPriceUsd)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border theme-input text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Método de pago
                  </label>
                  <select
                    value={salePaymentMethod}
                    onChange={(e) => setSalePaymentMethod(e.target.value)}
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border theme-input text-xs"
                  >
                    <option value="Pago Móvil">Pago Móvil</option>
                    <option value="Efectivo">Efectivo ($)</option>
                    <option value="Zelle">Zelle</option>
                    <option value="Binance / USDT">Binance / USDT</option>
                    <option value="Transferencia">Transferencia</option>
                    <option value="Mantenimiento ($1/mes)">Mantenimiento ($1/mes)</option>
                    <option value="Otro">Otro</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSaleAmountStr(String(APP_PROMO_PRICE_USD));
                    if (!saleNotes) setSaleNotes(`Licencia promo (${APP_PROMO_PRICE_USD})`);
                  }}
                  className="min-h-[32px] px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100 transition-colors"
                >
                  Promo (${APP_PROMO_PRICE_USD})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSaleAmountStr(String(APP_REGULAR_PRICE_USD));
                    if (!saleNotes) setSaleNotes('Licencia completa');
                  }}
                  className="min-h-[32px] px-2 py-1 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-semibold hover:bg-blue-100 transition-colors"
                >
                  Regular (${APP_REGULAR_PRICE_USD})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSaleAmountStr(String(MAINTENANCE_PRICE_USD));
                    setSalePaymentMethod('Mantenimiento ($1/mes)');
                    setSaleNotes('Mantenimiento mensual');
                  }}
                  className="min-h-[32px] px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 text-[11px] font-semibold hover:bg-slate-100 transition-colors"
                >
                  Mant. (${MAINTENANCE_PRICE_USD})
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">Notas</label>
                <input
                  type="text"
                  value={saleNotes}
                  onChange={(e) => setSaleNotes(e.target.value)}
                  placeholder="Ref. de pago o detalles…"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border theme-input text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={savingSale}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors"
              >
                {savingSale
                  ? 'Guardando…'
                  : editingSaleId
                  ? 'Actualizar Registro'
                  : 'Guardar Cuenta Vendida'}
              </button>
            </form>

            {/* Sold Accounts Inventory List */}
            <div className="lg:col-span-8 surface-card rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpenCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Historial de Cuentas Vendidas
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 sm:w-52">
                    <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={soldSearch}
                      onChange={(e) => setSoldSearch(e.target.value)}
                      placeholder="Buscar cliente, código…"
                      className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl border theme-input text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleExportSoldCsv}
                    className="min-h-[38px] px-3 py-1.5 inline-flex items-center gap-1.5 rounded-xl theme-btn-primary text-xs font-semibold transition-colors shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1 p-1 theme-pill-group rounded-xl w-fit">
                {(
                  [
                    { id: 'all', label: 'Todas' },
                    { id: 'offline', label: 'Sin Correo (Offline)' },
                    { id: 'cloud', label: 'Con Correo (Nube)' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSoldFilter(t.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap ${
                      soldFilter === t.id ? 'theme-pill-active' : 'theme-pill'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {filteredSold.length === 0 ? (
                <p className="py-10 text-center text-xs text-[var(--text-secondary)]">
                  Aún no hay cuentas vendidas registradas en este filtro. Cuando liberes una licencia o generes una llave (${pricing.currentPriceUsd}) podrás registrarla aquí.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredSold.map((sale) => (
                    <div key={sale.id} className="py-3.5 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900">
                            {sale.clientName}
                            {sale.businessName && sale.businessName !== sale.clientName && (
                              <span className="font-normal text-slate-500">
                                {' '}
                                · {sale.businessName}
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 break-all">
                            {sale.saleDate} ·{' '}
                            <span className="font-semibold text-slate-700">
                              {sale.accessMode === 'cloud'
                                ? 'Con Correo (Nube)'
                                : 'Sin Correo (Offline)'}
                            </span>
                            {sale.paymentMethod ? ` · ${sale.paymentMethod}` : ''}
                            {sale.contact ? ` · ${sale.contact}` : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-sm font-bold font-mono-num text-emerald-700">
                            {formatUsd(sale.amountUsd)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleStartEditSale(sale)}
                            aria-label={`Editar venta ${sale.clientName}`}
                            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSale(sale)}
                            aria-label={`Eliminar venta ${sale.clientName}`}
                            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {(sale.deviceCode || sale.activationKey || sale.notes) && (
                        <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-3 gap-y-1">
                          {sale.deviceCode && (
                            <span>
                              Código:{' '}
                              <strong className="font-mono-num text-slate-800">
                                {sale.deviceCode}
                              </strong>
                            </span>
                          )}
                          {sale.activationKey && (
                            <span>
                              Llave:{' '}
                              <strong className="font-mono-num text-slate-800">
                                {sale.activationKey}
                              </strong>
                            </span>
                          )}
                          {sale.notes && <span>Nota: {sale.notes}</span>}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : subView === 'payments' ? (
        /* Creator Payment Methods Configuration Sub-view */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSavePaymentSettings}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-blue-600 shrink-0" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Tus Datos de Cobro (Pago Móvil, Banco y Binance)
                </h2>
                <p className="text-xs text-slate-500">
                  Los clientes verán estos datos automáticamente en Soporte y en su pantalla de Activación para transferirte y adjuntarte su comprobante.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tu número de WhatsApp (con código de país, sin +)
              </label>
              <input
                type="text"
                value={payDraft.creatorWhatsapp}
                onChange={(e) =>
                  setPayDraft((prev) => ({ ...prev, creatorWhatsapp: e.target.value }))
                }
                placeholder="Ej. 584141234567"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Si lo configuras, cuando un cliente toque «Enviar por WhatsApp» se abrirá directo tu chat.
              </p>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-blue-900 mb-1">
                <Smartphone className="w-3.5 h-3.5 text-blue-600" />
                <span>Pago Móvil</span>
              </label>
              <textarea
                rows={3}
                maxLength={450}
                value={payDraft.pagoMovil}
                onChange={(e) =>
                  setPayDraft((prev) => ({ ...prev, pagoMovil: e.target.value }))
                }
                placeholder={'Ej.\nBanco: Banesco (0134)\nCédula / RIF: V-12345678\nTeléfono: 0414-1234567'}
                className="w-full p-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 mb-1">
                <Building2 className="w-3.5 h-3.5 text-slate-700" />
                <span>Banco Directo / Transferencia</span>
              </label>
              <textarea
                rows={3}
                maxLength={550}
                value={payDraft.bankTransfer}
                onChange={(e) =>
                  setPayDraft((prev) => ({ ...prev, bankTransfer: e.target.value }))
                }
                placeholder={'Ej.\nBanco: Mercantil (Corriente)\nCuenta: 0105-0000-00-0000000000\nTitular: Juan Pérez · C.I: V-12345678'}
                className="w-full p-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 mb-1">
                <Coins className="w-3.5 h-3.5 text-amber-600" />
                <span>Binance / USDT</span>
              </label>
              <textarea
                rows={3}
                maxLength={450}
                value={payDraft.binance}
                onChange={(e) =>
                  setPayDraft((prev) => ({ ...prev, binance: e.target.value }))
                }
                placeholder={'Ej.\nBinance Pay ID: 123456789\nCorreo Binance: tu@correo.com\nRed USDT: BEP20 / TRC20'}
                className="w-full p-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Notas o instrucciones para el cliente (opcional)
              </label>
              <textarea
                rows={2}
                maxLength={450}
                value={payDraft.extraNotes}
                onChange={(e) =>
                  setPayDraft((prev) => ({ ...prev, extraNotes: e.target.value }))
                }
                placeholder={`Ej. Licencia completa $${pricing.currentPriceUsd} a tasa BCV del día. Envía captura del pago y tu código MN-XXXX-XXXX.`}
                className="w-full p-3 rounded-xl border theme-input text-xs sm:text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={savingPaymentSettings}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl theme-btn-primary text-sm font-semibold disabled:opacity-60 transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>
                {savingPaymentSettings ? 'Guardando datos…' : 'Guardar y Publicar Datos de Pago'}
              </span>
            </button>
          </form>

          <div className="lg:col-span-5 surface-card rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Vista previa (Así lo ve tu cliente)
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Cada método incluye botón «Copiar» con 1 toque para evitar errores al transferir.
            </p>
            <PaymentMethodsDisplay settings={payDraft} onToast={onToast} />
            {hasAnyPaymentMethod(payDraft) && (
              <button
                type="button"
                onClick={() => {
                  setComposerMode('cloud');
                  setComposerCategory('activacion');
                  setComposerText(formatPaymentMethodsSummary(payDraft));
                  onChangeSubView('messages');
                }}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl theme-btn-primary text-xs font-semibold transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Enviar estos datos por Mensaje a un cliente</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Developer Messages: Outgoing Composer + Two-Way Inbox */
        <div className="space-y-6">
          {expiringSoonLicenses.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-950 leading-relaxed">
                <strong>Aviso preventivo:</strong>{' '}
                {expiringSoonLicenses.length === 1
                  ? `1 cliente (${expiringSoonLicenses[0].businessName}) está por terminar su prueba gratis.`
                  : `${expiringSoonLicenses.length} clientes están a 2 días o menos de terminar su prueba gratis.`}
              </div>
              <button
                type="button"
                onClick={() => {
                  setComposerMode('cloud');
                  setComposerTargetUid(
                    expiringSoonLicenses.length === 1 ? expiringSoonLicenses[0].ownerId : 'all'
                  );
                  setComposerCategory('activacion');
                  setComposerText(
                    `Hola, tu prueba gratuita de Mi Negocio está por vencer. Si deseas activar tu licencia completa ($${pricing.currentPriceUsd} USD), aquí tienes los datos de pago:\n\n${
                      hasAnyPaymentMethod(paymentSettings)
                        ? formatPaymentMethodsSummary(paymentSettings)
                        : 'Escríbenos aquí mismo para coordinar tu activación.'
                    }`
                  );
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors shrink-0"
              >
                Preparar aviso con datos de pago
              </button>
            </div>
          )}

          {/* Composer Card: Send Message to Specific Client, All Cloud Clients, or Offline via WhatsApp */}
          <form
            onSubmit={handleSendComposerMessage}
            className="surface-card rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Enviar Mensaje a Cliente(s)
                </h2>
              </div>

              <div className="flex items-center gap-1 p-1 theme-pill-group rounded-xl">
                <button
                  type="button"
                  onClick={() => setComposerMode('cloud')}
                  className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold ${
                    composerMode === 'cloud' ? 'theme-pill-active' : 'theme-pill'
                  }`}
                >
                  Clientes en Nube ({cloudClientLicenses.length})
                </button>
                <button
                  type="button"
                  onClick={() => setComposerMode('whatsapp')}
                  className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold ${
                    composerMode === 'whatsapp'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'theme-pill'
                  }`}
                >
                  Sin Correo / WhatsApp
                </button>
              </div>
            </div>

            {composerMode === 'cloud' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Destinatario (con cuenta Google)
                  </label>
                  <select
                    value={composerTargetUid}
                    onChange={(e) => setComposerTargetUid(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border theme-input text-xs sm:text-sm"
                  >
                    <option value="all">
                      Todos los clientes en la nube ({cloudClientLicenses.length})
                    </option>
                    {cloudClientLicenses.map((lic) => (
                      <option key={lic.id} value={lic.ownerId}>
                        {lic.businessName} · {lic.email || 'Nube'} ({lic.deviceCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Categoría del mensaje
                  </label>
                  <select
                    value={composerCategory}
                    onChange={(e) => setComposerCategory(e.target.value as DeveloperMessageCategory)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border theme-input text-xs sm:text-sm"
                  >
                    <option value="aviso">Aviso / Comunicado general</option>
                    <option value="activacion">Activación / Licencia / Pago</option>
                    <option value="consulta">Seguimiento / Soporte</option>
                  </select>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950 leading-relaxed">
                Los clientes que usan la app <strong>sin correo (solo en su dispositivo)</strong> no tienen buzón en la nube. Escribe tu mensaje o inserta tus datos de pago abajo y ábrelo directo en <strong>WhatsApp</strong> o cópialo.
              </div>
            )}

            {/* Quick 1-click composer templates */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (!hasAnyPaymentMethod(paymentSettings)) {
                    onToast('info', 'Primero configura tus cuentas en "Mis Datos de Pago"');
                    onChangeSubView('payments');
                    return;
                  }
                  setComposerCategory('activacion');
                  setComposerText(formatPaymentMethodsSummary(paymentSettings));
                }}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-semibold hover:bg-blue-100 transition-colors"
              >
                + Insertar Datos de Pago
              </button>
              <button
                type="button"
                onClick={() => {
                  setComposerCategory('activacion');
                  setComposerText(
                    `¡Pago verificado! Tu licencia completa de Mi Negocio ($${pricing.currentPriceUsd} USD) ya está activada de forma permanente. Gracias por tu confianza.`
                  );
                }}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100 transition-colors"
              >
                + Confirmar Licencia Activada
              </button>
              <button
                type="button"
                onClick={() => {
                  setComposerCategory('aviso');
                  setComposerText(
                    `Recordatorio amable: puedes renovar tu plan opcional de mantenimiento y mejoras continuas por $${MAINTENANCE_PRICE_USD}/mes adjuntando tu comprobante en Soporte.`
                  );
                }}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 text-[11px] font-semibold hover:bg-slate-100 transition-colors"
              >
                + Recordar Mantenimiento ($1/mes)
              </button>
            </div>

            <div>
              <textarea
                rows={3}
                maxLength={950}
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                placeholder={
                  composerMode === 'cloud'
                    ? 'Escribe un aviso, confirmación de pago o mensaje directo que aparecerá en el botón Soporte del cliente…'
                    : 'Escribe el mensaje o pega la llave de activación para enviar por WhatsApp…'
                }
                className="w-full p-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {composerMode === 'cloud' && (
              <AttachmentInput
                attachment={composerAttachment}
                onChange={setComposerAttachment}
                onToast={onToast}
                disabled={sendingComposer}
                label="Adjuntar imagen, QR o documento al mensaje (opcional)"
              />
            )}

            {composerMode === 'cloud' ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500">
                  {composerTargetUid === 'all'
                    ? `Se enviará a ${cloudClientLicenses.length} ${
                        cloudClientLicenses.length === 1 ? 'cliente' : 'clientes'
                      } en tiempo real.`
                    : 'El cliente verá una notificación en su botón Soporte.'}
                </p>
                <button
                  type="submit"
                  disabled={sendingComposer || cloudClientLicenses.length === 0}
                  className="min-h-[42px] px-4 py-2 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
                >
                  {composerTargetUid === 'all' ? (
                    <Users className="w-4 h-4" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>
                    {sendingComposer
                      ? 'Enviando…'
                      : composerTargetUid === 'all'
                      ? 'Enviar a Todos en la Nube'
                      : 'Enviar al Cliente'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    composerText.trim() ||
                      `Hola, te escribe soporte de Mi Negocio (${cleanShareUrl}).`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[42px] px-4 py-2 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 transition-colors"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Abrir WhatsApp con Mensaje</span>
                </a>
                <button
                  type="submit"
                  className="min-h-[42px] px-4 py-2 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors"
                >
                  <Copy className="w-4 h-4" />
                  <span>Copiar Texto</span>
                </button>
              </div>
            )}
          </form>

          {/* Developer Messages Inbox */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MailCheck className="w-4 h-4 text-blue-600 shrink-0" />
                <h2 className="text-base font-bold text-slate-900">
                  Historial de Mensajes ({developerMessages.length})
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {unreadMessagesCount > 0 && (
                  <button
                    type="button"
                    disabled={msgUpdatingId === '__all__'}
                    onClick={handleMarkAllUnreadAsRead}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 disabled:opacity-50 transition-colors"
                  >
                    Marcar todos leídos
                  </button>
                )}
                <div className="relative w-full sm:w-56">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={msgSearch}
                    onChange={(e) => setMsgSearch(e.target.value)}
                    placeholder="Buscar negocio, código, texto…"
                    className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 theme-pill-group rounded-xl overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'unread', label: `Recibidos sin leer (${unreadMessagesCount})` },
                  { id: 'sent', label: 'Enviados por ti' },
                  { id: 'activacion', label: 'Activaciones' },
                  { id: 'feedback', label: 'Sugerencias / Quejas' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMsgFilter(t.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                    msgFilter === t.id ? 'theme-pill-active' : 'theme-pill'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {filteredMessages.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                No hay mensajes en esta categoría todavía.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredMessages.map((msg) => {
                  const replyVal =
                    replyDraft[msg.id] !== undefined ? replyDraft[msg.id] : msg.reply;
                  const busy = msgUpdatingId === msg.id;
                  const matchedLicense = !msg.fromCreator
                    ? licenses.find(
                        (l) =>
                          l.ownerId === msg.senderUid ||
                          (msg.deviceCode && l.deviceCode === msg.deviceCode)
                      )
                    : undefined;

                  return (
                    <div key={msg.id} className="py-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">
                              {msg.fromCreator
                                ? `Para: ${msg.targetBusinessName || msg.businessName}`
                                : msg.businessName}
                            </span>
                            <span className="text-xs font-semibold text-blue-700">
                              · {MSG_CATEGORY_LABELS[msg.category]}
                            </span>
                            {msg.fromCreator && (
                              <span className="text-[11px] font-semibold text-emerald-700">
                                · Enviado por ti
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 break-all">
                            {msg.senderName}
                            {msg.senderEmail ? ` · ${msg.senderEmail}` : ''}
                            {msg.deviceCode ? ` · ${msg.deviceCode}` : ''} · {msg.dateTimeStr}
                          </p>
                        </div>

                        <div className="text-xs font-semibold shrink-0">
                          {msg.status === 'resolved' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {msg.fromCreator ? 'Respondido por cliente' : 'Resuelto'}
                            </span>
                          ) : msg.status === 'read' ? (
                            <span className="inline-flex items-center gap-1 text-blue-700">
                              <Check className="w-3.5 h-3.5" />
                              {msg.fromCreator ? 'Leído por cliente' : 'Leído'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-700">
                              <BellRing className="w-3.5 h-3.5" />
                              {msg.fromCreator ? 'Pendiente de lectura' : 'Nuevo (Sin leer)'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs sm:text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                        {msg.message}
                      </div>

                      <MessageAttachmentViewer
                        name={msg.attachmentName}
                        mimeType={msg.attachmentType}
                        dataUrl={msg.attachmentData}
                      />

                      {msg.fromCreator ? (
                        <div className="space-y-2">
                          {msg.reply && (
                            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950">
                              <strong className="block mb-0.5">Respuesta del cliente:</strong>
                              <p className="whitespace-pre-wrap">{msg.reply}</p>
                            </div>
                          )}
                          <div className="flex flex-wrap gap-2">
                            {msg.recipientUid && (
                              <button
                                type="button"
                                onClick={() => {
                                  setComposerMode('cloud');
                                  setComposerTargetUid(msg.recipientUid || 'all');
                                }}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 transition-colors"
                              >
                                Enviar otro mensaje
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteMessage(msg)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg text-red-600 hover:bg-red-50 text-xs font-semibold transition-colors inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Eliminar</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={replyVal}
                            onChange={(e) =>
                              setReplyDraft((prev) => ({ ...prev, [msg.id]: e.target.value }))
                            }
                            placeholder="Escribe una respuesta o código de activación para el cliente…"
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleMarkMessage(msg, 'resolved')}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                            >
                              Responder y Resolver
                            </button>

                            {msg.status === 'unread' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleMarkMessage(msg, 'read')}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
                              >
                                Marcar Leído
                              </button>
                            )}

                            {matchedLicense && matchedLicense.status !== 'active' && (
                              <button
                                type="button"
                                disabled={updatingId === matchedLicense.id}
                                onClick={async () => {
                                  await handleAction(
                                    matchedLicense,
                                    'active',
                                    matchedLicense.trialEndsAtMs,
                                    `Licencia completa liberada para ${matchedLicense.businessName}`
                                  );
                                  await handleMarkMessage(
                                    msg,
                                    'resolved',
                                    replyVal.trim() ||
                                      `¡Pago confirmado! Tu licencia completa de Mi Negocio ya fue activada en la nube.`
                                  );
                                }}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 disabled:opacity-50 transition-colors"
                              >
                                Liberar Licencia Nube (${pricing.currentPriceUsd})
                              </button>
                            )}

                            {msg.deviceCode && (
                              <button
                                type="button"
                                onClick={() => handleGenerateKeyIntoReply(msg)}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 transition-colors inline-flex items-center gap-1"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                                <span>Generar Llave FULL</span>
                              </button>
                            )}

                            {replyVal.trim() && (
                              <a
                                href={buildWhatsappLink(
                                  '',
                                  `Hola ${msg.senderName} (${msg.businessName}): ${replyVal.trim()}`
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-emerald-200 bg-white text-emerald-700 text-xs font-semibold hover:bg-emerald-50 transition-colors inline-flex items-center gap-1"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>WhatsApp</span>
                              </a>
                            )}

                            {msg.category === 'activacion' && (
                              <button
                                type="button"
                                onClick={() => handleJumpToLicenseFromMessage(msg)}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
                              >
                                Ir a su Licencia
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteMessage(msg)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg text-red-600 hover:bg-red-50 text-xs font-semibold transition-colors inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Eliminar</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
