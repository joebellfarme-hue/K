import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Transaction as FirestoreTx,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AppThemeId,
  CartLine,
  CategoryType,
  CounterfeitBillDenomination,
  CounterfeitBillRecord,
  CustomerRecord,
  DrawerSession,
  FiadoAccount,
  InventoryAudit,
  InventoryItem,
  InventoryLot,
  OperationalMode,
  PayableKind,
  PayableStatus,
  QualityTier,
  RateLog,
  RestockTask,
  ReturnableLoan,
  ReturnablePartyType,
  RouteLoadout,
  RouteLoadoutItem,
  ShrinkageLog,
  ShrinkageReason,
  StaffAccessInvite,
  StaffMember,
  StaffRole,
  StaffShift,
  StorefrontOrder,
  StorefrontOrderItem,
  StorefrontOrderStatus,
  StorefrontSettings,
  SupplierPayable,
  Transaction,
  TransactionType,
  UnitType,
} from '../types';
import { addFifoLot, deductFifoLots, normalizeQualityTier } from '../utils/block4Logic';
import {
  buildOrderCode,
  buildOrderQrToken,
  encodeStorefrontSettings,
  parseStorefrontSettings,
} from '../utils/block5Logic';
import {
  encodeCustomCategories,
  formatNum,
  formatUsd,
  makeDocId,
  normalizeEmail,
  normalizeStaffShift,
  normalizeUnitType,
  nowStr,
  parseCustomCategories,
  parseNum,
  truncate,
  unitDecimalPlaces,
} from '../utils/format';
import { LocalStoreSnapshot } from './localDb';

export async function checkBusinessState(
  uid: string
): Promise<{ exists: boolean; hasStaff: boolean }> {
  const bizPath = `businesses/${uid}`;
  try {
    const bizSnap = await getDoc(doc(db, 'businesses', uid));
    if (!bizSnap.exists()) {
      return { exists: false, hasStaff: false };
    }
    const staffSnap = await getDocs(query(collection(db, `businesses/${uid}/staff`), limit(1)));
    return { exists: true, hasStaff: !staffSnap.empty };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, bizPath);
  }
}

export async function findLinkedBusinessesForEmail(email: string): Promise<StaffAccessInvite[]> {
  const norm = normalizeEmail(email);
  if (!norm) return [];
  try {
    const q = query(collection(db, 'staffAccess'), where('memberEmail', '==', norm), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        businessName: String(data.businessName || 'Mi Negocio'),
        staffId: String(data.staffId || ''),
        staffName: String(data.staffName || 'Usuario'),
        role: data.role === 'admin' ? 'admin' : 'cajero',
        ...(typeof data.shift === 'string' && data.shift
          ? { shift: normalizeStaffShift(data.shift) }
          : {}),
        memberEmail: String(data.memberEmail || norm),
      };
    });
  } catch (err) {
    console.warn('Error checking linked businesses:', err);
    return [];
  }
}

