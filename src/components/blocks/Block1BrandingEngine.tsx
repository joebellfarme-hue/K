/**
 * ============================================================================
 * [BLOCK 1: Brand Identity & Mascot Engine]
 * White-label Company Logo & Multi-Expression Brand Mascot ("Koda Max")
 * uploader/canvas cropper (with PNG/WebP transparency support), 4 pose slots
 * (Normal, Alert, Action, Celebration), badge renderers, and event-driven
 * contextual Mascot Assistant Banner.
 * ============================================================================
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Crop,
  ImagePlus,
  RotateCcw,
  Save,
  Sparkles,
  Store,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import { InventoryItem, MascotPose, OperationalMode, RouteLoadout } from '../../types';

const MAX_BRANDING_DATA_CHARS = 128000;
export const DEFAULT_MASCOT_NAME = 'Koda Max';

export interface BrandingPatch {
  logoData?: string;
  mascotName?: string;
  mascotData?: string;
  mascotAlertData?: string;
  mascotActionData?: string;
  mascotCelebrationData?: string;
}

export interface MascotPoseAssets {
  mascotName?: string;
  mascotData?: string;
  mascotAlertData?: string;
  mascotActionData?: string;
  mascotCelebrationData?: string;
}

export function resolveMascotPoseAvatar(
  pose: MascotPose,
  assets: MascotPoseAssets
): string | undefined {
  if (pose === 'alert') return assets.mascotAlertData || assets.mascotData;
  if (pose === 'action') return assets.mascotActionData || assets.mascotData;
  if (pose === 'celebration') return assets.mascotCelebrationData || assets.mascotData;
  return assets.mascotData;
}

export const BrandLogoBadge: React.FC<{
  logoData?: string;
  businessName: string;
  sizeClass?: string;
  roundedClass?: string;
}> = ({
  logoData,
  businessName,
  sizeClass = 'w-9 h-9',
  roundedClass = 'rounded-xl',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoData]);

  const initials = useMemo(() => {
    const words = (businessName || 'MN').trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return `${words[0][0]}${words[1][0]}`.toUpperCase();
    }
    return (words[0] || 'MN').slice(0, 2).toUpperCase();
  }, [businessName]);

  if (logoData && !imgFailed) {
    return (
      <div
        className={`${sizeClass} ${roundedClass} bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0`}
      >
        <img
          src={logoData}
          alt={`Logo de ${businessName}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain p-0.5"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} ${roundedClass} bg-slate-900 text-white font-display font-bold text-xs flex items-center justify-center shrink-0 select-none`}
      aria-label={`Insignia de ${businessName}`}
    >
      {initials || <Store className="w-4 h-4" />}
    </div>
  );
};

export const MascotAvatarBadge: React.FC<{
  mascotData?: string;
  mascotName?: string;
  businessName: string;
  pose?: MascotPose;
  sizeClass?: string;
}> = ({
  mascotData,
  mascotName = DEFAULT_MASCOT_NAME,
  businessName,
  pose = 'normal',
  sizeClass = 'w-11 h-11',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [mascotData]);

  const fallbackGradient =
    pose === 'alert'
      ? 'from-amber-500 to-orange-600'
      : pose === 'action'
      ? 'from-indigo-600 to-blue-700'
      : pose === 'celebration'
      ? 'from-emerald-500 to-teal-600'
      : 'from-blue-600 to-indigo-700';

  const ringClass =
    pose === 'alert'
      ? 'ring-2 ring-amber-300/80'
      : pose === 'action'
      ? 'ring-2 ring-blue-300/80'
      : pose === 'celebration'
      ? 'ring-2 ring-emerald-300/80'
      : '';

  const resolvedLabel = (mascotName || DEFAULT_MASCOT_NAME).trim() || DEFAULT_MASCOT_NAME;

  if (mascotData && !imgFailed) {
    return (
      <div
        className={`${sizeClass} rounded-full bg-gradient-to-br from-blue-50 to-slate-100 border-2 border-white shadow-sm overflow-hidden flex items-center justify-center shrink-0 ${ringClass}`}
      >
        <img
          src={mascotData}
          alt={`${resolvedLabel} (${businessName})`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-gradient-to-br ${fallbackGradient} text-white border-2 border-white shadow-sm flex items-center justify-center shrink-0 ${ringClass}`}
      aria-label={resolvedLabel}
      title={resolvedLabel}
    >
      <Sparkles className="w-5 h-5" />
    </div>
  );
};

export const ImageCropperModal: React.FC<{
  title: string;
  shape: 'square' | 'circle';
  sourceDataUrl: string;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string) => void;
}> = ({ title, shape, sourceDataUrl, onCancel, onConfirm }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const PREVIEW_SIZE = 260;

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setLoaded(true);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    };
    img.src = sourceDataUrl;
  }, [sourceDataUrl]);

  const drawCanvas = useCallback(
    (
      targetCanvas: HTMLCanvasElement,
      size: number,
      currentZoom: number,
      currentOffset: { x: number; y: number },
      applyCircleClip: boolean
    ) => {
      const ctx = targetCanvas.getContext('2d');
      const img = imgRef.current;
      if (!ctx || !img) return;

      ctx.clearRect(0, 0, size, size);
      ctx.save();
      if (applyCircleClip) {
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
      }

      const baseScale = Math.min(size / img.width, size / img.height);
      const scale = baseScale * currentZoom;
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const ratio = size / PREVIEW_SIZE;
      const dx = (size - drawW) / 2 + currentOffset.x * ratio;
      const dy = (size - drawH) / 2 + currentOffset.y * ratio;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.restore();
    },
    []
  );

  useEffect(() => {
    if (!loaded || !canvasRef.current) return;
    drawCanvas(canvasRef.current, PREVIEW_SIZE, zoom, offset, shape === 'circle');
  }, [loaded, zoom, offset, shape, drawCanvas]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset({
      x: Math.max(-180, Math.min(180, dragRef.current.origX + dx)),
      y: Math.max(-180, Math.min(180, dragRef.current.origY + dy)),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleExport = () => {
    if (!imgRef.current) return;
    const sizes = [256, 200, 160, 128];
    let finalUrl = '';

    for (const s of sizes) {
      const offscreen = document.createElement('canvas');
      offscreen.width = s;
      offscreen.height = s;
      drawCanvas(offscreen, s, zoom, offset, shape === 'circle');
      const pngUrl = offscreen.toDataURL('image/png');
      if (pngUrl.length <= MAX_BRANDING_DATA_CHARS) {
        finalUrl = pngUrl;
        break;
      }
      const webpUrl = offscreen.toDataURL('image/webp', 0.86);
      if (webpUrl.length <= MAX_BRANDING_DATA_CHARS) {
        finalUrl = webpUrl;
        break;
      }
      finalUrl = webpUrl;
    }

    onConfirm(finalUrl);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm theme-modal border rounded-2xl shadow-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-card-muted)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Crop className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
            <h3 className="text-sm font-bold text-[var(--text-primary)] truncate">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            aria-label="Cerrar recorte"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <p className="text-xs text-slate-600 text-center">
            Arrastra la imagen para centrarla y ajusta el zoom. Se respeta la transparencia PNG/WebP.
          </p>

          <div className="flex justify-center">
            <div
              className={`relative overflow-hidden border-2 border-dashed border-slate-300 ${
                shape === 'circle' ? 'rounded-full' : 'rounded-2xl'
              } bg-[linear-gradient(45deg,#f1f5f9_25%,transparent_25%),linear-gradient(-45deg,#f1f5f9_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#f1f5f9_75%),linear-gradient(-45deg,transparent_75%,#f1f5f9_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0px]`}
            >
              <canvas
                ref={canvasRef}
                width={PREVIEW_SIZE}
                height={PREVIEW_SIZE}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="block touch-none cursor-grab active:cursor-grabbing"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-medium">
                <ZoomIn className="w-3.5 h-3.5" /> Zoom
              </span>
              <span className="font-mono-num font-semibold">{Math.round(zoom * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.75}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setOffset({ x: 0, y: 0 });
              }}
              className="min-h-[44px] px-3 rounded-xl border theme-btn-outline text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Centrar
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={!loaded}
              className="flex-1 min-h-[44px] px-4 rounded-xl theme-btn-primary text-xs sm:text-sm font-semibold disabled:opacity-60 inline-flex items-center justify-center gap-1.5 tap-feedback"
            >
              <Check className="w-4 h-4" />
              Aplicar Recorte
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

type CropSlotTarget =
  | 'logo'
  | 'mascotNormal'
  | 'mascotAlert'
  | 'mascotAction'
  | 'mascotCelebration';

const MASCOT_POSE_SLOTS: Array<{
  key: Exclude<CropSlotTarget, 'logo'>;
  pose: MascotPose;
  title: string;
  hint: string;
  patchField: keyof Pick<
    BrandingPatch,
    'mascotData' | 'mascotAlertData' | 'mascotActionData' | 'mascotCelebrationData'
  >;
}> = [
  {
    key: 'mascotNormal',
    pose: 'normal',
    title: '1. Normal / Bienvenida',
    hint: 'Pose principal al abrir Caja o iniciar turno. Si otra pose está vacía, usa esta automáticamente.',
    patchField: 'mascotData',
  },
  {
    key: 'mascotAlert',
    pose: 'alert',
    title: '2. Alerta / Preocupado',
    hint: 'Se muestra ante stock bajo, poco sencillo en gaveta o referencia bancaria duplicada.',
    patchField: 'mascotAlertData',
  },
  {
    key: 'mascotAction',
    pose: 'action',
    title: '3. Acción / Cobranza',
    hint: 'Se activa en Fiados, compromisos por pagar y recordatorios por WhatsApp.',
    patchField: 'mascotActionData',
  },
  {
    key: 'mascotCelebration',
    pose: 'celebration',
    title: '4. Celebración / Éxito',
    hint: 'Aparece tras un cierre de turno limpio o al superar metas de ventas del día.',
    patchField: 'mascotCelebrationData',
  },
];

export const BrandingStudioPanel: React.FC<{
  businessName: string;
  logoData?: string;
  mascotName?: string;
  mascotData?: string;
  mascotAlertData?: string;
  mascotActionData?: string;
  mascotCelebrationData?: string;
  onSaveBranding: (patch: BrandingPatch) => Promise<void>;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}> = ({
  businessName,
  logoData,
  mascotName,
  mascotData,
  mascotAlertData,
  mascotActionData,
  mascotCelebrationData,
  onSaveBranding,
  onToast,
}) => {
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const slotInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [cropTarget, setCropTarget] = useState<CropSlotTarget | null>(null);
  const [cropSrc, setCropSrc] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const effectiveMascotName = (mascotName || DEFAULT_MASCOT_NAME).trim() || DEFAULT_MASCOT_NAME;
  const [nameDraft, setNameDraft] = useState(effectiveMascotName);

  useEffect(() => {
    setNameDraft((mascotName || DEFAULT_MASCOT_NAME).trim() || DEFAULT_MASCOT_NAME);
  }, [mascotName]);

  const slotValueMap: Record<Exclude<CropSlotTarget, 'logo'>, string | undefined> = {
    mascotNormal: mascotData,
    mascotAlert: mascotAlertData,
    mascotAction: mascotActionData,
    mascotCelebration: mascotCelebrationData,
  };

  const handleFilePick = (target: CropSlotTarget, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('error', 'Selecciona una imagen válida (PNG, JPG, WebP o SVG)');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      onToast('error', 'La imagen supera 6 MB. Usa un archivo más ligero.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCropTarget(target);
        setCropSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmCrop = async (croppedDataUrl: string) => {
    const target = cropTarget;
    setCropTarget(null);
    setCropSrc('');
    if (!target) return;

    setSaving(true);
    try {
      if (target === 'logo') {
        await onSaveBranding({ logoData: croppedDataUrl });
        onToast('success', 'Logo del negocio actualizado');
      } else {
        const slot = MASCOT_POSE_SLOTS.find((s) => s.key === target);
        if (slot) {
          await onSaveBranding({ [slot.patchField]: croppedDataUrl });
          onToast('success', `Pose "${slot.title}" de ${effectiveMascotName} guardada`);
        }
      }
    } catch {
      onToast('error', 'No se pudo guardar la imagen de marca');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async (target: CropSlotTarget) => {
    setSaving(true);
    try {
      if (target === 'logo') {
        await onSaveBranding({ logoData: '' });
        onToast('info', 'Logo personalizado removido');
      } else {
        const slot = MASCOT_POSE_SLOTS.find((s) => s.key === target);
        if (slot) {
          await onSaveBranding({ [slot.patchField]: '' });
          onToast('info', `Pose "${slot.title}" removida`);
        }
      }
    } catch {
      onToast('error', 'No se pudo actualizar la imagen');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMascotName = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nameDraft.trim() || DEFAULT_MASCOT_NAME;
    setSaving(true);
    try {
      await onSaveBranding({ mascotName: clean });
      setNameDraft(clean);
      onToast('success', `Nombre del asistente guardado: ${clean}`);
    } catch {
      onToast('error', 'No se pudo guardar el nombre del asistente');
    } finally {
      setSaving(false);
    }
  };

  const activeCropTitle =
    cropTarget === 'logo'
      ? 'Recortar Logo de Empresa'
      : `Recortar Pose: ${
          MASCOT_POSE_SLOTS.find((s) => s.key === cropTarget)?.title || effectiveMascotName
        }`;

  return (
    <section id="block-1-branding" className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500">Bloque 1 · Marca Personalizada</p>
          <h2 className="text-base font-bold text-slate-900 mt-0.5">
            Logo de Empresa y Mascota Interactiva ({effectiveMascotName})
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Personaliza el logo del negocio, el nombre del asistente y sus 4 expresiones circulares (con transparencia PNG/WebP).
          </p>
        </div>

        {/* Live Brand Preview Chip */}
        <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[var(--bg-card-muted)] border border-[var(--border-subtle)]">
          <BrandLogoBadge logoData={logoData} businessName={businessName} sizeClass="w-8 h-8" />
          <div className="min-w-0">
            <p className="text-xs font-display font-bold text-[var(--text-primary)] truncate max-w-[140px]">
              {businessName}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] truncate max-w-[140px]">
              Asistente: {effectiveMascotName}
            </p>
          </div>
          <MascotAvatarBadge
            mascotData={mascotData}
            mascotName={effectiveMascotName}
            businessName={businessName}
            sizeClass="w-8 h-8"
          />
        </div>
      </div>

      {/* Top Row: Company Logo + Editable Mascot Assistant Name */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-4 space-y-3">
          <div className="flex items-center gap-3">
            <BrandLogoBadge
              logoData={logoData}
              businessName={businessName}
              sizeClass="w-16 h-16"
              roundedClass="rounded-2xl"
            />
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Logo del Negocio</h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed mt-0.5">
                Se muestra en la barra superior, inicio de sesión, tickets térmicos y facturas PDF.
              </p>
            </div>
          </div>

          <input
            ref={logoInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => handleFilePick('logo', e)}
            className="hidden"
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => logoInputRef.current?.click()}
              className="flex-1 min-h-[44px] px-3 py-2 rounded-xl theme-btn-primary text-xs font-semibold disabled:opacity-60 inline-flex items-center justify-center gap-1.5 tap-feedback whitespace-nowrap"
            >
              <ImagePlus className="w-4 h-4" />
              <span>{logoData ? 'Cambiar / Recortar Logo' : 'Subir Logo'}</span>
            </button>
            {logoData && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleClear('logo')}
                className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-red-200 bg-white text-red-600 hover:bg-red-50 inline-flex items-center justify-center"
                aria-label="Quitar logo"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Mascot Name Editor */}
        <form
          onSubmit={handleSaveMascotName}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-4 space-y-3 flex flex-col justify-between"
        >
          <div className="space-y-1">
            <label
              htmlFor="mascot-name-input"
              className="block text-sm font-bold text-[var(--text-primary)]"
            >
              Nombre de la Mascota / Asistente
            </label>
            <p className="text-xs text-[var(--text-secondary)]">
              Por defecto se llama <strong>{DEFAULT_MASCOT_NAME}</strong>, pero puedes cambiarlo cuando quieras para adaptar tu marca.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="mascot-name-input"
              type="text"
              maxLength={40}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder={DEFAULT_MASCOT_NAME}
              className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border theme-input text-sm font-semibold"
            />
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-3.5 py-2 rounded-xl theme-btn-primary text-xs font-semibold disabled:opacity-60 inline-flex items-center gap-1.5 tap-feedback shrink-0"
            >
              <Save className="w-4 h-4" />
              <span>Guardar</span>
            </button>
          </div>
        </form>
      </div>

      {/* 4 Multi-Expression Mascot Avatar Slots */}
      <div className="space-y-2.5 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
            4 Expresiones de {effectiveMascotName} (Recorte circular)
          </h3>
          <span className="text-[11px] text-slate-500">
            Si dejas una expresión vacía, usa la pose Normal automáticamente.
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {MASCOT_POSE_SLOTS.map((slot) => {
            const ownImage = slotValueMap[slot.key];
            const previewImage = ownImage || (slot.key !== 'mascotNormal' ? mascotData : undefined);
            const isFallback = !ownImage && Boolean(mascotData) && slot.key !== 'mascotNormal';
            return (
              <div
                key={slot.key}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 space-y-3"
              >
                <div className="flex items-center gap-3">
                  <MascotAvatarBadge
                    mascotData={previewImage}
                    mascotName={effectiveMascotName}
                    businessName={businessName}
                    pose={slot.pose}
                    sizeClass="w-14 h-14"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <h4 className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                        {slot.title}
                      </h4>
                      {isFallback && (
                        <span className="text-[10px] font-semibold text-[var(--text-muted)] shrink-0">
                          Usa Normal
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed mt-0.5">
                      {slot.hint}
                    </p>
                  </div>
                </div>

                <input
                  ref={(el) => {
                    slotInputRefs.current[slot.key] = el;
                  }}
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleFilePick(slot.key, e)}
                  className="hidden"
                />

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => slotInputRefs.current[slot.key]?.click()}
                    className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl theme-btn-primary text-xs font-semibold disabled:opacity-60 inline-flex items-center justify-center gap-1.5 tap-feedback whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{ownImage ? 'Cambiar / Recortar' : 'Subir Imagen'}</span>
                  </button>
                  {ownImage && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleClear(slot.key)}
                      className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-red-200 bg-white text-red-600 hover:bg-red-50 inline-flex items-center justify-center"
                      aria-label={`Quitar ${slot.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {cropTarget && cropSrc && (
        <ImageCropperModal
          title={activeCropTitle}
          shape={cropTarget === 'logo' ? 'square' : 'circle'}
          sourceDataUrl={cropSrc}
          onCancel={() => {
            setCropTarget(null);
            setCropSrc('');
          }}
          onConfirm={(url) => void handleConfirmCrop(url)}
        />
      )}
    </section>
  );
};

export const MascotAssistantBanner: React.FC<{
  mascotName?: string;
  mascotData?: string;
  mascotAlertData?: string;
  mascotActionData?: string;
  mascotCelebrationData?: string;
  businessName: string;
  contextTab?: 'caja' | 'inv' | 'fia';
  opMode?: OperationalMode;
  inventory: InventoryItem[];
  todaySalesCount?: number;
  todaySalesUsd?: number;
  fiadosCount?: number;
  pendingPayablesCount?: number;
  lowChangeAlert?: boolean;
  hasDuplicateRef?: boolean;
  justClosedShift?: boolean;
  activeRouteLoadout?: RouteLoadout | null;
  onOpenRouteLoadout?: () => void;
  onGoToInventarios?: () => void;
  onGoToFiados?: () => void;
  onOpenAbonoModal?: () => void;
}> = ({
  mascotName,
  mascotData,
  mascotAlertData,
  mascotActionData,
  mascotCelebrationData,
  businessName,
  contextTab = 'caja',
  opMode = 'store',
  inventory,
  todaySalesCount = 0,
  todaySalesUsd = 0,
  fiadosCount = 0,
  pendingPayablesCount = 0,
  lowChangeAlert = false,
  hasDuplicateRef = false,
  justClosedShift = false,
  activeRouteLoadout,
  onOpenRouteLoadout,
  onGoToInventarios,
  onGoToFiados,
  onOpenAbonoModal,
}) => {
  const [dismissed, setDismissed] = useState(false);

  // Re-open automatically when an urgent real-time alert or shift celebration fires
  useEffect(() => {
    if (hasDuplicateRef || justClosedShift) {
      setDismissed(false);
    }
  }, [hasDuplicateRef, justClosedShift]);

  const resolvedName = (mascotName || DEFAULT_MASCOT_NAME).trim() || DEFAULT_MASCOT_NAME;

  const tip = useMemo(() => {
    const lowOrNeg = inventory.filter((x) => x.quantity <= 3);
    const firstLow = lowOrNeg[0];

    // 1. Duplicate reference warning (highest urgency)
    if (hasDuplicateRef) {
      return {
        pose: 'alert' as MascotPose,
        title: `${resolvedName} · Referencia duplicada`,
        body: '¡Alto ahí! Esa referencia ya fue usada antes. Revisa bien el comprobante antes de soltar la mercancía.',
        tone: 'red' as const,
      };
    }

    // 2. Shift close celebration
    if (justClosedShift) {
      return {
        pose: 'celebration' as MascotPose,
        title: `${resolvedName} · Turno cuadrado`,
        body: 'Cierre impecable. Los números cuadran y la caja sonríe.',
        tone: 'emerald' as const,
      };
    }

    // 3. Inventarios tab context
    if (contextTab === 'inv') {
      if (firstLow) {
        return {
          pose: 'alert' as MascotPose,
          title: `${resolvedName} · Alerta de stock`,
          body: `Ojo clínico: queda poca mercancía de ${firstLow.name} (o poco sencillo en gaveta). Mejor resuelve antes de quedarte viendo lejos.`,
          tone: 'amber' as const,
        };
      }
      return {
        pose: 'normal' as MascotPose,
        title: `${resolvedName} · Inventario al día`,
        body: 'Listo el sistema. Hoy no se nos escapa ni un bolívar, ¿arrancamos?',
        tone: 'slate' as const,
      };
    }

    // 4. Fiados tab context
    if (contextTab === 'fia') {
      if (fiadosCount > 0 || pendingPayablesCount > 0) {
        return {
          pose: 'action' as MascotPose,
          title: `${resolvedName} · Cobranza y compromisos`,
          body: 'Tienes cobros o compromisos pendientes. Un toquecito por WhatsApp y ponemos todo al día.',
          tone: 'blue' as const,
        };
      }
      return {
        pose: 'normal' as MascotPose,
        title: `${resolvedName} · Cuentas limpias`,
        body: 'Listo el sistema. Hoy no se nos escapa ni un bolívar, ¿arrancamos?',
        tone: 'slate' as const,
      };
    }

    // 5. Caja tab context
    if (firstLow || lowChangeAlert) {
      return {
        pose: 'alert' as MascotPose,
        title: firstLow
          ? `${resolvedName} · Alerta de stock`
          : `${resolvedName} · Poco sencillo en gaveta`,
        body: firstLow
          ? `Ojo clínico: queda poca mercancía de ${firstLow.name} (o poco sencillo en gaveta). Mejor resuelve antes de quedarte viendo lejos.`
          : 'Ojo clínico: queda poco sencillo en gaveta para dar vuelto (o poca mercancía clave). Mejor resuelve antes de quedarte viendo lejos.',
        ctaLabel: firstLow && onGoToInventarios ? 'Ver Stock' : undefined,
        onCta: firstLow ? onGoToInventarios : undefined,
        tone: 'amber' as const,
      };
    }

    if (todaySalesCount >= 5 || todaySalesUsd >= 100) {
      return {
        pose: 'celebration' as MascotPose,
        title: `${resolvedName} · Buen ritmo de ventas`,
        body: 'Cierre impecable. Los números cuadran y la caja sonríe.',
        ctaLabel:
          opMode === 'street' && onOpenRouteLoadout
            ? activeRouteLoadout
              ? 'Ver / Liquidar'
              : 'Cargar Ruta'
            : undefined,
        onCta: opMode === 'street' ? onOpenRouteLoadout : undefined,
        tone: 'emerald' as const,
      };
    }

    if (fiadosCount > 0 || pendingPayablesCount > 0) {
      return {
        pose: 'action' as MascotPose,
        title:
          fiadosCount > 0
            ? `${resolvedName} · Cobros pendientes (${fiadosCount})`
            : `${resolvedName} · Compromisos por pagar (${pendingPayablesCount})`,
        body: 'Tienes cobros o compromisos pendientes. Un toquecito por WhatsApp y ponemos todo al día.',
        ctaLabel:
          fiadosCount > 0
            ? onOpenAbonoModal
              ? 'Cobrar Fiado'
              : onGoToFiados
              ? 'Ir a Fiados'
              : undefined
            : undefined,
        onCta: fiadosCount > 0 ? onOpenAbonoModal || onGoToFiados : undefined,
        tone: 'blue' as const,
      };
    }

    if (opMode === 'street' && onOpenRouteLoadout) {
      return {
        pose: 'normal' as MascotPose,
        title: activeRouteLoadout
          ? `${resolvedName} · Ruta ${activeRouteLoadout.routeLabel}`
          : `${resolvedName} · Modo Ruta activo`,
        body: 'Listo el sistema. Hoy no se nos escapa ni un bolívar, ¿arrancamos?',
        ctaLabel: activeRouteLoadout ? 'Ver / Liquidar' : 'Cargar Ruta',
        onCta: onOpenRouteLoadout,
        tone: activeRouteLoadout ? ('emerald' as const) : ('blue' as const),
      };
    }

    // Default App Open / Shift Start in Caja (Normal Pose)
    return {
      pose: 'normal' as MascotPose,
      title: `${resolvedName} · ${businessName}`,
      body: 'Listo el sistema. Hoy no se nos escapa ni un bolívar, ¿arrancamos?',
      tone: 'slate' as const,
    };
  }, [
    inventory,
    hasDuplicateRef,
    justClosedShift,
    contextTab,
    fiadosCount,
    pendingPayablesCount,
    lowChangeAlert,
    todaySalesCount,
    todaySalesUsd,
    opMode,
    activeRouteLoadout,
    onOpenRouteLoadout,
    onGoToInventarios,
    onGoToFiados,
    onOpenAbonoModal,
    resolvedName,
    businessName,
  ]);

  if (dismissed) return null;

  const avatarSrc = resolveMascotPoseAvatar(tip.pose, {
    mascotName: resolvedName,
    mascotData,
    mascotAlertData,
    mascotActionData,
    mascotCelebrationData,
  });

  const toneStyle =
    tip.tone === 'red'
      ? 'bg-red-50/95 border-red-200'
      : tip.tone === 'amber'
      ? 'bg-amber-50/90 border-amber-200'
      : tip.tone === 'emerald'
      ? 'bg-emerald-50/90 border-emerald-200'
      : tip.tone === 'blue'
      ? 'bg-blue-50/90 border-blue-200'
      : 'bg-[var(--bg-card)] border-[var(--border-subtle)]';

  return (
    <div
      className={`rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${toneStyle}`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <MascotAvatarBadge
          mascotData={avatarSrc}
          mascotName={resolvedName}
          businessName={businessName}
          pose={tip.pose}
          sizeClass="w-11 h-11"
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-[var(--text-primary)] truncate">{tip.title}</p>
          <p className="text-xs text-[var(--text-secondary)] leading-snug">{tip.body}</p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {tip.ctaLabel && tip.onCta && (
          <button
            type="button"
            onClick={tip.onCta}
            className="min-h-[36px] px-3 py-1.5 rounded-lg theme-btn-primary text-xs font-semibold tap-feedback whitespace-nowrap shrink-0"
          >
            {tip.ctaLabel}
          </button>
        )}
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          aria-label="Ocultar aviso"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
