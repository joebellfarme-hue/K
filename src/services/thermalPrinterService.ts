import { ThermalPaperWidth } from '../types';
import { formatNum, formatUsd, getShiftShortLabel } from '../utils/format';
import { DailyClosingReport, ResolvedInvoiceData } from '../utils/invoiceUtils';
import { InvoiceCurrencyView } from '../utils/pdfExport';

const PRINTER_PREFS_KEY = 'mi_negocio_printer_prefs';

export interface ThermalPrinterPrefs {
  paperWidth: ThermalPaperWidth;
  deviceName: string;
}

export interface ThermalPrinterStatus {
  supported: boolean;
  connected: boolean;
  deviceName: string;
  paperWidth: ThermalPaperWidth;
}

const DEFAULT_PREFS: ThermalPrinterPrefs = {
  paperWidth: 58,
  deviceName: '',
};

const PRINTER_SERVICE_UUIDS = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
];

const PREFERRED_CHAR_UUIDS = [
  '00002af1-0000-1000-8000-00805f9b34fb',
  '49535343-8841-43f4-a8d4-ecbe34729bb3',
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
  '0000ffe1-0000-1000-8000-00805f9b34fb',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  '0000ae01-0000-1000-8000-00805f9b34fb',
];

interface BleDeviceLike {
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<BleServerLike>;
    disconnect: () => void;
  };
  addEventListener: (event: string, listener: () => void) => void;
  removeEventListener?: (event: string, listener: () => void) => void;
}

interface BleServerLike {
  getPrimaryServices: () => Promise<BleServiceLike[]>;
}

interface BleServiceLike {
  uuid: string;
  getCharacteristics: () => Promise<BleCharacteristicLike[]>;
}

