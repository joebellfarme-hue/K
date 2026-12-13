import { MessageAttachmentPayload } from '../types';
import { truncate } from './format';

const MAX_ATTACHMENT_DATA_LEN = 620000;
const ALLOWED_DOC_MIME = new Set([
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('No se pudo leer el archivo.'));
    };
    reader.onerror = () => reject(new Error('Error al leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

function compressImageFile(file: File, maxDim = 1150): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('No se pudo procesar la imagen.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let dataUrl = canvas.toDataURL('image/jpeg', 0.74);
        if (dataUrl.length > 520000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.52);
        }
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo cargar la imagen seleccionada.'));
    };
    img.src = objectUrl;
  });
}

export async function prepareFileAttachment(file: File): Promise<MessageAttachmentPayload> {
  const cleanName = truncate((file.name || 'comprobante').trim(), 120);
  const lower = cleanName.toLowerCase();
  const isImage =
    file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(lower);

  if (isImage) {
    let dataUrl = '';
    let mimeType = 'image/jpeg';
    try {
      dataUrl = await compressImageFile(file);
    } catch {
      dataUrl = await readFileAsDataUrl(file);
      mimeType = file.type || 'image/jpeg';
    }
    if (dataUrl.length > MAX_ATTACHMENT_DATA_LEN) {
      throw new Error(
        'La imagen sigue siendo muy pesada. Recórtala un poco o toma una captura más ligera.'
      );
    }
    return { name: cleanName, mimeType, dataUrl };
  }

  const isAllowedDoc =
    ALLOWED_DOC_MIME.has(file.type) || /\.(pdf|txt|csv|doc|docx)$/i.test(lower);

  if (!isAllowedDoc) {
    throw new Error(
      'Formato no compatible. Adjunta una imagen (JPG, PNG, WEBP) o un documento (PDF, TXT, DOC).'
    );
  }

  if (file.size > 460 * 1024) {
    throw new Error(
      'El documento supera ~450 KB. Toma una captura de pantalla (imagen) del comprobante para comprimirlo automáticamente.'
    );
  }

  const dataUrl = await readFileAsDataUrl(file);
  if (dataUrl.length > MAX_ATTACHMENT_DATA_LEN) {
    throw new Error(
      'El documento supera el tamaño máximo permitido (~450 KB). Envía una captura de imagen del comprobante.'
    );
  }

  const fallbackMime = lower.endsWith('.pdf')
    ? 'application/pdf'
    : file.type || 'application/octet-stream';

  return {
    name: cleanName,
    mimeType: truncate(fallbackMime, 80),
    dataUrl,
  };
}

export function dataUrlToFile(
  dataUrl: string,
  fileName: string,
  mimeType: string
): File | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const bstr = atob(parts[1]);
    const u8arr = new Uint8Array(bstr.length);
    for (let i = 0; i < bstr.length; i++) {
      u8arr[i] = bstr.charCodeAt(i);
    }
    return new File([u8arr], fileName || 'comprobante', {
      type: mimeType || 'application/octet-stream',
    });
  } catch {
    return null;
  }
}

export function isImageAttachment(mimeType?: string, fileName?: string): boolean {
  if (mimeType && mimeType.startsWith('image/')) return true;
  if (fileName && /\.(png|jpe?g|webp|gif|bmp)$/i.test(fileName)) return true;
  return false;
}

export function buildWhatsappLink(phoneOrEmpty: string | undefined, text: string): string {
  const digits = (phoneOrEmpty || '').replace(/[^\d]/g, '');
  const encoded = encodeURIComponent(text);
  if (digits.length >= 8) {
    return `https://wa.me/${digits}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}
