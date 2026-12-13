/**
 * ============================================================================
 * [BLOCK 4: Real Product Photo & Brand Logo Web Search]
 * Never auto-generates generic drawings. Lets merchants find/capture real
 * brand packaging photos & logos via:
 * 1) Open Food Facts (barcode & search) + Wikimedia Commons real image search
 * 2) Google Images helper link + 1-tap Clipboard Paste
 * 3) Camera / Gallery upload with 1:1 square crop & <=115KB compression
 * 4) Direct Image URL with live preview
 * ============================================================================
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ClipboardPaste,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  Search,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface ProductImageFinderResult {
  imageData?: string;
  imageUrl?: string;
}

interface SearchCandidate {
  id: string;
  title: string;
  source: 'Open Food Facts' | 'Wikimedia Commons';
  thumbUrl: string;
  fullUrl: string;
}

interface Block4ProductImageFinderProps {
  productName: string;
  barcode?: string;
  initialImageData?: string;
  initialImageUrl?: string;
  onApply: (result: ProductImageFinderResult) => void;
  onClose: () => void;
  onToast?: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

const CANVAS_SIZE = 256;

async function compressSquareImageSource(
  src: string,
  zoom = 1,
  offsetX = 0,
  offsetY = 0
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = CANVAS_SIZE;
        canvas.height = CANVAS_SIZE;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas no disponible'));
          return;
        }
        // Clean white background for transparent PNGs/logos
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

        const baseScale = Math.min(CANVAS_SIZE / img.width, CANVAS_SIZE / img.height);
        const drawScale = baseScale * Math.max(0.8, Math.min(2.6, zoom));
        const drawW = img.width * drawScale;
        const drawH = img.height * drawScale;
        const dx = (CANVAS_SIZE - drawW) / 2 + offsetX;
        const dy = (CANVAS_SIZE - drawH) / 2 + offsetY;
        ctx.drawImage(img, dx, dy, drawW, drawH);

        let out = canvas.toDataURL('image/webp', 0.82);
        if (!out.startsWith('data:image/webp') || out.length > 118000) {
          out = canvas.toDataURL('image/jpeg', 0.78);
        }
        if (out.length > 125000) {
          out = canvas.toDataURL('image/jpeg', 0.62);
        }
        resolve(out);
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('No se pudo cargar la imagen'));
    img.src = src;
  });
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.readAsDataURL(blob);
  });
}

export const Block4ProductImageFinder: React.FC<Block4ProductImageFinderProps> = ({
  productName,
  barcode = '',
  initialImageData = '',
  initialImageUrl = '',
  onApply,
  onClose,
  onToast,
}) => {
  const [query, setQuery] = useState(productName.trim());
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<SearchCandidate[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [directUrl, setDirectUrl] = useState(initialImageUrl);
  const [previewData, setPreviewData] = useState(initialImageData);
  const [previewUrl, setPreviewUrl] = useState(initialImageUrl);

  // Cropper source when uploading/pasting local image
  const [rawCropSrc, setRawCropSrc] = useState<string | null>(null);
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffsetX, setCropOffsetX] = useState(0);
  const [cropOffsetY, setCropOffsetY] = useState(0);
  const [processingImg, setProcessingImg] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const runWebSearch = async (customQuery?: string) => {
    const cleanQ = (customQuery ?? query).trim();
    const cleanBc = barcode.trim();
    if (!cleanQ && !cleanBc) {
      setSearchError('Escribe el nombre del producto o marca para buscar fotos reales.');
      return;
    }

    setSearching(true);
    setSearchError(null);
    const results: SearchCandidate[] = [];
    const seen = new Set<string>();

    const pushCandidate = (c: SearchCandidate) => {
      if (!c.thumbUrl || !c.fullUrl) return;
      const key = c.fullUrl.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      results.push(c);
    };

    try {
      const tasks: Promise<void>[] = [];

      // 1) Open Food Facts exact barcode lookup
      if (cleanBc && /^\d{6,14}$/.test(cleanBc)) {
        tasks.push(
          fetch(
            `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(
              cleanBc
            )}.json?fields=product_name,brands,image_front_small_url,image_small_url,image_url`
          )
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
              const p = data?.product;
              const img = p?.image_front_small_url || p?.image_small_url || p?.image_url;
              if (img) {
                pushCandidate({
                  id: `off_bc_${cleanBc}`,
                  title: [p.brands, p.product_name].filter(Boolean).join(' · ') || `Código ${cleanBc}`,
                  source: 'Open Food Facts',
                  thumbUrl: img,
                  fullUrl: p.image_front_small_url || img,
                });
              }
            })
            .catch(() => {})
        );
      }

      // 2) Open Food Facts product name search
      if (cleanQ) {
        tasks.push(
          fetch(
            `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
              cleanQ
            )}&search_simple=1&action=process&json=1&page_size=12&fields=code,product_name,brands,image_front_small_url,image_url`
          )
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
              const prods = Array.isArray(data?.products) ? data.products : [];
              for (let i = 0; i < prods.length; i++) {
                const p = prods[i];
                const img = p?.image_front_small_url || p?.image_url;
                if (!img) continue;
                pushCandidate({
                  id: `off_${p.code || i}`,
                  title: [p.brands, p.product_name].filter(Boolean).join(' · ') || cleanQ,
                  source: 'Open Food Facts',
                  thumbUrl: img,
                  fullUrl: img,
                });
              }
            })
            .catch(() => {})
        );

        // 3) Wikimedia Commons real brand logo / packaging search
        tasks.push(
          fetch(
            `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
              cleanQ
            )}&gsrlimit=12&prop=imageinfo&iiprop=url|mime&iiurlwidth=320&format=json&origin=*`
          )
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
              const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
              for (const pg of pages as Array<{
                pageid?: number;
                title?: string;
                imageinfo?: Array<{ thumburl?: string; url?: string; mime?: string }>;
              }>) {
                const info = pg.imageinfo?.[0];
                if (!info) continue;
                const mime = (info.mime || '').toLowerCase();
                if (!mime.startsWith('image/')) continue;
                const url = info.thumburl || info.url;
                if (!url) continue;
                pushCandidate({
                  id: `wm_${pg.pageid || url}`,
                  title: (pg.title || cleanQ).replace(/^File:/i, '').replace(/\.[^.]+$/, ''),
                  source: 'Wikimedia Commons',
                  thumbUrl: url,
                  fullUrl: url,
                });
              }
            })
            .catch(() => {})
        );
      }

      await Promise.all(tasks);
      setCandidates(results);
      if (results.length === 0) {
        setSearchError(
          'No encontramos fotos automáticas con ese nombre. Prueba un término más corto (ej. "Harina PAN" o "Coca Cola"), usa Google Imágenes o pega/toma una foto abajo.'
        );
      }
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (productName.trim() || barcode.trim()) {
      void runWebSearch(productName.trim());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadRawImageForCrop = async (blobOrUrl: Blob | string) => {
    try {
      const dataUrl = typeof blobOrUrl === 'string' ? blobOrUrl : await blobToDataUrl(blobOrUrl);
      if (!dataUrl) return;
      setRawCropSrc(dataUrl);
      setCropZoom(1);
      setCropOffsetX(0);
      setCropOffsetY(0);
    } catch {
      onToast?.('error', 'No se pudo cargar la imagen seleccionada.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast?.('error', 'Selecciona un archivo de imagen válido.');
      return;
    }
    void loadRawImageForCrop(file);
  };

  const handleConfirmCrop = async () => {
    if (!rawCropSrc) return;
    setProcessingImg(true);
    try {
      const compressed = await compressSquareImageSource(
        rawCropSrc,
        cropZoom,
        cropOffsetX,
        cropOffsetY
      );
      setPreviewData(compressed);
      setPreviewUrl('');
      setDirectUrl('');
      setRawCropSrc(null);
      onToast?.('success', 'Foto cuadrada optimizada y lista.');
    } catch {
      onToast?.('error', 'Error al recortar o comprimir la imagen.');
    } finally {
      setProcessingImg(false);
    }
  };

  const handlePasteFromClipboardButton = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imgType = item.types.find((t) => t.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            await loadRawImageForCrop(blob);
            return;
          }
          if (item.types.includes('text/plain')) {
            const textBlob = await item.getType('text/plain');
            const txt = (await textBlob.text()).trim();
            if (/^https?:\/\//i.test(txt)) {
              setDirectUrl(txt);
              setPreviewUrl(txt);
              setPreviewData('');
              onToast?.('success', 'URL de imagen pegada desde el portapapeles.');
              return;
            }
          }
        }
      }
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        const txt = (await navigator.clipboard.readText()).trim();
        if (/^https?:\/\//i.test(txt)) {
          setDirectUrl(txt);
          setPreviewUrl(txt);
          setPreviewData('');
          onToast?.('success', 'URL de imagen pegada.');
          return;
        }
      }
      onToast?.(
        'info',
        'Copia una imagen o URL de imagen primero, o presiona Ctrl+V / Pegar dentro de esta ventana.'
      );
    } catch {
      onToast?.(
        'info',
        'Usa Ctrl+V (o mantén presionado en el campo URL) para pegar la imagen copiada.'
      );
    }
  };

  const handleModalPaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.type.startsWith('image/')) {
        const blob = it.getAsFile();
        if (blob) {
          e.preventDefault();
          await loadRawImageForCrop(blob);
          return;
        }
      }
    }
  };

  const handleSelectCandidate = async (cand: SearchCandidate) => {
    setProcessingImg(true);
    try {
      // Attempt client-side CORS-safe square compression so it works offline too;
      // if CORS blocks canvas readback, fall back cleanly to saving the real remote URL.
      const compressed = await compressSquareImageSource(cand.fullUrl, 1, 0, 0);
      setPreviewData(compressed);
      setPreviewUrl('');
      setDirectUrl('');
      onToast?.('success', `Imagen seleccionada (${cand.source}) y optimizada.`);
    } catch {
      setPreviewData('');
      setPreviewUrl(cand.fullUrl);
      setDirectUrl(cand.fullUrl);
      onToast?.('success', `Imagen de ${cand.source} enlazada.`);
    } finally {
      setProcessingImg(false);
    }
  };

  const handleApplyDirectUrl = () => {
    const clean = directUrl.trim();
    if (!clean) {
      setPreviewUrl('');
      return;
    }
    if (!/^https?:\/\//i.test(clean)) {
      onToast?.('error', 'La URL debe empezar por http:// o https://');
      return;
    }
    setPreviewUrl(clean);
    setPreviewData('');
  };

  const handleClearImage = () => {
    setPreviewData('');
    setPreviewUrl('');
    setDirectUrl('');
    setRawCropSrc(null);
  };

  const googleImagesHref = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(
    `${query.trim() || productName.trim() || 'producto'} ${barcode.trim()}`.trim()
  )}`;

  const activePreview = previewData || previewUrl;

  return (
    <div
      onPaste={handleModalPaste}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full max-w-2xl max-h-[92vh] theme-modal rounded-t-3xl sm:rounded-2xl border shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 py-3.5 theme-modal-header flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <ImagePlus className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">Buscar Imagen / Logo de Marca</h3>
              <p className="text-[11px] text-slate-300 truncate">
                {productName.trim() || 'Foto real de empaque o logo oficial del producto'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar selector de imagen"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* Active preview + Quick action bar */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-16 h-16 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] flex items-center justify-center overflow-hidden shrink-0">
                {activePreview ? (
                  <img
                    src={activePreview}
                    alt="Vista previa"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain p-1"
                  />
                ) : (
                  <span className="text-[10px] text-[var(--text-muted)] text-center px-1">Sin foto</span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  {activePreview ? 'Imagen seleccionada lista' : 'Sin imagen asignada aún'}
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {previewData
                    ? 'Foto comprimida local (funciona incluso sin internet)'
                    : previewUrl
                    ? 'Enlazada por URL externa'
                    : 'Elige una foto real abajo o sube/pega una imagen'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {activePreview && (
                <button
                  type="button"
                  onClick={handleClearImage}
                  className="min-h-[36px] px-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700 text-[11px] font-semibold hover:bg-red-100 inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Quitar</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="min-h-[36px] px-2.5 rounded-lg border theme-btn-outline text-[11px] font-semibold inline-flex items-center gap-1"
              >
                <Camera className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>Cámara</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[36px] px-2.5 rounded-lg border theme-btn-outline text-[11px] font-semibold inline-flex items-center gap-1"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>Galería</span>
              </button>
              <button
                type="button"
                onClick={() => void handlePasteFromClipboardButton()}
                className="min-h-[36px] px-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100 inline-flex items-center gap-1"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Pegar</span>
              </button>
              <a
                href={googleImagesHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-2.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-semibold hover:bg-blue-100 inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Google Imágenes</span>
              </a>
            </div>
          </div>

          {/* Hidden file inputs */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="hidden"
          />

          {/* Interactive 1:1 Square Cropper when local image/clipboard was loaded */}
          {rawCropSrc && (
            <div className="rounded-2xl border-2 border-blue-300 bg-blue-50/40 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-900">
                  Recorte Cuadrado 1:1 (Marca / Producto)
                </p>
                <button
                  type="button"
                  onClick={() => setRawCropSrc(null)}
                  className="text-xs text-slate-500 hover:text-slate-800"
                >
                  Cancelar recorte
                </button>
              </div>
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div className="w-36 h-36 rounded-2xl border-2 border-blue-500 bg-white overflow-hidden flex items-center justify-center relative shrink-0 shadow-inner">
                  <img
                    src={rawCropSrc}
                    alt="Recorte"
                    style={{
                      transform: `translate(${cropOffsetX}px, ${cropOffsetY}px) scale(${cropZoom})`,
                    }}
                    className="max-w-full max-h-full object-contain transition-transform"
                  />
                </div>
                <div className="flex-1 w-full space-y-2.5">
                  <div className="flex items-center gap-2">
                    <ZoomOut className="w-4 h-4 text-slate-500 shrink-0" />
                    <input
                      type="range"
                      min={0.8}
                      max={2.4}
                      step={0.05}
                      value={cropZoom}
                      onChange={(e) => setCropZoom(Number(e.target.value))}
                      className="flex-1 accent-blue-600"
                    />
                    <ZoomIn className="w-4 h-4 text-slate-500 shrink-0" />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <label className="space-y-0.5 text-slate-600 font-semibold">
                      <span>Mover horizontal</span>
                      <input
                        type="range"
                        min={-48}
                        max={48}
                        step={2}
                        value={cropOffsetX}
                        onChange={(e) => setCropOffsetX(Number(e.target.value))}
                        className="w-full accent-blue-600"
                      />
                    </label>
                    <label className="space-y-0.5 text-slate-600 font-semibold">
                      <span>Mover vertical</span>
                      <input
                        type="range"
                        min={-48}
                        max={48}
                        step={2}
                        value={cropOffsetY}
                        onChange={(e) => setCropOffsetY(Number(e.target.value))}
                        className="w-full accent-blue-600"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={processingImg}
                    onClick={() => void handleConfirmCrop()}
                    className="w-full min-h-[40px] rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    <span>{processingImg ? 'Comprimiendo…' : 'Aplicar recorte cuadrado'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Direct URL input */}
          <div className="space-y-1">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
              <Link2 className="w-3.5 h-3.5 text-blue-600" />
              <span>O pegar URL directa de imagen (opcional):</span>
            </label>
            <div className="flex gap-2">
              <input
                type="url"
                value={directUrl}
                onChange={(e) => setDirectUrl(e.target.value)}
                placeholder="https://ejemplo.com/harina-pan.png"
                className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl border theme-input text-xs"
              />
              <button
                type="button"
                onClick={handleApplyDirectUrl}
                className="min-h-[40px] px-3 rounded-xl border theme-btn-outline text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Probar URL
              </button>
            </div>
          </div>

          {/* Tool 1: Real web & barcode product image search */}
          <div className="space-y-2.5 pt-1 border-t border-[var(--border-subtle)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-xs font-bold text-[var(--text-primary)]">
                Catálogo Web de Empaques y Logos Reales
              </p>
              <span className="text-[11px] text-[var(--text-muted)]">
                Open Food Facts {barcode.trim() ? `(Cód. ${barcode.trim()})` : ''} + Wikimedia
              </span>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void runWebSearch();
                    }
                  }}
                  placeholder="Ej. Harina PAN, Mavesa, Coca-Cola, Diablitos…"
                  className="w-full min-h-[42px] pl-9 pr-3 py-1.5 rounded-xl border theme-input text-xs"
                />
              </div>
              <button
                type="button"
                disabled={searching}
                onClick={() => void runWebSearch()}
                className="min-h-[42px] px-4 rounded-xl theme-btn-primary text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {searching ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                <span>Buscar</span>
              </button>
            </div>

            {searchError && (
              <p className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
                {searchError}
              </p>
            )}

            {candidates.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-[260px] overflow-y-auto pr-0.5">
                {candidates.map((cand) => {
                  const isPicked = previewUrl === cand.fullUrl;
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      disabled={processingImg}
                      onClick={() => void handleSelectCandidate(cand)}
                      className={`group rounded-xl border-2 p-2 text-left transition-all flex flex-col gap-1.5 ${
                        isPicked ? 'theme-option-card-active' : 'theme-option-card'
                      }`}
                    >
                      <div className="w-full aspect-square rounded-lg bg-[var(--bg-card-muted)] border border-[var(--border-subtle)] flex items-center justify-center overflow-hidden">
                        <img
                          src={cand.thumbUrl}
                          alt={cand.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-full h-full object-contain p-1 group-hover:scale-105 transition-transform"
                        />
                      </div>
                      <p className="text-[11px] font-semibold text-[var(--text-primary)] line-clamp-2 leading-tight">
                        {cand.title}
                      </p>
                      <span className="text-[9px] text-[var(--text-muted)] truncate">{cand.source}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-card-muted)] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 rounded-xl border theme-btn-outline text-xs font-semibold"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={processingImg}
            onClick={() => {
              onApply({
                imageData: previewData || '',
                imageUrl: previewData ? '' : previewUrl || '',
              });
              onClose();
            }}
            className="min-h-[42px] px-5 rounded-xl theme-btn-primary text-xs font-bold disabled:opacity-60 inline-flex items-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>Usar esta imagen</span>
          </button>
        </div>
      </div>
    </div>
  );
};
