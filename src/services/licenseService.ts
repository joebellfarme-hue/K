import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CreatorPaymentSettings,
  DeveloperMessageCategory,
  DeveloperMessageStatus,
  LicenseRecord,
  LicenseStatus,
  MessageAttachmentPayload,
  SoldAccountMode,
} from '../types';
import { makeDocId, nowStr, truncate } from '../utils/format';

export const CREATOR_EMAIL = 'joebellfarme@gmail.com';
export const PUBLIC_APP_URL =
  'https://ais-pre-shuvq2woztyelstjlbxz27-940731263085.us-east1.run.app';
export const APP_REGULAR_PRICE_USD = 20;
export const APP_PROMO_PRICE_USD = 15;
export const APP_PROMO_MAX_ACCOUNTS = 10;
export const APP_PRICE_USD = APP_REGULAR_PRICE_USD;
export const MAINTENANCE_PRICE_USD = 1;
export const TRIAL_DAYS = 7;
const TRIAL_MS = TRIAL_DAYS * 86400 * 1000;

export interface LicensePricingInfo {
  regularPriceUsd: number;
  promoPriceUsd: number;
  promoLimit: number;
  activatedCount: number;
  promoRemaining: number;
  currentPriceUsd: number;
  isPromoActive: boolean;
}

export function getEffectiveLicensePricing(activatedCount?: number): LicensePricingInfo {
  const safeCount = Math.max(0, Math.floor(Number(activatedCount) || 0));
  const isPromoActive = safeCount < APP_PROMO_MAX_ACCOUNTS;
  const promoRemaining = Math.max(0, APP_PROMO_MAX_ACCOUNTS - safeCount);
  return {
    regularPriceUsd: APP_REGULAR_PRICE_USD,
    promoPriceUsd: APP_PROMO_PRICE_USD,
    promoLimit: APP_PROMO_MAX_ACCOUNTS,
    activatedCount: safeCount,
    promoRemaining,
    currentPriceUsd: isPromoActive ? APP_PROMO_PRICE_USD : APP_REGULAR_PRICE_USD,
    isPromoActive,
  };
}

const DEVICE_CODE_KEY = 'mi_negocio_device_code';
const LOCAL_LIC_KEY = 'mi_negocio_local_lic_v1';
const LIC_IDB_NAME = 'mi_negocio_lic_db';
const LIC_IDB_VERSION = 1;
const LIC_IDB_STORE = 'license';
const LIC_IDB_KEY = 'state';
const REFERRAL_BY_KEY = 'mi_negocio_referred_by_v1';
const PAYMENT_CACHE_KEY = 'mi_negocio_creator_payment_v1';
const PAYMENT_SETTINGS_DOC_ID = 'paymentMethods';
const SIGNING_SALT = 'MN_POS_2026_CREATOR_KEY_V1';

export const EMPTY_PAYMENT_SETTINGS: CreatorPaymentSettings = {
  creatorWhatsapp: '',
  pagoMovil: '',
  bankTransfer: '',
  binance: '',
  extraNotes: '',
  activatedCount: 0,
};

export function getCachedPaymentSettings(): CreatorPaymentSettings {
  try {
    const raw = localStorage.getItem(PAYMENT_CACHE_KEY);
    if (!raw) return EMPTY_PAYMENT_SETTINGS;
    const p = JSON.parse(raw) as Partial<CreatorPaymentSettings>;
    return {
      creatorWhatsapp: typeof p.creatorWhatsapp === 'string' ? p.creatorWhatsapp : '',
      pagoMovil: typeof p.pagoMovil === 'string' ? p.pagoMovil : '',
      bankTransfer: typeof p.bankTransfer === 'string' ? p.bankTransfer : '',
      binance: typeof p.binance === 'string' ? p.binance : '',
      extraNotes: typeof p.extraNotes === 'string' ? p.extraNotes : '',
      activatedCount:
        typeof p.activatedCount === 'number' && Number.isFinite(p.activatedCount)
          ? Math.max(0, Math.floor(p.activatedCount))
          : 0,
    };
  } catch {
    return EMPTY_PAYMENT_SETTINGS;
  }
}

