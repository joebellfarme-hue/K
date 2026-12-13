import {
  BusinessConfig,
  CartLine,
  CategoryType,
  CounterfeitBillDenomination,
  CounterfeitBillRecord,
  CustomerRecord,
  DrawerSession,
  FiadoAccount,
  InventoryAudit,
  InventoryItem,
  RateLog,
  RestockTask,
  ReturnableLoan,
  RouteLoadout,
  ShrinkageLog,
  ShrinkageReason,
  StaffMember,
  StaffRole,
  StorefrontOrder,
  SupplierPayable,
  Transaction,
  TransactionType,
  UnitType,
} from '../types';
import { deductFifoLots } from '../utils/block4Logic';
import {
  encodeCustomCategories,
  formatNum,
  formatUsd,
  makeDocId,
  normalizeStaffShift,
  normalizeUnitType,
  nowStr,
  parseCustomCategories,
  parseNum,
  sortInventoryByCategoryAndName,
  truncate,
  unitDecimalPlaces,
} from '../utils/format';

export interface LocalStoreSnapshot {
  business: BusinessConfig | null;
  staff: StaffMember[];
  inventory: InventoryItem[];
  transactions: Transaction[];
  fiados: FiadoAccount[];
  tasks: RestockTask[];
  audits: InventoryAudit[];
  rateLogs: RateLog[];
  drawerSessions: DrawerSession[];
  routeLoadouts?: RouteLoadout[];
  customers?: CustomerRecord[];
  payables?: SupplierPayable[];
  shrinkageLogs?: ShrinkageLog[];
  counterfeitBills?: CounterfeitBillRecord[];
  returnables?: ReturnableLoan[];
  orders?: StorefrontOrder[];
}

const DB_NAME = 'mi_negocio_local_db';
const DB_VERSION = 1;
const STORE_NAME = 'workspace';
const STORE_KEY = 'primary';
const LS_FALLBACK_KEY = 'mi_negocio_local_v2';

const EMPTY_SNAPSHOT: LocalStoreSnapshot = {
  business: null,
  staff: [],
  inventory: [],
  transactions: [],
  fiados: [],
  tasks: [],
  audits: [],
  rateLogs: [],
  drawerSessions: [],
  routeLoadouts: [],
  customers: [],
  payables: [],
  shrinkageLogs: [],
  counterfeitBills: [],
  returnables: [],
  orders: [],
};

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB error'));
  });
}

export async function loadLocalSnapshot(): Promise<LocalStoreSnapshot> {
  try {
    const db = await openIdb();
    const data = await new Promise<LocalStoreSnapshot | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(STORE_KEY);
      getReq.onsuccess = () => resolve(getReq.result as LocalStoreSnapshot | undefined);
      getReq.onerror = () => reject(getReq.error);
    });
    db.close();
    if (data) return { ...EMPTY_SNAPSHOT, ...data };
  } catch {
    // Fallback to localStorage below
  }

  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) {
      return { ...EMPTY_SNAPSHOT, ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return { ...EMPTY_SNAPSHOT };
}

export async function saveLocalSnapshot(snapshot: LocalStoreSnapshot): Promise<void> {
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore quota errors on fallback
  }

  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const putReq = store.put(snapshot, STORE_KEY);
      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    });
    db.close();
  } catch {
    // fallback already saved in localStorage
  }
}

