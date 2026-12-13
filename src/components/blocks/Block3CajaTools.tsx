import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  MessageCircle,
  Mic,
  MicOff,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  CounterfeitBillDenomination,
  CounterfeitBillRecord,
  InventoryItem,
} from '../../types';
import { buildWhatsappUrl } from '../../utils/invoiceUtils';

const DENOMINATIONS: CounterfeitBillDenomination[] = [5, 10, 20, 50, 100];

const SPANISH_NUM_WORDS: Record<string, number> = {
  un: 1,
  uno: 1,
  una: 1,
  medio: 0.5,
  media: 0.5,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  veinte: 20,
  treinta: 30,
};

function normalizeVoiceText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9.,\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set([
  'de',
  'del',
  'el',
  'la',
  'los',
  'las',
  'un',
  'una',
  'unos',
  'unas',
  'dame',
  'ponme',
  'pon',
  'agrega',
  'agregame',
  'agregale',
  'factura',
  'facturar',
  'buscar',
  'busca',
  'por',
  'favor',
  'con',
]);

function singularizeEs(token: string): string {
  if (token.length <= 3) return token;
  if (token.endsWith('es') && token.length > 4) return token.slice(0, -2);
  if (token.endsWith('s')) return token.slice(0, -1);
  return token;
}

export interface VoiceParsedMatch {
  items: Array<{ item: InventoryItem; qty: number }>;
  searchQuery: string;
}

export function parseVoiceDictation(
  transcript: string,
  inventory: InventoryItem[]
): VoiceParsedMatch {
  const normalized = normalizeVoiceText(transcript);
  if (!normalized) return { items: [], searchQuery: '' };

  const clauses = normalized
    .split(/[,;]+|\s+y\s+/)
    .map((c) => c.trim())
    .filter(Boolean);

  const matchedItems: Array<{ item: InventoryItem; qty: number }> = [];
  const unmatchedParts: string[] = [];

  for (const clause of clauses) {
    const words = clause.split(' ').filter(Boolean);
    if (!words.length) continue;

    let qty = 1;
    let hasExplicitQty = false;
    const filteredTokens: string[] = [];

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (!hasExplicitQty && i <= 1) {
        const numVal = Number(w.replace(',', '.'));
        if (Number.isFinite(numVal) && numVal > 0 && numVal <= 500) {
          qty = +numVal.toFixed(3);
          hasExplicitQty = true;
          continue;
        }
        if (w in SPANISH_NUM_WORDS) {
          qty = SPANISH_NUM_WORDS[w];
          hasExplicitQty = true;
          continue;
        }
      }
      if (!STOP_WORDS.has(w)) {
        filteredTokens.push(w);
      }
    }

    const queryText = filteredTokens.join(' ').trim();
    if (!queryText) continue;

    const queryWords = filteredTokens.map(singularizeEs).filter((t) => t.length >= 2);
    if (!queryWords.length) {
      unmatchedParts.push(queryText);
      continue;
    }

    let bestItem: InventoryItem | null = null;
    let bestScore = 0;

    for (const inv of inventory) {
      const normName = normalizeVoiceText(inv.name);
      const normCat = normalizeVoiceText(inv.category);
      const invWords = normName.split(' ').map(singularizeEs).filter(Boolean);

      let score = 0;
      if (normName === queryText) {
        score += 100;
      } else if (normName.includes(queryText)) {
        score += 65;
      }

      let tokenHits = 0;
      for (const qw of queryWords) {
        if (invWords.some((iw) => iw === qw)) {
          score += 24;
          tokenHits++;
        } else if (invWords.some((iw) => iw.includes(qw) || qw.includes(iw))) {
          score += 15;
          tokenHits++;
        } else if (normCat.includes(qw)) {
          score += 6;
        }
      }

      if (tokenHits > 0 && tokenHits === queryWords.length) {
        score += 18;
      }

      if (score > bestScore) {
        bestScore = score;
        bestItem = inv;
      }
    }

    if (bestItem && bestScore >= 24 && (hasExplicitQty || clauses.length > 1 || bestScore >= 65)) {
      const existing = matchedItems.find((m) => m.item.id === bestItem!.id);
      if (existing) {
        existing.qty = +(existing.qty + qty).toFixed(3);
      } else {
        matchedItems.push({ item: bestItem, qty });
      }
    } else {
      unmatchedParts.push(queryText);
    }
  }

  return {
    items: matchedItems,
    searchQuery: unmatchedParts[0] || (matchedItems.length === 0 ? transcript.trim() : ''),
  };
}