export function cachePaymentSettings(settings: CreatorPaymentSettings): void {
  try {
    localStorage.setItem(PAYMENT_CACHE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function hasAnyPaymentMethod(settings: CreatorPaymentSettings): boolean {
  return Boolean(
    settings.pagoMovil.trim() ||
      settings.bankTransfer.trim() ||
      settings.binance.trim() ||
      settings.extraNotes.trim()
  );
}

export function formatPaymentMethodsSummary(settings: CreatorPaymentSettings): string {
  const pricing = getEffectiveLicensePricing(settings.activatedCount);
  const priceLine = pricing.isPromoActive
    ? `Promo primeras ${pricing.promoLimit} cuentas: $${pricing.promoPriceUsd} (quedan ${pricing.promoRemaining} cupos; luego $${pricing.regularPriceUsd})`
    : `Licencia completa: $${pricing.regularPriceUsd} pago único`;
  const lines: string[] = [
    `💳 *Datos para pagar Mi Negocio* (${priceLine} · Mant. opcional $${MAINTENANCE_PRICE_USD}/mes):`,
  ];
  if (settings.pagoMovil.trim()) {
    lines.push(`\n📲 *Pago Móvil:*\n${settings.pagoMovil.trim()}`);
  }
  if (settings.bankTransfer.trim()) {
    lines.push(`\n🏦 *Banco Directo / Transferencia:*\n${settings.bankTransfer.trim()}`);
  }
  if (settings.binance.trim()) {
    lines.push(`\n🟡 *Binance / USDT:*\n${settings.binance.trim()}`);
  }
  if (settings.extraNotes.trim()) {
    lines.push(`\n📝 *Notas:*\n${settings.extraNotes.trim()}`);
  }
  lines.push('\nAl realizar el pago, adjunta tu comprobante con tu código de cliente para activar tu licencia.');
  return lines.join('\n');
}

export async function fetchCreatorPaymentSettings(): Promise<CreatorPaymentSettings> {
  try {
    const snap = await getDoc(doc(db, 'appSettings', PAYMENT_SETTINGS_DOC_ID));
    if (snap.exists()) {
      const d = snap.data();
      const loaded: CreatorPaymentSettings = {
        creatorWhatsapp: typeof d.creatorWhatsapp === 'string' ? d.creatorWhatsapp : '',
        pagoMovil: typeof d.pagoMovil === 'string' ? d.pagoMovil : '',
        bankTransfer: typeof d.bankTransfer === 'string' ? d.bankTransfer : '',
        binance: typeof d.binance === 'string' ? d.binance : '',
        extraNotes: typeof d.extraNotes === 'string' ? d.extraNotes : '',
        activatedCount:
          typeof d.activatedCount === 'number' && Number.isFinite(d.activatedCount)
            ? Math.max(0, Math.floor(d.activatedCount))
            : 0,
      };
      cachePaymentSettings(loaded);
      return loaded;
    }
  } catch {
    // Fallback to cached settings when offline or unreachable
  }
  return getCachedPaymentSettings();
}

export async function saveCreatorPaymentSettings(
  ownerId: string,
  settings: CreatorPaymentSettings
): Promise<CreatorPaymentSettings> {
  const safeCount = Math.max(0, Math.min(1000000, Math.floor(Number(settings.activatedCount) || 0)));
  const clean: CreatorPaymentSettings = {
    creatorWhatsapp: truncate(settings.creatorWhatsapp.trim(), 32),
    pagoMovil: truncate(settings.pagoMovil.trim(), 450),
    bankTransfer: truncate(settings.bankTransfer.trim(), 550),
    binance: truncate(settings.binance.trim(), 450),
    extraNotes: truncate(settings.extraNotes.trim(), 450),
    activatedCount: safeCount,
  };
  const path = `appSettings/${PAYMENT_SETTINGS_DOC_ID}`;
  try {
    await setDoc(doc(db, 'appSettings', PAYMENT_SETTINGS_DOC_ID), {
      ownerId,
      ...clean,
      updatedAt: serverTimestamp(),
    });
    cachePaymentSettings(clean);
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function getPublicAppBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin;
    if (!origin.includes('localhost') && !origin.includes('127.0.0.1')) {
      return origin;
    }
  }
  return PUBLIC_APP_URL;
}

export function buildReferralLink(deviceCode: string): string {
  const code = (deviceCode || '').trim().toUpperCase();
  const base = getPublicAppBaseUrl();
  return code ? `${base}/?ref=${encodeURIComponent(code)}` : base;
}

export function captureIncomingReferral(): string {
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get('ref');
      if (ref && ref.trim()) {
        const clean = truncate(ref.trim().toUpperCase(), 32);
        localStorage.setItem(REFERRAL_BY_KEY, clean);
        return clean;
      }
    }
    return localStorage.getItem(REFERRAL_BY_KEY) || '';
  } catch {
    return '';
  }
}

export function getCapturedReferral(): string {
  try {
    return localStorage.getItem(REFERRAL_BY_KEY) || '';
  } catch {
    return '';
  }
}

export interface LocalLicenseState {
  deviceCode: string;
  status: LicenseStatus;
  trialEndsAtMs: number;
  maxSeenAtMs: number;
  usedKeys?: string[];
  activatedAtMs?: number;
}

export function isCreatorEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === CREATOR_EMAIL;
}