export async function clearLocalSnapshot(): Promise<void> {
  try {
    localStorage.removeItem(LS_FALLBACK_KEY);
  } catch {
    // ignore
  }
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const delReq = store.delete(STORE_KEY);
      delReq.onsuccess = () => resolve();
      delReq.onerror = () => reject(delReq.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export function createAutonomousLocalWorkspace(params: {
  businessName: string;
  adminName: string;
  adminPin: string;
  masterPin: string;
  rate: number;
  recoveryData?: string;
}): { snapshot: LocalStoreSnapshot; adminStaff: StaffMember } {
  const ownerId = 'local_device';
  const ns = nowStr();
  const cleanBiz = truncate(params.businessName.trim() || 'Mi Negocio', 80);
  const cleanAdmin = truncate(params.adminName.trim() || 'Administrador', 60);
  const cleanPin = truncate(params.adminPin.trim() || '1234', 32);
  const cleanMaster = truncate(params.masterPin.trim() || cleanPin, 32);
  const cleanRate = +Math.max(0.01, params.rate).toFixed(2);
  const cleanRecovery = params.recoveryData ? truncate(params.recoveryData.trim(), 600) : '';

  const adminStaff: StaffMember = {
    id: 'owner',
    ownerId,
    name: cleanAdmin,
    pin: cleanPin,
    role: 'admin',
    shift: 'completo',
    isOwner: true,
  };

  const initialRateLog: RateLog = {
    id: makeDocId('rl'),
    ownerId,
    dateStr: ns.dt,
    timeStr: ns.tm,
    staffName: cleanAdmin,
    staffRole: 'Admin',
    rate: cleanRate,
    reason: 'Registro inicial de administrador',
  };

  const snapshot: LocalStoreSnapshot = {
    business: {
      ownerId,
      name: cleanBiz,
      rate: cleanRate,
      masterPin: cleanMaster,
      mascotName: 'Koda Max',
      ...(cleanRecovery ? { recoveryData: cleanRecovery } : {}),
    },
    staff: [adminStaff],
    inventory: [],
    transactions: [],
    fiados: [],
    tasks: [],
    audits: [],
    rateLogs: [initialRateLog],
    drawerSessions: [],
    routeLoadouts: [],
    customers: [],
    payables: [],
    shrinkageLogs: [],
    counterfeitBills: [],
    returnables: [],
    orders: [],
  };

  return { snapshot, adminStaff };
}

export function applyLocalCartLines(params: {
  snapshot: LocalStoreSnapshot;
  lines: CartLine[];
  isSale: boolean;
  motivo: 'caja' | 'fiado';
  staffName: string;
}): {
  nextInventory: InventoryItem[];
  newTasks: RestockTask[];
  newAudits: InventoryAudit[];
  descriptions: string[];
  totalUsd: number;
  totalProfit: number;
} {
  const { snapshot, lines, isSale, motivo, staffName } = params;
  const ownerId = 'local_device';
  const ns = nowStr();
  const nextInventory = snapshot.inventory.map((item) => ({ ...item }));
  const newTasks: RestockTask[] = [];
  const newAudits: InventoryAudit[] = [];
  const descriptions: string[] = [];
  let totalUsd = 0;
  let totalProfit = 0;

  for (const line of lines) {
    const qFmt = formatNum(line.quantity, line.quantity % 1 !== 0 ? 3 : 0);
    const pFmt = formatUsd(line.unitPrice);
    totalUsd += line.subtotal;

    if (line.productId === 'c' || line.productId === 'unk') {
      const prefix = line.productId === 'unk' ? '❓ ' : '';
      descriptions.push(`${prefix}${line.customName} (${qFmt} x ${pFmt})`);

      if (line.productId === 'unk' && isSale) {
        newTasks.push({
          id: makeDocId('tk'),
          ownerId,
          text: truncate(`📦 Reponer/Registrar: ${line.customName} (${qFmt})`, 300),
          done: false,
        });
        newAudits.push({
          id: makeDocId('au'),
          ownerId,
          dateTimeStr: `${ns.dt} ${ns.tm}`,
          message: truncate(
            `Se despachó (${motivo}) "${line.customName}" (${qFmt}) sin estar registrado en inventario (Por: ${staffName}). ¿Llegó mercancía sin cargar o hay inconsistencia?`,
            500
          ),
        });
      }
    } else {
      const prod = nextInventory.find((x) => x.id === line.productId);
      if (prod) {
        const u = normalizeUnitType(prod.unit);
        const dec = unitDecimalPlaces(line.quantity, u);
        if (isSale && prod.costPrice > 0) {
          totalProfit += +((line.unitPrice - prod.costPrice) * line.quantity).toFixed(2);
        }
        if (isSale && prod.quantity < line.quantity) {
          const falt = formatNum(line.quantity - Math.max(0, prod.quantity), unitDecimalPlaces(line.quantity - Math.max(0, prod.quantity), u));
          descriptions.push(`❓ ${prod.name} (${qFmt} ${u} x ${pFmt})`);
          prod.quantity = +(prod.quantity - line.quantity).toFixed(3);
          prod.lastSoldTs = Date.now();
          if (prod.lots && prod.lots.length > 0) {
            const fifo = deductFifoLots(prod.lots, line.quantity);
            prod.lots = fifo.nextLots;
            prod.expirationDate = fifo.earliestExpirationDate || '';
          }
          newTasks.push({
            id: makeDocId('tk'),
            ownerId,
            text: truncate(`📦 Reponer/Cargar stock: ${prod.name} (quedó en -${falt} ${u})`, 300),
            done: false,
          });
          newAudits.push({
            id: makeDocId('au'),
            ownerId,
            dateTimeStr: `${ns.dt} ${ns.tm}`,
            message: truncate(
              `Se despacharon (${motivo}) ${qFmt} ${u} de "${prod.name}" habiendo ${formatNum(prod.quantity + line.quantity, dec)} ${u}. Queda saldo negativo (-${falt} ${u}) que se descontará al cargar el pedido (Por: ${staffName}).`,
              500
            ),
          });
        } else {
          descriptions.push(`${prod.name} (${qFmt} ${u} x ${pFmt})`);
          if (isSale) {
            prod.quantity = +(prod.quantity - line.quantity).toFixed(3);
            prod.lastSoldTs = Date.now();
            if (prod.lots && prod.lots.length > 0) {
              const fifo = deductFifoLots(prod.lots, line.quantity);
              prod.lots = fifo.nextLots;
              prod.expirationDate = fifo.earliestExpirationDate || '';
            }
          }
        }
      }
    }
  }

  return {
    nextInventory,
    newTasks,
    newAudits,
    descriptions,
    totalUsd: +totalUsd.toFixed(2),
    totalProfit: +totalProfit.toFixed(2),
  };
}

export function importLegacyBackupToLocal(
  current: LocalStoreSnapshot,
  rawJson: string
): { snapshot: LocalStoreSnapshot; count: number } {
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
      !Array.isArray(parsed.tk) &&
      !Array.isArray(parsed.rl) &&
      !Array.isArray(parsed.drw) &&
      !Array.isArray(parsed.rlLoadouts))
  ) {
    throw new Error('El código de respaldo no tiene el formato válido.');
  }

  const ownerId = 'local_device';
  const next: LocalStoreSnapshot = {
    business: current.business ? { ...current.business } : null,
    staff: [...current.staff],
    inventory: [...current.inventory],
    transactions: [...current.transactions],
    fiados: [...current.fiados],
    tasks: [...current.tasks],
    audits: [...current.audits],
    rateLogs: [...current.rateLogs],
    drawerSessions: [...(current.drawerSessions || [])],
    routeLoadouts: [...(current.routeLoadouts || [])],
    customers: [...(current.customers || [])],
    payables: [...(current.payables || [])],
    shrinkageLogs: [...(current.shrinkageLogs || [])],
    counterfeitBills: [...(current.counterfeitBills || [])],
    returnables: [...(current.returnables || [])],
    orders: [...(current.orders || [])],
  };

  let count = 0;
  const newRate = parseNum(parsed.rt);
  const newMp = typeof parsed.mp === 'string' && parsed.mp.trim() ? truncate(parsed.mp.trim(), 32) : '1234';
  if (next.business) {
    if (newRate > 0) next.business.rate = +newRate.toFixed(2);
    next.business.masterPin = newMp;
    if (typeof parsed.cats === 'string' && parsed.cats.trim()) {
      const existingCats = parseCustomCategories(next.business.customCategoriesData);
      const importedCats = parseCustomCategories(parsed.cats);
      next.business.customCategoriesData = encodeCustomCategories([...existingCats, ...importedCats]);
    }
    if (typeof parsed.fisc === 'string' && parsed.fisc.trim() && !next.business.fiscalData) {
      next.business.fiscalData = truncate(parsed.fisc, 900);
    }
  }

  const invKeys = new Set(
    next.inventory.map((x) => `${x.name.trim().toLowerCase()}||${x.category.trim().toLowerCase()}`)
  );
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
    const packName = typeof raw.pk === 'string' && raw.pk.trim() ? truncate(raw.pk.trim(), 24) : '';
    const unitsPerPack = Math.max(0, +parseNum(raw.upp).toFixed(2));
    const packPrice = Math.max(0, +parseNum(raw.pkp).toFixed(4));
    const wholesalePrice = Math.max(0, +parseNum(raw.wp).toFixed(4));
    const imageData = typeof raw.img === 'string' && raw.img.startsWith('data:image/') ? raw.img.slice(0, 139500) : '';
    const imageUrl = typeof raw.imgu === 'string' && raw.imgu.trim() ? truncate(raw.imgu.trim(), 500) : '';
    const expirationDate = typeof raw.exp === 'string' && raw.exp.trim() ? truncate(raw.exp.trim(), 16) : '';
    const pinnedBestSeller = Boolean(raw.pin);
    next.inventory.push({
      id: makeDocId(`imp_inv_${i}`),
      ownerId,
      category: cat,
      name,
      ...(barcode ? { barcode } : {}),
      quantity: +parseNum(raw.q).toFixed(3),
      unit,
      salePrice: Math.max(0, +parseNum(raw.pr).toFixed(4)),
      ...(wholesalePrice > 0 ? { wholesalePrice } : {}),
      costPrice: Math.max(0, +parseNum(raw.cs).toFixed(4)),
      ...(packName ? { packName } : {}),
      ...(unitsPerPack > 1 ? { unitsPerPack } : {}),
      ...(packPrice > 0 ? { packPrice } : {}),
      ...(imageData ? { imageData } : {}),
      ...(imageUrl ? { imageUrl } : {}),
      ...(expirationDate ? { expirationDate } : {}),
      ...(pinnedBestSeller ? { pinnedBestSeller: true } : {}),
    });
    count++;
  }

  const txKeys = new Set(
    next.transactions.map((x) => `${x.ts}||${x.amountUsd.toFixed(2)}||${x.description.trim().toLowerCase()}`)
  );
  const txArr = Array.isArray(parsed.tx) ? parsed.tx : [];
  for (let i = 0; i < txArr.length; i++) {
    const raw = txArr[i];
    const ns = nowStr();
    const ts = Number(raw.ts || raw.id) || Date.now() - i * 1000;
    const desc = truncate(String(raw.d || 'Movimiento'), 1000);
    const amt = Math.max(0, +parseNum(raw.a).toFixed(2));
    const key = `${ts}||${amt.toFixed(2)}||${desc.trim().toLowerCase()}`;
    if (txKeys.has(key)) continue;
    txKeys.add(key);
    next.transactions.push({
      id: makeDocId(`imp_tx_${i}`),
      ownerId,
      ts,
      dateStr: truncate(String(raw.dt || ns.dt), 24),
      timeStr: truncate(String(raw.tm || ns.tm), 16),
      description: desc,
      amountUsd: amt,
      amountBs: Math.max(0, +parseNum(raw.bs).toFixed(2)),
      profitUsd: +parseNum(raw.pf).toFixed(2),
      rate: Math.max(0, +parseNum(raw.rt || newRate).toFixed(2)),
      type: (raw.t === 'expense' ? 'expense' : 'income') as TransactionType,
      staffName: truncate(String(raw.u || 'Admin'), 60),
      ...(typeof raw.sh === 'string' && raw.sh ? { staffShift: normalizeStaffShift(raw.sh) } : {}),
      clientName: truncate(String(raw.cli || ''), 80),
      ...(typeof raw.inv === 'string' && raw.inv ? { invoiceNo: truncate(raw.inv, 32) } : {}),
      ...(typeof raw.pay === 'string' && raw.pay ? { paymentSummary: truncate(raw.pay, 300) } : {}),
      ...(typeof raw.idata === 'string' && raw.idata ? { invoiceData: truncate(raw.idata, 8000) } : {}),
      ...(typeof raw.rph === 'string' && raw.rph ? { receiptPhotoData: raw.rph.slice(0, 139500) } : {}),
    });
    count++;
  }

  const fiKeys = new Set(
    next.fiados.map((x) => `${x.clientName.trim().toLowerCase()}||${x.amountUsd.toFixed(2)}||${x.description.trim().toLowerCase()}`)
  );
  const fiArr = Array.isArray(parsed.fi) ? parsed.fi : [];
  for (let i = 0; i < fiArr.length; i++) {
    const raw = fiArr[i];
    const amt = Math.max(0, +parseNum(raw.a).toFixed(2));
    if (amt <= 0) continue;
    const ns = nowStr();
    const clientName = truncate(String(raw.c || 'Cliente'), 80);
    const desc = truncate(String(raw.d || 'Fiado'), 1000);
    const key = `${clientName.trim().toLowerCase()}||${amt.toFixed(2)}||${desc.trim().toLowerCase()}`;
    if (fiKeys.has(key)) continue;
    fiKeys.add(key);
    next.fiados.push({
      id: makeDocId(`imp_fi_${i}`),
      ownerId,
      dateStr: truncate(String(raw.dt || ns.dt), 24),
      clientName,
      ...(typeof raw.ph === 'string' && raw.ph ? { customerPhone: truncate(raw.ph, 32) } : {}),
      description: desc,
      amountUsd: amt,
      profitUsd: +parseNum(raw.pf).toFixed(2),
    });
    count++;
  }

  const tkKeys = new Set(next.tasks.map((x) => x.text.trim().toLowerCase()));
  const tkArr = Array.isArray(parsed.tk) ? parsed.tk : [];
  for (let i = 0; i < tkArr.length; i++) {
    const raw = tkArr[i];
    const text = truncate(String(raw.v || 'Tarea'), 300);
    const key = text.trim().toLowerCase();
    if (tkKeys.has(key)) continue;
    tkKeys.add(key);
    next.tasks.push({
      id: makeDocId(`imp_tk_${i}`),
      ownerId,
      text,
      done: Boolean(raw.c),
    });
    count++;
  }

  const auKeys = new Set(
    next.audits.map((x) => `${x.dateTimeStr.trim()}||${x.message.trim().toLowerCase()}`)
  );
  const auArr = Array.isArray(parsed.au) ? parsed.au : [];
  for (let i = 0; i < auArr.length; i++) {
    const raw = auArr[i];
    const ns = nowStr();
    const dateTimeStr = truncate(String(raw.dt || `${ns.dt} ${ns.tm}`), 40);
    const message = truncate(String(raw.msg || 'Auditoría'), 500);
    const key = `${dateTimeStr.trim()}||${message.trim().toLowerCase()}`;
    if (auKeys.has(key)) continue;
    auKeys.add(key);
    next.audits.push({
      id: makeDocId(`imp_au_${i}`),
      ownerId,
      dateTimeStr,
      message,
    });
    count++;
  }

  const rlKeys = new Set(
    next.rateLogs.map((x) => `${x.dateStr}||${x.timeStr}||${x.rate.toFixed(2)}||${x.staffName.trim().toLowerCase()}`)
  );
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
    next.rateLogs.push({
      id: makeDocId(`imp_rl_${i}`),
      ownerId,
      dateStr,
      timeStr,
      staffName,
      staffRole: raw.r === 'Cajero' ? 'Cajero' : 'Admin',
      ...(typeof raw.sh === 'string' && raw.sh ? { staffShift: normalizeStaffShift(raw.sh) } : {}),
      rate,
      reason: truncate(String(raw.m || 'Respaldo importado'), 100),
    });
    count++;
  }

  const stKeys = new Set(next.staff.map((x) => x.name.trim().toLowerCase()));
  const usArr = Array.isArray(parsed.us) ? parsed.us : [];
  for (let i = 0; i < usArr.length; i++) {
    const raw = usArr[i];
    if (raw.id === 1) continue;
    const name = truncate(String(raw.n || 'Cajero'), 60);
    const key = name.trim().toLowerCase();
    if (stKeys.has(key)) continue;
    stKeys.add(key);
    next.staff.push({
      id: makeDocId(`imp_st_${i}`),
      ownerId,
      name,
      pin: truncate(String(raw.p || '1234'), 32),
      role: (raw.r === 'admin' ? 'admin' : 'cajero') as StaffRole,
      ...(typeof raw.sh === 'string' && raw.sh ? { shift: normalizeStaffShift(raw.sh) } : {}),
      isOwner: false,
    });
    count++;
  }

  const drwKeys = new Set(
    next.drawerSessions.map((x) => `${x.openedAtTs}||${x.staffName.trim().toLowerCase()}||${x.openingCashUsd.toFixed(2)}`)
  );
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
    next.drawerSessions.push({
      id: makeDocId(`imp_drw_${i}`),
      ownerId,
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
            ...(typeof raw.cn === 'string' && raw.cn ? { closingNotes: truncate(raw.cn, 300) } : {}),
          }
        : {}),
    });
    count++;
  }

  // Customers CRM backup restore
  const custKeys = new Set((next.customers || []).map((x) => x.name.trim().toLowerCase()));
  const custArr = Array.isArray(parsed.cust) ? parsed.cust : [];
  for (let i = 0; i < custArr.length; i++) {
    const raw = custArr[i];
    const name = truncate(String(raw.n || '').trim(), 80);
    if (!name) continue;
    const key = name.toLowerCase();
    if (custKeys.has(key)) continue;
    custKeys.add(key);
    const rawRif = typeof raw.r === 'string' ? raw.r : typeof raw.rif === 'string' ? raw.rif : '';
    next.customers = [
      ...(next.customers || []),
      {
        id: makeDocId(`imp_cu_${i}`),
        ownerId,
        name,
        ...(rawRif.trim() ? { rif: truncate(rawRif.trim(), 32) } : {}),
        ...(typeof raw.ph === 'string' && raw.ph ? { phone: truncate(raw.ph, 32) } : {}),
        ...(typeof raw.ad === 'string' && raw.ad ? { address: truncate(raw.ad, 240) } : {}),
        ...(typeof raw.nt === 'string' && raw.nt ? { notes: truncate(raw.nt, 300) } : {}),
        updatedAtTs: Number(raw.uts || raw.ts) || Date.now(),
      },
    ];
    count++;
  }

  // Payables backup restore
  const payKeys = new Set(
    (next.payables || []).map(
      (x) => `${x.supplierName.trim().toLowerCase()}||${x.description.trim().toLowerCase()}||${x.amountUsd.toFixed(2)}`
    )
  );
  const payArr = Array.isArray(parsed.pay) ? parsed.pay : [];
  for (let i = 0; i < payArr.length; i++) {
    const raw = payArr[i];
    const supplierName = truncate(String(raw.sp || 'Proveedor').trim() || 'Proveedor', 80);
    const description = truncate(String(raw.d || 'Factura').trim() || 'Factura', 300);
    const amountUsd = Math.max(0, +parseNum(raw.a).toFixed(2));
    const key = `${supplierName.toLowerCase()}||${description.toLowerCase()}||${amountUsd.toFixed(2)}`;
    if (payKeys.has(key)) continue;
    payKeys.add(key);
    const ns = nowStr();
    const paidUsd = Math.max(0, +parseNum(raw.pd).toFixed(2));
    const st = raw.st === 'paid' ? 'paid' : raw.st === 'partial' ? 'partial' : 'pending';
    next.payables = [
      ...(next.payables || []),
      {
        id: makeDocId(`imp_pb_${i}`),
        ownerId,
        supplierName,
        ...(typeof raw.inv === 'string' && raw.inv ? { invoiceNo: truncate(raw.inv, 32) } : {}),
        description,
        amountUsd,
        paidUsd,
        ...(typeof raw.due === 'string' && raw.due ? { dueDate: truncate(raw.due, 16) } : {}),
        status: st,
        ...(typeof raw.nt === 'string' && raw.nt ? { notes: truncate(raw.nt, 300) } : {}),
        createdDateStr: truncate(String(raw.dt || ns.dt), 24),
      },
    ];
    count++;
  }

  // Shrinkage logs backup restore
  const shkKeys = new Set(
    (next.shrinkageLogs || []).map(
      (x) => `${x.ts}||${x.productName.trim().toLowerCase()}||${x.quantity}`
    )
  );
  const shkArr = Array.isArray(parsed.shk) ? parsed.shk : [];
  for (let i = 0; i < shkArr.length; i++) {
    const raw = shkArr[i];
    const ts = Number(raw.ts) || Date.now() - i * 1000;
    const productName = truncate(String(raw.pn || 'Producto').trim() || 'Producto', 100);
    const quantity = Math.max(0.001, +parseNum(raw.q).toFixed(3));
    const key = `${ts}||${productName.toLowerCase()}||${quantity}`;
    if (shkKeys.has(key)) continue;
    shkKeys.add(key);
    const ns = nowStr();
    const reasonRaw = String(raw.rs || raw.r || 'damaged');
    const reason: ShrinkageReason =
      reasonRaw === 'damaged' || reasonRaw === 'expired' || reasonRaw === 'internal' || reasonRaw === 'other'
        ? reasonRaw
        : reasonRaw === 'damage'
        ? 'damaged'
        : 'other';
    next.shrinkageLogs = [
      ...(next.shrinkageLogs || []),
      {
        id: makeDocId(`imp_shk_${i}`),
        ownerId,
        ts,
        dateStr: truncate(String(raw.dt || ns.dt), 24),
        timeStr: truncate(String(raw.tm || ns.tm), 16),
        ...(typeof raw.pid === 'string' && raw.pid ? { productId: truncate(raw.pid, 128) } : {}),
        productName,
        quantity,
        unit: normalizeUnitType(typeof raw.u === 'string' ? raw.u : 'Unid.'),
        costUsd: Math.max(0, +parseNum(raw.cs).toFixed(2)),
        reason,
        ...(typeof raw.nt === 'string' && raw.nt ? { notes: truncate(raw.nt, 300) } : {}),
        staffName: truncate(String(raw.sn || 'Admin'), 60),
        ...(typeof raw.sh === 'string' && raw.sh ? { staffShift: normalizeStaffShift(raw.sh) } : {}),
      },
    ];
    count++;
  }

  // Route loadouts backup restore
  const loadoutKeys = new Set(
    (next.routeLoadouts || []).map(
      (x) => `${x.openedAtTs}||${x.routeLabel.trim().toLowerCase()}||${x.totalLoadedUsd.toFixed(2)}`
    )
  );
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
    next.routeLoadouts = [
      ...(next.routeLoadouts || []),
      {
        id: makeDocId(`imp_rll_${i}`),
        ownerId,
        status: isClosed ? 'closed' : 'active',
        staffId: truncate(String(raw.sid || 'owner'), 128),
        staffName: truncate(String(raw.sn || 'Usuario'), 60),
        ...(typeof raw.sh === 'string' && raw.sh ? { staffShift: normalizeStaffShift(raw.sh) } : {}),
        routeLabel,
        openedAtTs,
        openedDateStr: truncate(String(raw.odt || ns.dt), 24),
        openedTimeStr: truncate(String(raw.otm || ns.tm), 16),
        items: Array.isArray(raw.it) ? raw.it : [],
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
      },
    ];
    count++;
  }

  const cbillKeys = new Set(
    (next.counterfeitBills || []).map((x) => `${x.denomination}||${x.serial.trim().toUpperCase()}`)
  );
  const cbillArr = Array.isArray(parsed.cbills) ? parsed.cbills : [];
  for (let i = 0; i < cbillArr.length; i++) {
    const raw = cbillArr[i];
    const serial = truncate(String(raw.sr || '').trim().toUpperCase(), 40);
    if (!serial) continue;
    const rawDenom = Number(raw.dn);
    const denomination: CounterfeitBillDenomination =
      rawDenom === 5 || rawDenom === 10 || rawDenom === 50 || rawDenom === 100 ? rawDenom : 20;
    const key = `${denomination}||${serial}`;
    if (cbillKeys.has(key)) continue;
    cbillKeys.add(key);
    const ns = nowStr();
    next.counterfeitBills = [
      ...(next.counterfeitBills || []),
      {
        id: makeDocId(`imp_cb_${i}`),
        ownerId,
        denomination,
        serial,
        ...(typeof raw.nt === 'string' && raw.nt ? { notes: truncate(raw.nt, 240) } : {}),
        reportedBy: truncate(String(raw.rb || 'Admin'), 60),
        ts: Number(raw.ts) || Date.now() - i * 1000,
        dateStr: truncate(String(raw.dt || ns.dt), 24),
      },
    ];
    count++;
  }

  next.inventory = sortInventoryByCategoryAndName(next.inventory);
  next.transactions.sort((a, b) => b.ts - a.ts);
  next.drawerSessions.sort((a, b) => b.openedAtTs - a.openedAtTs);
  next.routeLoadouts?.sort((a, b) => b.openedAtTs - a.openedAtTs);
  next.counterfeitBills?.sort((a, b) => b.ts - a.ts);

  return { snapshot: next, count };
}