interface BleCharacteristicLike {
  uuid: string;
  properties: {
    write: boolean;
    writeWithoutResponse: boolean;
  };
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

let activeDevice: BleDeviceLike | null = null;
let activeCharacteristic: BleCharacteristicLike | null = null;
const statusListeners = new Set<(st: ThermalPrinterStatus) => void>();

export function getThermalPrinterPrefs(): ThermalPrinterPrefs {
  try {
    const raw = localStorage.getItem(PRINTER_PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    return {
      paperWidth: parsed.paperWidth === 80 ? 80 : 58,
      deviceName: typeof parsed.deviceName === 'string' ? parsed.deviceName : '',
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function setThermalPrinterWidth(width: ThermalPaperWidth): ThermalPrinterStatus {
  const prev = getThermalPrinterPrefs();
  const next: ThermalPrinterPrefs = { ...prev, paperWidth: width };
  try {
    localStorage.setItem(PRINTER_PREFS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  const status = getThermalPrinterStatus();
  emitStatus(status);
  return status;
}

function saveDeviceName(name: string) {
  const prev = getThermalPrinterPrefs();
  try {
    localStorage.setItem(
      PRINTER_PREFS_KEY,
      JSON.stringify({ ...prev, deviceName: name })
    );
  } catch {
    // ignore
  }
}

export function isWebBluetoothSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof (navigator as unknown as { bluetooth?: { requestDevice?: unknown } }).bluetooth?.requestDevice === 'function'
  );
}

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent || '');
}

export function getThermalPrinterStatus(): ThermalPrinterStatus {
  const prefs = getThermalPrinterPrefs();
  const connected = Boolean(activeDevice?.gatt?.connected && activeCharacteristic);
  return {
    supported: isWebBluetoothSupported(),
    connected,
    deviceName: connected && activeDevice?.name ? activeDevice.name : prefs.deviceName,
    paperWidth: prefs.paperWidth,
  };
}

function emitStatus(st: ThermalPrinterStatus) {
  statusListeners.forEach((fn) => fn(st));
}

export function subscribeThermalPrinterStatus(
  fn: (st: ThermalPrinterStatus) => void
): () => void {
  statusListeners.add(fn);
  fn(getThermalPrinterStatus());
  return () => {
    statusListeners.delete(fn);
  };
}

const onBleDisconnected = () => {
  activeCharacteristic = null;
  emitStatus(getThermalPrinterStatus());
};

export async function connectThermalBluetoothPrinter(): Promise<{
  ok: boolean;
  deviceName?: string;
  reason?: 'unsupported' | 'cancelled' | 'no-characteristic' | 'error';
  message: string;
}> {
  if (!isWebBluetoothSupported()) {
    return {
      ok: false,
      reason: 'unsupported',
      message: 'Este navegador no soporta Web Bluetooth directo. Usa Chrome en Android o RawBT.',
    };
  }

  try {
    const bt = (navigator as unknown as {
      bluetooth: {
        requestDevice: (opts: {
          acceptAllDevices?: boolean;
          optionalServices?: string[];
        }) => Promise<BleDeviceLike>;
      };
    }).bluetooth;

    const device = await bt.requestDevice({
      acceptAllDevices: true,
      optionalServices: PRINTER_SERVICE_UUIDS,
    });

    if (activeDevice && activeDevice.gatt?.connected) {
      try {
        activeDevice.removeEventListener?.('gattserverdisconnected', onBleDisconnected);
        activeDevice.gatt.disconnect();
      } catch {
        // ignore
      }
    }

    if (!device.gatt) {
      return { ok: false, reason: 'error', message: 'La impresora seleccionada no expone puerto GATT BLE.' };
    }

    const server = await device.gatt.connect();
    const services = await server.getPrimaryServices();

    let foundChar: BleCharacteristicLike | null = null;
    for (const svc of services) {
      try {
        const chars = await svc.getCharacteristics();
        for (const pref of PREFERRED_CHAR_UUIDS) {
          const hit = chars.find(
            (c) =>
              c.uuid.toLowerCase() === pref &&
              (c.properties.writeWithoutResponse || c.properties.write)
          );
          if (hit) {
            foundChar = hit;
            break;
          }
        }
        if (foundChar) break;
        const anyWritable = chars.find(
          (c) => c.properties.writeWithoutResponse || c.properties.write
        );
        if (anyWritable) {
          foundChar = anyWritable;
        }
      } catch {
        // continue scanning services
      }
    }

    if (!foundChar) {
      device.gatt.disconnect();
      return {
        ok: false,
        reason: 'no-characteristic',
        message: 'La impresora conectó pero no expuso canal de escritura BLE (algunas solo usan Bluetooth Clásico / RawBT).',
      };
    }

    activeDevice = device;
    activeCharacteristic = foundChar;
    device.addEventListener('gattserverdisconnected', onBleDisconnected);
    const name = device.name || 'Impresora Térmica';
    saveDeviceName(name);
    emitStatus(getThermalPrinterStatus());
    return {
      ok: true,
      deviceName: name,
      message: `Impresora conectada: ${name}`,
    };
  } catch (err) {
    if (err instanceof Error && (err.name === 'NotFoundError' || err.name === 'AbortError')) {
      return { ok: false, reason: 'cancelled', message: 'Selección de impresora cancelada.' };
    }
    return {
      ok: false,
      reason: 'error',
      message: err instanceof Error ? err.message : 'No se pudo conectar la impresora Bluetooth.',
    };
  }
}

export function disconnectThermalBluetoothPrinter(): void {
  if (activeDevice?.gatt?.connected) {
    try {
      activeDevice.gatt.disconnect();
    } catch {
      // ignore
    }
  }
  activeCharacteristic = null;
  activeDevice = null;
  emitStatus(getThermalPrinterStatus());
}

function escPosSafe(input: string): string {
  return (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[•·]/g, '-')
    .replace(/[—–]/g, '-')
    .replace(/×/g, 'x')
    .replace(/…/g, '...')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\n]/g, '');
}

function wrapText(text: string, cols: number): string[] {
  const clean = escPosSafe(text).trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (w.length > cols) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < w.length; i += cols) {
        lines.push(w.slice(i, i + cols));
      }
      continue;
    }
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= cols) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function kvLine(left: string, right: string, cols: number): string {
  const l = escPosSafe(left);
  const r = escPosSafe(right);
  if (l.length + r.length + 1 <= cols) {
    return l + ' '.repeat(cols - l.length - r.length) + r;
  }
  const maxL = Math.max(4, cols - r.length - 1);
  return l.slice(0, maxL) + ' ' + r;
}

class EscPosBuilder {
  private bytes: number[] = [];
  public readonly cols: number;