export function getOrCreateDeviceCode(): string {
  try {
    const existing = localStorage.getItem(DEVICE_CODE_KEY);
    if (existing && /^MN-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(existing)) {
      return existing;
    }
  } catch {
    // ignore
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (n: number) =>
    Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  const code = `MN-${pick(4)}-${pick(4)}`;
  try {
    localStorage.setItem(DEVICE_CODE_KEY, code);
  } catch {
    // ignore
  }
  return code;
}

function hashSegment(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i * 17), 0x85ebca6b) >>> 0;
  }
  const hex1 = h1.toString(16).toUpperCase().padStart(8, '0').slice(0, 4);
  const hex2 = h2.toString(16).toUpperCase().padStart(8, '0').slice(0, 4);
  return `${hex1}-${hex2}`;
}

function openLicenseIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const req = indexedDB.open(LIC_IDB_NAME, LIC_IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LIC_IDB_STORE)) {
        db.createObjectStore(LIC_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB error'));
  });
}

async function readLicenseFromIdb(): Promise<Partial<LocalLicenseState> | null> {
  try {
    const db = await openLicenseIdb();
    const data = await new Promise<Partial<LocalLicenseState> | undefined>((resolve, reject) => {
      const tx = db.transaction(LIC_IDB_STORE, 'readonly');
      const store = tx.objectStore(LIC_IDB_STORE);
      const getReq = store.get(LIC_IDB_KEY);
      getReq.onsuccess = () => resolve(getReq.result as Partial<LocalLicenseState> | undefined);
      getReq.onerror = () => reject(getReq.error);
    });
    db.close();
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

async function writeLicenseToIdb(state: LocalLicenseState): Promise<void> {
  try {
    const db = await openLicenseIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(LIC_IDB_STORE, 'readwrite');
      const store = tx.objectStore(LIC_IDB_STORE);
      const putReq = store.put(state, LIC_IDB_KEY);
      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

function normalizeUsedKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      set.add(item.trim().slice(0, 64));
    }
  }
  return Array.from(set).slice(-60);
}

function normalizeLicenseKeyToken(deviceCode: string, rawKey: string): string {
  return hashSegment(`USED:${deviceCode.trim().toUpperCase()}:${rawKey.trim().toUpperCase()}`);
}

function persistLocalLicenseMirror(state: LocalLicenseState): void {
  try {
    localStorage.setItem(DEVICE_CODE_KEY, state.deviceCode);
    localStorage.setItem(LOCAL_LIC_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
  void writeLicenseToIdb(state);
}

export function generateOfflineActivationKey(
  deviceCode: string,
  plan: 'full' | 'trial7'
): string {
  const cleanCode = deviceCode.trim().toUpperCase();
  if (plan === 'full') {
    const sig = hashSegment(`${SIGNING_SALT}:FULL:${cleanCode}`);
    return `FULL-${sig}`;
  }
  const epochDay = Math.floor(Date.now() / 86400000)
    .toString(36)
    .toUpperCase()
    .padStart(4, '0');
  const sig = hashSegment(`${SIGNING_SALT}:TRIAL7:${cleanCode}:${epochDay}`);
  return `TR7-${epochDay}-${sig}`;
}

export function verifyOfflineActivationKey(
  deviceCode: string,
  rawKey: string
): { valid: boolean; plan?: 'full' | 'trial7'; expiresAtMs?: number } {
  const cleanCode = deviceCode.trim().toUpperCase();
  const key = rawKey.trim().toUpperCase();
  if (!cleanCode || !key) return { valid: false };

  const expectedFull = `FULL-${hashSegment(`${SIGNING_SALT}:FULL:${cleanCode}`)}`;
  if (key === expectedFull) {
    return { valid: true, plan: 'full' };
  }

  if (key.startsWith('TR7-')) {
    const parts = key.split('-');
    if (parts.length === 4) {
      const epochDayStr = parts[1];
      const sigPart = `${parts[2]}-${parts[3]}`;
      const expectedSig = hashSegment(`${SIGNING_SALT}:TRIAL7:${cleanCode}:${epochDayStr}`);
      const issuedDay = parseInt(epochDayStr, 36);
      const currentDay = Math.floor(Date.now() / 86400000);
      if (
        sigPart === expectedSig &&
        Number.isFinite(issuedDay) &&
        issuedDay <= currentDay + 1 &&
        currentDay - issuedDay <= 14
      ) {
        return { valid: true, plan: 'trial7', expiresAtMs: Date.now() + TRIAL_MS };
      }
    }
  }

  return { valid: false };
}

export function getLocalLicenseState(): LocalLicenseState {
  const deviceCode = getOrCreateDeviceCode();
  const now = Date.now();
  try {
    const raw = localStorage.getItem(LOCAL_LIC_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalLicenseState>;
      const maxSeen = Math.max(now, Number(parsed.maxSeenAtMs) || now);
      const trialEndsAtMs = Number(parsed.trialEndsAtMs) || now + TRIAL_MS;
      const status: LicenseStatus =
        parsed.status === 'active' || parsed.status === 'suspended' ? parsed.status : 'trial';
      const updated: LocalLicenseState = {
        deviceCode:
          typeof parsed.deviceCode === 'string' && /^MN-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(parsed.deviceCode)
            ? parsed.deviceCode
            : deviceCode,
        status,
        trialEndsAtMs,
        maxSeenAtMs: maxSeen,
        usedKeys: normalizeUsedKeys(parsed.usedKeys),
        ...(typeof parsed.activatedAtMs === 'number' ? { activatedAtMs: parsed.activatedAtMs } : {}),
      };
      persistLocalLicenseMirror(updated);
      return updated;
    }
  } catch {
    // ignore
  }

  const initial: LocalLicenseState = {
    deviceCode,
    status: 'trial',
    trialEndsAtMs: now + TRIAL_MS,
    maxSeenAtMs: now,
    usedKeys: [],
  };
  persistLocalLicenseMirror(initial);
  return initial;
}

export async function hydrateLocalLicenseFromBackup(): Promise<LocalLicenseState> {
  let lsParsed: Partial<LocalLicenseState> | null = null;
  try {
    const raw = localStorage.getItem(LOCAL_LIC_KEY);
    if (raw) {
      lsParsed = JSON.parse(raw) as Partial<LocalLicenseState>;
    }
  } catch {
    lsParsed = null;
  }

  const idbParsed = await readLicenseFromIdb();
  const now = Date.now();

  if (!lsParsed && !idbParsed) {
    return getLocalLicenseState();
  }

  const idbHasDevice =
    typeof idbParsed?.deviceCode === 'string' && /^MN-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(idbParsed.deviceCode);
  const lsHasDevice =
    typeof lsParsed?.deviceCode === 'string' && /^MN-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(lsParsed.deviceCode);

  // If localStorage was cleared and recreated a fresh state without keys, prefer the IndexedDB mirror
  const deviceCode =
    !lsParsed && idbHasDevice
      ? (idbParsed!.deviceCode as string)
      : lsHasDevice
      ? (lsParsed!.deviceCode as string)
      : idbHasDevice
      ? (idbParsed!.deviceCode as string)
      : getOrCreateDeviceCode();

  const lsKeys = normalizeUsedKeys(lsParsed?.usedKeys);
  const idbKeys = normalizeUsedKeys(idbParsed?.usedKeys);
  const usedKeys = Array.from(new Set([...lsKeys, ...idbKeys])).slice(-60);

  const maxSeenAtMs = Math.max(
    now,
    Number(lsParsed?.maxSeenAtMs) || 0,
    Number(idbParsed?.maxSeenAtMs) || 0
  );

  let status: LicenseStatus = 'trial';
  if (lsParsed?.status === 'suspended' || idbParsed?.status === 'suspended') {
    status = 'suspended';
  } else if (lsParsed?.status === 'active' || idbParsed?.status === 'active') {
    status = 'active';
  }

  const lsTrial = Number(lsParsed?.trialEndsAtMs) || 0;
  const idbTrial = Number(idbParsed?.trialEndsAtMs) || 0;
  let trialEndsAtMs = now + TRIAL_MS;
  if (lsTrial > 0 && idbTrial > 0) {
    // If one storage gained an extra single-use TR7 key extension, take its higher trial end;
    // otherwise prevent clock/storage reset by picking the earliest trial end
    if (lsKeys.length > idbKeys.length) {
      trialEndsAtMs = lsTrial;
    } else if (idbKeys.length > lsKeys.length) {
      trialEndsAtMs = idbTrial;
    } else {
      trialEndsAtMs = Math.min(lsTrial, idbTrial);
    }
  } else if (lsTrial > 0 || idbTrial > 0) {
    trialEndsAtMs = lsTrial || idbTrial;
  }

  const activatedAtMs = Math.max(
    Number(lsParsed?.activatedAtMs) || 0,
    Number(idbParsed?.activatedAtMs) || 0
  );

  const merged: LocalLicenseState = {
    deviceCode,
    status,
    trialEndsAtMs,
    maxSeenAtMs,
    usedKeys,
    ...(activatedAtMs > 0 ? { activatedAtMs } : {}),
  };
  persistLocalLicenseMirror(merged);
  return merged;
}

export function refreshLocalLicenseClock(): LocalLicenseState {
  const current = getLocalLicenseState();
  const nextMax = Math.max(Date.now(), current.maxSeenAtMs);
  if (nextMax !== current.maxSeenAtMs) {
    const updated: LocalLicenseState = {
      ...current,
      maxSeenAtMs: nextMax,
    };
    persistLocalLicenseMirror(updated);
    return updated;
  }
  return current;
}

export function applyOfflineActivationKey(rawKey: string): {
  ok: boolean;
  message: string;
  state?: LocalLicenseState;
} {
  const current = getLocalLicenseState();
  const check = verifyOfflineActivationKey(current.deviceCode, rawKey);
  if (!check.valid) {
    return { ok: false, message: 'Llave de activación inválida para este dispositivo.' };
  }

  const usedKeys = current.usedKeys || [];
  const keyToken = normalizeLicenseKeyToken(current.deviceCode, rawKey);
  if (usedKeys.includes(keyToken)) {
    return {
      ok: false,
      message: 'Esta llave de activación ya fue utilizada en este dispositivo y no puede reutilizarse.',
    };
  }
  if (check.plan === 'full' && current.status === 'active') {
    return {
      ok: false,
      message: 'Este dispositivo ya cuenta con la licencia completa activa.',
    };
  }

  const now = Date.now();
  const next: LocalLicenseState = {
    ...current,
    status: check.plan === 'full' ? 'active' : 'trial',
    trialEndsAtMs:
      check.plan === 'trial7' && check.expiresAtMs ? check.expiresAtMs : current.trialEndsAtMs,
    maxSeenAtMs: Math.max(now, current.maxSeenAtMs),
    usedKeys: [...usedKeys, keyToken].slice(-60),
    activatedAtMs: now,
  };

  persistLocalLicenseMirror(next);

  return {
    ok: true,
    message:
      check.plan === 'full'
        ? 'Licencia completa activada permanentemente.'
        : 'Período de prueba extendido por 7 días adicionales.',
    state: next,
  };
}

export async function ensureCloudLicense(params: {
  uid: string;
  email: string | null;
  businessName?: string;
}): Promise<void> {
  const { uid, email, businessName } = params;
  const path = `licenses/${uid}`;
  const ref = doc(db, 'licenses', uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const refBy = getCapturedReferral();
      await setDoc(ref, {
        ownerId: uid,
        email: truncate(email || '', 120),
        businessName: truncate((businessName || 'Mi Negocio').trim() || 'Mi Negocio', 80),
        status: isCreatorEmail(email) ? 'active' : 'trial',
        trialEndsAtMs: Date.now() + TRIAL_MS,
        deviceCode: getOrCreateDeviceCode(),
        notes: refBy ? truncate(`Referido por: ${refBy}`, 300) : '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (businessName && businessName.trim()) {
      const existingName = snap.data().businessName;
      const cleanName = truncate(businessName.trim(), 80);
      if (existingName !== cleanName) {
        await updateDoc(ref, {
          businessName: cleanName,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function creatorUpdateLicense(
  licenseId: string,
  updates: {
    status: LicenseStatus;
    trialEndsAtMs: number;
    maintenanceUntilMs?: number;
    notes: string;
  }
): Promise<void> {
  const path = `licenses/${licenseId}`;
  try {
    const payload: Record<string, unknown> = {
      status: updates.status,
      trialEndsAtMs: updates.trialEndsAtMs,
      notes: truncate(updates.notes.trim(), 300),
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.maintenanceUntilMs === 'number') {
      payload.maintenanceUntilMs = updates.maintenanceUntilMs;
    }
    await updateDoc(doc(db, 'licenses', licenseId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function getLicenseRemainingDays(trialEndsAtMs: number, referenceNowMs = Date.now()): number {
  const diff = trialEndsAtMs - referenceNowMs;
  if (diff <= 0) return 0;
  return Math.ceil(diff / 86400000);
}

export function isLicenseBlocked(record: Pick<LicenseRecord, 'status' | 'trialEndsAtMs'>, referenceNowMs = Date.now()): boolean {
  if (record.status === 'active') return false;
  if (record.status === 'suspended') return true;
  return referenceNowMs > record.trialEndsAtMs;
}

export async function createSoldAccount(params: {
  ownerId: string;
  licenseId?: string;
  clientName: string;
  businessName: string;
  contact?: string;
  accessMode: SoldAccountMode;
  deviceCode?: string;
  activationKey?: string;
  amountUsd: number;
  paymentMethod?: string;
  saleDate?: string;
  notes?: string;
}): Promise<string> {
  const saleId = makeDocId('sa');
  const path = `soldAccounts/${saleId}`;
  const ns = nowStr();
  try {
    await setDoc(doc(db, 'soldAccounts', saleId), {
      ownerId: params.ownerId,
      licenseId: truncate((params.licenseId || '').trim(), 128),
      clientName: truncate(params.clientName.trim() || 'Cliente', 80),
      businessName: truncate(params.businessName.trim() || 'Mi Negocio', 80),
      contact: truncate((params.contact || '').trim(), 120),
      accessMode: params.accessMode,
      deviceCode: truncate((params.deviceCode || '').trim().toUpperCase(), 32),
      activationKey: truncate((params.activationKey || '').trim(), 64),
      amountUsd: Math.max(0, +Number(params.amountUsd || 0).toFixed(2)),
      paymentMethod: truncate((params.paymentMethod || 'Efectivo / Pago Móvil').trim(), 60),
      saleDate: truncate((params.saleDate || ns.dt).trim(), 24),
      notes: truncate((params.notes || '').trim(), 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return saleId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSoldAccount(
  saleId: string,
  updates: {
    clientName: string;
    businessName: string;
    contact: string;
    amountUsd: number;
    paymentMethod: string;
    notes: string;
  }
): Promise<void> {
  const path = `soldAccounts/${saleId}`;
  try {
    await updateDoc(doc(db, 'soldAccounts', saleId), {
      clientName: truncate(updates.clientName.trim() || 'Cliente', 80),
      businessName: truncate(updates.businessName.trim() || 'Mi Negocio', 80),
      contact: truncate(updates.contact.trim(), 120),
      amountUsd: Math.max(0, +Number(updates.amountUsd || 0).toFixed(2)),
      paymentMethod: truncate(updates.paymentMethod.trim(), 60),
      notes: truncate(updates.notes.trim(), 300),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSoldAccount(saleId: string): Promise<void> {
  const path = `soldAccounts/${saleId}`;
  try {
    await deleteDoc(doc(db, 'soldAccounts', saleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function sendDeveloperMessage(params: {
  senderUid: string;
  senderEmail: string;
  businessName: string;
  senderName: string;
  deviceCode: string;
  category: DeveloperMessageCategory;
  message: string;
  attachment?: MessageAttachmentPayload | null;
}): Promise<string> {
  const msgId = makeDocId('msg');
  const path = `developerMessages/${msgId}`;
  const ns = nowStr();
  try {
    const payload: Record<string, unknown> = {
      senderUid: params.senderUid,
      senderEmail: truncate(params.senderEmail.trim(), 120),
      businessName: truncate(params.businessName.trim() || 'Mi Negocio', 80),
      senderName: truncate(params.senderName.trim() || 'Usuario', 60),
      deviceCode: truncate(params.deviceCode.trim().toUpperCase(), 32),
      category: params.category,
      message: truncate(params.message.trim(), 1000),
      status: 'unread',
      reply: '',
      recipientUid: '',
      fromCreator: false,
      targetBusinessName: '',
      dateTimeStr: truncate(`${ns.dt} ${ns.tm}`, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.attachment?.dataUrl) {
      payload.attachmentName = truncate(params.attachment.name || 'comprobante', 120);
      payload.attachmentType = truncate(params.attachment.mimeType || 'application/octet-stream', 80);
      payload.attachmentData = params.attachment.dataUrl;
    }
    await setDoc(doc(db, 'developerMessages', msgId), payload);
    return msgId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function sendCreatorMessageToClient(params: {
  creatorUid: string;
  creatorEmail: string;
  recipientUid: string;
  targetBusinessName: string;
  deviceCode: string;
  category: DeveloperMessageCategory;
  message: string;
  attachment?: MessageAttachmentPayload | null;
}): Promise<string> {
  const msgId = makeDocId('msg');
  const path = `developerMessages/${msgId}`;
  const ns = nowStr();
  const cleanTargetName = truncate(params.targetBusinessName.trim() || 'Cliente', 80);
  try {
    const payload: Record<string, unknown> = {
      senderUid: params.creatorUid,
      senderEmail: truncate(params.creatorEmail.trim() || CREATOR_EMAIL, 120),
      businessName: cleanTargetName,
      senderName: 'Desarrollador (Soporte)',
      deviceCode: truncate(params.deviceCode.trim().toUpperCase(), 32),
      category: params.category,
      message: truncate(params.message.trim(), 1000),
      status: 'unread',
      reply: '',
      recipientUid: params.recipientUid,
      fromCreator: true,
      targetBusinessName: cleanTargetName,
      dateTimeStr: truncate(`${ns.dt} ${ns.tm}`, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.attachment?.dataUrl) {
      payload.attachmentName = truncate(params.attachment.name || 'adjunto', 120);
      payload.attachmentType = truncate(params.attachment.mimeType || 'application/octet-stream', 80);
      payload.attachmentData = params.attachment.dataUrl;
    }
    await setDoc(doc(db, 'developerMessages', msgId), payload);
    return msgId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function sendCreatorBroadcastMessage(params: {
  creatorUid: string;
  creatorEmail: string;
  licenses: LicenseRecord[];
  category: DeveloperMessageCategory;
  message: string;
  attachment?: MessageAttachmentPayload | null;
}): Promise<number> {
  const targets = params.licenses.filter(
    (lic) => lic.ownerId && lic.ownerId !== params.creatorUid && !isCreatorEmail(lic.email)
  );
  if (targets.length === 0) return 0;

  await Promise.all(
    targets.map((lic) =>
      sendCreatorMessageToClient({
        creatorUid: params.creatorUid,
        creatorEmail: params.creatorEmail,
        recipientUid: lic.ownerId,
        targetBusinessName: lic.businessName || lic.email || 'Cliente',
        deviceCode: lic.deviceCode || '',
        category: params.category,
        message: params.message,
        attachment: params.attachment,
      })
    )
  );
  return targets.length;
}

export async function updateDeveloperMessage(
  msgId: string,
  updates: {
    status: DeveloperMessageStatus;
    reply: string;
  }
): Promise<void> {
  const path = `developerMessages/${msgId}`;
  try {
    await updateDoc(doc(db, 'developerMessages', msgId), {
      status: updates.status,
      reply: truncate(updates.reply.trim(), 600),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function clientUpdateCreatorMessage(
  msgId: string,
  updates: {
    status: 'read' | 'resolved';
    reply: string;
  }
): Promise<void> {
  const path = `developerMessages/${msgId}`;
  try {
    await updateDoc(doc(db, 'developerMessages', msgId), {
      status: updates.status,
      reply: truncate(updates.reply.trim(), 600),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteDeveloperMessage(msgId: string): Promise<void> {
  const path = `developerMessages/${msgId}`;
  try {
    await deleteDoc(doc(db, 'developerMessages', msgId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
