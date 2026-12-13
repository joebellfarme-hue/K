import React, { useEffect, useRef } from 'react';
import { BrowserQRCodeSvgWriter } from '@zxing/library';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  className?: string;
  label?: string;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 180,
  className = '',
  label = 'Código QR',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
    const clean = (value || '').trim() || 'MI-NEGOCIO';
    try {
      const writer = new BrowserQRCodeSvgWriter();
      const svg = writer.write(clean, size, size);
      svg.setAttribute('width', String(size));
      svg.setAttribute('height', String(size));
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', label);
      svg.style.display = 'block';
      svg.style.maxWidth = '100%';
      svg.style.height = 'auto';
      el.appendChild(svg);
    } catch {
      const fallback = document.createElement('span');
      fallback.textContent = clean;
      fallback.className = 'text-xs font-mono-num text-slate-700';
      el.appendChild(fallback);
    }
  }, [value, size, label]);

  return <div ref={containerRef} className={className} />;
};

export async function renderQrToCanvasDataUrl(value: string, size = 320): Promise<string> {
  const writer = new BrowserQRCodeSvgWriter();
  const svg = writer.write((value || '').trim() || 'MI-NEGOCIO', size, size);
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  const serialized = new XMLSerializer().serializeToString(svg);
  const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    return await new Promise<string>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas no disponible'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, 0, 0, size, size);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Error al renderizar QR'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