export async function compressReceiptPhotoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la foto del comprobante.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Archivo de imagen inválido.'));
      img.onload = () => {
        const maxSide = 900;
        let width = img.naturalWidth || img.width || 600;
        let height = img.naturalHeight || img.height || 600;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.max(1, Math.round((height * maxSide) / width));
            width = maxSide;
          } else {
            width = Math.max(1, Math.round((width * maxSide) / height));
            height = maxSide;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen en este dispositivo.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const attempts: Array<[string, number]> = [
          ['image/webp', 0.78],
          ['image/jpeg', 0.75],
          ['image/webp', 0.58],
          ['image/jpeg', 0.55],
          ['image/jpeg', 0.4],
        ];
        for (const [mime, quality] of attempts) {
          const out = canvas.toDataURL(mime, quality);
          if (out.length <= 135000) {
            resolve(out);
            return;
          }
        }
        reject(
          new Error('La imagen sigue siendo muy pesada. Toma la foto un poco más lejos o recórtala.')
        );
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceSearchButtonProps {
  onTranscript: (text: string) => void;
  onError: (msg: string) => void;
}

export const VoiceSearchButton: React.FC<VoiceSearchButtonProps> = ({
  onTranscript,
  onError,
}) => {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const handleToggle = () => {
    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      onError(
        'Tu navegador no soporta dictado por voz. Usa Chrome / Edge o Android para dictar productos.'
      );
      return;
    }

    try {
      const rec = new SR();
      rec.lang = 'es-VE';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.continuous = false;

      rec.onresult = (ev) => {
        const first = ev.results?.[0]?.[0]?.transcript || '';
        if (first.trim()) {
          onTranscript(first.trim());
        }
      };
      rec.onerror = (ev) => {
        setListening(false);
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          onError('Permiso de micrófono denegado. Habilítalo para usar la búsqueda por voz.');
        } else if (ev.error === 'no-speech') {
          onError('No se escuchó voz. Habla claro cerca del micrófono (ej. "2 harinas pan").');
        } else if (ev.error !== 'aborted') {
          onError('No se pudo completar el reconocimiento de voz.');
        }
      };
      rec.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      onError('No se pudo activar el micrófono en este dispositivo.');
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      title={listening ? 'Detener dictado' : 'Buscar / dictar por voz (ej. "2 harinas pan")'}
      aria-label={listening ? 'Detener búsqueda por voz' : 'Buscar productos por voz'}
      className={`min-h-[44px] min-w-[44px] px-2.5 rounded-xl inline-flex items-center justify-center transition-all shrink-0 border ${
        listening
          ? 'bg-red-600 text-white border-red-500 animate-pulse shadow-md'
          : 'theme-btn-outline'
      }`}
    >
      {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
    </button>
  );
};

interface CounterfeitBillsModalProps {
  bills: CounterfeitBillRecord[];
  isAdmin: boolean;
  staffName: string;
  onAddBill: (payload: {
    denomination: CounterfeitBillDenomination;
    serial: string;
    notes?: string;
  }) => Promise<void> | void;
  onDeleteBill: (billId: string) => Promise<void> | void;
  onClose: () => void;
}

export const CounterfeitBillsModal: React.FC<CounterfeitBillsModalProps> = ({
  bills,
  isAdmin,
  onAddBill,
  onDeleteBill,
  onClose,
}) => {
  const [searchSerial, setSearchSerial] = useState('');
  const [filterDenom, setFilterDenom] = useState<CounterfeitBillDenomination | 'all'>('all');
  const [newDenom, setNewDenom] = useState<CounterfeitBillDenomination>(20);
  const [newSerial, setNewSerial] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const normalizedQuery = searchSerial.trim().toUpperCase();

  const exactMatch = useMemo(() => {
    if (normalizedQuery.length < 4) return null;
    return (
      bills.find((b) => b.serial.trim().toUpperCase() === normalizedQuery) ||
      bills.find((b) => b.serial.trim().toUpperCase().includes(normalizedQuery)) ||
      null
    );
  }, [bills, normalizedQuery]);

  const filteredBills = useMemo(() => {
    return bills
      .filter((b) => (filterDenom === 'all' ? true : b.denomination === filterDenom))
      .filter((b) =>
        normalizedQuery ? b.serial.toUpperCase().includes(normalizedQuery) : true
      )
      .slice()
      .sort((a, b) => b.ts - a.ts);
  }, [bills, filterDenom, normalizedQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSerial = newSerial.trim().toUpperCase().replace(/\s+/g, '');
    if (cleanSerial.length < 4) {
      setFormError('Ingresa al menos 4 caracteres del serial del billete.');
      return;
    }
    const alreadyExists = bills.some(
      (b) => b.serial.trim().toUpperCase() === cleanSerial && b.denomination === newDenom
    );
    if (alreadyExists) {
      setFormError(`El serial ${cleanSerial} ($${newDenom}) ya está registrado.`);
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      await onAddBill({
        denomination: newDenom,
        serial: cleanSerial,
        notes: newNotes.trim() || undefined,
      });
      setNewSerial('');
      setNewNotes('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-lg max-h-[92vh] theme-modal rounded-t-3xl sm:rounded-2xl shadow-2xl border overflow-hidden flex flex-col">
        <div className="px-4 py-3 theme-modal-header flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Banknote className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">Control de Billetes Falsos / Sospechosos ($)</h3>
              <p className="text-[11px] text-slate-300 truncate">
                Verifica seriales antes de recibir divisas o reporta billetes dudosos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar control de billetes"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* Quick serial check */}
          <div className="surface-card rounded-xl p-3 space-y-2">
            <label className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              Verificar serial en lista negra del negocio
            </label>
            <input
              type="text"
              value={searchSerial}
              onChange={(e) => setSearchSerial(e.target.value.toUpperCase())}
              placeholder="Ej. ML45892014A (mín. 4 dígitos/letras)"
              className="w-full min-h-[42px] px-3 rounded-xl theme-input text-sm font-mono-num uppercase"
            />
            {normalizedQuery.length >= 4 && (
              exactMatch ? (
                <div className="rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs text-red-400 flex items-start gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                  <div>
                    ¡ALERTA! Serial coincidente: <span className="font-mono-num">{exactMatch.serial}</span>{' '}
                    (${exactMatch.denomination}) — Reportado el {exactMatch.dateStr} por{' '}
                    {exactMatch.reportedBy}.
                    {exactMatch.notes ? ` Nota: ${exactMatch.notes}` : ''}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-500 flex items-center gap-2 font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Serial no encontrado en los reportes locales/nube del negocio.</span>
                </div>
              )
            )}
          </div>

          {/* Add suspicious bill */}
          <form onSubmit={handleSubmit} className="surface-card rounded-xl p-3 space-y-2.5">
            <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-amber-500" />
              Reportar nuevo billete sospechoso o falso
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DENOMINATIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setNewDenom(d)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold font-mono-num border transition-colors ${
                    newDenom === d
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'theme-btn-outline'
                  }`}
                >
                  ${d}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={newSerial}
                onChange={(e) => setNewSerial(e.target.value.toUpperCase())}
                placeholder="Serial completo del billete"
                className="min-h-[40px] px-3 rounded-xl theme-input text-xs font-mono-num uppercase"
              />
              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Motivo / detalle (ej. papel liso, tinta)"
                maxLength={200}
                className="min-h-[40px] px-3 rounded-xl theme-input text-xs"
              />
            </div>
            {formError && <p className="text-[11px] text-red-400 font-medium">{formError}</p>}
            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[40px] rounded-xl bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 disabled:opacity-50 transition-colors"
            >
              {submitting ? 'Guardando reporte…' : `Registrar Serial Sospechoso ($${newDenom})`}
            </button>
          </form>

          {/* List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-[var(--text-primary)]">
                Historial reportado ({filteredBills.length})
              </span>
              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => setFilterDenom('all')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold border ${
                    filterDenom === 'all'
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'theme-btn-outline'
                  }`}
                >
                  Todos
                </button>
                {DENOMINATIONS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setFilterDenom(d)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold font-mono-num border ${
                      filterDenom === d
                        ? 'bg-blue-600 text-white border-blue-500'
                        : 'theme-btn-outline'
                    }`}
                  >
                    ${d}
                  </button>
                ))}
              </div>
            </div>

            {filteredBills.length === 0 ? (
              <p className="text-xs text-[var(--text-secondary)] text-center py-4 surface-card rounded-xl">
                No hay billetes sospechosos registrados con este filtro.
              </p>
            ) : (
              <ul className="space-y-1.5 max-h-[200px] overflow-y-auto">
                {filteredBills.map((b) => (
                  <li
                    key={b.id}
                    className="surface-card rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-bold font-mono-num text-[11px]">
                          ${b.denomination}
                        </span>
                        <span className="font-mono-num font-bold text-[var(--text-primary)] truncate">
                          {b.serial}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                        {b.dateStr} · Por {b.reportedBy}
                        {b.notes ? ` · ${b.notes}` : ''}
                      </p>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => void onDeleteBill(b.id)}
                        title="Eliminar registro (Solo Admin)"
                        aria-label={`Eliminar serial ${b.serial}`}
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface DiscreetPanicModalProps {
  businessName: string;
  staffName: string;
  emergencyPhone?: string;
  onConfirmPanicAlert: (note: string) => Promise<void> | void;
  onClose: () => void;
}

export const DiscreetPanicModal: React.FC<DiscreetPanicModalProps> = ({
  businessName,
  staffName,
  emergencyPhone,
  onConfirmPanicAlert,
  onClose,
}) => {
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);

  const whatsappUrl = useMemo(() => {
    const msg = [
      `Aviso discreto desde mostrador — ${businessName}`,
      `Personal en turno: ${staffName}`,
      note.trim() ? `Detalle: ${note.trim()}` : 'Se solicita apoyo/revisión inmediata en caja.',
    ].join('\n');
    return buildWhatsappUrl(emergencyPhone, msg);
  }, [businessName, staffName, emergencyPhone, note]);

  const handleConfirm = async () => {
    setSending(true);
    try {
      await onConfirmPanicAlert(note.trim());
      setSent(true);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm theme-modal rounded-2xl shadow-2xl border overflow-hidden">
        <div className="px-4 py-3 theme-modal-header flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="w-4 h-4 text-slate-300 shrink-0" />
            <h3 className="text-sm font-bold truncate">Verificación de Seguridad (Discreta)</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {!sent ? (
            <>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Esta acción registra un aviso silencioso en la auditoría privada del dueño (sin alarmas sonoras ni luces llamativas en pantalla).
              </p>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={180}
                placeholder="Nota breve opcional (ej. cliente sospechoso, billete dudoso)"
                className="w-full min-h-[40px] px-3 rounded-xl theme-input text-xs"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 min-h-[42px] rounded-xl theme-btn-outline text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleConfirm()}
                  className="flex-1 min-h-[42px] rounded-xl bg-slate-800 text-white text-xs font-bold hover:bg-slate-700 disabled:opacity-50 transition-colors"
                >
                  {sending ? 'Registrando…' : 'Confirmar Aviso Silencioso'}
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-500 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Aviso silencioso registrado para el administrador.</span>
              </div>
              {emergencyPhone ? (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onClose}
                  className="w-full min-h-[42px] rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 inline-flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Enviar mensaje silencioso por WhatsApp</span>
                </a>
              ) : (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Tip: configura un &quot;Teléfono de Emergencia / Alertas&quot; en Ajustes → Perfil Fiscal para habilitar envío directo por WhatsApp.
                </p>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[40px] rounded-xl theme-btn-outline text-xs font-semibold"
              >
                Volver a Caja
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