export async function claimLinkedBusinessAccess(params: {
  invite: StaffAccessInvite;
  memberUid: string;
  memberEmail: string;
}): Promise<void> {
  const { invite, memberUid, memberEmail } = params;
  const path = `businesses/${invite.ownerId}/accessByUid/${memberUid}`;
  try {
    await setDoc(doc(db, 'businesses', invite.ownerId, 'accessByUid', memberUid), {
      ownerId: invite.ownerId,
      memberUid,
      memberEmail: normalizeEmail(memberEmail),
      staffId: invite.staffId,
      accessId: invite.id,
      role: invite.role,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncStaffAccessForMember(params: {
  ownerId: string;
  businessName: string;
  staffId: string;
  staffName: string;
  role: StaffRole;
  shift?: StaffShift;
  linkedEmail?: string;
}): Promise<void> {
  const { ownerId, businessName, staffId, staffName, role, shift, linkedEmail } = params;
  const norm = normalizeEmail(linkedEmail);
  const accessId = `${ownerId}_${staffId}`;
  const accessRef = doc(db, 'staffAccess', accessId);

  // Revoke any stale uid grants for this staff member whose email changed or was cleared
  try {
    const accessUidSnap = await getDocs(
      query(collection(db, 'businesses', ownerId, 'accessByUid'), where('staffId', '==', staffId))
    );
    for (const d of accessUidSnap.docs) {
      const docEmail = normalizeEmail(String(d.data().memberEmail || ''));
      if (!norm || docEmail !== norm) {
        await deleteDoc(d.ref);
      }
    }
  } catch {
    // non-fatal cleanup
  }

  if (!norm) {
    try {
      const existing = await getDoc(accessRef);
      if (existing.exists()) {
        await deleteDoc(accessRef);
      }
    } catch {
      // ignore if absent
    }
    return;
  }

  try {
    const existing = await getDoc(accessRef);
    const payload = {
      ownerId,
      businessName: truncate(businessName.trim() || 'Mi Negocio', 80),
      staffId,
      staffName: truncate(staffName.trim() || 'Usuario', 60),
      role,
      ...(shift ? { shift: normalizeStaffShift(shift) } : {}),
      memberEmail: truncate(norm, 120),
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(accessRef, payload);
    } else {
      await setDoc(accessRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staffAccess/${accessId}`);
  }
}

export async function createAutonomousCloudBusiness(params: {
  uid: string;
  businessName: string;
  adminName: string;
  adminPin: string;
  masterPin: string;
  rate: number;
  recoveryData?: string;
  linkedEmail?: string;
}): Promise<StaffMember> {
  const { uid, businessName, adminName, adminPin, masterPin, rate, recoveryData, linkedEmail } = params;
  const bizPath = `businesses/${uid}`;
  const cleanBiz = truncate(businessName.trim() || 'Mi Negocio', 80);
  const cleanAdmin = truncate(adminName.trim() || 'Administrador', 60);
  const cleanPin = truncate(adminPin.trim() || '1234', 32);
  const cleanMaster = truncate(masterPin.trim() || cleanPin, 32);
  const cleanRate = +Math.max(0.01, rate).toFixed(2);
  const cleanRecovery = recoveryData ? truncate(recoveryData.trim(), 600) : '';
  const cleanEmail = normalizeEmail(linkedEmail);

  try {
    const bizRef = doc(db, 'businesses', uid);
    const existingBiz = await getDoc(bizRef);
    const basePayload: Record<string, unknown> = {
      name: cleanBiz,
      rate: cleanRate,
      masterPin: cleanMaster,
      updatedAt: serverTimestamp(),
    };
    if (cleanRecovery) {
      basePayload.recoveryData = cleanRecovery;
    }

    if (!existingBiz.exists()) {
      await setDoc(bizRef, {
        ownerId: uid,
        mascotName: 'Koda Max',
        ...basePayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(bizRef, basePayload);
    }

    const ownerStaff: StaffMember = {
      id: 'owner',
      ownerId: uid,
      name: cleanAdmin,
      pin: cleanPin,
      role: 'admin',
      shift: 'completo',
      isOwner: true,
      ...(cleanEmail ? { linkedEmail: cleanEmail } : {}),
    };

    await setDoc(doc(db, `businesses/${uid}/staff`, 'owner'), {
      ownerId: uid,
      name: cleanAdmin,
      pin: cleanPin,
      role: 'admin',
      shift: 'completo',
      isOwner: true,
      ...(cleanEmail ? { linkedEmail: truncate(cleanEmail, 120) } : {}),
      createdAt: serverTimestamp(),
    });

    const ns = nowStr();
    const logId = makeDocId('rl');
    await setDoc(doc(db, `businesses/${uid}/rateLogs`, logId), {
      ownerId: uid,
      dateStr: truncate(ns.dt, 24),
      timeStr: truncate(ns.tm, 16),
      staffName: cleanAdmin,
      staffRole: 'Admin',
      rate: cleanRate,
      reason: 'Registro inicial de administrador',
      createdAt: serverTimestamp(),
    });

    return ownerStaff;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, bizPath);
  }
}

export async function updateBusinessRate(uid: string, rate: number): Promise<void> {
  const path = `businesses/${uid}`;
  try {
    await updateDoc(doc(db, 'businesses', uid), {
      rate: +rate.toFixed(2),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateBusinessMasterPin(uid: string, masterPin: string): Promise<void> {
  const path = `businesses/${uid}`;
  try {
    await updateDoc(doc(db, 'businesses', uid), {
      masterPin: truncate(masterPin.trim(), 32),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateBusinessRecoveryData(uid: string, recoveryData: string): Promise<void> {
  const path = `businesses/${uid}`;
  try {
    await updateDoc(doc(db, 'businesses', uid), {
      recoveryData: truncate(recoveryData.trim(), 600),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateBusinessCustomCategories(
  uid: string,
  customCategoriesData: string
): Promise<void> {
  const path = `businesses/${uid}`;
  const trimmed = customCategoriesData.trim();
  const safePayload =
    trimmed.length <= 10000
      ? trimmed
      : encodeCustomCategories(parseCustomCategories(trimmed));
  try {
    await updateDoc(doc(db, 'businesses', uid), {
      customCategoriesData: safePayload,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateBusinessFiscalData(uid: string, fiscalData: string): Promise<void> {
  const path = `businesses/${uid}`;
  try {
    await updateDoc(doc(db, 'businesses', uid), {
      fiscalData: truncate(fiscalData.trim(), 900),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateBusinessOpMode(uid: string, opMode: OperationalMode): Promise<void> {
  const path = `businesses/${uid}`;
  try {
    await updateDoc(doc(db, 'businesses', uid), {
      opMode,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateBusinessBranding(
  uid: string,
  patch: {
    logoData?: string;
    mascotName?: string;
    mascotData?: string;
    mascotAlertData?: string;
    mascotActionData?: string;
    mascotCelebrationData?: string;
  }
): Promise<void> {
  const path = `businesses/${uid}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.logoData !== undefined) {
    payload.logoData = patch.logoData.slice(0, 139500);
  }
  if (patch.mascotName !== undefined) {
    payload.mascotName = truncate(patch.mascotName.trim() || 'Koda Max', 40);
  }
  if (patch.mascotData !== undefined) {
    payload.mascotData = patch.mascotData.slice(0, 139500);
  }
  if (patch.mascotAlertData !== undefined) {
    payload.mascotAlertData = patch.mascotAlertData.slice(0, 139500);
  }
  if (patch.mascotActionData !== undefined) {
    payload.mascotActionData = patch.mascotActionData.slice(0, 139500);
  }
  if (patch.mascotCelebrationData !== undefined) {
    payload.mascotCelebrationData = patch.mascotCelebrationData.slice(0, 139500);
  }
  try {
    await updateDoc(doc(db, 'businesses', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateBusinessAppearance(
  uid: string,
  patch: { themeId?: AppThemeId; holidayEffectsEnabled?: boolean }
): Promise<void> {
  const path = `businesses/${uid}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.themeId !== undefined) {
    payload.themeId = patch.themeId;
  }
  if (patch.holidayEffectsEnabled !== undefined) {
    payload.holidayEffectsEnabled = patch.holidayEffectsEnabled;
  }
  try {
    await updateDoc(doc(db, 'businesses', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateBusinessStorefrontData(
  uid: string,
  storefrontData: string
): Promise<void> {
  const path = `businesses/${uid}`;
  try {
    await updateDoc(doc(db, 'businesses', uid), {
      storefrontData: truncate(storefrontData.trim(), 16000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function resetStaffPin(uid: string, staffId: string, newPin: string): Promise<void> {
  const path = `businesses/${uid}/staff/${staffId}`;
  try {
    await updateDoc(doc(db, 'businesses', uid, 'staff', staffId), {
      pin: truncate(newPin.trim(), 32),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function logRateChange(
  uid: string,
  staffName: string,
  staffRole: 'Admin' | 'Cajero',
  rate: number,
  reason: string,
  staffShift?: StaffShift
): Promise<void> {
  const id = makeDocId('rl');
  const path = `businesses/${uid}/rateLogs/${id}`;
  const ns = nowStr();
  try {
    await setDoc(doc(db, 'businesses', uid, 'rateLogs', id), {
      ownerId: uid,
      dateStr: truncate(ns.dt, 24),
      timeStr: truncate(ns.tm, 16),
      staffName: truncate(staffName, 60),
      staffRole,
      ...(staffShift ? { staffShift: normalizeStaffShift(staffShift) } : {}),
      rate: +rate.toFixed(2),
      reason: truncate(reason, 100),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteRateLogsByIds(uid: string, logIds: string[]): Promise<number> {
  if (!logIds.length) return 0;
  const path = `businesses/${uid}/rateLogs`;
  try {
    let deleted = 0;
    for (let i = 0; i < logIds.length; i += 400) {
      const chunk = logIds.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.delete(doc(db, 'businesses', uid, 'rateLogs', id));
      }
      await batch.commit();
      deleted += chunk.length;
    }
    return deleted;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createStaffMember(
  uid: string,
  name: string,
  pin: string,
  role: StaffRole,
  linkedEmail?: string,
  businessName?: string,
  shift: StaffShift = 'completo'
): Promise<void> {
  const id = makeDocId('st');
  const path = `businesses/${uid}/staff/${id}`;
  const cleanName = truncate(name.trim(), 60);
  const normEmail = normalizeEmail(linkedEmail);
  const cleanShift = normalizeStaffShift(shift);
  try {
    await setDoc(doc(db, 'businesses', uid, 'staff', id), {
      ownerId: uid,
      name: cleanName,
      pin: truncate(pin.trim(), 32),
      role,
      shift: cleanShift,
      isOwner: false,
      ...(normEmail ? { linkedEmail: truncate(normEmail, 120) } : {}),
      createdAt: serverTimestamp(),
    });
    if (normEmail) {
      await syncStaffAccessForMember({
        ownerId: uid,
        businessName: businessName || 'Mi Negocio',
        staffId: id,
        staffName: cleanName,
        role,
        shift: cleanShift,
        linkedEmail: normEmail,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateStaffMember(params: {
  uid: string;
  businessName: string;
  staff: StaffMember;
  linkedEmail?: string;
  role?: StaffRole;
  shift?: StaffShift;
  pin?: string;
  name?: string;
}): Promise<void> {
  const { uid, businessName, staff, linkedEmail, role, shift, pin, name } = params;
  const path = `businesses/${uid}/staff/${staff.id}`;
  const nextName = truncate((name ?? staff.name).trim(), 60);
  const nextPin = truncate((pin ?? staff.pin).trim(), 32);
  const nextRole = role ?? staff.role;
  const nextShift = shift ? normalizeStaffShift(shift) : staff.shift ? normalizeStaffShift(staff.shift) : undefined;
  const nextEmail = linkedEmail !== undefined ? normalizeEmail(linkedEmail) : normalizeEmail(staff.linkedEmail);
  try {
    await updateDoc(doc(db, 'businesses', uid, 'staff', staff.id), {
      name: nextName,
      pin: nextPin,
      role: nextRole,
      ...(nextShift ? { shift: nextShift } : {}),
      linkedEmail: truncate(nextEmail, 120),
    });
    await syncStaffAccessForMember({
      ownerId: uid,
      businessName,
      staffId: staff.id,
      staffName: nextName,
      role: nextRole,
      shift: nextShift,
      linkedEmail: nextEmail,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteStaffMember(uid: string, staffId: string): Promise<void> {
  const path = `businesses/${uid}/staff/${staffId}`;
  try {
    await syncStaffAccessForMember({
      ownerId: uid,
      businessName: '',
      staffId,
      staffName: '',
      role: 'cajero',
      linkedEmail: '',
    });
    await deleteDoc(doc(db, 'businesses', uid, 'staff', staffId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export interface UpsertInventoryResult {
  productName: string;
  prevQuantity: number | null;
  newQuantity: number;
}

export async function upsertInventoryItem(params: {
  uid: string;
  inventory: InventoryItem[];
  selectedId: string; // 'new' or doc id
  category: CategoryType;
  newName: string;
  barcode?: string;
  quantityToAdd: number;
  unit: UnitType;
  salePrice: number;
  wholesalePrice?: number;
  unitCost: number;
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
  rate: number;
  staffName: string;
  staffShift?: StaffShift;
}): Promise<UpsertInventoryResult> {
  const {
    uid,
    inventory,
    selectedId,
    category,
    newName,
    barcode,
    quantityToAdd,
    unit,
    salePrice,
    wholesalePrice,
    unitCost,
    packName,
    unitsPerPack,
    packPrice,
    imageData,
    imageUrl,
    expirationDate,
    qualityTier,
    pinnedBestSeller,
    totalInvestment,
    recordAsExpense,
    rate,
    staffName,
    staffShift,
  } = params;

  const cleanBarcode = barcode !== undefined ? truncate(barcode.trim(), 64) : undefined;
  const cleanImageData =
    imageData !== undefined ? (imageData ? imageData.slice(0, 139500) : '') : undefined;
  const cleanImageUrl =
    imageUrl !== undefined ? (imageUrl.trim() ? truncate(imageUrl.trim(), 500) : '') : undefined;
  const cleanExpDate =
    expirationDate !== undefined ? truncate(expirationDate.trim(), 16) : undefined;
  const cleanTier = normalizeQualityTier(qualityTier);
  const cleanWholesale =
    wholesalePrice !== undefined ? Math.max(0, +wholesalePrice.toFixed(4)) : undefined;

  let targetItem: InventoryItem | undefined;
  let productName = '';

  if (selectedId !== 'new') {
    targetItem = inventory.find((x) => x.id === selectedId);
  } else {
    const trimmed = newName.trim();
    const formattedName = trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
    productName = truncate(formattedName, 100);
    targetItem = inventory.find(
      (x) =>
        (cleanBarcode && x.barcode && x.barcode.toLowerCase() === cleanBarcode.toLowerCase()) ||
        (x.name.toLowerCase() === trimmed.toLowerCase() &&
          x.category === category &&
          (cleanTier || '') === (x.qualityTier || ''))
    );
  }

  const nsNow = nowStr();
  const nowTs = Date.now();

  const parseLotsJson = (raw?: unknown): InventoryLot[] => {
    if (typeof raw !== 'string' || !raw.trim()) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as InventoryLot[]) : [];
    } catch {
      return [];
    }
  };

  try {
    return await runTransaction(db, async (tx) => {
      let prevQuantity: number | null = null;
      let newQuantity = +quantityToAdd.toFixed(3);

      if (targetItem) {
        const invRef = doc(db, 'businesses', uid, 'inventory', targetItem.id);
        const snap = await tx.get(invRef);
        const serverData = snap.exists() ? snap.data() : null;
        const serverQty = serverData ? Number(serverData.quantity) || 0 : targetItem.quantity;
        const serverSale = serverData ? Number(serverData.salePrice) || 0 : targetItem.salePrice;
        const serverCost = serverData ? Number(serverData.costPrice) || 0 : targetItem.costPrice;
        const serverBarcode = serverData && typeof serverData.barcode === 'string' ? serverData.barcode : targetItem.barcode;
        const cleanPackName = packName !== undefined ? truncate(packName.trim(), 24) : undefined;
        const cleanUnitsPerPack = unitsPerPack !== undefined ? Math.max(0, Math.min(10000, +unitsPerPack.toFixed(2))) : undefined;
        const cleanPackPrice = packPrice !== undefined ? Math.max(0, +packPrice.toFixed(4)) : undefined;

        productName = serverData ? String(serverData.name || targetItem.name) : targetItem.name;
        prevQuantity = serverQty;
        newQuantity = +(serverQty + quantityToAdd).toFixed(3);

        let baseLots = serverData ? parseLotsJson(serverData.lotsData) : targetItem.lots || [];
        const existingExp = serverData && typeof serverData.expirationDate === 'string'
          ? serverData.expirationDate
          : targetItem.expirationDate || '';
        if (baseLots.length === 0 && existingExp && serverQty > 0) {
          baseLots = [
            {
              id: makeDocId('lot'),
              qty: serverQty,
              expirationDate: existingExp,
              addedDateStr: nsNow.dt,
            },
          ];
        }

        let nextLotsData: string | undefined;
        let nextEarliestExp = cleanExpDate;
        if (quantityToAdd > 0 && (cleanExpDate || baseLots.length > 0)) {
          const added = addFifoLot(baseLots, {
            id: makeDocId('lot'),
            qty: quantityToAdd,
            expirationDate: cleanExpDate || '',
            addedDateStr: nsNow.dt,
            ...(unitCost > 0 ? { costUsd: +unitCost.toFixed(4) } : {}),
          });
          nextLotsData = truncate(JSON.stringify(added.nextLots), 16000);
          if (added.earliestExpirationDate) {
            nextEarliestExp = added.earliestExpirationDate;
          }
        } else if (baseLots.length > 0) {
          nextLotsData = truncate(JSON.stringify(baseLots), 16000);
        }

        if (snap.exists()) {
          const updatePayload: Record<string, unknown> = {
            quantity: newQuantity,
            unit,
            salePrice: salePrice > 0 ? +salePrice.toFixed(4) : serverSale,
            costPrice: unitCost > 0 ? +unitCost.toFixed(4) : serverCost,
            updatedAt: serverTimestamp(),
          };
          if (cleanBarcode !== undefined && cleanBarcode !== (serverBarcode || '')) {
            updatePayload.barcode = cleanBarcode;
          }
          if (cleanWholesale !== undefined) {
            updatePayload.wholesalePrice = cleanWholesale;
          }
          if (cleanPackName !== undefined) {
            updatePayload.packName = cleanPackName;
          }
          if (cleanUnitsPerPack !== undefined) {
            updatePayload.unitsPerPack = cleanUnitsPerPack;
          }
          if (cleanPackPrice !== undefined) {
            updatePayload.packPrice = cleanPackPrice;
          }
          if (cleanImageData !== undefined) {
            updatePayload.imageData = cleanImageData;
          }
          if (cleanImageUrl !== undefined) {
            updatePayload.imageUrl = cleanImageUrl;
          }
          if (nextEarliestExp !== undefined) {
            updatePayload.expirationDate = nextEarliestExp;
          }
          if (nextLotsData !== undefined) {
            updatePayload.lotsData = nextLotsData;
          }
          if (cleanTier !== undefined) {
            updatePayload.qualityTier = cleanTier;
          }
          if (pinnedBestSeller !== undefined) {
            updatePayload.pinnedBestSeller = pinnedBestSeller;
          }
          tx.update(invRef, updatePayload);
        } else {
          const finalBc = cleanBarcode || serverBarcode || '';
          tx.set(invRef, {
            ownerId: uid,
            category: truncate((category || targetItem.category || 'Víveres').trim() || 'Víveres', 40),
            name: productName,
            ...(finalBc ? { barcode: finalBc } : {}),
            quantity: newQuantity,
            unit,
            salePrice: +(salePrice > 0 ? salePrice : serverSale).toFixed(4),
            ...(cleanWholesale && cleanWholesale > 0 ? { wholesalePrice: cleanWholesale } : {}),
            costPrice: +(unitCost > 0 ? unitCost : serverCost).toFixed(4),
            ...(cleanPackName ? { packName: cleanPackName } : {}),
            ...(cleanUnitsPerPack && cleanUnitsPerPack > 1 ? { unitsPerPack: cleanUnitsPerPack } : {}),
            ...(cleanPackPrice && cleanPackPrice > 0 ? { packPrice: cleanPackPrice } : {}),
            ...(cleanImageData ? { imageData: cleanImageData } : {}),
            ...(cleanImageUrl ? { imageUrl: cleanImageUrl } : {}),
            ...(nextEarliestExp ? { expirationDate: nextEarliestExp } : {}),
            ...(nextLotsData ? { lotsData: nextLotsData } : {}),
            ...(cleanTier ? { qualityTier: cleanTier } : {}),
            createdAtTs: targetItem.createdAtTs || nowTs,
            ...(pinnedBestSeller !== undefined ? { pinnedBestSeller } : {}),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        const newId = makeDocId('inv');
        const invRef = doc(db, 'businesses', uid, 'inventory', newId);
        const cleanPackName = packName ? truncate(packName.trim(), 24) : '';
        const cleanUnitsPerPack = unitsPerPack ? Math.max(0, Math.min(10000, +unitsPerPack.toFixed(2))) : 0;
        const cleanPackPrice = packPrice ? Math.max(0, +packPrice.toFixed(4)) : 0;
        let initialLotsData = '';
        if (cleanExpDate && newQuantity > 0) {
          const added = addFifoLot([], {
            id: makeDocId('lot'),
            qty: newQuantity,
            expirationDate: cleanExpDate,
            addedDateStr: nsNow.dt,
            ...(unitCost > 0 ? { costUsd: +unitCost.toFixed(4) } : {}),
          });
          initialLotsData = truncate(JSON.stringify(added.nextLots), 16000);
        }
        tx.set(invRef, {
          ownerId: uid,
          category: truncate((category || 'Víveres').trim() || 'Víveres', 40),
          name: productName,
          ...(cleanBarcode ? { barcode: cleanBarcode } : {}),
          quantity: newQuantity,
          unit,
          salePrice: +salePrice.toFixed(4),
          ...(cleanWholesale && cleanWholesale > 0 ? { wholesalePrice: cleanWholesale } : {}),
          costPrice: +unitCost.toFixed(4),
          ...(cleanPackName ? { packName: cleanPackName } : {}),
          ...(cleanUnitsPerPack > 1 ? { unitsPerPack: cleanUnitsPerPack } : {}),
          ...(cleanPackPrice > 0 ? { packPrice: cleanPackPrice } : {}),
          ...(cleanImageData ? { imageData: cleanImageData } : {}),
          ...(cleanImageUrl ? { imageUrl: cleanImageUrl } : {}),
          ...(cleanExpDate ? { expirationDate: cleanExpDate } : {}),
          ...(initialLotsData ? { lotsData: initialLotsData } : {}),
          ...(cleanTier ? { qualityTier: cleanTier } : {}),
          createdAtTs: nowTs,
          ...(pinnedBestSeller !== undefined ? { pinnedBestSeller } : {}),
          updatedAt: serverTimestamp(),
        });
      }

      if (recordAsExpense && totalInvestment > 0) {
        const now = Date.now();
        const ns = nowStr();
        const txId = makeDocId('tx');
        const qDec = unitDecimalPlaces(quantityToAdd, unit);
        const desc = truncate(
          `Compra mercancía: ${productName} (${formatNum(quantityToAdd, qDec)} ${unit})`,
          1000
        );
        tx.set(doc(db, 'businesses', uid, 'transactions', txId), {
          ownerId: uid,
          ts: now,
          dateStr: truncate(ns.dt, 24),
          timeStr: truncate(ns.tm, 16),
          description: desc,
          amountUsd: +totalInvestment.toFixed(2),
          amountBs: +(totalInvestment * rate).toFixed(2),
          profitUsd: 0,
          rate: +rate.toFixed(2),
          type: 'expense',
          staffName: truncate(staffName, 60),
          ...(staffShift ? { staffShift: normalizeStaffShift(staffShift) } : {}),
          clientName: '',
          createdAt: serverTimestamp(),
        });
      }

      return { productName, prevQuantity, newQuantity };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${uid}/inventory`);
  }
}

export async function adjustInventoryQuantity(
  uid: string,
  item: InventoryItem,
  delta: number
): Promise<void> {
  const path = `businesses/${uid}/inventory/${item.id}`;
  try {
    const invRef = doc(db, 'businesses', uid, 'inventory', item.id);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(invRef);
      const currentQty = snap.exists() ? Number(snap.data().quantity) || 0 : item.quantity;
      tx.update(invRef, {
        quantity: +(currentQty + delta).toFixed(3),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateInventoryItemDetails(
  uid: string,
  itemId: string,
  patch: {
    name?: string;
    category?: string;
    barcode?: string;
    salePrice?: number;
    wholesalePrice?: number;
    costPrice?: number;
    imageData?: string;
    imageUrl?: string;
    expirationDate?: string;
    qualityTier?: QualityTier;
    lots?: InventoryLot[];
    pinnedBestSeller?: boolean;
  }
): Promise<void> {
  const path = `businesses/${uid}/inventory/${itemId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.name !== undefined) payload.name = truncate(patch.name.trim() || 'Producto', 100);
  if (patch.category !== undefined) payload.category = truncate(patch.category.trim() || 'Víveres', 40);
  if (patch.barcode !== undefined) payload.barcode = truncate(patch.barcode.trim(), 64);
  if (patch.salePrice !== undefined) payload.salePrice = Math.max(0, +patch.salePrice.toFixed(4));
  if (patch.wholesalePrice !== undefined) payload.wholesalePrice = Math.max(0, +patch.wholesalePrice.toFixed(4));
  if (patch.costPrice !== undefined) payload.costPrice = Math.max(0, +patch.costPrice.toFixed(4));
  if (patch.imageData !== undefined) payload.imageData = patch.imageData.slice(0, 139500);
  if (patch.imageUrl !== undefined) payload.imageUrl = truncate(patch.imageUrl.trim(), 500);
  if (patch.expirationDate !== undefined) payload.expirationDate = truncate(patch.expirationDate.trim(), 16);
  if (patch.lots !== undefined) payload.lotsData = truncate(JSON.stringify(patch.lots), 16000);
  if (patch.qualityTier !== undefined) {
    const cleanTier = normalizeQualityTier(patch.qualityTier);
    if (cleanTier) payload.qualityTier = cleanTier;
  }
  if (patch.pinnedBestSeller !== undefined) payload.pinnedBestSeller = patch.pinnedBestSeller;

  try {
    await updateDoc(doc(db, 'businesses', uid, 'inventory', itemId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteInventoryItem(uid: string, itemId: string): Promise<void> {
  const path = `businesses/${uid}/inventory/${itemId}`;
  try {
    await deleteDoc(doc(db, 'businesses', uid, 'inventory', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

async function processCartLinesInTransaction(params: {
  uid: string;
  lines: CartLine[];
  inventory: InventoryItem[];
  isSale: boolean;
  motivo: 'caja' | 'fiado';
  staffName: string;
  tx: FirestoreTx;
}): Promise<{ descriptions: string[]; totalUsd: number; totalProfit: number; auditCount: number }> {
  const { uid, lines, inventory, isSale, motivo, staffName, tx } = params;
  const ns = nowStr();

  // Read latest server inventory state BEFORE any writes inside the transaction
  const uniqueIds = Array.from(
    new Set(lines.map((l) => l.productId).filter((id) => id !== 'c' && id !== 'unk'))
  );
  const serverItems = new Map<string, InventoryItem>();
  const initialQty = new Map<string, number>();
  const workingQty = new Map<string, number>();
  const workingLots = new Map<string, InventoryLot[]>();
  const hadLots = new Map<string, boolean>();

  await Promise.all(
    uniqueIds.map(async (id) => {
      const ref = doc(db, 'businesses', uid, 'inventory', id);
      const snap = await tx.get(ref);
      const localFallback = inventory.find((x) => x.id === id);
      if (snap.exists()) {
        const d = snap.data();
        let parsedLots: InventoryLot[] = [];
        if (typeof d.lotsData === 'string' && d.lotsData.trim()) {
          try {
            const p = JSON.parse(d.lotsData);
            if (Array.isArray(p)) parsedLots = p as InventoryLot[];
          } catch {
            // ignore
          }
        } else if (localFallback?.lots) {
          parsedLots = localFallback.lots;
        }
        const item: InventoryItem = {
          id,
          ownerId: uid,
          category: String(d.category || localFallback?.category || 'Víveres'),
          name: String(d.name || localFallback?.name || 'Producto'),
          quantity: Number(d.quantity) || 0,
          unit: normalizeUnitType(typeof d.unit === 'string' ? d.unit : localFallback?.unit),
          salePrice: Number(d.salePrice) || 0,
          costPrice: Number(d.costPrice) || 0,
          lots: parsedLots,
        };
        serverItems.set(id, item);
        initialQty.set(id, item.quantity);
        workingQty.set(id, item.quantity);
        workingLots.set(id, parsedLots);
        hadLots.set(id, parsedLots.length > 0);
      } else if (localFallback) {
        const parsedLots = localFallback.lots || [];
        serverItems.set(id, localFallback);
        initialQty.set(id, localFallback.quantity);
        workingQty.set(id, localFallback.quantity);
        workingLots.set(id, parsedLots);
        hadLots.set(id, parsedLots.length > 0);
      }
    })
  );

  const descriptions: string[] = [];
  let totalUsd = 0;
  let totalProfit = 0;
  let auditCount = 0;

  for (const line of lines) {
    const qFmt = formatNum(line.quantity, line.quantity % 1 !== 0 ? 3 : 0);
    const pFmt = formatUsd(line.unitPrice);
    totalUsd += line.subtotal;

    if (line.productId === 'c' || line.productId === 'unk') {
      const prefix = line.productId === 'unk' ? '❓ ' : '';
      descriptions.push(`${prefix}${line.customName} (${qFmt} x ${pFmt})`);

      if (line.productId === 'unk' && isSale) {
        auditCount++;
        const taskId = makeDocId('tk');
        tx.set(doc(db, 'businesses', uid, 'tasks', taskId), {
          ownerId: uid,
          text: truncate(`📦 Reponer/Registrar: ${line.customName} (${qFmt})`, 300),
          done: false,
          createdAt: serverTimestamp(),
        });

        const auditId = makeDocId('au');
        tx.set(doc(db, 'businesses', uid, 'audits', auditId), {
          ownerId: uid,
          dateTimeStr: truncate(`${ns.dt} ${ns.tm}`, 40),
          message: truncate(
            `Se despachó (${motivo}) "${line.customName}" (${qFmt}) sin estar registrado en inventario (Por: ${staffName}). ¿Llegó mercancía sin cargar o hay inconsistencia?`,
            500
          ),
          createdAt: serverTimestamp(),
        });
      }
    } else {
      const prod = serverItems.get(line.productId);
      if (prod) {
        const currentQty = workingQty.get(prod.id) ?? prod.quantity;
        const u = normalizeUnitType(prod.unit);
        const dec = unitDecimalPlaces(line.quantity, u);

        if (isSale && prod.costPrice > 0) {
          totalProfit += +((line.unitPrice - prod.costPrice) * line.quantity).toFixed(2);
        }

        if (isSale) {
          const currLots = workingLots.get(prod.id) || [];
          if (currLots.length > 0) {
            const fifo = deductFifoLots(currLots, line.quantity);
            workingLots.set(prod.id, fifo.nextLots);
          }
        }

        if (isSale && currentQty < line.quantity) {
          const falt = formatNum(line.quantity - Math.max(0, currentQty), unitDecimalPlaces(line.quantity - Math.max(0, currentQty), u));
          descriptions.push(`❓ ${prod.name} (${qFmt} ${u} x ${pFmt})`);

          const newQty = +(currentQty - line.quantity).toFixed(3);
          workingQty.set(prod.id, newQty);

          auditCount++;
          const taskId = makeDocId('tk');
          tx.set(doc(db, 'businesses', uid, 'tasks', taskId), {
            ownerId: uid,
            text: truncate(`📦 Reponer/Cargar stock: ${prod.name} (quedó en -${falt} ${u})`, 300),
            done: false,
            createdAt: serverTimestamp(),
          });

          const auditId = makeDocId('au');
          tx.set(doc(db, 'businesses', uid, 'audits', auditId), {
            ownerId: uid,
            dateTimeStr: truncate(`${ns.dt} ${ns.tm}`, 40),
            message: truncate(
              `Se despacharon (${motivo}) ${qFmt} ${u} de "${prod.name}" habiendo ${formatNum(currentQty, dec)} ${u}. Queda saldo negativo (-${falt} ${u}) que se descontará al cargar el pedido (Por: ${staffName}).`,
              500
            ),
            createdAt: serverTimestamp(),
          });
        } else {
          descriptions.push(`${prod.name} (${qFmt} ${u} x ${pFmt})`);
          if (isSale) {
            workingQty.set(prod.id, +(currentQty - line.quantity).toFixed(3));
          }
        }
      }
    }
  }

  const soldNowTs = Date.now();
  for (const id of uniqueIds) {
    const origQty = initialQty.get(id);
    const updatedQty = workingQty.get(id);
    if (origQty !== undefined && updatedQty !== undefined && updatedQty !== origQty) {
      const updateObj: Record<string, unknown> = {
        quantity: updatedQty,
        updatedAt: serverTimestamp(),
      };
      if (isSale) {
        updateObj.lastSoldTs = soldNowTs;
        if (hadLots.get(id)) {
          const updatedLots = workingLots.get(id) || [];
          updateObj.lotsData = truncate(JSON.stringify(updatedLots), 16000);
          updateObj.expirationDate =
            updatedLots.find((l) => Boolean(l.expirationDate))?.expirationDate || '';
        }
      }
      tx.update(doc(db, 'businesses', uid, 'inventory', id), updateObj);
    }
  }

  return {
    descriptions,
    totalUsd: +totalUsd.toFixed(2),
    totalProfit: +totalProfit.toFixed(2),
    auditCount,
  };
}

export async function commitInvoice(params: {
  uid: string;
  lines: CartLine[];
  inventory: InventoryItem[];
  type: TransactionType;
  clientName: string;
  rate: number;
  staffName: string;
  staffShift?: StaffShift;
  ivaPercent?: number;
  invoiceNo?: string;
  paymentSummary?: string;
  invoiceData?: string;
  receiptPhotoData?: string;
}): Promise<{ auditCount: number; transaction: Transaction }> {
  const {
    uid,
    lines,
    inventory,
    type,
    clientName,
    rate,
    staffName,
    staffShift,
    ivaPercent = 0,
    invoiceNo,
    paymentSummary,
    invoiceData,
    receiptPhotoData,
  } = params;
  const now = Date.now();
  const ns = nowStr();

  try {
    return await runTransaction(db, async (tx) => {
      const { descriptions, totalUsd, totalProfit, auditCount } =
        await processCartLinesInTransaction({
          uid,
          lines,
          inventory,
          isSale: type === 'income',
          motivo: 'caja',
          staffName,
          tx,
        });

      const ivaUsd =
        type === 'income' && ivaPercent > 0 ? +((totalUsd * ivaPercent) / 100).toFixed(2) : 0;
      const grandTotalUsd = +(totalUsd + ivaUsd).toFixed(2);
      const grandTotalBs = +(grandTotalUsd * rate).toFixed(2);

      const cleanClient = truncate(clientName.trim(), 80);
      const fullDesc = truncate(
        (cleanClient ? `👤 ${cleanClient}: ` : '') + descriptions.join(', '),
        1000
      );

      const txId = makeDocId('tx');
      const cleanInvNo = invoiceNo ? truncate(invoiceNo.trim(), 32) : '';
      const cleanPaySum = paymentSummary ? truncate(paymentSummary.trim(), 300) : '';
      const cleanInvData = invoiceData ? truncate(invoiceData.trim(), 8000) : '';
      const cleanReceiptPhoto = receiptPhotoData ? receiptPhotoData.slice(0, 139500) : '';
      const cleanShift = staffShift ? normalizeStaffShift(staffShift) : undefined;

      const txDoc: Record<string, unknown> = {
        ownerId: uid,
        ts: now,
        dateStr: truncate(ns.dt, 24),
        timeStr: truncate(ns.tm, 16),
        description: fullDesc || 'Movimiento',
        amountUsd: grandTotalUsd,
        amountBs: grandTotalBs,
        profitUsd: totalProfit,
        rate: +rate.toFixed(2),
        type,
        staffName: truncate(staffName, 60),
        ...(cleanShift ? { staffShift: cleanShift } : {}),
        clientName: cleanClient,
        createdAt: serverTimestamp(),
      };
      if (cleanInvNo) txDoc.invoiceNo = cleanInvNo;
      if (cleanPaySum) txDoc.paymentSummary = cleanPaySum;
      if (cleanInvData) txDoc.invoiceData = cleanInvData;
      if (cleanReceiptPhoto) txDoc.receiptPhotoData = cleanReceiptPhoto;

      tx.set(doc(db, 'businesses', uid, 'transactions', txId), txDoc);

      const createdTx: Transaction = {
        id: txId,
        ownerId: uid,
        ts: now,
        dateStr: truncate(ns.dt, 24),
        timeStr: truncate(ns.tm, 16),
        description: fullDesc || 'Movimiento',
        amountUsd: grandTotalUsd,
        amountBs: grandTotalBs,
        profitUsd: totalProfit,
        rate: +rate.toFixed(2),
        type,
        staffName: truncate(staffName, 60),
        ...(cleanShift ? { staffShift: cleanShift } : {}),
        clientName: cleanClient,
        ...(cleanInvNo ? { invoiceNo: cleanInvNo } : {}),
        ...(cleanPaySum ? { paymentSummary: cleanPaySum } : {}),
        ...(cleanInvData ? { invoiceData: cleanInvData } : {}),
        ...(cleanReceiptPhoto ? { receiptPhotoData: cleanReceiptPhoto } : {}),
      };

      return { auditCount, transaction: createdTx };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${uid}/transactions`);
  }
}

export async function deleteTransaction(uid: string, txId: string): Promise<void> {
  const path = `businesses/${uid}/transactions/${txId}`;
  try {
    await deleteDoc(doc(db, 'businesses', uid, 'transactions', txId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function updateTransactionRating(
  uid: string,
  txId: string,
  rating: number
): Promise<void> {
  const path = `businesses/${uid}/transactions/${txId}`;
  const cleanRating = Math.min(5, Math.max(1, Math.round(rating)));
  try {
    await updateDoc(doc(db, 'businesses', uid, 'transactions', txId), {
      satisfactionRating: cleanRating,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function commitFiado(params: {
  uid: string;
  lines: CartLine[];
  inventory: InventoryItem[];
  clientName: string;
  customerPhone?: string;
  dueDate?: string;
  staffName: string;
}): Promise<{ auditCount: number }> {
  const { uid, lines, inventory, clientName, customerPhone, dueDate, staffName } = params;
  const ns = nowStr();
  const cleanPhone = customerPhone ? truncate(customerPhone.trim(), 32) : '';
  const cleanDueDate = dueDate ? truncate(dueDate.trim(), 16) : '';

  try {
    return await runTransaction(db, async (tx) => {
      const { descriptions, totalUsd, totalProfit, auditCount } =
        await processCartLinesInTransaction({
          uid,
          lines,
          inventory,
          isSale: true,
          motivo: 'fiado',
          staffName,
          tx,
        });

      const fiadoId = makeDocId('fi');
      tx.set(doc(db, 'businesses', uid, 'fiados', fiadoId), {
        ownerId: uid,
        dateStr: truncate(ns.dt, 24),
        ...(cleanDueDate ? { dueDate: cleanDueDate } : {}),
        clientName: truncate(clientName.trim(), 80),
        ...(cleanPhone ? { customerPhone: cleanPhone } : {}),
        description: truncate(descriptions.join(', ') || 'Fiado', 1000),
        amountUsd: totalUsd,
        initialAmountUsd: totalUsd,
        paidUsd: 0,
        profitUsd: totalProfit,
        updatedAt: serverTimestamp(),
      });

      return { auditCount };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${uid}/fiados`);
  }
}

export async function addItemsToExistingFiado(params: {
  uid: string;
  fiadoId: string;
  lines: CartLine[];
  inventory: InventoryItem[];
  staffName: string;
}): Promise<{ auditCount: number }> {
  const { uid, fiadoId, lines, inventory, staffName } = params;
  const fiadoRef = doc(db, 'businesses', uid, 'fiados', fiadoId);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(fiadoRef);
      if (!snap.exists()) {
        throw new Error('La cuenta fiada seleccionada ya no existe.');
      }
      const { descriptions, totalUsd, totalProfit, auditCount } =
        await processCartLinesInTransaction({
          uid,
          lines,
          inventory,
          isSale: true,
          motivo: 'fiado',
          staffName,
          tx,
        });

      const prevDesc = String(snap.data().description || '');
      const prevAmt = +(Number(snap.data().amountUsd) || 0).toFixed(2);
      const prevPaid = +(Number(snap.data().paidUsd) || 0).toFixed(2);
      const prevInitial = +(Number(snap.data().initialAmountUsd) || prevAmt + prevPaid).toFixed(2);
      const prevProfit = +(Number(snap.data().profitUsd) || 0).toFixed(2);
      const mergedDesc = truncate(
        prevDesc ? `${prevDesc}, ${descriptions.join(', ')}` : descriptions.join(', '),
        1000
      );

      tx.update(fiadoRef, {
        description: mergedDesc,
        amountUsd: +(prevAmt + totalUsd).toFixed(2),
        initialAmountUsd: +(prevInitial + totalUsd).toFixed(2),
        paidUsd: prevPaid,
        profitUsd: +(prevProfit + totalProfit).toFixed(2),
        updatedAt: serverTimestamp(),
      });

      return { auditCount };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${uid}/fiados/${fiadoId}`);
  }
}

export async function payFiado(params: {
  uid: string;
  fiado: FiadoAccount;
  amountPaidUsd: number;
  registerInCaja: boolean;
  rate: number;
  staffName: string;
  staffShift?: StaffShift;
  invoiceNo?: string;
  paymentSummary?: string;
  invoiceData?: string;
  receiptPhotoData?: string;
}): Promise<void> {
  const {
    uid,
    fiado,
    amountPaidUsd,
    registerInCaja,
    rate,
    staffName,
    staffShift,
    invoiceNo,
    paymentSummary,
    invoiceData,
    receiptPhotoData,
  } = params;
  const fiadoRef = doc(db, 'businesses', uid, 'fiados', fiado.id);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(fiadoRef);
    if (!snap.exists()) {
      throw new Error('Esta cuenta fiada ya fue cancelada o eliminada.');
    }
    const serverAmt = +(Number(snap.data().amountUsd) || 0).toFixed(2);
    const serverPaid = +(Number(snap.data().paidUsd) || 0).toFixed(2);
    const serverInitial = +(Number(snap.data().initialAmountUsd) || serverAmt + serverPaid).toFixed(2);
    if (amountPaidUsd > serverAmt + 0.01) {
      throw new Error('El abono no puede superar la deuda pendiente.');
    }
    const remaining = +(serverAmt - amountPaidUsd).toFixed(2);
    const nextPaid = +(serverPaid + amountPaidUsd).toFixed(2);

    if (remaining <= 0) {
      tx.delete(fiadoRef);
    } else {
      tx.update(fiadoRef, {
        amountUsd: remaining,
        initialAmountUsd: serverInitial,
        paidUsd: nextPaid,
        updatedAt: serverTimestamp(),
      });
    }

    if (registerInCaja) {
      const now = Date.now();
      const ns = nowStr();
      const txId = makeDocId('tx');
      const cleanInvNo = invoiceNo ? truncate(invoiceNo.trim(), 32) : '';
      const cleanPaySum = paymentSummary ? truncate(paymentSummary.trim(), 300) : '';
      const cleanInvData = invoiceData ? truncate(invoiceData.trim(), 8000) : '';
      const cleanReceiptPhoto = receiptPhotoData ? receiptPhotoData.slice(0, 139500) : '';

      const txDoc: Record<string, unknown> = {
        ownerId: uid,
        ts: now,
        dateStr: truncate(ns.dt, 24),
        timeStr: truncate(ns.tm, 16),
        description: truncate(`Abono fiado: ${fiado.clientName}`, 1000),
        amountUsd: +amountPaidUsd.toFixed(2),
        amountBs: +(amountPaidUsd * rate).toFixed(2),
        profitUsd: 0,
        rate: +rate.toFixed(2),
        type: 'income',
        staffName: truncate(staffName, 60),
        ...(staffShift ? { staffShift: normalizeStaffShift(staffShift) } : {}),
        clientName: truncate(fiado.clientName, 80),
        createdAt: serverTimestamp(),
      };
      if (cleanInvNo) txDoc.invoiceNo = cleanInvNo;
      if (cleanPaySum) txDoc.paymentSummary = cleanPaySum;
      if (cleanInvData) txDoc.invoiceData = cleanInvData;
      if (cleanReceiptPhoto) txDoc.receiptPhotoData = cleanReceiptPhoto;

      tx.set(doc(db, 'businesses', uid, 'transactions', txId), txDoc);
    }
  });
}

export async function deleteFiado(uid: string, fiadoId: string): Promise<void> {
  const path = `businesses/${uid}/fiados/${fiadoId}`;
  try {
    await deleteDoc(doc(db, 'businesses', uid, 'fiados', fiadoId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addTask(uid: string, text: string): Promise<void> {
  const id = makeDocId('tk');
  const path = `businesses/${uid}/tasks/${id}`;
  try {
    await setDoc(doc(db, 'businesses', uid, 'tasks', id), {
      ownerId: uid,
      text: truncate(text.trim(), 300),
      done: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function toggleTask(uid: string, task: RestockTask): Promise<void> {
  const path = `businesses/${uid}/tasks/${task.id}`;
  try {
    await updateDoc(doc(db, 'businesses', uid, 'tasks', task.id), {
      done: !task.done,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTask(uid: string, taskId: string): Promise<void> {
  const path = `businesses/${uid}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'businesses', uid, 'tasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function resolveAudit(uid: string, auditId: string): Promise<void> {
  const path = `businesses/${uid}/audits/${auditId}`;
  try {
    await deleteDoc(doc(db, 'businesses', uid, 'audits', auditId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function openDrawerSession(params: {
  uid: string;
  staff: StaffMember;
  openingCashUsd: number;
  openingCashBs: number;
  handoffFrom?: string;
  openingNote?: string;
}): Promise<DrawerSession> {
  const { uid, staff, openingCashUsd, openingCashBs, handoffFrom, openingNote } = params;
  const id = makeDocId('drw');
  const ns = nowStr();
  const openedAtTs = Date.now();
  const path = `businesses/${uid}/drawerSessions/${id}`;
  const cleanShift = staff.shift ? normalizeStaffShift(staff.shift) : undefined;
  const cleanUsd = +Math.max(0, openingCashUsd).toFixed(2);
  const cleanBs = +Math.max(0, openingCashBs).toFixed(2);
  const cleanHandoff = handoffFrom ? truncate(handoffFrom.trim(), 80) : '';
  const cleanNote = openingNote ? truncate(openingNote.trim(), 200) : '';

  const session: DrawerSession = {
    id,
    ownerId: uid,
    status: 'open',
    staffId: staff.id,
    staffName: truncate(staff.name, 60),
    ...(cleanShift ? { staffShift: cleanShift } : {}),
    openedAtTs,
    openedDateStr: truncate(ns.dt, 24),
    openedTimeStr: truncate(ns.tm, 16),
    openingCashUsd: cleanUsd,
    openingCashBs: cleanBs,
    ...(cleanHandoff ? { handoffFrom: cleanHandoff } : {}),
    ...(cleanNote ? { openingNote: cleanNote } : {}),
  };

  try {
    await setDoc(doc(db, 'businesses', uid, 'drawerSessions', id), {
      ownerId: uid,
      status: 'open',
      staffId: truncate(staff.id, 128),
      staffName: truncate(staff.name, 60),
      ...(cleanShift ? { staffShift: cleanShift } : {}),
      openedAtTs,
      openedDateStr: truncate(ns.dt, 24),
      openedTimeStr: truncate(ns.tm, 16),
      openingCashUsd: cleanUsd,
      openingCashBs: cleanBs,
      ...(cleanHandoff ? { handoffFrom: cleanHandoff } : {}),
      ...(cleanNote ? { openingNote: cleanNote } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return session;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function closeDrawerSession(params: {
  uid: string;
  sessionId: string;
  declaredCashUsd: number;
  declaredCashBs: number;
  declaredPosBs: number;
  declaredPosCount: number;
  expectedCashUsd: number;
  expectedCashBs: number;
  expectedPosBs: number;
  closingNotes?: string;
  blindCount?: boolean;
}): Promise<void> {
  const {
    uid,
    sessionId,
    declaredCashUsd,
    declaredCashBs,
    declaredPosBs,
    declaredPosCount,
    expectedCashUsd,
    expectedCashBs,
    expectedPosBs,
    closingNotes,
    blindCount,
  } = params;
  const path = `businesses/${uid}/drawerSessions/${sessionId}`;
  const ns = nowStr();
  const closedAtTs = Date.now();
  const cleanUsd = +Math.max(0, declaredCashUsd).toFixed(2);
  const cleanBs = +Math.max(0, declaredCashBs).toFixed(2);
  const cleanPosBs = +Math.max(0, declaredPosBs).toFixed(2);
  const cleanPosCnt = Math.max(0, Math.round(declaredPosCount));
  const expUsd = +expectedCashUsd.toFixed(2);
  const expBs = +expectedCashBs.toFixed(2);
  const expPosBs = +expectedPosBs.toFixed(2);

  try {
    await updateDoc(doc(db, 'businesses', uid, 'drawerSessions', sessionId), {
      status: 'closed',
      closedAtTs,
      closedDateStr: truncate(ns.dt, 24),
      closedTimeStr: truncate(ns.tm, 16),
      declaredCashUsd: cleanUsd,
      declaredCashBs: cleanBs,
      declaredPosBs: cleanPosBs,
      declaredPosCount: cleanPosCnt,
      expectedCashUsd: expUsd,
      expectedCashBs: expBs,
      expectedPosBs: expPosBs,
      diffUsd: +(cleanUsd - expUsd).toFixed(2),
      diffBs: +(cleanBs - expBs).toFixed(2),
      closingNotes: truncate((closingNotes || '').trim(), 300),
      ...(blindCount !== undefined ? { blindCount } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createRouteLoadout(params: {
  uid: string;
  staff: StaffMember;
  routeLabel: string;
  items: RouteLoadoutItem[];
  notes?: string;
}): Promise<RouteLoadout> {
  const { uid, staff, routeLabel, items, notes } = params;
  const id = makeDocId('rlout');
  const ns = nowStr();
  const openedAtTs = Date.now();
  const path = `businesses/${uid}/routeLoadouts/${id}`;
  const cleanShift = staff.shift ? normalizeStaffShift(staff.shift) : undefined;
  const cleanLabel = truncate(routeLabel.trim() || 'Ruta / Puesto del Día', 80);
  const cleanItems = items.slice(0, 80).map((it) => ({
    productId: it.productId,
    name: truncate(it.name, 60),
    category: truncate(it.category, 32),
    unit: normalizeUnitType(it.unit),
    ...(it.packName ? { packName: truncate(it.packName, 24) } : {}),
    ...(it.unitsPerPack && it.unitsPerPack > 1 ? { unitsPerPack: it.unitsPerPack } : {}),
    loadedQty: +Math.max(0, it.loadedQty).toFixed(3),
    salePrice: +Math.max(0, it.salePrice).toFixed(4),
  }));
  const totalLoadedUsd = +cleanItems.reduce((s, it) => s + it.loadedQty * it.salePrice, 0).toFixed(2);
  const itemsData = truncate(JSON.stringify(cleanItems), 15800);
  const cleanNotes = notes ? truncate(notes.trim(), 300) : '';

  const record: RouteLoadout = {
    id,
    ownerId: uid,
    status: 'active',
    staffId: staff.id,
    staffName: truncate(staff.name, 60),
    ...(cleanShift ? { staffShift: cleanShift } : {}),
    routeLabel: cleanLabel,
    openedAtTs,
    openedDateStr: truncate(ns.dt, 24),
    openedTimeStr: truncate(ns.tm, 16),
    items: cleanItems,
    totalLoadedUsd,
    ...(cleanNotes ? { notes: cleanNotes } : {}),
  };

  try {
    await setDoc(doc(db, 'businesses', uid, 'routeLoadouts', id), {
      ownerId: uid,
      status: 'active',
      staffId: truncate(staff.id, 128),
      staffName: truncate(staff.name, 60),
      ...(cleanShift ? { staffShift: cleanShift } : {}),
      routeLabel: cleanLabel,
      openedAtTs,
      openedDateStr: truncate(ns.dt, 24),
      openedTimeStr: truncate(ns.tm, 16),
      itemsData,
      totalLoadedUsd,
      ...(cleanNotes ? { notes: cleanNotes } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function closeRouteLoadout(params: {
  uid: string;
  loadoutId: string;
  items: RouteLoadoutItem[];
  totalSoldUsd: number;
  totalReturnedUsd: number;
  cashCollectedUsd: number;
  notes?: string;
}): Promise<void> {
  const { uid, loadoutId, items, totalSoldUsd, totalReturnedUsd, cashCollectedUsd, notes } = params;
  const path = `businesses/${uid}/routeLoadouts/${loadoutId}`;
  const ns = nowStr();
  const closedAtTs = Date.now();
  const itemsData = truncate(JSON.stringify(items), 15800);

  try {
    await updateDoc(doc(db, 'businesses', uid, 'routeLoadouts', loadoutId), {
      status: 'closed',
      itemsData,
      closedAtTs,
      closedDateStr: truncate(ns.dt, 24),
      closedTimeStr: truncate(ns.tm, 16),
      totalSoldUsd: +Math.max(0, totalSoldUsd).toFixed(2),
      totalReturnedUsd: +Math.max(0, totalReturnedUsd).toFixed(2),
      cashCollectedUsd: +Math.max(0, cashCollectedUsd).toFixed(2),
      notes: truncate((notes || '').trim(), 300),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteRouteLoadout(uid: string, loadoutId: string): Promise<void> {
  const path = `businesses/${uid}/routeLoadouts/${loadoutId}`;
  try {
    await deleteDoc(doc(db, 'businesses', uid, 'routeLoadouts', loadoutId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertCustomerRecord(params: {
  uid: string;
  existingId?: string;
  name: string;
  rif?: string;
  phone?: string;
  address?: string;
  notes?: string;
}): Promise<CustomerRecord> {
  const { uid, existingId, name, rif, phone, address, notes } = params;
  const id = existingId || makeDocId('cu');
  const path = `businesses/${uid}/customers/${id}`;
  const cleanName = truncate(name.trim() || 'Cliente', 80);
  const cleanRif = rif ? truncate(rif.trim(), 32) : '';
  const cleanPhone = phone ? truncate(phone.trim(), 32) : '';
  const cleanAddress = address ? truncate(address.trim(), 240) : '';
  const cleanNotes = notes ? truncate(notes.trim(), 300) : '';
  const updatedAtTs = Date.now();

  try {
    const ref = doc(db, 'businesses', uid, 'customers', id);
    const payload: Record<string, unknown> = {
      ownerId: uid,
      name: cleanName,
      rif: cleanRif,
      phone: cleanPhone,
      address: cleanAddress,
      notes: cleanNotes,
      updatedAtTs,
      updatedAt: serverTimestamp(),
    };
    if (existingId) {
      await updateDoc(ref, {
        name: cleanName,
        rif: cleanRif,
        phone: cleanPhone,
        address: cleanAddress,
        notes: cleanNotes,
        updatedAtTs,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, payload);
    }
    return {
      id,
      ownerId: uid,
      name: cleanName,
      ...(cleanRif ? { rif: cleanRif } : {}),
      ...(cleanPhone ? { phone: cleanPhone } : {}),
      ...(cleanAddress ? { address: cleanAddress } : {}),
      ...(cleanNotes ? { notes: cleanNotes } : {}),
      updatedAtTs,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCustomerRecord(uid: string, customerId: string): Promise<void> {
  const path = `businesses/${uid}/customers/${customerId}`;
  try {
    await deleteDoc(doc(db, 'businesses', uid, 'customers', customerId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createSupplierPayable(params: {
  uid: string;
  kind?: PayableKind;
  supplierName: string;
  invoiceNo?: string;
  description: string;
  amountUsd: number;
  paidUsd?: number;
  dueDate?: string;
  notes?: string;
}): Promise<void> {
  const { uid, kind = 'supplier', supplierName, invoiceNo, description, amountUsd, paidUsd = 0, dueDate, notes } = params;
  const id = makeDocId('pb');
  const path = `businesses/${uid}/payables/${id}`;
  const ns = nowStr();
  const cleanAmt = +Math.max(0, amountUsd).toFixed(2);
  const cleanPaid = +Math.min(cleanAmt, Math.max(0, paidUsd)).toFixed(2);
  const status: PayableStatus =
    cleanPaid >= cleanAmt && cleanAmt > 0 ? 'paid' : cleanPaid > 0 ? 'partial' : 'pending';

  try {
    await setDoc(doc(db, 'businesses', uid, 'payables', id), {
      ownerId: uid,
      kind,
      supplierName: truncate(supplierName.trim() || 'Proveedor', 80),
      ...(invoiceNo?.trim() ? { invoiceNo: truncate(invoiceNo.trim(), 32) } : {}),
      description: truncate(description.trim() || 'Mercancía / Factura', 300),
      amountUsd: cleanAmt,
      paidUsd: cleanPaid,
      ...(dueDate?.trim() ? { dueDate: truncate(dueDate.trim(), 16) } : {}),
      status,
      ...(notes?.trim() ? { notes: truncate(notes.trim(), 300) } : {}),
      createdDateStr: truncate(ns.dt, 24),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function recordPayablePayment(params: {
  uid: string;
  payable: SupplierPayable;
  paymentUsd: number;
}): Promise<void> {
  const { uid, payable, paymentUsd } = params;
  const path = `businesses/${uid}/payables/${payable.id}`;
  const nextPaid = +Math.min(payable.amountUsd, Math.max(0, payable.paidUsd + paymentUsd)).toFixed(2);
  const nextStatus: PayableStatus =
    nextPaid >= payable.amountUsd - 0.01 ? 'paid' : nextPaid > 0 ? 'partial' : 'pending';

  try {
    await updateDoc(doc(db, 'businesses', uid, 'payables', payable.id), {
      paidUsd: nextPaid,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSupplierPayable(uid: string, payableId: string): Promise<void> {
  const path = `businesses/${uid}/payables/${payableId}`;
  try {
    await deleteDoc(doc(db, 'businesses', uid, 'payables', payableId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function recordShrinkageLog(params: {
  uid: string;
  item?: InventoryItem;
  productName: string;
  quantity: number;
  unit: UnitType;
  costUsd: number;
  reason: ShrinkageReason;
  notes?: string;
  staffName: string;
  staffShift?: StaffShift;
}): Promise<void> {
  const { uid, item, productName, quantity, unit, costUsd, reason, notes, staffName, staffShift } = params;
  const id = makeDocId('shk');
  const ns = nowStr();
  const ts = Date.now();
  const cleanQty = +Math.max(0.001, quantity).toFixed(3);
  const cleanCost = +Math.max(0, costUsd).toFixed(2);

  try {
    await runTransaction(db, async (tx) => {
      if (item) {
        const invRef = doc(db, 'businesses', uid, 'inventory', item.id);
        const snap = await tx.get(invRef);
        if (snap.exists()) {
          const d = snap.data();
          const currQty = Number(d.quantity) || 0;
          const updateObj: Record<string, unknown> = {
            quantity: +(currQty - cleanQty).toFixed(3),
            updatedAt: serverTimestamp(),
          };
          if (typeof d.lotsData === 'string' && d.lotsData.trim()) {
            try {
              const parsed = JSON.parse(d.lotsData);
              if (Array.isArray(parsed) && parsed.length > 0) {
                const fifo = deductFifoLots(parsed as InventoryLot[], cleanQty);
                updateObj.lotsData = truncate(JSON.stringify(fifo.nextLots), 16000);
                updateObj.expirationDate = fifo.earliestExpirationDate || '';
              }
            } catch {
              // ignore
            }
          }
          tx.update(invRef, updateObj);
        }
      }

      tx.set(doc(db, 'businesses', uid, 'shrinkageLogs', id), {
        ownerId: uid,
        ts,
        dateStr: truncate(ns.dt, 24),
        timeStr: truncate(ns.tm, 16),
        ...(item ? { productId: truncate(item.id, 128) } : {}),
        productName: truncate(productName.trim() || 'Producto', 100),
        quantity: cleanQty,
        unit: normalizeUnitType(unit),
        costUsd: cleanCost,
        reason,
        ...(notes?.trim() ? { notes: truncate(notes.trim(), 300) } : {}),
        staffName: truncate(staffName, 60),
        ...(staffShift ? { staffShift: normalizeStaffShift(staffShift) } : {}),
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${uid}/shrinkageLogs/${id}`);
  }
}

export async function deleteShrinkageLog(uid: string, logId: string): Promise<void> {
  const path = `businesses/${uid}/shrinkageLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'businesses', uid, 'shrinkageLogs', logId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createCounterfeitBill(params: {
  uid: string;
  denomination: CounterfeitBillDenomination;
  serial: string;
  notes?: string;
  reportedBy: string;
}): Promise<void> {
  const { uid, denomination, serial, notes, reportedBy } = params;
  const id = makeDocId('cb');
  const path = `businesses/${uid}/counterfeitBills/${id}`;
  const ns = nowStr();
  try {
    await setDoc(doc(db, 'businesses', uid, 'counterfeitBills', id), {
      ownerId: uid,
      denomination,
      serial: truncate(serial.trim().toUpperCase(), 40),
      ...(notes?.trim() ? { notes: truncate(notes.trim(), 240) } : {}),
      reportedBy: truncate(reportedBy.trim() || 'Cajero', 60),
      ts: Date.now(),
      dateStr: truncate(ns.dt, 24),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteCounterfeitBill(uid: string, billId: string): Promise<void> {
  const path = `businesses/${uid}/counterfeitBills/${billId}`;
  try {
    await deleteDoc(doc(db, 'businesses', uid, 'counterfeitBills', billId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function recordSecurityPanicAudit(params: {
  uid: string;
  staffName: string;
  note?: string;
}): Promise<void> {
  const { uid, staffName, note } = params;
  const id = makeDocId('au');
  const path = `businesses/${uid}/audits/${id}`;
  const ns = nowStr();
  const detail = note?.trim() ? ` — Detalle: ${note.trim()}` : '';
  try {
    await setDoc(doc(db, 'businesses', uid, 'audits', id), {
      ownerId: uid,
      dateTimeStr: truncate(`${ns.dt} ${ns.tm}`, 40),
      message: truncate(
        `[ALERTA SILENCIOSA DE MOSTRADOR] Activada por ${staffName}${detail}. Verificar caja y cámaras.`,
        500
      ),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function createReturnableLoan(params: {
  uid: string;
  partyType: ReturnablePartyType;
  partyName: string;
  phone?: string;
  itemType: string;
  qtyLoaned: number;
  depositUsd?: number;
  notes?: string;
}): Promise<void> {
  const { uid, partyType, partyName, phone, itemType, qtyLoaned, depositUsd, notes } = params;
  const id = makeDocId('ret');
  const path = `businesses/${uid}/returnables/${id}`;
  const ns = nowStr();
  const cleanQty = Math.max(1, Math.round(qtyLoaned));
  try {
    await setDoc(doc(db, 'businesses', uid, 'returnables', id), {
      ownerId: uid,
      partyType,
      partyName: truncate(partyName.trim() || 'Cliente', 80),
      ...(phone?.trim() ? { phone: truncate(phone.trim(), 32) } : {}),
      itemType: truncate(itemType.trim() || 'Envase / Cesta', 80),
      qtyLoaned: cleanQty,
      qtyReturned: 0,
      ...(depositUsd && depositUsd > 0 ? { depositUsd: +depositUsd.toFixed(2) } : {}),
      dateStr: truncate(ns.dt, 24),
      ...(notes?.trim() ? { notes: truncate(notes.trim(), 240) } : {}),
      status: 'pending',
      ts: Date.now(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function recordReturnableReturn(
  uid: string,
  loan: ReturnableLoan,
  returnQty: number
): Promise<void> {
  const path = `businesses/${uid}/returnables/${loan.id}`;
  const nextReturned = Math.min(loan.qtyLoaned, Math.max(0, loan.qtyReturned + Math.max(1, Math.round(returnQty))));
  const status = nextReturned >= loan.qtyLoaned ? 'returned' : 'pending';
  try {
    await updateDoc(doc(db, 'businesses', uid, 'returnables', loan.id), {
      qtyReturned: nextReturned,
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteReturnableLoan(uid: string, loanId: string): Promise<void> {
  const path = `businesses/${uid}/returnables/${loanId}`;
  try {
    await deleteDoc(doc(db, 'businesses', uid, 'returnables', loanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export interface PublicStorefrontSnapshot {
  businessId: string;
  businessName: string;
  logoData?: string;
  mascotName?: string;
  mascotData?: string;
  rate: number;
  settings: StorefrontSettings;
  inventory: InventoryItem[];
}

export async function syncPublicStorefrontCatalog(params: {
  uid: string;
  businessName: string;
  rate: number;
  logoData?: string;
  mascotName?: string;
  mascotData?: string;
  storefrontSettings: StorefrontSettings;
  inventory: InventoryItem[];
}): Promise<void> {
  const {
    uid,
    businessName,
    rate,
    logoData,
    mascotName,
    mascotData,
    storefrontSettings,
    inventory,
  } = params;
  const path = `publicStorefronts/${uid}`;

  const inStock = inventory.filter((x) => x.quantity > 0 && x.salePrice > 0);
  const compactItems = inStock.map((x) => ({
    id: x.id,
    name: x.name,
    category: x.category,
    unit: x.unit,
    salePrice: x.salePrice,
    quantity: x.quantity,
    ...(x.qualityTier ? { qualityTier: x.qualityTier } : {}),
    ...(x.imageUrl ? { imageUrl: x.imageUrl } : {}),
  }));

  let catalogData = JSON.stringify(compactItems);
  if (catalogData.length > 680000) {
    catalogData = truncate(catalogData, 680000);
  }

  try {
    await setDoc(doc(db, 'publicStorefronts', uid), {
      ownerId: uid,
      businessName: truncate(businessName.trim() || 'Mi Negocio', 80),
      rate: +Math.max(0.01, rate).toFixed(2),
      active: Boolean(storefrontSettings.active),
      deliveryEnabled: Boolean(storefrontSettings.deliveryEnabled),
      ...(logoData ? { logoData: logoData.slice(0, 139500) } : {}),
      ...(mascotName ? { mascotName: truncate(mascotName, 40) } : {}),
      ...(mascotData ? { mascotData: mascotData.slice(0, 139500) } : {}),
      storefrontData: truncate(encodeStorefrontSettings(storefrontSettings), 16000),
      catalogData,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadPublicStorefront(
  businessId: string
): Promise<PublicStorefrontSnapshot | null> {
  const cleanId = businessId.trim();
  if (!cleanId) return null;
  const snap = await getDoc(doc(db, 'publicStorefronts', cleanId));
  if (!snap.exists()) return null;
  const d = snap.data();
  const settings = parseStorefrontSettings(
    typeof d.storefrontData === 'string' ? d.storefrontData : undefined
  );
  if (d.active !== undefined) settings.active = Boolean(d.active);
  if (d.deliveryEnabled !== undefined) settings.deliveryEnabled = Boolean(d.deliveryEnabled);

  let parsedCatalog: InventoryItem[] = [];
  if (typeof d.catalogData === 'string' && d.catalogData.trim()) {
    try {
      const rawArr = JSON.parse(d.catalogData);
      if (Array.isArray(rawArr)) {
        parsedCatalog = rawArr.map((x: Record<string, unknown>) => ({
          id: String(x.id || ''),
          ownerId: cleanId,
          name: String(x.name || 'Producto'),
          category: String(x.category || 'Víveres'),
          unit: normalizeUnitType(typeof x.unit === 'string' ? x.unit : 'Unid.'),
          salePrice: Number(x.salePrice) || 0,
          costPrice: 0,
          quantity: Number(x.quantity) || 0,
          ...(typeof x.qualityTier === 'string' && normalizeQualityTier(x.qualityTier)
            ? { qualityTier: normalizeQualityTier(x.qualityTier) }
            : {}),
          ...(typeof x.imageUrl === 'string' && x.imageUrl ? { imageUrl: x.imageUrl } : {}),
        }));
      }
    } catch {
      parsedCatalog = [];
    }
  }

  return {
    businessId: cleanId,
    businessName: String(d.businessName || 'Mi Negocio'),
    ...(typeof d.logoData === 'string' && d.logoData ? { logoData: d.logoData } : {}),
    ...(typeof d.mascotName === 'string' && d.mascotName ? { mascotName: d.mascotName } : {}),
    ...(typeof d.mascotData === 'string' && d.mascotData ? { mascotData: d.mascotData } : {}),
    rate: Number(d.rate) || 1,
    settings,
    inventory: parsedCatalog,
  };
}

export async function submitPublicStorefrontOrder(params: {
  businessId: string;
  fulfillmentType: 'pickup' | 'delivery';
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string;
  deliveryZoneId?: string;
  items: StorefrontOrderItem[];
  notes?: string;
  rate: number;
  settings: StorefrontSettings;
}): Promise<StorefrontOrder> {
  const {
    businessId,
    fulfillmentType,
    customerName,
    customerPhone,
    deliveryAddress,
    deliveryZoneId,
    items,
    notes,
    rate,
    settings,
  } = params;
  const orderId = makeDocId('ped');
  const ns = nowStr();
  const createdAtTs = Date.now();
  const seq = 100 + (createdAtTs % 8900);
  const orderCode = buildOrderCode(seq);
  const qrToken = buildOrderQrToken(orderCode, orderId);

  const subtotalUsd = +items.reduce((s, it) => s + it.subtotal, 0).toFixed(2);
  const zone =
    fulfillmentType === 'delivery' && deliveryZoneId
      ? settings.deliveryZones.find((z) => z.id === deliveryZoneId)
      : undefined;
  const deliveryFeeUsd = fulfillmentType === 'delivery' ? +(zone?.feeUsd || 0).toFixed(2) : 0;
  const totalUsd = +(subtotalUsd + deliveryFeeUsd).toFixed(2);
  const itemsData = truncate(JSON.stringify(items), 24000);

  const order: StorefrontOrder = {
    id: orderId,
    ownerId: businessId,
    orderCode,
    qrToken,
    qrLocked: false,
    status: 'recibido',
    paymentStatus: 'pago_al_retirar',
    fulfillmentType,
    customerName: truncate(customerName.trim(), 80),
    customerPhone: truncate(customerPhone.trim(), 32),
    ...(fulfillmentType === 'delivery' && deliveryAddress?.trim()
      ? { deliveryAddress: truncate(deliveryAddress.trim(), 240) }
      : {}),
    ...(zone ? { deliveryZoneName: truncate(zone.name, 60) } : {}),
    deliveryFeeUsd,
    items,
    subtotalUsd,
    totalUsd,
    rateSnapshot: +rate.toFixed(2),
    createdAtTs,
    dateStr: truncate(ns.dt, 24),
    timeStr: truncate(ns.tm, 16),
    ...(notes?.trim() ? { notes: truncate(notes.trim(), 300) } : {}),
  };

  await setDoc(doc(db, 'publicStorefronts', businessId, 'orders', orderId), {
    ownerId: businessId,
    orderCode: order.orderCode,
    qrToken: order.qrToken,
    qrLocked: false,
    status: 'recibido',
    paymentStatus: 'pago_al_retirar',
    fulfillmentType,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    ...(order.deliveryAddress ? { deliveryAddress: order.deliveryAddress } : {}),
    ...(order.deliveryZoneName ? { deliveryZoneName: order.deliveryZoneName } : {}),
    deliveryFeeUsd,
    itemsData: itemsData.length >= 2 ? itemsData : '[]',
    subtotalUsd,
    totalUsd,
    rateSnapshot: order.rateSnapshot,
    createdAtTs,
    dateStr: order.dateStr,
    timeStr: order.timeStr,
    ...(order.notes ? { notes: order.notes } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return order;
}

export async function updateStorefrontOrder(
  uid: string,
  orderId: string,
  patch: {
    status?: StorefrontOrderStatus;
    paymentStatus?: 'pago_al_retirar' | 'pagado';
    qrLocked?: boolean;
    courierId?: string;
    courierName?: string;
    courierPhone?: string;
    courierReconciled?: boolean;
    deliveredAtTs?: number;
    deliveredBy?: string;
    satisfactionRating?: number;
  }
): Promise<void> {
  const path = `publicStorefronts/${uid}/orders/${orderId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.paymentStatus !== undefined) payload.paymentStatus = patch.paymentStatus;
  if (patch.qrLocked !== undefined) payload.qrLocked = patch.qrLocked;
  if (patch.courierId !== undefined) payload.courierId = truncate(patch.courierId, 64);
  if (patch.courierName !== undefined) payload.courierName = truncate(patch.courierName, 60);
  if (patch.courierPhone !== undefined) payload.courierPhone = truncate(patch.courierPhone, 32);
  if (patch.courierReconciled !== undefined) payload.courierReconciled = patch.courierReconciled;
  if (patch.deliveredAtTs !== undefined) payload.deliveredAtTs = patch.deliveredAtTs;
  if (patch.deliveredBy !== undefined) payload.deliveredBy = truncate(patch.deliveredBy, 60);
  if (patch.satisfactionRating !== undefined) {
    payload.satisfactionRating = Math.min(5, Math.max(1, Math.round(patch.satisfactionRating)));
  }

  try {
    await updateDoc(doc(db, 'publicStorefronts', uid, 'orders', orderId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteStorefrontOrder(uid: string, orderId: string): Promise<void> {
  const path = `publicStorefronts/${uid}/orders/${orderId}`;
  try {
    await deleteDoc(doc(db, 'publicStorefronts', uid, 'orders', orderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function buildLegacyBackupPayload(params: {
  transactions: Transaction[];
  tasks: RestockTask[];
  inventory: InventoryItem[];
  audits: InventoryAudit[];
  fiados: FiadoAccount[];
  rateLogs: RateLog[];
  drawerSessions?: DrawerSession[];
  routeLoadouts?: RouteLoadout[];
  customers?: CustomerRecord[];
  payables?: SupplierPayable[];
  shrinkageLogs?: ShrinkageLog[];
  counterfeitBills?: CounterfeitBillRecord[];
  rate: number;
  masterPin: string;
  staff: StaffMember[];
  customCategoriesData?: string;
  fiscalData?: string;
}): string {
  const payload = {
    tx: params.transactions.map((x) => ({
      id: x.ts,
      ts: x.ts,
      dt: x.dateStr,
      tm: x.timeStr,
      d: x.description,
      a: x.amountUsd,
      bs: x.amountBs,
      pf: x.profitUsd,
      rt: x.rate,
      t: x.type,
      u: x.staffName,
      ...(x.staffShift ? { sh: x.staffShift } : {}),
      cli: x.clientName,
      ...(x.invoiceNo ? { inv: x.invoiceNo } : {}),
      ...(x.paymentSummary ? { pay: x.paymentSummary } : {}),
      ...(x.invoiceData ? { idata: x.invoiceData } : {}),
      ...(x.receiptPhotoData ? { rph: x.receiptPhotoData } : {}),
    })),
    tk: params.tasks.map((x, idx) => ({
      id: idx + 1,
      v: x.text,
      c: x.done ? 1 : 0,
    })),
    iv: params.inventory.map((x, idx) => ({
      id: idx + 1,
      c: x.category,
      n: x.name,
      ...(x.barcode ? { bc: x.barcode } : {}),
      q: x.quantity,
      u: x.unit,
      pr: x.salePrice,
      cs: x.costPrice,
      ...(x.wholesalePrice && x.wholesalePrice > 0 ? { wp: x.wholesalePrice } : {}),
      ...(x.packName ? { pk: x.packName } : {}),
      ...(x.unitsPerPack && x.unitsPerPack > 1 ? { upp: x.unitsPerPack } : {}),
      ...(x.packPrice && x.packPrice > 0 ? { pkp: x.packPrice } : {}),
      ...(x.imageData ? { img: x.imageData } : {}),
      ...(x.imageUrl ? { imgu: x.imageUrl } : {}),
      ...(x.expirationDate ? { exp: x.expirationDate } : {}),
      ...(x.pinnedBestSeller ? { pin: 1 } : {}),
    })),
    au: params.audits.map((x, idx) => ({
      id: idx + 1,
      dt: x.dateTimeStr,
      msg: x.message,
    })),
    fi: params.fiados.map((x, idx) => ({
      id: idx + 1,
      dt: x.dateStr,
      c: x.clientName,
      ...(x.customerPhone ? { ph: x.customerPhone } : {}),
      d: x.description,
      a: x.amountUsd,
      pf: x.profitUsd,
    })),
    rl: params.rateLogs.map((x, idx) => ({
      id: idx + 1,
      dt: x.dateStr,
      tm: x.timeStr,
      u: x.staffName,
      r: x.staffRole,
      ...(x.staffShift ? { sh: x.staffShift } : {}),
      rt: x.rate,
      m: x.reason,
    })),
    ...(params.drawerSessions && params.drawerSessions.length > 0
      ? {
          drw: params.drawerSessions.map((d) => ({
            st: d.status,
            sid: d.staffId,
            sn: d.staffName,
            ...(d.staffShift ? { sh: d.staffShift } : {}),
            ots: d.openedAtTs,
            odt: d.openedDateStr,
            otm: d.openedTimeStr,
            ousd: d.openingCashUsd,
            obs: d.openingCashBs,
            ...(d.handoffFrom ? { hf: d.handoffFrom } : {}),
            ...(d.blindCount ? { bc: 1 } : {}),
            ...(d.status === 'closed'
              ? {
                  cts: d.closedAtTs,
                  cdt: d.closedDateStr,
                  ctm: d.closedTimeStr,
                  dusd: d.declaredCashUsd,
                  dbs: d.declaredCashBs,
                  pobs: d.declaredPosBs,
                  poc: d.declaredPosCount,
                  eusd: d.expectedCashUsd,
                  ebs: d.expectedCashBs,
                  epobs: d.expectedPosBs,
                  dfusd: d.diffUsd,
                  dfbs: d.diffBs,
                  ...(d.closingNotes ? { cn: d.closingNotes } : {}),
                }
              : {}),
          })),
        }
      : {}),
    ...(params.customers && params.customers.length > 0
      ? {
          cust: params.customers.map((c) => ({
            n: c.name,
            ...(c.rif ? { r: c.rif } : {}),
            ...(c.phone ? { ph: c.phone } : {}),
            ...(c.address ? { ad: c.address } : {}),
            ...(c.notes ? { nt: c.notes } : {}),
            uts: c.updatedAtTs,
          })),
        }
      : {}),
    ...(params.payables && params.payables.length > 0
      ? {
          pay: params.payables.map((p) => ({
            sp: p.supplierName,
            ...(p.invoiceNo ? { inv: p.invoiceNo } : {}),
            d: p.description,
            a: p.amountUsd,
            pd: p.paidUsd,
            ...(p.dueDate ? { due: p.dueDate } : {}),
            st: p.status,
            ...(p.notes ? { nt: p.notes } : {}),
            dt: p.createdDateStr,
          })),
        }
      : {}),
    ...(params.shrinkageLogs && params.shrinkageLogs.length > 0
      ? {
          shk: params.shrinkageLogs.map((s) => ({
            ts: s.ts,
            dt: s.dateStr,
            tm: s.timeStr,
            pn: s.productName,
            q: s.quantity,
            u: s.unit,
            cs: s.costUsd,
            rs: s.reason,
            ...(s.notes ? { nt: s.notes } : {}),
            sn: s.staffName,
            ...(s.staffShift ? { sh: s.staffShift } : {}),
          })),
        }
      : {}),
    ...(params.routeLoadouts && params.routeLoadouts.length > 0
      ? {
          rlLoadouts: params.routeLoadouts.map((r) => ({
            st: r.status,
            sid: r.staffId,
            sn: r.staffName,
            ...(r.staffShift ? { sh: r.staffShift } : {}),
            rl: r.routeLabel,
            ots: r.openedAtTs,
            odt: r.openedDateStr,
            otm: r.openedTimeStr,
            it: r.items,
            tlu: r.totalLoadedUsd,
            ...(r.status === 'closed'
              ? {
                  cts: r.closedAtTs,
                  cdt: r.closedDateStr,
                  ctm: r.closedTimeStr,
                  tsu: r.totalSoldUsd,
                  tru: r.totalReturnedUsd,
                  ccu: r.cashCollectedUsd,
                }
              : {}),
            ...(r.notes ? { nt: r.notes } : {}),
          })),
        }
      : {}),
    ...(params.counterfeitBills && params.counterfeitBills.length > 0
      ? {
          cbills: params.counterfeitBills.map((b) => ({
            dn: b.denomination,
            sr: b.serial,
            ...(b.notes ? { nt: b.notes } : {}),
            rb: b.reportedBy,
            ts: b.ts,
            dt: b.dateStr,
          })),
        }
      : {}),
    rt: params.rate,
    mp: params.masterPin,
    ...(params.customCategoriesData ? { cats: params.customCategoriesData } : {}),
    ...(params.fiscalData ? { fisc: params.fiscalData } : {}),
    us: params.staff.map((x, idx) => ({
      id: x.isOwner ? 1 : idx + 2,
      n: x.name,
      p: x.pin,
      r: x.role,
      ...(x.shift ? { sh: x.shift } : {}),
    })),
  };
  return JSON.stringify(payload);
}

export async function importBackupJson(uid: string, rawJson: string): Promise<number> {
  const parsed = JSON.parse(rawJson);
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (!Array.isArray(parsed.iv) &&
      !Array.isArray(parsed.tx) &&
      !Array.isArray(parsed.fi) &&
      !Array.isArray(parsed.cust) &&
      !Array.isArray(parsed.pay) &&
      !Array.isArray(parsed.shk) &&
      !Array.isArray(parsed.rlLoadouts))
  ) {
    throw new Error('El código de respaldo no tiene el formato válido.');
  }

  // Load existing collections to deduplicate and keep import idempotent
  const [
    bizSnap,
    invSnap,
    txSnap,
    fiSnap,
    tkSnap,
    auSnap,
    rlSnap,
    stSnap,
    drwSnap,
    custSnap,
    paySnap,
    shkSnap,
    loadoutSnap,
    cbillSnap,
  ] = await Promise.all([
    getDoc(doc(db, 'businesses', uid)),
    getDocs(collection(db, 'businesses', uid, 'inventory')),
    getDocs(collection(db, 'businesses', uid, 'transactions')),
    getDocs(collection(db, 'businesses', uid, 'fiados')),
    getDocs(collection(db, 'businesses', uid, 'tasks')),
    getDocs(collection(db, 'businesses', uid, 'audits')),
    getDocs(collection(db, 'businesses', uid, 'rateLogs')),
    getDocs(collection(db, 'businesses', uid, 'staff')),
    getDocs(collection(db, 'businesses', uid, 'drawerSessions')),
    getDocs(collection(db, 'businesses', uid, 'customers')),
    getDocs(collection(db, 'businesses', uid, 'payables')),
    getDocs(collection(db, 'businesses', uid, 'shrinkageLogs')),
    getDocs(collection(db, 'businesses', uid, 'routeLoadouts')),
    getDocs(collection(db, 'businesses', uid, 'counterfeitBills')),
  ]);

  const invKeys = new Set(
    invSnap.docs.map((d) => `${String(d.data().name || '').trim().toLowerCase()}||${String(d.data().category || '').trim().toLowerCase()}`)
  );
  const txKeys = new Set(
    txSnap.docs.map((d) => `${Number(d.data().ts) || 0}||${(Number(d.data().amountUsd) || 0).toFixed(2)}||${String(d.data().description || '').trim().toLowerCase()}`)
  );
  const fiKeys = new Set(
    fiSnap.docs.map((d) => `${String(d.data().clientName || '').trim().toLowerCase()}||${(Number(d.data().amountUsd) || 0).toFixed(2)}||${String(d.data().description || '').trim().toLowerCase()}`)
  );
  const tkKeys = new Set(
    tkSnap.docs.map((d) => String(d.data().text || '').trim().toLowerCase())
  );
  const auKeys = new Set(
    auSnap.docs.map((d) => `${String(d.data().dateTimeStr || '').trim()}||${String(d.data().message || '').trim().toLowerCase()}`)
  );
  const rlKeys = new Set(
    rlSnap.docs.map((d) => `${String(d.data().dateStr || '')}||${String(d.data().timeStr || '')}||${(Number(d.data().rate) || 0).toFixed(2)}||${String(d.data().staffName || '').trim().toLowerCase()}`)
  );
  const stKeys = new Set(
    stSnap.docs.map((d) => String(d.data().name || '').trim().toLowerCase())
  );
  const drwKeys = new Set(
    drwSnap.docs.map((d) => `${Number(d.data().openedAtTs) || 0}||${String(d.data().staffName || '').trim().toLowerCase()}||${(Number(d.data().openingCashUsd) || 0).toFixed(2)}`)
  );
  const custKeys = new Set(
    custSnap.docs.map((d) => `${String(d.data().name || '').trim().toLowerCase()}||${String(d.data().rif || '').trim().toLowerCase()}`)
  );
  const payKeys = new Set(
    paySnap.docs.map((d) => `${String(d.data().supplierName || '').trim().toLowerCase()}||${(Number(d.data().amountUsd) || 0).toFixed(2)}||${String(d.data().description || '').trim().toLowerCase()}`)
  );
  const shkKeys = new Set(
    shkSnap.docs.map((d) => `${Number(d.data().ts) || 0}||${String(d.data().productName || '').trim().toLowerCase()}||${(Number(d.data().quantity) || 0).toFixed(3)}`)
  );
  const loadoutKeys = new Set(
    loadoutSnap.docs.map((d) => `${Number(d.data().openedAtTs) || 0}||${String(d.data().routeLabel || '').trim().toLowerCase()}||${(Number(d.data().totalLoadedUsd) || 0).toFixed(2)}`)
  );
  const cbillKeys = new Set(
    cbillSnap.docs.map((d) => `${Number(d.data().denomination) || 20}||${String(d.data().serial || '').trim().toUpperCase()}`)
  );

  let batch = writeBatch(db);
  let count = 0;
  let totalImported = 0;

  const commitIfFull = async () => {
    if (count >= 380) {
      await batch.commit();
      batch = writeBatch(db);
      count = 0;
    }
  };

  const newRate = parseNum(parsed.rt);
  const newMasterPin = typeof parsed.mp === 'string' && parsed.mp.trim() ? truncate(parsed.mp.trim(), 32) : '1234';
  if (newRate > 0 || newMasterPin) {
    batch.update(doc(db, 'businesses', uid), {
      ...(newRate > 0 ? { rate: +newRate.toFixed(2) } : {}),
      masterPin: newMasterPin,
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  if (typeof parsed.cats === 'string' && parsed.cats.trim() && bizSnap.exists()) {
    const existingCats = parseCustomCategories(String(bizSnap.data().customCategoriesData || ''));
    const importedCats = parseCustomCategories(parsed.cats);
    const mergedCats = encodeCustomCategories([...existingCats, ...importedCats]);
    await updateBusinessCustomCategories(uid, mergedCats);
  }
  if (typeof parsed.fisc === 'string' && parsed.fisc.trim() && bizSnap.exists() && !bizSnap.data().fiscalData) {
    await updateBusinessFiscalData(uid, parsed.fisc);
  }

  const invArr = Array.isArray(parsed.iv) ? parsed.iv : [];
  for (let i = 0; i < invArr.length; i++) {
    const raw = invArr[i];
    const cat: CategoryType = truncate(String(raw.c || 'Víveres').trim() || 'Víveres', 40);
    const name = truncate(String(raw.n || 'Producto').trim() || 'Producto', 100);
    const key = `${name.trim().toLowerCase()}||${cat.trim().toLowerCase()}`;
    if (invKeys.has(key)) continue;
    invKeys.add(key);

    const unit: UnitType = normalizeUnitType(typeof raw.u === 'string' ? raw.u : 'Unid.');
    const barcode = typeof raw.bc === 'string' && raw.bc.trim() ? truncate(raw.bc.trim(), 64) : '';
    const wholesalePrice = Math.max(0, +parseNum(raw.wp).toFixed(4));
    const packName = typeof raw.pk === 'string' && raw.pk.trim() ? truncate(raw.pk.trim(), 24) : '';
    const unitsPerPack = Math.max(0, +parseNum(raw.upp).toFixed(2));
    const packPrice = Math.max(0, +parseNum(raw.pkp).toFixed(4));
    const imageData = typeof raw.img === 'string' && raw.img.trim() ? truncate(raw.img.trim(), 140000) : '';
    const imageUrl = typeof raw.imgu === 'string' && raw.imgu.trim() ? truncate(raw.imgu.trim(), 500) : '';
    const expirationDate = typeof raw.exp === 'string' && raw.exp.trim() ? truncate(raw.exp.trim(), 16) : '';
    const pinnedBestSeller = Boolean(raw.pin);
    const id = makeDocId(`imp_inv_${i}`);
    batch.set(doc(db, 'businesses', uid, 'inventory', id), {
      ownerId: uid,
      category: cat,
      name,
      ...(barcode ? { barcode } : {}),
      quantity: +parseNum(raw.q).toFixed(3),
      unit,
      salePrice: Math.max(0, +parseNum(raw.pr).toFixed(4)),
      costPrice: Math.max(0, +parseNum(raw.cs).toFixed(4)),
      ...(wholesalePrice > 0 ? { wholesalePrice } : {}),
      ...(packName ? { packName } : {}),
      ...(unitsPerPack > 1 ? { unitsPerPack } : {}),
      ...(packPrice > 0 ? { packPrice } : {}),
      ...(imageData ? { imageData } : {}),
      ...(imageUrl ? { imageUrl } : {}),
      ...(expirationDate ? { expirationDate } : {}),
      ...(pinnedBestSeller ? { pinnedBestSeller: true } : {}),
      updatedAt: serverTimestamp(),
    });
    count++;
    totalImported++;
    await commitIfFull();
  }

  const txArr = Array.isArray(parsed.tx) ? parsed.tx : [];
  for (let i = 0; i < txArr.length; i++) {
    const raw = txArr[i];
    const ts = Number(raw.ts || raw.id) || Date.now() - i * 1000;
    const ns = nowStr();
    const desc = truncate(String(raw.d || 'Movimiento'), 1000);
    const amt = Math.max(0, +parseNum(raw.a).toFixed(2));
    const key = `${ts}||${amt.toFixed(2)}||${desc.trim().toLowerCase()}`;
    if (txKeys.has(key)) continue;
    txKeys.add(key);

    const id = makeDocId(`imp_tx_${i}`);
    batch.set(doc(db, 'businesses', uid, 'transactions', id), {
      ownerId: uid,
      ts,
      dateStr: truncate(String(raw.dt || ns.dt), 24),
      timeStr: truncate(String(raw.tm || ns.tm), 16),
      description: desc,
      amountUsd: amt,
      amountBs: Math.max(0, +parseNum(raw.bs).toFixed(2)),
      profitUsd: +parseNum(raw.pf).toFixed(2),
      rate: Math.max(0, +parseNum(raw.rt || newRate).toFixed(2)),
      type: raw.t === 'expense' ? 'expense' : 'income',
      staffName: truncate(String(raw.u || 'Admin'), 60),
      ...(typeof raw.sh === 'string' && raw.sh ? { staffShift: normalizeStaffShift(raw.sh) } : {}),
      clientName: truncate(String(raw.cli || ''), 80),
      ...(typeof raw.inv === 'string' && raw.inv ? { invoiceNo: truncate(raw.inv, 32) } : {}),
      ...(typeof raw.pay === 'string' && raw.pay ? { paymentSummary: truncate(raw.pay, 300) } : {}),
      ...(typeof raw.idata === 'string' && raw.idata ? { invoiceData: truncate(raw.idata, 8000) } : {}),
      ...(typeof raw.rph === 'string' && raw.rph ? { receiptPhotoData: raw.rph.slice(0, 139500) } : {}),
      createdAt: serverTimestamp(),
    });
    count++;
    totalImported++;
    await commitIfFull();
  }

  const fiArr = Array.isArray(parsed.fi) ? parsed.fi : [];
  for (let i = 0; i < fiArr.length; i++) {
    const raw = fiArr[i];
    const amt = Math.max(0, +parseNum(raw.a).toFixed(2));
    if (amt <= 0) continue;
    const ns = nowStr();
    const clientName = truncate(String(raw.c || 'Cliente'), 80);
    const customerPhone = typeof raw.ph === 'string' && raw.ph.trim() ? truncate(raw.ph.trim(), 32) : '';
    const desc = truncate(String(raw.d || 'Fiado'), 1000);
    const key = `${clientName.trim().toLowerCase()}||${amt.toFixed(2)}||${desc.trim().toLowerCase()}`;
    if (fiKeys.has(key)) continue;
    fiKeys.add(key);

    const id = makeDocId(`imp_fi_${i}`);
    batch.set(doc(db, 'businesses', uid, 'fiados', id), {
      ownerId: uid,
      dateStr: truncate(String(raw.dt || ns.dt), 24),
      clientName,
      ...(customerPhone ? { customerPhone } : {}),
      description: desc,
      amountUsd: amt,
      profitUsd: +parseNum(raw.pf).toFixed(2),
      updatedAt: serverTimestamp(),
    });
    count++;
    totalImported++;
    await commitIfFull();
  }

  const tkArr = Array.isArray(parsed.tk) ? parsed.tk : [];
  for (let i = 0; i < tkArr.length; i++) {
    const raw = tkArr[i];
    const text = truncate(String(raw.v || 'Tarea'), 300);
    const key = text.trim().toLowerCase();
    if (tkKeys.has(key)) continue;
    tkKeys.add(key);

    const id = makeDocId(`imp_tk_${i}`);
    batch.set(doc(db, 'businesses', uid, 'tasks', id), {
      ownerId: uid,
      text,
      done: Boolean(raw.c),
      createdAt: serverTimestamp(),
    });
    count++;
    totalImported++;
    await commitIfFull();
  }

  const auArr = Array.isArray(parsed.au) ? parsed.au : [];
  for (let i = 0; i < auArr.length; i++) {
    const raw = auArr[i];
    const ns = nowStr();
    const dateTimeStr = truncate(String(raw.dt || `${ns.dt} ${ns.tm}`), 40);
    const message = truncate(String(raw.msg || 'Auditoría'), 500);
    const key = `${dateTimeStr.trim()}||${message.trim().toLowerCase()}`;
    if (auKeys.has(key)) continue;
    auKeys.add(key);

    const id = makeDocId(`imp_au_${i}`);
    batch.set(doc(db, 'businesses', uid, 'audits', id), {
      ownerId: uid,
      dateTimeStr,
      message,
      createdAt: serverTimestamp(),
    });
    count++;
    totalImported++;
    await commitIfFull();
  }

  const rlArr = Array.isArray(parsed.rl) ? parsed.rl : [];
  for (let i = 0; i < rlArr.length; i++) {
    const raw = rlArr[i];
    const rVal = parseNum(raw.rt);
    if (rVal <= 0) continue;
    const ns = nowStr();
    const dateStr = truncate(String(raw.dt || ns.dt), 24);
    const timeStr = truncate(String(raw.tm || ns.tm), 16);
    const staffName = truncate(String(raw.u || 'Admin'), 60);
    const rate = +rVal.toFixed(2);
    const key = `${dateStr}||${timeStr}||${rate.toFixed(2)}||${staffName.trim().toLowerCase()}`;
    if (rlKeys.has(key)) continue;
    rlKeys.add(key);

    const id = makeDocId(`imp_rl_${i}`);
    batch.set(doc(db, 'businesses', uid, 'rateLogs', id), {
      ownerId: uid,
      dateStr,
      timeStr,
      staffName,
      staffRole: raw.r === 'Cajero' ? 'Cajero' : 'Admin',
      ...(typeof raw.sh === 'string' && raw.sh ? { staffShift: normalizeStaffShift(raw.sh) } : {}),
      rate,
      reason: truncate(String(raw.m || 'Respaldo importado'), 100),
      createdAt: serverTimestamp(),
    });
    count++;
    totalImported++;
    await commitIfFull();
  }

  const usArr = Array.isArray(parsed.us) ? parsed.us : [];
  for (let i = 0; i < usArr.length; i++) {
    const raw = usArr[i];
    if (raw.id === 1) continue; // owner doc already exists
    const name = truncate(String(raw.n || 'Cajero'), 60);
    const key = name.trim().toLowerCase();
    if (stKeys.has(key)) continue;
    stKeys.add(key);

    const id = makeDocId(`imp_st_${i}`);
    batch.set(doc(db, 'businesses', uid, 'staff', id), {
      ownerId: uid,
      name,
      pin: truncate(String(raw.p || '1234'), 32),
      role: raw.r === 'admin' ? 'admin' : 'cajero',
      ...(typeof raw.sh === 'string' && raw.sh ? { shift: normalizeStaffShift(raw.sh) } : {}),
      isOwner: false,
      createdAt: serverTimestamp(),
    });
    count++;
    totalImported++;
    await commitIfFull();
  }

  const drwArr = Array.isArray(parsed.drw) ? parsed.drw : [];
  for (let i = 0; i < drwArr.length; i++) {
    const raw = drwArr[i];
    const openedAtTs = Number(raw.ots) || Date.now() - i * 1000;
    const staffName = truncate(String(raw.sn || 'Usuario'), 60);
    const openingCashUsd = Math.max(0, +parseNum(raw.ousd).toFixed(2));
    const key = `${openedAtTs}||${staffName.trim().toLowerCase()}||${openingCashUsd.toFixed(2)}`;
    if (drwKeys.has(key)) continue;
    drwKeys.add(key);

    const ns = nowStr();
    const isClosed = raw.st === 'closed';
    const id = makeDocId(`imp_drw_${i}`);
    batch.set(doc(db, 'businesses', uid, 'drawerSessions', id), {
      ownerId: uid,
      status: isClosed ? 'closed' : 'open',
      staffId: truncate(String(raw.sid || 'owner'), 128),
      staffName,
      ...(typeof raw.sh === 'string' && raw.sh ? { staffShift: normalizeStaffShift(raw.sh) } : {}),
      openedAtTs,
      openedDateStr: truncate(String(raw.odt || ns.dt), 24),
      openedTimeStr: truncate(String(raw.otm || ns.tm), 16),
      openingCashUsd,
      openingCashBs: Math.max(0, +parseNum(raw.obs).toFixed(2)),
      ...(typeof raw.hf === 'string' && raw.hf ? { handoffFrom: truncate(raw.hf, 80) } : {}),
      ...(raw.bc ? { blindCount: true } : {}),
      ...(isClosed
        ? {
            closedAtTs: Number(raw.cts) || openedAtTs,
            closedDateStr: truncate(String(raw.cdt || ns.dt), 24),
            closedTimeStr: truncate(String(raw.ctm || ns.tm), 16),
            declaredCashUsd: Math.max(0, +parseNum(raw.dusd).toFixed(2)),
            declaredCashBs: Math.max(0, +parseNum(raw.dbs).toFixed(2)),
            declaredPosBs: Math.max(0, +parseNum(raw.pobs).toFixed(2)),
            declaredPosCount: Math.max(0, Math.round(Number(raw.poc) || 0)),
            expectedCashUsd: +parseNum(raw.eusd).toFixed(2),
            expectedCashBs: +parseNum(raw.ebs).toFixed(2),
            expectedPosBs: +parseNum(raw.epobs).toFixed(2),
            diffUsd: +parseNum(raw.dfusd).toFixed(2),
            diffBs: +parseNum(raw.dfbs).toFixed(2),
            closingNotes: truncate(String(raw.cn || ''), 300),
          }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
    totalImported++;
    await commitIfFull();
  }

  const custArr = Array.isArray(parsed.cust) ? parsed.cust : [];
  for (let i = 0; i < custArr.length; i++) {
    const raw = custArr[i];
    const name = truncate(String(raw.n || '').trim(), 80);
    if (!name) continue;
    const rawRif = typeof raw.r === 'string' ? raw.r : typeof raw.rif === 'string' ? raw.rif : '';
    const rif = truncate(rawRif.trim(), 32);
    const key = `${name.toLowerCase()}||${rif.toLowerCase()}`;
    if (custKeys.has(key)) continue;
    custKeys.add(key);

    const id = makeDocId(`imp_cu_${i}`);
    batch.set(doc(db, 'businesses', uid, 'customers', id), {
      ownerId: uid,
      name,
      rif,
      phone: typeof raw.ph === 'string' ? truncate(raw.ph.trim(), 32) : '',
      address: typeof raw.ad === 'string' ? truncate(raw.ad.trim(), 240) : '',
      notes: typeof raw.nt === 'string' ? truncate(raw.nt.trim(), 300) : '',
      updatedAtTs: Number(raw.uts || raw.ts) || Date.now(),
      updatedAt: serverTimestamp(),
    });
    count++;
    totalImported++;
    await commitIfFull();
  }

  const payArr = Array.isArray(parsed.pay) ? parsed.pay : [];
  for (let i = 0; i < payArr.length; i++) {
    const raw = payArr[i];
    const supplierName = truncate(String(raw.sp || 'Proveedor').trim() || 'Proveedor', 80);
    const description = truncate(String(raw.d || 'Factura').trim() || 'Factura', 300);
    const amountUsd = Math.max(0, +parseNum(raw.a).toFixed(2));
    const paidUsd = Math.min(amountUsd, Math.max(0, +parseNum(raw.pd).toFixed(2)));
    const key = `${supplierName.toLowerCase()}||${amountUsd.toFixed(2)}||${description.toLowerCase()}`;
    if (payKeys.has(key)) continue;
    payKeys.add(key);

    const status: PayableStatus =
      paidUsd >= amountUsd && amountUsd > 0 ? 'paid' : paidUsd > 0 ? 'partial' : 'pending';
    const ns = nowStr();
    const id = makeDocId(`imp_pb_${i}`);
    batch.set(doc(db, 'businesses', uid, 'payables', id), {
      ownerId: uid,
      supplierName,
      ...(typeof raw.inv === 'string' && raw.inv ? { invoiceNo: truncate(raw.inv, 32) } : {}),
      description,
      amountUsd,
      paidUsd,
      ...(typeof raw.due === 'string' && raw.due ? { dueDate: truncate(raw.due, 16) } : {}),
      status,
      ...(typeof raw.nt === 'string' && raw.nt ? { notes: truncate(raw.nt, 300) } : {}),
      createdDateStr: truncate(String(raw.dt || ns.dt), 24),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
    totalImported++;
    await commitIfFull();
  }

  const shkArr = Array.isArray(parsed.shk) ? parsed.shk : [];
  for (let i = 0; i < shkArr.length; i++) {
    const raw = shkArr[i];
    const ts = Number(raw.ts) || Date.now() - i * 1000;
    const productName = truncate(String(raw.pn || 'Producto'), 100);
    const quantity = Math.max(0.001, +parseNum(raw.q).toFixed(3));
    const key = `${ts}||${productName.trim().toLowerCase()}||${quantity.toFixed(3)}`;
    if (shkKeys.has(key)) continue;
    shkKeys.add(key);

    const ns = nowStr();
    const reasonRaw = String(raw.rs || raw.r || 'damaged');
    const reason: ShrinkageReason =
      reasonRaw === 'expired' || reasonRaw === 'internal' || reasonRaw === 'other'
        ? reasonRaw
        : 'damaged';
    const id = makeDocId(`imp_shk_${i}`);
    batch.set(doc(db, 'businesses', uid, 'shrinkageLogs', id), {
      ownerId: uid,
      ts,
      dateStr: truncate(String(raw.dt || ns.dt), 24),
      timeStr: truncate(String(raw.tm || ns.tm), 16),
      productName,
      quantity,
      unit: normalizeUnitType(typeof raw.u === 'string' ? raw.u : 'Unid.'),
      costUsd: Math.max(0, +parseNum(raw.cs).toFixed(2)),
      reason,
      ...(typeof raw.nt === 'string' && raw.nt ? { notes: truncate(raw.nt, 300) } : {}),
      staffName: truncate(String(raw.sn || 'Admin'), 60),
      ...(typeof raw.sh === 'string' && raw.sh ? { staffShift: normalizeStaffShift(raw.sh) } : {}),
      createdAt: serverTimestamp(),
    });
    count++;
    totalImported++;
    await commitIfFull();
  }

  const loadoutArr = Array.isArray(parsed.rlLoadouts) ? parsed.rlLoadouts : [];
  for (let i = 0; i < loadoutArr.length; i++) {
    const raw = loadoutArr[i];
    const openedAtTs = Number(raw.ots) || Date.now() - i * 1000;
    const routeLabel = truncate(String(raw.rl || 'Ruta del Día').trim() || 'Ruta del Día', 80);
    const totalLoadedUsd = Math.max(0, +parseNum(raw.tlu).toFixed(2));
    const key = `${openedAtTs}||${routeLabel.toLowerCase()}||${totalLoadedUsd.toFixed(2)}`;
    if (loadoutKeys.has(key)) continue;
    loadoutKeys.add(key);

    const ns = nowStr();
    const isClosed = raw.st === 'closed';
    const itemsArr = Array.isArray(raw.it) ? raw.it : [];
    const itemsData = truncate(JSON.stringify(itemsArr), 16000);
    const id = makeDocId(`imp_rll_${i}`);
    batch.set(doc(db, 'businesses', uid, 'routeLoadouts', id), {
      ownerId: uid,
      status: isClosed ? 'closed' : 'active',
      staffId: truncate(String(raw.sid || 'owner'), 128),
      staffName: truncate(String(raw.sn || 'Usuario'), 60),
      ...(typeof raw.sh === 'string' && raw.sh ? { staffShift: normalizeStaffShift(raw.sh) } : {}),
      routeLabel,
      openedAtTs,
      openedDateStr: truncate(String(raw.odt || ns.dt), 24),
      openedTimeStr: truncate(String(raw.otm || ns.tm), 16),
      itemsData: itemsData.length >= 2 ? itemsData : '[]',
      totalLoadedUsd,
      ...(isClosed
        ? {
            closedAtTs: Number(raw.cts) || openedAtTs,
            closedDateStr: truncate(String(raw.cdt || ns.dt), 24),
            closedTimeStr: truncate(String(raw.ctm || ns.tm), 16),
            totalSoldUsd: Math.max(0, +parseNum(raw.tsu).toFixed(2)),
            totalReturnedUsd: Math.max(0, +parseNum(raw.tru).toFixed(2)),
            cashCollectedUsd: Math.max(0, +parseNum(raw.ccu).toFixed(2)),
          }
        : {}),
      ...(typeof raw.nt === 'string' && raw.nt ? { notes: truncate(raw.nt, 300) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
    totalImported++;
    await commitIfFull();
  }

  const cbillArr = Array.isArray(parsed.cbills) ? parsed.cbills : [];
  for (let i = 0; i < cbillArr.length; i++) {
    const raw = cbillArr[i];
    const dnRaw = Number(raw.dn);
    const denomination: CounterfeitBillDenomination =
      dnRaw === 5 || dnRaw === 10 || dnRaw === 20 || dnRaw === 50 || dnRaw === 100 ? dnRaw : 20;
    const serial = truncate(String(raw.sr || '').trim().toUpperCase(), 40);
    if (!serial) continue;
    const key = `${denomination}||${serial}`;
    if (cbillKeys.has(key)) continue;
    cbillKeys.add(key);

    const ns = nowStr();
    batch.set(doc(db, 'businesses', uid, 'counterfeitBills', makeDocId(`imp_cb_${i}`)), {
      ownerId: uid,
      denomination,
      serial,
      ...(typeof raw.nt === 'string' && raw.nt ? { notes: truncate(raw.nt, 240) } : {}),
      reportedBy: truncate(String(raw.rb || 'Cajero'), 60),
      ts: Number(raw.ts) || Date.now() - i * 1000,
      dateStr: truncate(String(raw.dt || ns.dt), 24),
      createdAt: serverTimestamp(),
    });
    count++;
    totalImported++;
    await commitIfFull();
  }

  try {
    if (count > 0) {
      await batch.commit();
    }
    return totalImported;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${uid}`);
  }
}

export async function mergeLocalWorkspaceIntoCloud(params: {
  uid: string;
  mode: 'upload' | 'merge';
  localSnapshot: LocalStoreSnapshot;
  adminEmail?: string;
}): Promise<{ count: number; ownerStaff: StaffMember | null }> {
  const { uid, mode, localSnapshot, adminEmail } = params;
  const bizConfig = localSnapshot.business;
  if (!bizConfig) {
    throw new Error('No hay datos locales para subir.');
  }

  let ownerStaff: StaffMember | null = null;
  if (mode === 'upload') {
    const localOwner =
      localSnapshot.staff.find((s) => s.isOwner) ||
      localSnapshot.staff.find((s) => s.role === 'admin') ||
      localSnapshot.staff[0];

    ownerStaff = await createAutonomousCloudBusiness({
      uid,
      businessName: bizConfig.name || 'Mi Negocio',
      adminName: localOwner?.name || 'Administrador',
      adminPin: localOwner?.pin || bizConfig.masterPin || '1234',
      masterPin: bizConfig.masterPin || localOwner?.pin || '1234',
      rate: bizConfig.rate || 60,
      recoveryData: bizConfig.recoveryData,
      linkedEmail: adminEmail,
    });

    if (bizConfig.customCategoriesData) {
      await updateBusinessCustomCategories(uid, bizConfig.customCategoriesData);
    }
    if (bizConfig.fiscalData) {
      await updateBusinessFiscalData(uid, bizConfig.fiscalData);
    }
    if (bizConfig.themeId || bizConfig.holidayEffectsEnabled !== undefined) {
      await updateBusinessAppearance(uid, {
        themeId: bizConfig.themeId,
        holidayEffectsEnabled: bizConfig.holidayEffectsEnabled,
      });
    }
    if (
      bizConfig.logoData ||
      bizConfig.mascotName ||
      bizConfig.mascotData ||
      bizConfig.mascotAlertData ||
      bizConfig.mascotActionData ||
      bizConfig.mascotCelebrationData
    ) {
      await updateBusinessBranding(uid, {
        ...(bizConfig.logoData ? { logoData: bizConfig.logoData } : {}),
        ...(bizConfig.mascotName ? { mascotName: bizConfig.mascotName } : {}),
        ...(bizConfig.mascotData ? { mascotData: bizConfig.mascotData } : {}),
        ...(bizConfig.mascotAlertData ? { mascotAlertData: bizConfig.mascotAlertData } : {}),
        ...(bizConfig.mascotActionData ? { mascotActionData: bizConfig.mascotActionData } : {}),
        ...(bizConfig.mascotCelebrationData
          ? { mascotCelebrationData: bizConfig.mascotCelebrationData }
          : {}),
      });
    }
    if (bizConfig.opMode) {
      await updateBusinessOpMode(uid, bizConfig.opMode);
    }
  } else {
    if (bizConfig.customCategoriesData) {
      const cloudBizSnap = await getDoc(doc(db, 'businesses', uid));
      if (cloudBizSnap.exists()) {
        const cloudCats = parseCustomCategories(String(cloudBizSnap.data().customCategoriesData || ''));
        const localCats = parseCustomCategories(bizConfig.customCategoriesData);
        const mergedCats = encodeCustomCategories([...cloudCats, ...localCats]);
        if (mergedCats !== (cloudBizSnap.data().customCategoriesData || '')) {
          await updateBusinessCustomCategories(uid, mergedCats);
        }
      }
    }
    if (bizConfig.fiscalData) {
      const cloudBizSnap = await getDoc(doc(db, 'businesses', uid));
      if (cloudBizSnap.exists() && !cloudBizSnap.data().fiscalData) {
        await updateBusinessFiscalData(uid, bizConfig.fiscalData);
      }
    }
  }

  // Deduplicate against current cloud collections
  const [invSnap, txSnap, fiSnap, tkSnap, auSnap, rlSnap, stSnap, drwSnap, custSnap, paySnap, shkSnap, loadoutSnap, cbillSnap] =
    await Promise.all([
      getDocs(collection(db, 'businesses', uid, 'inventory')),
      getDocs(collection(db, 'businesses', uid, 'transactions')),
      getDocs(collection(db, 'businesses', uid, 'fiados')),
      getDocs(collection(db, 'businesses', uid, 'tasks')),
      getDocs(collection(db, 'businesses', uid, 'audits')),
      getDocs(collection(db, 'businesses', uid, 'rateLogs')),
      getDocs(collection(db, 'businesses', uid, 'staff')),
      getDocs(collection(db, 'businesses', uid, 'drawerSessions')),
      getDocs(collection(db, 'businesses', uid, 'customers')),
      getDocs(collection(db, 'businesses', uid, 'payables')),
      getDocs(collection(db, 'businesses', uid, 'shrinkageLogs')),
      getDocs(collection(db, 'businesses', uid, 'routeLoadouts')),
      getDocs(collection(db, 'businesses', uid, 'counterfeitBills')),
    ]);

  const invKeys = new Set(
    invSnap.docs.map((d) => `${String(d.data().name || '').trim().toLowerCase()}||${String(d.data().category || '').trim().toLowerCase()}`)
  );
  const txKeys = new Set(
    txSnap.docs.map((d) => `${Number(d.data().ts) || 0}||${(Number(d.data().amountUsd) || 0).toFixed(2)}||${String(d.data().description || '').trim().toLowerCase()}`)
  );
  const fiKeys = new Set(
    fiSnap.docs.map((d) => `${String(d.data().clientName || '').trim().toLowerCase()}||${(Number(d.data().amountUsd) || 0).toFixed(2)}||${String(d.data().description || '').trim().toLowerCase()}`)
  );
  const tkKeys = new Set(
    tkSnap.docs.map((d) => String(d.data().text || '').trim().toLowerCase())
  );
  const auKeys = new Set(
    auSnap.docs.map((d) => `${String(d.data().dateTimeStr || '').trim()}||${String(d.data().message || '').trim().toLowerCase()}`)
  );
  const rlKeys = new Set(
    rlSnap.docs.map((d) => `${String(d.data().dateStr || '')}||${String(d.data().timeStr || '')}||${(Number(d.data().rate) || 0).toFixed(2)}||${String(d.data().staffName || '').trim().toLowerCase()}`)
  );
  const stKeys = new Set(
    stSnap.docs.map((d) => String(d.data().name || '').trim().toLowerCase())
  );
  const drwKeys = new Set(
    drwSnap.docs.map((d) => `${Number(d.data().openedAtTs) || 0}||${String(d.data().staffName || '').trim().toLowerCase()}||${(Number(d.data().openingCashUsd) || 0).toFixed(2)}`)
  );
  const custKeys = new Set(
    custSnap.docs.map((d) => `${String(d.data().name || '').trim().toLowerCase()}||${String(d.data().rif || '').trim().toLowerCase()}`)
  );
  const payKeys = new Set(
    paySnap.docs.map((d) => `${String(d.data().supplierName || '').trim().toLowerCase()}||${(Number(d.data().amountUsd) || 0).toFixed(2)}||${String(d.data().description || '').trim().toLowerCase()}`)
  );
  const shkKeys = new Set(
    shkSnap.docs.map((d) => `${Number(d.data().ts) || 0}||${String(d.data().productName || '').trim().toLowerCase()}||${(Number(d.data().quantity) || 0).toFixed(3)}`)
  );
  const loadoutKeys = new Set(
    loadoutSnap.docs.map((d) => `${Number(d.data().openedAtTs) || 0}||${String(d.data().routeLabel || '').trim().toLowerCase()}||${(Number(d.data().totalLoadedUsd) || 0).toFixed(2)}`)
  );
  const cbillKeys = new Set(
    cbillSnap.docs.map((d) => `${Number(d.data().denomination) || 20}||${String(d.data().serial || '').trim().toUpperCase()}`)
  );

  let batch = writeBatch(db);
  let count = 0;
  let mergedCount = 0;

  const commitIfFull = async () => {
    if (count >= 380) {
      await batch.commit();
      batch = writeBatch(db);
      count = 0;
    }
  };

  for (let i = 0; i < localSnapshot.inventory.length; i++) {
    const item = localSnapshot.inventory[i];
    const key = `${item.name.trim().toLowerCase()}||${item.category.trim().toLowerCase()}`;
    if (invKeys.has(key)) continue;
    invKeys.add(key);

    const barcode = item.barcode ? truncate(item.barcode.trim(), 64) : '';
    const wholesalePrice = item.wholesalePrice && item.wholesalePrice > 0 ? +Number(item.wholesalePrice).toFixed(4) : 0;
    const packName = item.packName ? truncate(item.packName.trim(), 24) : '';
    const unitsPerPack = item.unitsPerPack && item.unitsPerPack > 1 ? +Number(item.unitsPerPack).toFixed(2) : 0;
    const packPrice = item.packPrice && item.packPrice > 0 ? +Number(item.packPrice).toFixed(4) : 0;
    const imageData = item.imageData ? truncate(item.imageData.trim(), 140000) : '';
    const imageUrl = item.imageUrl ? truncate(item.imageUrl.trim(), 500) : '';
    const expirationDate = item.expirationDate ? truncate(item.expirationDate.trim(), 16) : '';
    batch.set(doc(db, 'businesses', uid, 'inventory', makeDocId(`mrg_inv_${i}`)), {
      ownerId: uid,
      category: truncate(item.category || 'Víveres', 40),
      name: truncate(item.name || 'Producto', 100),
      ...(barcode ? { barcode } : {}),
      quantity: +Number(item.quantity || 0).toFixed(3),
      unit: normalizeUnitType(item.unit),
      salePrice: Math.max(0, +Number(item.salePrice || 0).toFixed(4)),
      costPrice: Math.max(0, +Number(item.costPrice || 0).toFixed(4)),
      ...(wholesalePrice > 0 ? { wholesalePrice } : {}),
      ...(packName ? { packName } : {}),
      ...(unitsPerPack > 1 ? { unitsPerPack } : {}),
      ...(packPrice > 0 ? { packPrice } : {}),
      ...(imageData ? { imageData } : {}),
      ...(imageUrl ? { imageUrl } : {}),
      ...(expirationDate ? { expirationDate } : {}),
      ...(item.pinnedBestSeller ? { pinnedBestSeller: true } : {}),
      updatedAt: serverTimestamp(),
    });
    count++;
    mergedCount++;
    await commitIfFull();
  }

  for (let i = 0; i < localSnapshot.transactions.length; i++) {
    const t = localSnapshot.transactions[i];
    const key = `${t.ts}||${Number(t.amountUsd || 0).toFixed(2)}||${t.description.trim().toLowerCase()}`;
    if (txKeys.has(key)) continue;
    txKeys.add(key);

    batch.set(doc(db, 'businesses', uid, 'transactions', makeDocId(`mrg_tx_${i}`)), {
      ownerId: uid,
      ts: Number(t.ts) || Date.now() - i * 1000,
      dateStr: truncate(t.dateStr || nowStr().dt, 24),
      timeStr: truncate(t.timeStr || nowStr().tm, 16),
      description: truncate(t.description || 'Movimiento', 1000),
      amountUsd: Math.max(0, +Number(t.amountUsd || 0).toFixed(2)),
      amountBs: Math.max(0, +Number(t.amountBs || 0).toFixed(2)),
      profitUsd: +Number(t.profitUsd || 0).toFixed(2),
      rate: Math.max(0, +Number(t.rate || 0).toFixed(2)),
      type: t.type === 'expense' ? 'expense' : 'income',
      staffName: truncate(t.staffName || 'Admin', 60),
      ...(t.staffShift ? { staffShift: normalizeStaffShift(t.staffShift) } : {}),
      clientName: truncate(t.clientName || '', 80),
      ...(t.invoiceNo ? { invoiceNo: truncate(t.invoiceNo, 32) } : {}),
      ...(t.paymentSummary ? { paymentSummary: truncate(t.paymentSummary, 300) } : {}),
      ...(t.invoiceData ? { invoiceData: truncate(t.invoiceData, 8000) } : {}),
      ...(t.receiptPhotoData ? { receiptPhotoData: t.receiptPhotoData.slice(0, 139500) } : {}),
      createdAt: serverTimestamp(),
    });
    count++;
    mergedCount++;
    await commitIfFull();
  }

  for (let i = 0; i < localSnapshot.fiados.length; i++) {
    const f = localSnapshot.fiados[i];
    if ((f.amountUsd || 0) <= 0) continue;
    const key = `${f.clientName.trim().toLowerCase()}||${Number(f.amountUsd).toFixed(2)}||${f.description.trim().toLowerCase()}`;
    if (fiKeys.has(key)) continue;
    fiKeys.add(key);

    batch.set(doc(db, 'businesses', uid, 'fiados', makeDocId(`mrg_fi_${i}`)), {
      ownerId: uid,
      dateStr: truncate(f.dateStr || nowStr().dt, 24),
      clientName: truncate(f.clientName || 'Cliente', 80),
      ...(f.customerPhone ? { customerPhone: truncate(f.customerPhone, 32) } : {}),
      description: truncate(f.description || 'Fiado', 1000),
      amountUsd: Math.max(0, +Number(f.amountUsd || 0).toFixed(2)),
      profitUsd: +Number(f.profitUsd || 0).toFixed(2),
      updatedAt: serverTimestamp(),
    });
    count++;
    mergedCount++;
    await commitIfFull();
  }

  for (let i = 0; i < localSnapshot.tasks.length; i++) {
    const tk = localSnapshot.tasks[i];
    const key = tk.text.trim().toLowerCase();
    if (!key || tkKeys.has(key)) continue;
    tkKeys.add(key);

    batch.set(doc(db, 'businesses', uid, 'tasks', makeDocId(`mrg_tk_${i}`)), {
      ownerId: uid,
      text: truncate(tk.text, 300),
      done: Boolean(tk.done),
      createdAt: serverTimestamp(),
    });
    count++;
    mergedCount++;
    await commitIfFull();
  }

  for (let i = 0; i < localSnapshot.audits.length; i++) {
    const au = localSnapshot.audits[i];
    const key = `${au.dateTimeStr.trim()}||${au.message.trim().toLowerCase()}`;
    if (auKeys.has(key)) continue;
    auKeys.add(key);

    batch.set(doc(db, 'businesses', uid, 'audits', makeDocId(`mrg_au_${i}`)), {
      ownerId: uid,
      dateTimeStr: truncate(au.dateTimeStr || `${nowStr().dt} ${nowStr().tm}`, 40),
      message: truncate(au.message || 'Auditoría', 500),
      createdAt: serverTimestamp(),
    });
    count++;
    mergedCount++;
    await commitIfFull();
  }

  for (let i = 0; i < localSnapshot.rateLogs.length; i++) {
    const rl = localSnapshot.rateLogs[i];
    const key = `${rl.dateStr}||${rl.timeStr}||${Number(rl.rate).toFixed(2)}||${rl.staffName.trim().toLowerCase()}`;
    if (rlKeys.has(key)) continue;
    rlKeys.add(key);

    batch.set(doc(db, 'businesses', uid, 'rateLogs', makeDocId(`mrg_rl_${i}`)), {
      ownerId: uid,
      dateStr: truncate(rl.dateStr || nowStr().dt, 24),
      timeStr: truncate(rl.timeStr || nowStr().tm, 16),
      staffName: truncate(rl.staffName || 'Admin', 60),
      staffRole: rl.staffRole === 'Cajero' ? 'Cajero' : 'Admin',
      ...(rl.staffShift ? { staffShift: normalizeStaffShift(rl.staffShift) } : {}),
      rate: Math.max(0.01, +Number(rl.rate || 1).toFixed(2)),
      reason: truncate(rl.reason || 'Registro local sincronizado', 100),
      createdAt: serverTimestamp(),
    });
    count++;
    mergedCount++;
    await commitIfFull();
  }

  const staffInvitesToSync: Array<{
    staffId: string;
    staffName: string;
    role: StaffRole;
    shift?: StaffShift;
    linkedEmail: string;
  }> = [];

  for (let i = 0; i < localSnapshot.staff.length; i++) {
    const st = localSnapshot.staff[i];
    if (st.isOwner) continue;
    const key = st.name.trim().toLowerCase();
    if (!key || stKeys.has(key)) continue;
    stKeys.add(key);

    const newStaffId = makeDocId(`mrg_st_${i}`);
    const cleanEmail = normalizeEmail(st.linkedEmail);
    const cleanShift = st.shift ? normalizeStaffShift(st.shift) : undefined;
    batch.set(doc(db, 'businesses', uid, 'staff', newStaffId), {
      ownerId: uid,
      name: truncate(st.name, 60),
      pin: truncate(st.pin || '1234', 32),
      role: st.role === 'admin' ? 'admin' : 'cajero',
      ...(cleanShift ? { shift: cleanShift } : {}),
      isOwner: false,
      ...(cleanEmail ? { linkedEmail: truncate(cleanEmail, 120) } : {}),
      createdAt: serverTimestamp(),
    });
    if (cleanEmail) {
      staffInvitesToSync.push({
        staffId: newStaffId,
        staffName: truncate(st.name, 60),
        role: st.role === 'admin' ? 'admin' : 'cajero',
        shift: cleanShift,
        linkedEmail: cleanEmail,
      });
    }
    count++;
    mergedCount++;
    await commitIfFull();
  }

  for (let i = 0; i < (localSnapshot.drawerSessions || []).length; i++) {
    const d = localSnapshot.drawerSessions[i];
    const key = `${d.openedAtTs}||${d.staffName.trim().toLowerCase()}||${Number(d.openingCashUsd || 0).toFixed(2)}`;
    if (drwKeys.has(key)) continue;
    drwKeys.add(key);

    batch.set(doc(db, 'businesses', uid, 'drawerSessions', makeDocId(`mrg_drw_${i}`)), {
      ownerId: uid,
      status: d.status === 'closed' ? 'closed' : 'open',
      staffId: truncate(d.staffId || 'owner', 128),
      staffName: truncate(d.staffName || 'Usuario', 60),
      ...(d.staffShift ? { staffShift: normalizeStaffShift(d.staffShift) } : {}),
      openedAtTs: Number(d.openedAtTs) || Date.now(),
      openedDateStr: truncate(d.openedDateStr || nowStr().dt, 24),
      openedTimeStr: truncate(d.openedTimeStr || nowStr().tm, 16),
      openingCashUsd: Math.max(0, +Number(d.openingCashUsd || 0).toFixed(2)),
      openingCashBs: Math.max(0, +Number(d.openingCashBs || 0).toFixed(2)),
      ...(d.handoffFrom ? { handoffFrom: truncate(d.handoffFrom, 80) } : {}),
      ...(d.openingNote ? { openingNote: truncate(d.openingNote, 200) } : {}),
      ...(d.blindCount ? { blindCount: true } : {}),
      ...(d.status === 'closed'
        ? {
            closedAtTs: Number(d.closedAtTs) || Number(d.openedAtTs) || Date.now(),
            closedDateStr: truncate(d.closedDateStr || nowStr().dt, 24),
            closedTimeStr: truncate(d.closedTimeStr || nowStr().tm, 16),
            declaredCashUsd: Math.max(0, +Number(d.declaredCashUsd || 0).toFixed(2)),
            declaredCashBs: Math.max(0, +Number(d.declaredCashBs || 0).toFixed(2)),
            declaredPosBs: Math.max(0, +Number(d.declaredPosBs || 0).toFixed(2)),
            declaredPosCount: Math.max(0, Math.round(Number(d.declaredPosCount || 0))),
            expectedCashUsd: +Number(d.expectedCashUsd || 0).toFixed(2),
            expectedCashBs: +Number(d.expectedCashBs || 0).toFixed(2),
            expectedPosBs: +Number(d.expectedPosBs || 0).toFixed(2),
            diffUsd: +Number(d.diffUsd || 0).toFixed(2),
            diffBs: +Number(d.diffBs || 0).toFixed(2),
            closingNotes: truncate(d.closingNotes || '', 300),
          }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
    mergedCount++;
    await commitIfFull();
  }

  const localCustomers = localSnapshot.customers || [];
  for (let i = 0; i < localCustomers.length; i++) {
    const c = localCustomers[i];
    const key = `${c.name.trim().toLowerCase()}||${(c.rif || '').trim().toLowerCase()}`;
    if (!c.name.trim() || custKeys.has(key)) continue;
    custKeys.add(key);

    batch.set(doc(db, 'businesses', uid, 'customers', makeDocId(`mrg_cu_${i}`)), {
      ownerId: uid,
      name: truncate(c.name.trim(), 80),
      rif: truncate((c.rif || '').trim(), 32),
      phone: truncate((c.phone || '').trim(), 32),
      address: truncate((c.address || '').trim(), 240),
      notes: truncate((c.notes || '').trim(), 300),
      updatedAtTs: Number(c.updatedAtTs) || Date.now(),
      updatedAt: serverTimestamp(),
    });
    count++;
    mergedCount++;
    await commitIfFull();
  }

  const localPayables = localSnapshot.payables || [];
  for (let i = 0; i < localPayables.length; i++) {
    const p = localPayables[i];
    const key = `${p.supplierName.trim().toLowerCase()}||${Number(p.amountUsd || 0).toFixed(2)}||${p.description.trim().toLowerCase()}`;
    if (payKeys.has(key)) continue;
    payKeys.add(key);

    batch.set(doc(db, 'businesses', uid, 'payables', makeDocId(`mrg_pb_${i}`)), {
      ownerId: uid,
      supplierName: truncate(p.supplierName || 'Proveedor', 80),
      ...(p.invoiceNo ? { invoiceNo: truncate(p.invoiceNo, 32) } : {}),
      description: truncate(p.description || 'Factura', 300),
      amountUsd: Math.max(0, +Number(p.amountUsd || 0).toFixed(2)),
      paidUsd: Math.max(0, +Number(p.paidUsd || 0).toFixed(2)),
      ...(p.dueDate ? { dueDate: truncate(p.dueDate, 16) } : {}),
      status: p.status,
      ...(p.notes ? { notes: truncate(p.notes, 300) } : {}),
      createdDateStr: truncate(p.createdDateStr || nowStr().dt, 24),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
    mergedCount++;
    await commitIfFull();
  }

  const localShrinkage = localSnapshot.shrinkageLogs || [];
  for (let i = 0; i < localShrinkage.length; i++) {
    const s = localShrinkage[i];
    const key = `${s.ts}||${s.productName.trim().toLowerCase()}||${Number(s.quantity || 0).toFixed(3)}`;
    if (shkKeys.has(key)) continue;
    shkKeys.add(key);

    batch.set(doc(db, 'businesses', uid, 'shrinkageLogs', makeDocId(`mrg_shk_${i}`)), {
      ownerId: uid,
      ts: Number(s.ts) || Date.now(),
      dateStr: truncate(s.dateStr || nowStr().dt, 24),
      timeStr: truncate(s.timeStr || nowStr().tm, 16),
      ...(s.productId ? { productId: truncate(s.productId, 128) } : {}),
      productName: truncate(s.productName || 'Producto', 100),
      quantity: Math.max(0.001, +Number(s.quantity || 0).toFixed(3)),
      unit: normalizeUnitType(s.unit),
      costUsd: Math.max(0, +Number(s.costUsd || 0).toFixed(2)),
      reason: s.reason,
      ...(s.notes ? { notes: truncate(s.notes, 300) } : {}),
      staffName: truncate(s.staffName || 'Admin', 60),
      ...(s.staffShift ? { staffShift: normalizeStaffShift(s.staffShift) } : {}),
      createdAt: serverTimestamp(),
    });
    count++;
    mergedCount++;
    await commitIfFull();
  }

  const localLoadouts = localSnapshot.routeLoadouts || [];
  for (let i = 0; i < localLoadouts.length; i++) {
    const r = localLoadouts[i];
    const openedAtTs = Number(r.openedAtTs) || Date.now() - i * 1000;
    const routeLabel = truncate((r.routeLabel || 'Ruta del Día').trim() || 'Ruta del Día', 80);
    const totalLoadedUsd = Math.max(0, +Number(r.totalLoadedUsd || 0).toFixed(2));
    const key = `${openedAtTs}||${routeLabel.toLowerCase()}||${totalLoadedUsd.toFixed(2)}`;
    if (loadoutKeys.has(key)) continue;
    loadoutKeys.add(key);

    const itemsData = truncate(JSON.stringify(Array.isArray(r.items) ? r.items : []), 16000);
    batch.set(doc(db, 'businesses', uid, 'routeLoadouts', makeDocId(`mrg_rll_${i}`)), {
      ownerId: uid,
      status: r.status === 'closed' ? 'closed' : 'active',
      staffId: truncate(r.staffId || 'owner', 128),
      staffName: truncate(r.staffName || 'Usuario', 60),
      ...(r.staffShift ? { staffShift: normalizeStaffShift(r.staffShift) } : {}),
      routeLabel,
      openedAtTs,
      openedDateStr: truncate(r.openedDateStr || nowStr().dt, 24),
      openedTimeStr: truncate(r.openedTimeStr || nowStr().tm, 16),
      itemsData: itemsData.length >= 2 ? itemsData : '[]',
      totalLoadedUsd,
      ...(r.status === 'closed'
        ? {
            closedAtTs: Number(r.closedAtTs) || openedAtTs,
            closedDateStr: truncate(r.closedDateStr || nowStr().dt, 24),
            closedTimeStr: truncate(r.closedTimeStr || nowStr().tm, 16),
            totalSoldUsd: Math.max(0, +Number(r.totalSoldUsd || 0).toFixed(2)),
            totalReturnedUsd: Math.max(0, +Number(r.totalReturnedUsd || 0).toFixed(2)),
            cashCollectedUsd: Math.max(0, +Number(r.cashCollectedUsd || 0).toFixed(2)),
          }
        : {}),
      ...(r.notes ? { notes: truncate(r.notes, 300) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
    mergedCount++;
    await commitIfFull();
  }

  const localBills = localSnapshot.counterfeitBills || [];
  for (let i = 0; i < localBills.length; i++) {
    const b = localBills[i];
    const cleanSerial = truncate((b.serial || '').trim().toUpperCase(), 40);
    if (!cleanSerial) continue;
    const key = `${b.denomination}||${cleanSerial}`;
    if (cbillKeys.has(key)) continue;
    cbillKeys.add(key);

    batch.set(doc(db, 'businesses', uid, 'counterfeitBills', makeDocId(`mrg_cb_${i}`)), {
      ownerId: uid,
      denomination: b.denomination,
      serial: cleanSerial,
      ...(b.notes ? { notes: truncate(b.notes, 240) } : {}),
      reportedBy: truncate(b.reportedBy || 'Cajero', 60),
      ts: Number(b.ts) || Date.now() - i * 1000,
      dateStr: truncate(b.dateStr || nowStr().dt, 24),
      createdAt: serverTimestamp(),
    });
    count++;
    mergedCount++;
    await commitIfFull();
  }

  try {
    if (count > 0) {
      await batch.commit();
    }
    for (const inv of staffInvitesToSync) {
      await syncStaffAccessForMember({
        ownerId: uid,
        businessName: bizConfig.name || 'Mi Negocio',
        staffId: inv.staffId,
        staffName: inv.staffName,
        role: inv.role,
        shift: inv.shift,
        linkedEmail: inv.linkedEmail,
      });
    }
    return { count: mergedCount, ownerStaff };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${uid}`);
  }
}
