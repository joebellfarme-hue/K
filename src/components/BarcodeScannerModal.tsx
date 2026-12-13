import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Flashlight,
  Keyboard,
  Minus,
  Plus,
  ScanLine,
  ShoppingCart,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { InventoryItem } from '../types';
import { formatBs, formatNum, formatUsd } from '../utils/format';
import { ProductThumbnail } from './ProductIconBadge';

export interface BatchScannedLine {
  code: string;
  product?: InventoryItem;
  quantity: number;
}

interface BarcodeScannerModalProps {
  title?: string;
  subtitle?: string;
  onDetected?: (code: string) => void;
  batchMode?: boolean;
  inventory?: InventoryItem[];
  rate?: number;
  onConfirmBatch?: (items: BatchScannedLine[]) => void;
  onClose: () => void;
}

interface NativeBarcodeDetector {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
}

const SCAN_COOLDOWN_MS = 1800;

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  title = 'Escanear Código de Barras',
  subtitle = 'Apunta la cámara trasera al código de barras o QR del producto.',
  onDetected,
  batchMode = false,
  inventory = [],
  rate = 0,
  onConfirmBatch,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const detectedRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastScanTimeRef = useRef<Map<string, number>>(new Map());
  const bannerTimerRef = useRef<number | null>(null);

  // Keep fresh props in refs so camera effect never restarts
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const batchModeRef = useRef(batchMode);
  batchModeRef.current = batchMode;
  const inventoryRef = useRef(inventory);
  inventoryRef.current = inventory;

  const [manualCode, setManualCode] = useState('');
  const [camError, setCamError] = useState<string | null>(null);
  const [camReady, setCamReady] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const [scannedQueue, setScannedQueue] = useState<BatchScannedLine[]>([]);
  const [scanBanner, setScanBanner] = useState<{ text: string; ok: boolean } | null>(null);
  const [cooldownProgress, setCooldownProgress] = useState<{ ratio: number; secondsLeft: number } | null>(null);
  const cooldownRafRef = useRef<number | null>(null);

  const playScanFeedback = (found: boolean) => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(found ? 75 : [35, 45, 35]);
      }
    } catch {
      // ignore vibration restriction
    }

    if (!soundEnabledRef.current) return;

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = found ? 'sine' : 'triangle';

      if (found) {
        osc.frequency.setValueAtTime(1046.5, now);
        osc.frequency.setValueAtTime(1318.5, now + 0.045);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.14, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.12);
      } else {
        osc.frequency.setValueAtTime(340, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.1, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.15);
      }
    } catch {
      // ignore Web Audio errors on restricted devices
    }
  };

  const triggerCooldownRing = () => {
    if (cooldownRafRef.current !== null) {
      window.cancelAnimationFrame(cooldownRafRef.current);
      cooldownRafRef.current = null;
    }
    const startMs = performance.now();
    const tick = (nowMs: number) => {
      const elapsed = nowMs - startMs;
      if (elapsed >= SCAN_COOLDOWN_MS) {
        setCooldownProgress(null);
        cooldownRafRef.current = null;
        return;
      }
      const remaining = SCAN_COOLDOWN_MS - elapsed;
      setCooldownProgress({
        ratio: Math.max(0, Math.min(1, remaining / SCAN_COOLDOWN_MS)),
        secondsLeft: +(remaining / 1000).toFixed(1),
      });
      cooldownRafRef.current = window.requestAnimationFrame(tick);
    };
    setCooldownProgress({ ratio: 1, secondsLeft: 1.8 });
    cooldownRafRef.current = window.requestAnimationFrame(tick);
  };

  const showTransientBanner = (text: string, ok: boolean) => {
    setScanBanner({ text, ok });
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setScanBanner(null);
    }, 1800);
  };

  const emitCode = (raw: string, fromManual = false) => {
    const clean = raw.trim();
    if (!clean) return;

    if (!batchModeRef.current) {
      if (detectedRef.current) return;
      detectedRef.current = true;
      playScanFeedback(true);
      try {
        controlsRef.current?.stop();
      } catch {
        // ignore
      }
      try {
        streamRef.current?.getTracks().forEach((t) => t.stop());
      } catch {
        // ignore
      }
      onDetectedRef.current?.(clean);
      return;
    }

    const key = clean.toLowerCase();
    if (!fromManual) {
      const now = Date.now();
      const last = lastScanTimeRef.current.get(key) || 0;
      if (now - last < SCAN_COOLDOWN_MS) return;
      lastScanTimeRef.current.set(key, now);
      triggerCooldownRing();
    }

    const matchedProduct = inventoryRef.current.find(
      (item) => (item.barcode || '').trim().toLowerCase() === key
    );

    playScanFeedback(Boolean(matchedProduct));
    if (matchedProduct) {
      showTransientBanner(
        `+1 ${matchedProduct.name} (${formatUsd(matchedProduct.salePrice)})`,
        true
      );
    } else {
      showTransientBanner(`Código ${clean} no encontrado en inventario`, false);
    }

    setScannedQueue((prev) => {
      const existingIdx = prev.findIndex((entry) => entry.code.toLowerCase() === key);
      if (existingIdx >= 0) {
        const updated = [...prev];
        const target = updated[existingIdx];
        const nextEntry: BatchScannedLine = {
          ...target,
          product: matchedProduct || target.product,
          quantity: +(target.quantity + 1).toFixed(3),
        };
        updated.splice(existingIdx, 1);
        return [nextEntry, ...updated];
      }
      return [{ code: clean, product: matchedProduct, quantity: 1 }, ...prev];
    });
  };

  useEffect(() => {
    let active = true;
    let detectorTimer: number | null = null;

    const cleanup = () => {
      active = false;
      if (detectorTimer !== null) {
        window.clearTimeout(detectorTimer);
        detectorTimer = null;
      }
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = null;
      }
      if (cooldownRafRef.current !== null) {
        window.cancelAnimationFrame(cooldownRafRef.current);
        cooldownRafRef.current = null;
      }
      try {
        controlsRef.current?.stop();
      } catch {
        // ignore
      }
      controlsRef.current = null;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };

    const startCamera = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCamError(
          'La cámara no está disponible en este navegador o requiere conexión segura (HTTPS). Puedes escribir o escanear con pistola USB abajo.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === 'function') {
          const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          if (caps && caps.torch) {
            setTorchSupported(true);
          }
        }

        const videoEl = videoRef.current;
        if (!videoEl) return;

        // Check native BarcodeDetector fast path first
        const BDClass = (window as unknown as {
          BarcodeDetector?: new (opts?: { formats?: string[] }) => NativeBarcodeDetector;
        }).BarcodeDetector;

        if (BDClass) {
          try {
            const detector = new BDClass({
              formats: [
                'ean_13',
                'ean_8',
                'upc_a',
                'upc_e',
                'code_128',
                'code_39',
                'itf',
                'qr_code',
              ],
            });
            videoEl.srcObject = stream;
            await videoEl.play();
            if (!active) return;
            setCamReady(true);

            const tickNative = async () => {
              if (!active || (!batchModeRef.current && detectedRef.current)) return;
              if (videoEl.readyState >= 2) {
                try {
                  const codes = await detector.detect(videoEl);
                  const hit = codes.find((c) => typeof c.rawValue === 'string' && c.rawValue.trim());
                  if (hit?.rawValue) {
                    emitCode(hit.rawValue, false);
                    if (!batchModeRef.current) return;
                  }
                } catch {
                  // ignore frame decode error
                }
              }
              if (active && (batchModeRef.current || !detectedRef.current)) {
                detectorTimer = window.setTimeout(() => void tickNative(), 180);
              }
            };
            detectorTimer = window.setTimeout(() => void tickNative(), 250);
            return;
          } catch {
            // Fall through to @zxing/browser universal decoder
          }
        }

        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromStream(stream, videoEl, (result) => {
          if (!active || (!batchModeRef.current && detectedRef.current)) return;
          if (result) {
            const txt = result.getText();
            if (txt && txt.trim()) {
              emitCode(txt, false);
            }
          }
        });
        controlsRef.current = controls;
        if (active) setCamReady(true);
      } catch (err) {
        if (!active) return;
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Permiso de cámara denegado. Habilita la cámara o escribe/escanea el código abajo.'
            : 'No se pudo iniciar la cámara en este equipo. Puedes ingresar el código manualmente o usar pistola lectora abajo.';
        setCamError(msg);
      }
    };

    void startCamera();

    return cleanup;
  }, []);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // ignore if unsupported dynamically
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    emitCode(manualCode, true);
    if (batchMode) {
      setManualCode('');
    }
  };

  const handleAdjustQueueQty = (code: string, delta: number) => {
    setScannedQueue((prev) =>
      prev
        .map((entry) => {
          if (entry.code !== code) return entry;
          const nextQty = +(entry.quantity + delta).toFixed(3);
          return { ...entry, quantity: nextQty };
        })
        .filter((entry) => entry.quantity > 0)
    );
  };

  const handleRemoveQueueItem = (code: string) => {
    setScannedQueue((prev) => prev.filter((entry) => entry.code !== code));
  };

  const batchSummary = useMemo(() => {
    const valid = scannedQueue.filter((item) => Boolean(item.product));
    const totalUnits = +valid.reduce((sum, item) => sum + item.quantity, 0).toFixed(3);
    const totalUsd = +valid
      .reduce((sum, item) => sum + (item.product?.salePrice || 0) * item.quantity, 0)
      .toFixed(2);
    const unknownCount = scannedQueue.length - valid.length;
    return {
      validCount: valid.length,
      totalUnits,
      totalUsd,
      unknownCount,
      valid,
    };
  }, [scannedQueue]);

  const handleConfirm = () => {
    if (!batchMode || !onConfirmBatch) return;
    if (batchSummary.valid.length === 0) return;
    try {
      controlsRef.current?.stop();
    } catch {
      // ignore
    }
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
    onConfirmBatch(batchSummary.valid);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md max-h-[94vh] theme-modal rounded-t-3xl sm:rounded-2xl shadow-2xl border overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 theme-modal-header flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Camera className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">{title}</h3>
              <p className="text-[11px] text-slate-300 truncate">{subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {batchMode && (
              <button
                type="button"
                onClick={() => setSoundEnabled((prev) => !prev)}
                title={soundEnabled ? 'Silenciar pitido' : 'Activar pitido'}
                aria-label={soundEnabled ? 'Silenciar pitido' : 'Activar pitido'}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-white/10 transition-colors"
              >
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-400" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar escáner"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-white/10 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-3.5 sm:p-4 space-y-3 overflow-y-auto flex-1">
          {camError ? (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 leading-relaxed">
              {camError}
            </div>
          ) : (
            <div
              className={`relative rounded-xl overflow-hidden bg-slate-900 flex items-center justify-center ${
                batchMode ? 'h-44 sm:h-52' : 'aspect-[4/3]'
              }`}
            >
              <video
                ref={videoRef}
                muted
                playsInline
                autoPlay
                className="w-full h-full object-cover"
              />
              {/* Scanning reticle + 1.80s cooldown animated SVG ring */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  className={`relative w-3/4 ${
                    batchMode ? 'h-24' : 'h-28'
                  } rounded-xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)] flex items-center justify-center`}
                >
                  {batchMode && cooldownProgress ? (
                    <div className="flex flex-col items-center justify-center gap-0.5 bg-slate-950/75 px-3 py-1.5 rounded-full border border-emerald-400/60 shadow-lg">
                      <div className="relative w-11 h-11 flex items-center justify-center">
                        <svg className="w-11 h-11 -rotate-90" viewBox="0 0 44 44">
                          <circle
                            cx="22"
                            cy="22"
                            r="18"
                            fill="none"
                            stroke="rgba(148,163,184,0.35)"
                            strokeWidth="3.5"
                          />
                          <circle
                            cx="22"
                            cy="22"
                            r="18"
                            fill="none"
                            stroke="#34d399"
                            strokeWidth="3.5"
                            strokeLinecap="round"
                            strokeDasharray={2 * Math.PI * 18}
                            strokeDashoffset={2 * Math.PI * 18 * (1 - cooldownProgress.ratio)}
                          />
                        </svg>
                        <span className="absolute text-[10px] font-bold font-mono-num text-emerald-300">
                          {cooldownProgress.secondsLeft.toFixed(1)}s
                        </span>
                      </div>
                    </div>
                  ) : (
                    <ScanLine className="w-7 h-7 text-emerald-300/80 animate-pulse" />
                  )}
                </div>
              </div>

              {/* Transient batch scan confirmation toast inside viewport */}
              {batchMode && scanBanner && (
                <div
                  className={`absolute top-2.5 left-2.5 right-2.5 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-md ${
                    scanBanner.ok
                      ? 'bg-emerald-600/95 text-white'
                      : 'bg-amber-500/95 text-slate-950'
                  }`}
                >
                  {scanBanner.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span className="truncate">{scanBanner.text}</span>
                </div>
              )}

              {!camReady && (
                <div className="absolute inset-0 bg-slate-900/75 flex flex-col items-center justify-center gap-2 text-white text-xs">
                  <div className="w-6 h-6 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
                  <span>Activando cámara…</span>
                </div>
              )}

              {torchSupported && camReady && (
                <button
                  type="button"
                  onClick={handleToggleTorch}
                  className={`absolute bottom-2.5 right-2.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    torchOn
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-900/80 text-white border border-white/20'
                  }`}
                >
                  <Flashlight className="w-3.5 h-3.5" />
                  <span>{torchOn ? 'Apagar luz' : 'Linterna'}</span>
                </button>
              )}
            </div>
          )}

          {/* Manual / USB-Bluetooth scanner gun input */}
          <form onSubmit={handleManualSubmit} className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              <Keyboard className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>Ingreso manual o pistola lectora USB / Bluetooth:</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Ej. 7591234567890"
                className="flex-1 min-h-[44px] px-3 py-2 rounded-xl theme-input text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {batchMode ? 'Sumar' : 'Buscar'}
              </button>
            </div>
          </form>

          {/* Batch Scanned Queue */}
          {batchMode && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] overflow-hidden">
              <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[var(--text-primary)]">
                  Productos escaneados ({scannedQueue.length})
                </span>
                {batchSummary.totalUnits > 0 && (
                  <span className="font-mono-num font-bold text-emerald-500">
                    {formatNum(batchSummary.totalUnits, batchSummary.totalUnits % 1 !== 0 ? 2 : 0)}{' '}
                    unid. · {formatUsd(batchSummary.totalUsd)}
                  </span>
                )}
              </div>

              {scannedQueue.length === 0 ? (
                <div className="px-3 py-5 text-center text-xs text-[var(--text-secondary)]">
                  Escanea varios productos seguidos (pausa anti-duplicado de 1.80s). Al volver a escanear el mismo código se sumará automáticamente a la cantidad.
                </div>
              ) : (
                <ul className="divide-y divide-[var(--border-subtle)] max-h-[210px] overflow-y-auto bg-[var(--bg-card)]">
                  {scannedQueue.map((entry) => {
                    const p = entry.product;
                    const dec = p?.unit === 'Kg' ? 3 : 0;
                    const lineTotal = p ? +(p.salePrice * entry.quantity).toFixed(2) : 0;
                    return (
                      <li
                        key={entry.code}
                        className={`px-2.5 py-2 flex items-center justify-between gap-2 ${
                          !p ? 'bg-amber-500/10' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <ProductThumbnail
                            item={p}
                            category={p?.category}
                            name={p?.name}
                            specialId={!p ? 'unk' : undefined}
                            size="sm"
                          />
                          <div className="min-w-0 flex-1">
                            {p ? (
                              <>
                                <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                  {p.name}
                                </p>
                                <p className="text-[11px] font-mono-num text-[var(--text-secondary)] truncate">
                                  {formatUsd(p.salePrice)} c/u · Stock{' '}
                                  {formatNum(p.quantity, dec)} {p.unit} ·{' '}
                                  <strong className="text-[var(--text-primary)]">
                                    {formatUsd(lineTotal)}
                                  </strong>
                                </p>
                              </>
                            ) : (
                              <>
                                <p className="text-xs font-semibold text-amber-500 truncate">
                                  Código no registrado: {entry.code}
                                </p>
                                <p className="text-[10px] text-amber-400">
                                  No está en inventario (se omitirá al agregar)
                                </p>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {p && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleAdjustQueueQty(entry.code, -1)}
                                aria-label="Disminuir cantidad"
                                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg theme-btn-outline"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="min-w-[28px] text-center text-xs font-bold font-mono-num text-[var(--text-primary)]">
                                {formatNum(entry.quantity, entry.quantity % 1 !== 0 ? 2 : 0)}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleAdjustQueueQty(entry.code, 1)}
                                aria-label="Aumentar cantidad"
                                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg theme-btn-outline"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveQueueItem(entry.code)}
                            aria-label="Quitar producto escaneado"
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer CTA in Batch Mode */}
        {batchMode && (
          <div className="p-3.5 sm:px-4 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] space-y-1.5 shrink-0">
            {batchSummary.unknownCount > 0 && (
              <p className="text-[11px] text-amber-700 text-center">
                {batchSummary.unknownCount}{' '}
                {batchSummary.unknownCount === 1
                  ? 'código sin registrar no se agregará'
                  : 'códigos sin registrar no se agregarán'}
              </p>
            )}
            <button
              type="button"
              disabled={batchSummary.validCount === 0}
              onClick={handleConfirm}
              className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 shadow-sm"
            >
              <ShoppingCart className="w-4 h-4 shrink-0" />
              <span>
                {batchSummary.validCount === 0
                  ? 'Escanea productos para agregar'
                  : `Agregar ${formatNum(
                      batchSummary.totalUnits,
                      batchSummary.totalUnits % 1 !== 0 ? 2 : 0
                    )} ${
                      batchSummary.totalUnits === 1 ? 'producto' : 'productos'
                    } a la factura · ${formatUsd(batchSummary.totalUsd)}${
                      rate > 0 ? ` (${formatBs(batchSummary.totalUsd, rate)})` : ''
                    }`}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