  constructor(widthMm: ThermalPaperWidth) {
    this.cols = widthMm === 80 ? 42 : 32;
    this.raw([0x1b, 0x40]); // ESC @ Initialize
  }

  raw(arr: number[]) {
    for (const b of arr) this.bytes.push(b & 0xff);
    return this;
  }

  align(mode: 'left' | 'center' | 'right') {
    const val = mode === 'center' ? 1 : mode === 'right' ? 2 : 0;
    return this.raw([0x1b, 0x61, val]);
  }

  bold(on: boolean) {
    return this.raw([0x1b, 0x45, on ? 1 : 0]);
  }

  size(doubleHeight: boolean, doubleWidth = false) {
    const val = (doubleHeight ? 0x01 : 0x00) | (doubleWidth ? 0x10 : 0x00);
    return this.raw([0x1d, 0x21, val]);
  }

  line(txt = '') {
    const clean = escPosSafe(txt);
    for (let i = 0; i < clean.length; i++) {
      this.bytes.push(clean.charCodeAt(i) & 0x7f);
    }
    this.bytes.push(0x0a);
    return this;
  }

  wrapped(txt: string, indent = '') {
    const lines = wrapText(txt, Math.max(8, this.cols - indent.length));
    for (const l of lines) this.line(indent + l);
    return this;
  }

  kv(left: string, right: string, boldVal = false) {
    if (boldVal) this.bold(true);
    this.line(kvLine(left, right, this.cols));
    if (boldVal) this.bold(false);
    return this;
  }

  dash() {
    return this.line('-'.repeat(this.cols));
  }

  eq() {
    return this.line('='.repeat(this.cols));
  }

  feedAndCut() {
    this.raw([0x1b, 0x64, 0x04]); // Feed 4 lines
    this.raw([0x1d, 0x56, 0x42, 0x00]); // GS V B 0 Partial cut
    return this;
  }

  execIf(cond: boolean, fn: () => void) {
    if (cond) fn();
    return this;
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.bytes);
  }
}

export function buildEscPosTestBytes(
  businessName: string,
  widthMm: ThermalPaperWidth
): Uint8Array {
  const b = new EscPosBuilder(widthMm);
  b.align('center')
    .bold(true)
    .size(true, false)
    .line(businessName.toUpperCase())
    .size(false, false)
    .bold(false)
    .line(`PRUEBA DE IMPRESION ${widthMm}MM`)
    .eq()
    .align('left')
    .line(`Columnas activas: ${b.cols} caracteres`)
    .kv('Estado Bluetooth:', 'OK')
    .kv('Formato papel:', `${widthMm} mm`)
    .dash()
    .align('center')
    .line('Listo para imprimir tickets!')
    .feedAndCut();
  return b.toUint8Array();
}

