import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Building2,
  Check,
  Cloud,
  Copy,
  Download,
  HelpCircle,
  KeyRound,
  Lock,
  LogIn,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  UploadCloud,
  UserPlus,
  Users,
} from 'lucide-react';
import { AppUpdateStatus, formatBuildLabel } from '../services/appUpdateService';
import {
  encodeSecurityQuestions,
  parseSecurityQuestions,
  SECURITY_QUESTIONS,
  verifyCreatorRecoveryCode,
  verifySecurityAnswers,
} from '../services/recoveryService';
import { StaffAccessInvite, StaffMember } from '../types';
import { formatNum, getShiftShortLabel, parseNum } from '../utils/format';
import { BrandLogoBadge, MascotAvatarBadge } from './blocks/Block1BrandingEngine';
import { LegalTab } from './LegalModal';
import { PWAInstallBanner, PWAInstallButton } from './PWAInstallButton';

export type StorageMode = 'none' | 'cloud' | 'local';

export interface DrawerHandoffInfo {
  status: 'closed' | 'open' | 'none';
  cashUsd: number;
  cashBs: number;
  fromLabel?: string;
  isEstimated?: boolean;
}

interface LoginViewProps {
  mode: StorageMode;
  firebaseUser: User | null;
  authLoading: boolean;
  dataLoading: boolean;
  cloudError: boolean;
  authErrorDetail?: string | null;
  firebaseProjectId?: string;
  needsAdminSetup: boolean;
  hasLocalWorkspace: boolean;
  localCounts?: { inv: number; tx: number; fi: number; cust: number };
  localMergeOffer: 'none' | 'upload' | 'merge';
  uploadingLocal: boolean;
  linkedBusinesses: StaffAccessInvite[];
  activeBusinessUid: string | null;
  preferredStaffId?: string | null;
  staff: StaffMember[];
  businessName: string;
  logoData?: string;
  mascotData?: string;
  savedRate: number;
  drawerHandoffInfo?: DrawerHandoffInfo;
  recoveryData?: string;
  deviceCode: string;
  onSelectCloudMode: () => Promise<void>;
  onSelectLocalMode: () => void;
  onRetryCloudCheck: () => Promise<void>;
  onSelectLinkedBusiness: (invite: StaffAccessInvite) => Promise<void>;
  onSwitchToOwnBusiness: () => void;
  onUploadOrMergeLocal: (action: 'upload' | 'merge') => Promise<void>;
  onDismissLocalMerge: () => void;
  onExitMode: () => Promise<void>;
  onCreateAdminWorkspace: (params: {
    businessName: string;
    adminName: string;
    adminPin: string;
    masterPin: string;
    rate: number;
    recoveryData?: string;
    openGuideAfter: boolean;
  }) => Promise<void>;
  onStartShift: (
    staff: StaffMember,
    rate: number,
    openingCashUsd: number,
    openingCashBs: number
  ) => Promise<void>;
  onResetStaffPin: (params: {
    staffId: string;
    newPin: string;
    alsoResetMasterPin: boolean;
  }) => Promise<void>;
  onOpenGuide: () => void;
  onOpenLegal?: (tab: LegalTab) => void;
  appUpdateStatus: AppUpdateStatus;
  onCheckUpdate: () => Promise<void>;
  onApplyUpdate: () => Promise<void>;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  mode,
  firebaseUser,
  authLoading,
  dataLoading,
  cloudError,
  authErrorDetail,
  firebaseProjectId,
  needsAdminSetup,
  hasLocalWorkspace,
  localCounts,
  localMergeOffer,
  uploadingLocal,
  linkedBusinesses,
  activeBusinessUid,
  preferredStaffId,
  staff,
  businessName,
  logoData,
  mascotData,
  savedRate,
  drawerHandoffInfo,
  recoveryData,
  deviceCode,
  onSelectCloudMode,
  onSelectLocalMode,
  onRetryCloudCheck,
  onSelectLinkedBusiness,
  onSwitchToOwnBusiness,
  onUploadOrMergeLocal,
  onDismissLocalMerge,
  onExitMode,
  onCreateAdminWorkspace,
  onStartShift,
  onResetStaffPin,
  onOpenGuide,
  onOpenLegal,
  appUpdateStatus,
  onCheckUpdate,
  onApplyUpdate,
  onError,
  onSuccess,
}) => {
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [pin, setPin] = useState('');
  const [rateInput, setRateInput] = useState('');
  const rateTouchedRef = useRef(false);
  const [openingUsdStr, setOpeningUsdStr] = useState('0');
  const [openingBsStr, setOpeningBsStr] = useState('0');
  const cashTouchedRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  // Autonomous Admin setup state
  const [bizNameInput, setBizNameInput] = useState('Mi Negocio');
  const [adminNameInput, setAdminNameInput] = useState('');
  const [adminPinInput, setAdminPinInput] = useState('');
  const [masterPinInput, setMasterPinInput] = useState('');
  const [setupRateInput, setSetupRateInput] = useState('');
  const [setupQ1, setSetupQ1] = useState<string>(SECURITY_QUESTIONS[0]);
  const [setupA1, setSetupA1] = useState('');
  const [setupQ2, setSetupQ2] = useState<string>(SECURITY_QUESTIONS[1]);
  const [setupA2, setSetupA2] = useState('');
  const [openGuideAfter, setOpenGuideAfter] = useState(true);
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const [showOwnCreateForm, setShowOwnCreateForm] = useState(false);

  // Forgot Password / Recovery state
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryMethod, setRecoveryMethod] = useState<'questions' | 'creator'>('questions');
  const [recoverStaffId, setRecoverStaffId] = useState<string>('');
  const [recoverAnswers, setRecoverAnswers] = useState<string[]>(['', '']);
  const [creatorCodeInput, setCreatorCodeInput] = useState('');
  const [newRecoverPin, setNewRecoverPin] = useState('');
  const [alsoResetMasterPin, setAlsoResetMasterPin] = useState(true);
  const [copiedReq, setCopiedReq] = useState(false);

  const savedQuestions = useMemo(() => parseSecurityQuestions(recoveryData), [recoveryData]);

  useEffect(() => {
    if (preferredStaffId && staff.some((s) => s.id === preferredStaffId)) {
      setSelectedStaffId(preferredStaffId);
      return;
    }
    if (staff.length > 0 && !staff.some((s) => s.id === selectedStaffId)) {
      setSelectedStaffId(staff[0].id);
    }
  }, [staff, selectedStaffId, preferredStaffId]);

  useEffect(() => {
    rateTouchedRef.current = false;
    cashTouchedRef.current = false;
  }, [activeBusinessUid, mode]);

  useEffect(() => {
    if (savedRate > 0 && !rateTouchedRef.current) {
      setRateInput(formatNum(savedRate, 2));
    }
  }, [savedRate]);

  useEffect(() => {
    if (!drawerHandoffInfo || cashTouchedRef.current) return;
    setOpeningUsdStr(drawerHandoffInfo.cashUsd > 0 ? String(+drawerHandoffInfo.cashUsd.toFixed(2)) : '0');
    setOpeningBsStr(drawerHandoffInfo.cashBs > 0 ? String(+drawerHandoffInfo.cashBs.toFixed(2)) : '0');
  }, [drawerHandoffInfo]);

  useEffect(() => {
    if (firebaseUser?.displayName && !adminNameInput) {
      setAdminNameInput(firebaseUser.displayName.split(/\s+/)[0] || '');
    }
  }, [firebaseUser, adminNameInput]);

  useEffect(() => {
    if (!needsAdminSetup) {
      setShowOwnCreateForm(false);
    }
  }, [needsAdminSetup]);

  const openRecoveryPanel = () => {
    setRecoverStaffId(selectedStaffId || (staff[0]?.id ?? ''));
    setRecoveryMethod(savedQuestions.length > 0 ? 'questions' : 'creator');
    setRecoverAnswers(['', '']);
    setCreatorCodeInput('');
    setNewRecoverPin('');
    const target = staff.find((s) => s.id === (selectedStaffId || staff[0]?.id));
    setAlsoResetMasterPin(target?.role === 'admin');
    setRecoveryOpen(true);
  };

  const handleShiftSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = staff.find((s) => s.id === selectedStaffId);
    if (!chosen) {
      onError('Selecciona un usuario para iniciar turno');
      return;
    }
    if (chosen.pin !== pin) {
      onError('Contraseña incorrecta');
      return;
    }
    const rate = parseNum(rateInput);
    if (!rate || rate <= 0) {
      onError('Debes ingresar la tasa del dólar del día (mayor a 0)');
      return;
    }
    const openingUsd = Math.max(0, +parseNum(openingUsdStr).toFixed(2));
    const openingBs = Math.max(0, +parseNum(openingBsStr).toFixed(2));
    setSubmitting(true);
    try {
      await onStartShift(chosen, rate, openingUsd, openingBs);
      setPin('');
    } catch {
      onError('No se pudo iniciar turno. Verifica tu conexión e intenta de nuevo.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bizNameInput.trim()) {
      onError('Escribe el nombre de tu negocio');
      return;
    }
    if (!adminNameInput.trim()) {
      onError('Escribe el nombre del Administrador');
      return;
    }
    if (adminPinInput.trim().length < 2) {
      onError('Crea una clave o PIN de acceso (mínimo 2 caracteres)');
      return;
    }
    if (setupA1.trim().length < 2) {
      onError('Responde al menos la Pregunta de Seguridad 1 por si olvidas tu clave');
      return;
    }
    const rate = parseNum(setupRateInput);
    if (!rate || rate <= 0) {
      onError('Ingresa la tasa del dólar actual (mayor a 0)');
      return;
    }
    if (!acceptedLegal) {
      onError('Debes aceptar los Términos y Condiciones y la Política de Privacidad para comenzar.');
      return;
    }

    const encodedRecovery = encodeSecurityQuestions([
      { question: setupQ1, answer: setupA1 },
      ...(setupA2.trim() ? [{ question: setupQ2, answer: setupA2 }] : []),
    ]);

    setSubmitting(true);
    try {
      await onCreateAdminWorkspace({
        businessName: bizNameInput.trim(),
        adminName: adminNameInput.trim(),
        adminPin: adminPinInput.trim(),
        masterPin: masterPinInput.trim() || adminPinInput.trim(),
        rate,
        recoveryData: encodedRecovery || undefined,
        openGuideAfter,
      });
      setAdminPinInput('');
      setMasterPinInput('');
      setSetupA1('');
      setSetupA2('');
    } catch {
      onError('Error al crear el negocio. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyRecoveryRequest = async () => {
    const targetUser = staff.find((s) => s.id === recoverStaffId);
    const msg = `Hola, olvidé mi contraseña en Mi Negocio (${businessName || 'Mi Negocio'}). Usuario: ${
      targetUser?.name || 'Administrador'
    }. Mi código de instalación es: ${deviceCode}`;
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedReq(true);
      onSuccess('Datos copiados para enviar al creador');
      setTimeout(() => setCopiedReq(false), 2000);
    } catch {
      onSuccess(msg);
    }
  };

  const handleRecoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = staff.find((s) => s.id === recoverStaffId);
    if (!target) {
      onError('Selecciona el usuario que deseas recuperar');
      return;
    }
    if (newRecoverPin.trim().length < 2) {
      onError('Escribe una nueva contraseña o PIN (mínimo 2 caracteres)');
      return;
    }

    if (recoveryMethod === 'questions') {
      if (savedQuestions.length === 0) {
        onError('No hay preguntas de seguridad configuradas. Usa el Código del Creador.');
        return;
      }
      if (!verifySecurityAnswers(savedQuestions, recoverAnswers)) {
        onError('Las respuestas de seguridad no coinciden');
        return;
      }
    } else {
      if (!verifyCreatorRecoveryCode(deviceCode, creatorCodeInput)) {
        onError('Código de recuperación inválido o vencido para este dispositivo');
        return;
      }
    }

    setSubmitting(true);
    try {
      await onResetStaffPin({
        staffId: target.id,
        newPin: newRecoverPin.trim(),
        alsoResetMasterPin: alsoResetMasterPin && target.role === 'admin',
      });
      setSelectedStaffId(target.id);
      setPin('');
      setRecoveryOpen(false);
      onSuccess(`Contraseña de ${target.name} actualizada. Ya puedes iniciar turno.`);
    } catch {
      onError('No se pudo actualizar la contraseña.');
    } finally {
      setSubmitting(false);
    }
  };

  const isLoading = authLoading || (mode === 'cloud' && firebaseUser && dataLoading);
  const isEmployeeSession =
    mode === 'cloud' && Boolean(firebaseUser && activeBusinessUid && activeBusinessUid !== firebaseUser.uid);

  const showBrandAssets = mode !== 'none' && !needsAdminSetup && !cloudError;
  const displayBrandName = showBrandAssets ? businessName : 'Mi Negocio';

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md surface-card rounded-2xl p-6 sm:p-7 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogoBadge
              logoData={showBrandAssets ? logoData : undefined}
              businessName={displayBrandName}
              sizeClass="w-10 h-10"
              roundedClass="rounded-xl"
            />
            <div className="min-w-0">
              <h1 className="text-xl font-display font-bold tracking-tight text-slate-900 truncate">
                {displayBrandName}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Control de Caja, Inventarios y Fiados
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {showBrandAssets && mascotData && (
              <MascotAvatarBadge
                mascotData={mascotData}
                businessName={displayBrandName}
                sizeClass="w-9 h-9"
              />
            )}
            <button
              type="button"
              onClick={onOpenGuide}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg border theme-btn-outline text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              Guía
            </button>
            <PWAInstallButton />
          </div>
        </div>

        {appUpdateStatus.updateAvailable && (
          <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-blue-950">
              Hay una versión más reciente lista para actualizar.
            </p>
            <button
              type="button"
              disabled={appUpdateStatus.applying}
              onClick={() => void onApplyUpdate()}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-60 inline-flex items-center gap-1 shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{appUpdateStatus.applying ? 'Actualizando…' : 'Actualizar'}</span>
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="py-10 text-center space-y-3">
            <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm text-slate-600">Cargando espacio de trabajo…</p>
          </div>
        ) : mode === 'cloud' && cloudError ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>No se pudo conectar con la nube</span>
              </div>
              <p className="text-xs text-amber-900 leading-relaxed">
                Tu sesión de Google está iniciada, pero no hubo respuesta del servidor para verificar tu negocio. Revisa tu conexión a internet o entra a tu registro sin conexión.
              </p>
            </div>
            <button
              type="button"
              onClick={onRetryCloudCheck}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reintentar conexión</span>
            </button>
            <button
              type="button"
              onClick={onExitMode}
              className="w-full min-h-[44px] rounded-xl border theme-btn-outline text-sm font-semibold transition-colors"
            >
              Cambiar de modo
            </button>
          </div>
        ) : mode === 'none' || (mode === 'cloud' && !firebaseUser) ? (
          <div className="space-y-4">
            {authErrorDetail && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 space-y-2">
                <div className="flex items-start gap-2 text-xs font-bold text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>No se pudo completar el inicio con Google</span>
                </div>
                <p className="text-[11px] text-amber-900 leading-relaxed break-words">
                  {authErrorDetail}
                </p>
                {typeof window !== 'undefined' && window.location.hostname && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(window.location.hostname);
                          onSuccess(`Dominio copiado: ${window.location.hostname}`);
                        } catch {
                          onError(`Copia manualmente: ${window.location.hostname}`);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar dominio ({window.location.hostname})</span>
                    </button>
                    {firebaseProjectId && authErrorDetail.includes('Authorized domains') && (
                      <a
                        href={`https://console.firebase.google.com/project/${encodeURIComponent(firebaseProjectId)}/authentication/settings`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-900 text-white text-[11px] font-semibold hover:bg-amber-800 transition-colors"
                      >
                        <span>Abrir Firebase Auth</span>
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Elige cómo guardar los datos de tu negocio</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Usa Google para sincronizar ventas entre tu teléfono y tu PC en tiempo real, o trabaja directo en este dispositivo sin correo ni internet.
              </p>
            </div>

            <button
              type="button"
              onClick={onSelectCloudMode}
              className="w-full min-h-[48px] px-4 py-2.5 inline-flex items-center justify-center gap-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 active:scale-[0.99] transition-all text-center"
            >
              <Cloud className="w-4 h-4 shrink-0" />
              <span>Entrar con Google (Nube · Con conexión)</span>
            </button>

            <button
              type="button"
              onClick={onSelectLocalMode}
              className="w-full min-h-[48px] px-4 py-2.5 inline-flex items-center justify-center gap-2.5 rounded-xl border theme-btn-outline text-sm font-semibold active:scale-[0.99] transition-all text-center"
            >
              <Smartphone className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
              <span>
                {hasLocalWorkspace
                  ? 'Entrar a mi registro sin conexión (Solo este dispositivo)'
                  : 'Modo Sin Conexión (Sin correo · Solo este dispositivo)'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenGuide}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>¿Primera vez? Aprende paso a paso cómo funciona</span>
            </button>

            <PWAInstallBanner compact />

            {onOpenLegal && (
              <p className="text-[11px] text-center text-slate-500 leading-relaxed">
                Al continuar aceptas nuestra{' '}
                <button
                  type="button"
                  onClick={() => onOpenLegal('privacy')}
                  className="font-semibold text-blue-600 hover:underline"
                >
                  Política de Privacidad
                </button>{' '}
                y{' '}
                <button
                  type="button"
                  onClick={() => onOpenLegal('terms')}
                  className="font-semibold text-blue-600 hover:underline"
                >
                  Términos y Condiciones
                </button>
                .
              </p>
            )}
          </div>
        ) : needsAdminSetup ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 text-xs text-slate-500">
              <span className="truncate">
                {mode === 'cloud' && firebaseUser
                  ? `Nube: ${firebaseUser.email}`
                  : 'Modo Sin Conexión (solo este dispositivo)'}
              </span>
              <button
                type="button"
                onClick={onExitMode}
                className="text-blue-600 hover:underline font-medium whitespace-nowrap shrink-0"
              >
                Cambiar modo
              </button>
            </div>

            {/* Linked Businesses discovered for this Google account */}
            {mode === 'cloud' && linkedBusinesses.length > 0 && !showOwnCreateForm && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Users className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Tienes acceso autorizado a un negocio</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tu correo fue autorizado para trabajar en equipo y ver ventas sincronizadas en tiempo real:
                </p>
                <div className="space-y-2">
                  {linkedBusinesses.map((inv) => (
                    <button
                      key={inv.id}
                      type="button"
                      onClick={() => onSelectLinkedBusiness(inv)}
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-blue-600 text-white text-left flex items-center justify-between gap-2 hover:bg-blue-700 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{inv.businessName}</div>
                        <div className="text-[11px] text-blue-100 truncate">
                          Entrar como {inv.staffName} ({inv.role === 'admin' ? 'Administrador' : 'Cajero'}
                          {inv.shift ? ` · ${getShiftShortLabel(inv.shift)}` : ''})
                        </div>
                      </div>
                      <LogIn className="w-4 h-4 shrink-0" />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowOwnCreateForm(true)}
                  className="w-full min-h-[38px] text-xs font-semibold text-blue-700 hover:underline"
                >
                  O crear mi propio negocio independiente en esta cuenta →
                </button>
              </div>
            )}

            {/* Offer uploading existing offline local workspace to this new Cloud account */}
            {mode === 'cloud' && localMergeOffer === 'upload' && hasLocalWorkspace && (!linkedBusinesses.length || showOwnCreateForm) && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-950">
                  <UploadCloud className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Encontramos datos sin conexión en este equipo</span>
                </div>
                <p className="text-xs text-emerald-900 leading-relaxed">
                  Puedes subir tu inventario, ventas, fiados y usuarios locales a tu cuenta Google para seguir usándolos desde cualquier teléfono o computadora.
                  {localCounts && (
                    <>
                      {' '}
                      (<strong>{localCounts.inv}</strong> productos · <strong>{localCounts.tx}</strong> movimientos ·{' '}
                      <strong>{localCounts.fi}</strong> fiados · <strong>{localCounts.cust}</strong> clientes).
                    </>
                  )}
                </p>
                <button
                  type="button"
                  disabled={uploadingLocal}
                  onClick={() => onUploadOrMergeLocal('upload')}
                  className="w-full min-h-[46px] rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                >
                  {uploadingLocal
                    ? 'Subiendo datos a la nube…'
                    : 'Subir y vincular mi registro local a Google'}
                </button>
                <button
                  type="button"
                  disabled={uploadingLocal}
                  onClick={onDismissLocalMerge}
                  className="w-full text-xs font-semibold text-emerald-800 hover:underline"
                >
                  Prefiero crear un negocio nuevo en blanco
                </button>
              </div>
            )}

            {(mode === 'local' || linkedBusinesses.length === 0 || showOwnCreateForm) && (
              <form onSubmit={handleSetupSubmit} className="space-y-4">
                <div className="flex items-center gap-2 text-slate-900">
                  <UserPlus className="w-4 h-4 text-blue-600 shrink-0" />
                  <h2 className="text-base font-bold">Crear tu Administrador</h2>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  Configura el nombre de tu negocio, tu clave y preguntas de seguridad para nunca perder el acceso.
                </p>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Nombre del negocio
                    </label>
                    <input
                      type="text"
                      value={bizNameInput}
                      onChange={(e) => setBizNameInput(e.target.value)}
                      placeholder="Ej. Bodega La Estrella"
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Nombre del Administrador
                      </label>
                      <input
                        type="text"
                        value={adminNameInput}
                        onChange={(e) => setAdminNameInput(e.target.value)}
                        placeholder="Tu nombre"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Clave de acceso (PIN)
                      </label>
                      <input
                        type="password"
                        value={adminPinInput}
                        onChange={(e) => setAdminPinInput(e.target.value)}
                        placeholder="Crea tu clave"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Clave Maestra (opcional)
                      </label>
                      <input
                        type="password"
                        value={masterPinInput}
                        onChange={(e) => setMasterPinInput(e.target.value)}
                        placeholder="Para borrar registros"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Tasa del dólar hoy (Bs)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={setupRateInput}
                        onChange={(e) => setSetupRateInput(e.target.value)}
                        placeholder="Ej. 1000"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <HelpCircle className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span>Preguntas de seguridad (si olvidas tu clave)</span>
                    </div>

                    <div>
                      <select
                        value={setupQ1}
                        onChange={(e) => setSetupQ1(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        {SECURITY_QUESTIONS.map((q) => (
                          <option key={q} value={q}>
                            {q}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={setupA1}
                        onChange={(e) => setSetupA1(e.target.value)}
                        placeholder="Respuesta 1 (obligatoria)"
                        className="mt-1.5 w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <select
                        value={setupQ2}
                        onChange={(e) => setSetupQ2(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        {SECURITY_QUESTIONS.map((q) => (
                          <option key={q} value={q}>
                            {q}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={setupA2}
                        onChange={(e) => setSetupA2(e.target.value)}
                        placeholder="Respuesta 2 (opcional, recomendada)"
                        className="mt-1.5 w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 min-h-[40px] text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={openGuideAfter}
                      onChange={(e) => setOpenGuideAfter(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span>Abrir guía interactiva paso a paso al entrar</span>
                  </label>

                  <label className="flex items-start gap-2.5 min-h-[40px] text-xs text-slate-700 cursor-pointer leading-relaxed">
                    <input
                      type="checkbox"
                      checked={acceptedLegal}
                      onChange={(e) => setAcceptedLegal(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0"
                    />
                    <span>
                      Acepto la{' '}
                      <button
                        type="button"
                        onClick={() => onOpenLegal?.('privacy')}
                        className="font-semibold text-blue-600 hover:underline"
                      >
                        Política de Privacidad
                      </button>{' '}
                      y los{' '}
                      <button
                        type="button"
                        onClick={() => onOpenLegal?.('terms')}
                        className="font-semibold text-blue-600 hover:underline"
                      >
                        Términos y Condiciones
                      </button>{' '}
                      (incluye prueba gratuita de 7 días).
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60 transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  {submitting ? 'Creando Administrador…' : 'Crear Administrador y Comenzar'}
                </button>
              </form>
            )}
          </div>
        ) : recoveryOpen ? (
          <form onSubmit={handleRecoverSubmit} className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <button
                type="button"
                onClick={() => setRecoveryOpen(false)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Volver al inicio de turno
              </button>
              <span className="text-[11px] font-mono-num text-slate-500">{deviceCode}</span>
            </div>

            <div className="flex items-center gap-2 text-slate-900">
              <KeyRound className="w-4 h-4 text-blue-600 shrink-0" />
              <h2 className="text-base font-bold">Recuperar Contraseña / PIN</h2>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 border theme-pill-group rounded-xl">
              <button
                type="button"
                onClick={() => setRecoveryMethod('questions')}
                className={`min-h-[38px] px-2 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  recoveryMethod === 'questions' ? 'theme-pill-active' : 'theme-pill'
                }`}
              >
                Preguntas Secretas
              </button>
              <button
                type="button"
                onClick={() => setRecoveryMethod('creator')}
                className={`min-h-[38px] px-2 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  recoveryMethod === 'creator' ? 'theme-pill-active' : 'theme-pill'
                }`}
              >
                Código del Creador
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Usuario a recuperar
              </label>
              <select
                value={recoverStaffId}
                onChange={(e) => {
                  const id = e.target.value;
                  setRecoverStaffId(id);
                  const found = staff.find((s) => s.id === id);
                  setAlsoResetMasterPin(found?.role === 'admin');
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {staff.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role === 'admin' ? 'Administrador' : 'Cajero'})
                  </option>
                ))}
              </select>
            </div>

            {recoveryMethod === 'questions' ? (
              savedQuestions.length === 0 ? (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 leading-relaxed space-y-2">
                  <p>Este negocio aún no tiene preguntas de seguridad configuradas.</p>
                  <button
                    type="button"
                    onClick={() => setRecoveryMethod('creator')}
                    className="font-bold text-blue-700 hover:underline"
                  >
                    Usar Código del Creador →
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {savedQuestions.map((qItem, idx) => (
                    <div key={idx}>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {qItem.question}
                      </label>
                      <input
                        type="text"
                        value={recoverAnswers[idx] || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setRecoverAnswers((prev) => {
                            const next = [...prev];
                            next[idx] = val;
                            return next;
                          });
                        }}
                        placeholder="Escribe tu respuesta"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  ))}
                </div>
              )
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Tu código de instalación:</span>
                    <span className="font-mono-num font-bold text-slate-900">{deviceCode}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyRecoveryRequest}
                    className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border theme-btn-outline font-semibold transition-colors"
                  >
                    {copiedReq ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedReq ? 'Copiado' : 'Copiar mensaje para pedir código al creador'}
                    </span>
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Código de recuperación enviado por el creador
                  </label>
                  <input
                    type="text"
                    value={creatorCodeInput}
                    onChange={(e) => setCreatorCodeInput(e.target.value.toUpperCase())}
                    placeholder="Ej. REC-0T5K-A1B2-C3D4"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            )}

            {(recoveryMethod === 'creator' || savedQuestions.length > 0) && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Nueva contraseña / PIN
                  </label>
                  <input
                    type="password"
                    value={newRecoverPin}
                    onChange={(e) => setNewRecoverPin(e.target.value)}
                    placeholder="Escribe tu nueva clave"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                {staff.find((s) => s.id === recoverStaffId)?.role === 'admin' && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alsoResetMasterPin}
                      onChange={(e) => setAlsoResetMasterPin(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span>También cambiar la Clave Maestra (para borrar registros)</span>
                  </label>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60 transition-colors"
                >
                  {submitting ? 'Actualizando clave…' : 'Restablecer Contraseña'}
                </button>
              </>
            )}
          </form>
        ) : (
          <form onSubmit={handleShiftSubmit} className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 text-xs text-slate-500">
              <span className="truncate">
                {mode === 'cloud' && firebaseUser
                  ? isEmployeeSession
                    ? `Portal Equipo: ${firebaseUser.email}`
                    : `Nube: ${firebaseUser.email}`
                  : 'Modo Sin Conexión (solo dispositivo)'}
              </span>
              <button
                type="button"
                onClick={onExitMode}
                className="text-blue-600 hover:underline font-medium whitespace-nowrap shrink-0"
              >
                Cambiar modo
              </button>
            </div>

            {/* Linked Business switcher for multi-device / employee access */}
            {mode === 'cloud' && linkedBusinesses.length > 0 && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-700 inline-flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-blue-600" />
                    Negocios vinculados a tu correo
                  </span>
                  {isEmployeeSession && (
                    <button
                      type="button"
                      onClick={onSwitchToOwnBusiness}
                      className="text-[11px] font-semibold text-blue-600 hover:underline"
                    >
                      Ir a mi cuenta
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {linkedBusinesses.map((inv) => {
                    const active = activeBusinessUid === inv.ownerId;
                    return (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => onSelectLinkedBusiness(inv)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                          active
                            ? 'theme-pill-active'
                            : 'border theme-btn-outline'
                        }`}
                      >
                        {inv.businessName} ({inv.staffName}
                        {inv.shift ? ` · ${getShiftShortLabel(inv.shift)}` : ''})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Merge prompt if user signed into Cloud on a device that also has local data */}
            {mode === 'cloud' && localMergeOffer === 'merge' && hasLocalWorkspace && !isEmployeeSession && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                  <UploadCloud className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Tienes registros sin conexión guardados en este dispositivo</span>
                </div>
                <p className="text-[11px] text-emerald-900 leading-relaxed">
                  ¿Deseas fusionarlos con tu cuenta en la nube sin duplicar registros existentes ni borrar datos de la nube?
                  {localCounts && (
                    <>
                      {' '}
                      (<strong>{localCounts.inv}</strong> prod. · <strong>{localCounts.tx}</strong> mov. ·{' '}
                      <strong>{localCounts.fi}</strong> fiados).
                    </>
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={uploadingLocal}
                    onClick={() => onUploadOrMergeLocal('merge')}
                    className="flex-1 min-h-[38px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                  >
                    {uploadingLocal ? 'Fusionando…' : 'Fusionar datos locales'}
                  </button>
                  <button
                    type="button"
                    disabled={uploadingLocal}
                    onClick={onDismissLocalMerge}
                    className="min-h-[38px] px-3 rounded-lg bg-white border border-emerald-200 text-emerald-900 text-xs font-semibold hover:bg-emerald-100 transition-colors"
                  >
                    Ahora no
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 text-slate-900">
              <Lock className="w-4 h-4 text-blue-600 shrink-0" />
              <h2 className="text-base font-bold">Inicio de Jornada</h2>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Usuario de turno
                </label>
                <select
                  value={selectedStaffId}
                  onChange={(e) => setSelectedStaffId(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {staff.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role === 'admin' ? 'Administrador' : 'Cajero'} ·{' '}
                      {getShiftShortLabel(u.shift)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-600">
                    Contraseña / PIN
                  </label>
                  <button
                    type="button"
                    onClick={openRecoveryPanel}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    ¿Olvidaste tu clave?
                  </button>
                </div>
                <input
                  type="password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Ingresa tu clave"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Tasa del dólar hoy (Bs)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={rateInput}
                  onChange={(e) => {
                    rateTouchedRef.current = true;
                    setRateInput(e.target.value);
                  }}
                  placeholder="Ej. 1000"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {/* Efectivo en Gaveta al Recibir Turno */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-slate-800">
                    Efectivo en Gaveta al Recibir Turno
                  </p>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {drawerHandoffInfo?.status === 'closed'
                      ? `Último cierre (${drawerHandoffInfo.fromLabel || 'turno anterior'}): se reportaron $${formatNum(drawerHandoffInfo.cashUsd, 2)} USD y ${formatNum(drawerHandoffInfo.cashBs, 2)} Bs en gaveta.`
                      : drawerHandoffInfo?.status === 'open'
                      ? `Turno previo aún abierto (${drawerHandoffInfo.fromLabel || 'en curso'}): efectivo estimado en gaveta $${formatNum(drawerHandoffInfo.cashUsd, 2)} USD y ${formatNum(drawerHandoffInfo.cashBs, 2)} Bs.`
                      : 'Sin arqueo previo registrado: confirma el fondo inicial que recibes en gaveta.'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Recibido USD ($)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={openingUsdStr}
                      onChange={(e) => {
                        cashTouchedRef.current = true;
                        setOpeningUsdStr(e.target.value);
                      }}
                      placeholder="0.00"
                      className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Recibido Bs
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={openingBsStr}
                      onChange={(e) => {
                        cashTouchedRef.current = true;
                        setOpeningBsStr(e.target.value);
                      }}
                      placeholder="0.00"
                      className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-sm font-mono-num text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || staff.length === 0}
              className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60 transition-colors"
            >
              {submitting ? 'Iniciando turno…' : 'Iniciar Turno'}
            </button>

            <p className="text-[11px] text-center text-slate-500">
              La tasa quedará registrada a tu nombre con fecha y hora exacta.
            </p>
          </form>
        )}

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span className="truncate">
            Compilación: {formatBuildLabel(appUpdateStatus.currentBuiltAt)}
          </span>
          <button
            type="button"
            disabled={appUpdateStatus.checking || appUpdateStatus.applying}
            onClick={() => void onCheckUpdate()}
            className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${appUpdateStatus.checking ? 'animate-spin' : ''}`} />
            <span>
              {appUpdateStatus.updateAvailable
                ? 'Aplicar actualización'
                : appUpdateStatus.checking
                ? 'Buscando…'
                : 'Buscar actualización'}
            </span>
          </button>
        </div>

        {onOpenLegal && (
          <div className="flex items-center justify-center gap-3 text-[11px] text-slate-500">
            <button
              type="button"
              onClick={() => onOpenLegal('privacy')}
              className="hover:text-blue-600 hover:underline font-medium"
            >
              Política de Privacidad
            </button>
            <span>·</span>
            <button
              type="button"
              onClick={() => onOpenLegal('terms')}
              className="hover:text-blue-600 hover:underline font-medium"
            >
              Términos y Condiciones
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