export function buildEscPosInvoiceBytes(
  inv: ResolvedInvoiceData,
  widthMm: ThermalPaperWidth,
  currencyView: InvoiceCurrencyView = 'BOTH'
): Uint8Array {
  const b = new EscPosBuilder(widthMm);
  const cols = b.cols;

  b.align('center')
    .bold(true)
    .size(true, false)
    .wrapped(inv.businessName.toUpperCase())
    .size(false, false)
    .bold(false);

  if (inv.fiscal.rif) b.wrapped(`RIF: ${inv.fiscal.rif}`);
  if (inv.fiscal.address) b.wrapped(inv.fiscal.address);
  if (inv.fiscal.phone) b.wrapped(`Tlf: ${inv.fiscal.phone}`);

  b.dash()
    .bold(true)
    .line(`${inv.type === 'income' ? 'FACTURA' : 'COMPROBANTE'} #: ${inv.invoiceNo}`)
    .bold(false)
    .line(`Control: ${inv.controlNo} | ${inv.condition.toUpperCase()}`)
    .align('left')
    .line(`Fecha: ${inv.dateStr}  Hora: ${inv.timeStr}`)
    .wrapped(
      `Cajero: ${inv.staffName}${inv.staffShift ? ` (${getShiftShortLabel(inv.staffShift)})` : ''}`
    )
    .wrapped(`Cliente: ${inv.clientName}`)
    .execIf(Boolean(inv.clientRif), () => b.wrapped(`Ced/RIF: ${inv.clientRif}`))
    .execIf(Boolean(inv.clientPhone), () => b.wrapped(`Tlf: ${inv.clientPhone}`))
    .eq()
    .bold(true)
    .kv('CANT x ARTICULO', currencyView === 'BS' ? 'TOTAL Bs' : 'TOTAL')
    .bold(false)
    .dash();

  for (const l of inv.lines) {
    const qStr = formatNum(l.qty, l.qty % 1 !== 0 ? 2 : 0);
    const totalStr =
      currencyView === 'BS'
        ? `${formatNum(l.subtotal * inv.rate, 2)} Bs`
        : formatUsd(l.subtotal);
    const unitStr =
      currencyView === 'BS'
        ? `${formatNum(l.unitPrice * inv.rate, 2)} Bs`
        : formatUsd(l.unitPrice);

    b.wrapped(l.name);
    b.kv(`  ${qStr} ${l.unit} x ${unitStr}`, totalStr);
    if (currencyView === 'BOTH') {
      b.align('right').line(`${formatNum(l.subtotal * inv.rate, 2)} Bs`).align('left');
    }
  }

  b.dash();
  if (inv.ivaPercent > 0) {
    b.kv('Subtotal:', formatUsd(inv.subtotalUsd));
    b.kv(`IVA (${formatNum(inv.ivaPercent, 2)}%):`, formatUsd(inv.ivaUsd));
  }
  b.size(true, false);
  if (currencyView !== 'BS') {
    b.kv('TOTAL USD:', formatUsd(inv.totalUsd), true);
  }
  if (currencyView !== 'USD') {
    b.kv('TOTAL Bs:', `${formatNum(inv.totalBs, 2)} Bs`, true);
  }
  b.size(false, false);
  b.kv('Tasa ref.:', `${formatNum(inv.rate, 2)} Bs/$`);

  b.dash().bold(true).line('FORMA DE PAGO:').bold(false);
  for (const p of inv.payments) {
    const valStr =
      p.currency === 'VES'
        ? `${formatNum(p.enteredAmount, 2)} Bs`
        : formatUsd(p.amountUsd);
    b.kv(`- ${p.method}${p.reference ? ` #${p.reference}` : ''}`, valStr);
  }
  if (inv.receivedUsd > 0) {
    b.kv('Recibido eq.:', formatUsd(inv.receivedUsd));
  }
  if (inv.changeUsd > 0) {
    b.kv('Vuelto/Cambio:', `${formatUsd(inv.changeUsd)}`, true);
    if (inv.changePayments && inv.changePayments.length > 0) {
      for (const ch of inv.changePayments) {
        const val =
          ch.currency === 'VES'
            ? `${formatNum(ch.enteredAmount, 2)} Bs`
            : formatUsd(ch.amountUsd);
        b.kv(`  > ${ch.method}${ch.reference ? ` #${ch.reference}` : ''}`, val);
      }
    } else if (cols >= 40) {
      b.kv('Vuelto en Bs:', `${formatNum(inv.changeUsd * inv.rate, 2)} Bs`);
    }
  }

  b.dash().align('center');
  if (inv.fiscal.footerNote) b.wrapped(inv.fiscal.footerNote);
  b.line('Gracias por preferirnos').feedAndCut();
  return b.toUint8Array();
}

export function buildEscPosClosingBytes(
  report: DailyClosingReport,
  widthMm: ThermalPaperWidth
): Uint8Array {
  const b = new EscPosBuilder(widthMm);

  b.align('center')
    .bold(true)
    .size(true, false)
    .wrapped(report.businessName.toUpperCase())
    .size(false, false)
    .line('CIERRE / CUADRE DE CAJA')
    .bold(false)
    .wrapped(`Periodo: ${report.periodLabel}`)
    .line(`${report.generatedDateStr} ${report.generatedTimeStr}`)
    .wrapped(`Por: ${report.generatedBy}`)
    .eq()
    .align('left')
    .kv(`Ingresos (${report.saleCount}):`, formatUsd(report.incomeUsd), true)
    .kv('Ingresos Bs:', `${formatNum(report.incomeBs, 2)} Bs`)
    .kv(`Egresos (${report.expenseCount}):`, `-${formatUsd(report.expenseUsd)}`)
    .kv('Egresos Bs:', `-${formatNum(report.expenseBs, 2)} Bs`)
    .kv('BALANCE CAJA:', formatUsd(report.balanceUsd), true)
    .kv('BALANCE Bs:', `${formatNum(report.balanceBs, 2)} Bs`)
    .kv('GANANCIA EST.:', formatUsd(report.profitUsd), true);

  if (report.paymentBreakdown.length > 0) {
    b.dash().bold(true).line('MEDIOS DE PAGO:').bold(false);
    for (const p of report.paymentBreakdown) {
      const val =
        p.method === 'Efectivo (Bs)' ||
        p.method === 'Pago Móvil' ||
        p.method === 'Biopago' ||
        p.method === 'Punto de Venta' ||
        p.method === 'Transferencia'
          ? `${formatNum(p.netBs, 2)} Bs`
          : formatUsd(p.netUsd);
      b.kv(`${p.method} (${p.count})`, val);
    }
  }

  if (report.arqueo) {
    const a = report.arqueo;
    b.eq().bold(true).line('ARQUEO DE GAVETA:').bold(false);
    b.kv('Fondo rec. USD:', formatUsd(a.openingCashUsd));
    b.kv('Fondo rec. Bs:', `${formatNum(a.openingCashBs, 2)} Bs`);
    if (a.withdrawalsUsd > 0 || a.withdrawalsBs > 0) {
      b.kv('Retiros USD:', `-${formatUsd(a.withdrawalsUsd)}`);
      b.kv('Retiros Bs:', `-${formatNum(a.withdrawalsBs, 2)} Bs`);
    }
    b.dash();
    b.kv('USD Esperado:', formatUsd(a.expectedCashUsd));
    b.kv('USD Entregado:', formatUsd(a.declaredCashUsd), true);
    b.kv(
      'Dif. USD:',
      Math.abs(a.diffUsd) < 0.01 ? 'CUADRADO' : `${a.diffUsd >= 0 ? '+' : '-'}${formatUsd(Math.abs(a.diffUsd))}`,
      true
    );
    b.kv('Bs Esperado:', `${formatNum(a.expectedCashBs, 2)} Bs`);
    b.kv('Bs Entregado:', `${formatNum(a.declaredCashBs, 2)} Bs`, true);
    b.kv(
      'Dif. Bs:',
      Math.abs(a.diffBs) < 0.01 ? 'CUADRADO' : `${a.diffBs >= 0 ? '+' : '-'}${formatNum(Math.abs(a.diffBs), 2)} Bs`,
      true
    );
    b.kv(`POS (${a.declaredPosCount} lotes):`, `${formatNum(a.declaredPosBs, 2)} Bs`);
    if (a.notes) b.wrapped(`Nota: ${a.notes}`);
  }

  b.dash().align('center').line('Fin del reporte de cierre').feedAndCut();
  return b.toUint8Array();
}


export async function writeEscPosBytesToBluetooth(bytes: Uint8Array): Promise<{
  ok: boolean;
  reason?: 'not-connected' | 'error';
  message: string;
}> {
  if (!activeDevice?.gatt?.connected || !activeCharacteristic) {
    return {
      ok: false,
      reason: 'not-connected',
      message: 'No hay impresora Bluetooth conectada.',
    };
  }

  try {
    const ch = activeCharacteristic;
    const chunkSize = 96;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.slice(i, i + chunkSize);
      if (ch.properties.writeWithoutResponse && ch.writeValueWithoutResponse) {
        await ch.writeValueWithoutResponse(slice);
      } else if (ch.writeValueWithResponse) {
        await ch.writeValueWithResponse(slice);
      } else if (ch.writeValue) {
        await ch.writeValue(slice);
      } else {
        throw new Error('Característica Bluetooth sin método de escritura compatible.');
      }
      if (i + chunkSize < bytes.length) {
        await new Promise((r) => setTimeout(r, 20));
      }
    }
    return { ok: true, message: 'Impresión enviada por Bluetooth.' };
  } catch (err) {
    return {
      ok: false,
      reason: 'error',
      message: err instanceof Error ? err.message : 'Fallo al enviar datos a la impresora Bluetooth.',
    };
  }
}

export function triggerRawBtPrint(bytes: Uint8Array): boolean {
  try {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(bin);
    const a = document.createElement('a');
    a.href = `rawbt:base64,${base64}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
}
