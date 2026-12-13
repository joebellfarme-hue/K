import { jsPDF } from 'jspdf';
import { InventoryItem } from '../types';
import { QUALITY_TIER_META } from './block4Logic';
import { formatNum, formatUsd, getShiftShortLabel, unitDecimalPlaces } from './format';
import { DailyClosingReport, ResolvedInvoiceData } from './invoiceUtils';

function detectJsPdfImageFormat(dataUrl?: string): 'PNG' | 'JPEG' | 'WEBP' | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return 'JPEG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return null;
}

export type InvoiceCurrencyView = 'BOTH' | 'BS' | 'USD';

function pdfSafe(input: string): string {
  return (input || '')
    .replace(/[•·]/g, '-')
    .replace(/[—–]/g, '-')
    .replace(/×/g, 'x')
    .replace(/…/g, '...')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    // Strip emojis / symbols outside Latin-1 so built-in PDF fonts never garble
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
    .trim();
}

function fmtMoneyView(usd: number, rate: number, view: InvoiceCurrencyView): string {
  const bs = +(usd * rate).toFixed(2);
  if (view === 'BS') return `${formatNum(bs, 2)} Bs`;
  if (view === 'USD') return formatUsd(usd);
  return `${formatUsd(usd)} (${formatNum(bs, 2)} Bs)`;
}

export function generatePosTicketPdf(
  inv: ResolvedInvoiceData,
  currencyView: InvoiceCurrencyView = 'BOTH'
): { blob: Blob; filename: string } {
  // Estimate height dynamically so thermal 80mm ticket never clips
  const estLines =
    26 +
    inv.lines.length * 3 +
    inv.payments.length * 2 +
    (inv.clientAddress ? 2 : 0) +
    (inv.fiscal.address ? 2 : 0);
  const heightMm = Math.max(155, Math.min(480, estLines * 4.2 + 28));

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [80, heightMm],
  });

  const left = 5;
  const right = 75;
  const center = 40;
  const maxW = 70;
  let y = 8;

  const lineText = (txt: string, size = 8, bold = false, align: 'left' | 'center' | 'right' = 'left') => {
    doc.setFont('courier', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    const clean = pdfSafe(txt);
    if (!clean) return;
    const wrapped = doc.splitTextToSize(clean, maxW) as string[];
    for (const part of wrapped) {
      const x = align === 'center' ? center : align === 'right' ? right : left;
      doc.text(part, x, y, { align });
      y += size * 0.44 + 0.8;
    }
  };

  const dashed = () => {
    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    doc.text('------------------------------------------', center, y, { align: 'center' });
    y += 3.6;
  };

  const eqLine = () => {
    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    doc.text('==========================================', center, y, { align: 'center' });
    y += 3.6;
  };

  // Business Header
  const posImgFmt = detectJsPdfImageFormat(inv.logoData);
  if (inv.logoData && posImgFmt) {
    try {
      doc.addImage(inv.logoData, posImgFmt, center - 7, y, 14, 14);
      y += 16.5;
    } catch {
      // Fallback cleanly to text-only header
    }
  }
  lineText(inv.businessName.toUpperCase(), 10, true, 'center');
  if (inv.fiscal.rif) lineText(`RIF: ${inv.fiscal.rif}`, 8, false, 'center');
  if (inv.fiscal.address) lineText(inv.fiscal.address, 7.5, false, 'center');
  if (inv.fiscal.phone) lineText(`Tlf: ${inv.fiscal.phone}`, 7.5, false, 'center');
  y += 1.5;

  lineText(
    inv.type === 'income' ? `FACTURA #: ${inv.invoiceNo}` : `COMPROBANTE #: ${inv.invoiceNo}`,
    9,
    true,
    'center'
  );
  lineText(`Control: ${inv.controlNo}`, 7.5, false, 'center');
  lineText(`Condicion: ${inv.condition.toUpperCase()}`, 7.5, false, 'center');
  y += 1;

  lineText(
    `Cajero: ${inv.staffName}${inv.staffShift ? ` (${getShiftShortLabel(inv.staffShift)})` : ''}`,
    8
  );
  lineText(`Fecha: ${inv.dateStr}   Hora: ${inv.timeStr}`, 8);
  lineText(`Cliente: ${inv.clientName}`, 8, true);
  if (inv.clientRif) lineText(`Cedula/RIF: ${inv.clientRif}`, 7.5);
  if (inv.clientPhone) lineText(`Tlf: ${inv.clientPhone}`, 7.5);
  if (inv.clientAddress) lineText(`Dir: ${inv.clientAddress}`, 7.5);

  eqLine();
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.text('DESCRIPCION', left, y);
  doc.text('CANT', 43, y, { align: 'right' });
  doc.text('P.UNIT', 58, y, { align: 'right' });
  doc.text('TOTAL', right, y, { align: 'right' });
  y += 3.4;
  dashed();

  for (const l of inv.lines) {
    const qtyStr = formatNum(l.qty, l.qty % 1 !== 0 ? 2 : 0);
    const uPriceStr =
      currencyView === 'BS'
        ? formatNum(l.unitPrice * inv.rate, 2)
        : formatNum(l.unitPrice, 2);
    const subStr =
      currencyView === 'BS'
        ? formatNum(l.subtotal * inv.rate, 2)
        : formatNum(l.subtotal, 2);

    const nameLines = doc.splitTextToSize(pdfSafe(l.name), 32) as string[];
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.text(nameLines[0] || '', left, y);
    doc.text(qtyStr, 43, y, { align: 'right' });
    doc.text(uPriceStr, 58, y, { align: 'right' });
    doc.text(subStr, right, y, { align: 'right' });
    y += 3.4;

    for (let i = 1; i < nameLines.length; i++) {
      doc.text(nameLines[i], left, y);
      y += 3.2;
    }
    if (currencyView === 'BOTH') {
      doc.setFontSize(6.5);
      doc.text(
        `  Bs: ${formatNum(l.subtotal * inv.rate, 2)}`,
        right,
        y,
        { align: 'right' }
      );
      y += 3.0;
    }
  }

  dashed();
  const rowKV = (label: string, val: string, bold = false, size = 8) => {
    doc.setFont('courier', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.text(pdfSafe(label), left, y);
    doc.text(pdfSafe(val), right, y, { align: 'right' });
    y += size * 0.44 + 1;
  };

  if (inv.ivaPercent > 0) {
    rowKV('Subtotal:', fmtMoneyView(inv.subtotalUsd, inv.rate, currencyView));
    rowKV(`IVA (${formatNum(inv.ivaPercent, 2)}%):`, fmtMoneyView(inv.ivaUsd, inv.rate, currencyView));
  }
  rowKV('TOTAL USD:', formatUsd(inv.totalUsd), true, 9);
  rowKV('TOTAL Bs:', `${formatNum(inv.totalBs, 2)} Bs`, true, 9);
  rowKV('Tasa ref.:', `${formatNum(inv.rate, 2)} Bs/$`, false, 7.5);

  dashed();
  lineText('FORMA DE PAGO:', 8, true);
  for (const p of inv.payments) {
    const valStr =
      p.currency === 'VES'
        ? `${formatNum(p.enteredAmount, 2)} Bs (${formatUsd(p.amountUsd)})`
        : `${formatUsd(p.amountUsd)}`;
    rowKV(`- ${p.method}${p.reference ? ` #${p.reference}` : ''}`, valStr, false, 7.5);
  }
  if (inv.receivedUsd > 0) {
    rowKV('Recibido:', formatUsd(inv.receivedUsd), false, 7.5);
  }
  if (inv.changeUsd > 0) {
    rowKV(
      'Cambio/Vuelto:',
      `${formatUsd(inv.changeUsd)} (${formatNum(inv.changeUsd * inv.rate, 2)} Bs)`,
      true,
      8
    );
    if (inv.changePayments && inv.changePayments.length > 0) {
      for (const ch of inv.changePayments) {
        const chVal =
          ch.currency === 'VES'
            ? `${formatNum(ch.enteredAmount, 2)} Bs (${formatUsd(ch.amountUsd)})`
            : formatUsd(ch.amountUsd);
        rowKV(`  > ${ch.method}${ch.reference ? ` #${ch.reference}` : ''}`, chVal, false, 7);
      }
    }
  }

  dashed();
  if (inv.fiscal.footerNote) {
    lineText(inv.fiscal.footerNote, 7.5, false, 'center');
  }
  lineText('Comprobante generado digitalmente', 7, false, 'center');

  const blob = doc.output('blob');
  return {
    blob,
    filename: `Ticket_POS_${inv.invoiceNo}.pdf`,
  };
}

export function generateFiscalInvoicePdf(
  inv: ResolvedInvoiceData,
  currencyView: InvoiceCurrencyView = 'BOTH'
): { blob: Blob; filename: string } {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageW = 215.9;
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 14;

  // Monogram / Brand Logo Box
  const fiscalImgFmt = detectJsPdfImageFormat(inv.logoData);
  let drewLogo = false;
  if (inv.logoData && fiscalImgFmt) {
    try {
      doc.addImage(inv.logoData, fiscalImgFmt, margin, y, 20, 20);
      drewLogo = true;
    } catch {
      drewLogo = false;
    }
  }
  if (!drewLogo) {
    doc.setDrawColor(30, 64, 175);
    doc.setFillColor(239, 246, 255);
    doc.roundedRect(margin, y, 20, 20, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(30, 64, 175);
    const initials = pdfSafe(inv.businessName)
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.charAt(0).toUpperCase())
      .join('') || 'MN';
    doc.text(initials, margin + 10, y + 12.5, { align: 'center' });
  }

  // Business Name & Address
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(pdfSafe(inv.businessName.toUpperCase()), margin + 24, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const bizLines = [
    inv.fiscal.address || 'Domicilio Fiscal por configurar en Ajustes',
    [inv.fiscal.phone ? `Tlf: ${inv.fiscal.phone}` : '', inv.fiscal.email || ''].filter(Boolean).join(' · '),
  ].filter(Boolean);
  let bizY = y + 11;
  for (const bl of bizLines) {
    const wrapped = doc.splitTextToSize(pdfSafe(bl), 92) as string[];
    for (const part of wrapped.slice(0, 2)) {
      doc.text(part, margin + 24, bizY);
      bizY += 4;
    }
  }

  // Right Box: RIF, Emission Date Grid, FACTURA #
  const rightX = margin + 122;
  const rightW = contentW - 122;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(pdfSafe(`RIF: ${inv.fiscal.rif || 'Por configurar'}`), rightX, y + 4);

  // Date grid box (LUGAR DE EMISIÓN | DÍA | MES | AÑO)
  const dateParts = inv.dateStr.split('/');
  const dStr = dateParts[0] || '--';
  const mStr = dateParts[1] || '--';
  const yStr = dateParts[2] || '----';
  doc.setDrawColor(51, 65, 85);
  doc.rect(rightX, y + 6.5, rightW, 11);
  doc.line(rightX + 30, y + 6.5, rightX + 30, y + 17.5);
  doc.line(rightX + 42, y + 6.5, rightX + 42, y + 17.5);
  doc.line(rightX + 54, y + 6.5, rightX + 54, y + 17.5);
  doc.setFontSize(6);
  doc.text('LUGAR DE EMISION', rightX + 15, y + 9.5, { align: 'center' });
  doc.text('DIA', rightX + 36, y + 9.5, { align: 'center' });
  doc.text('MES', rightX + 48, y + 9.5, { align: 'center' });
  doc.text('ANO', rightX + 60, y + 9.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Local / Caja', rightX + 15, y + 15, { align: 'center' });
  doc.text(pdfSafe(dStr), rightX + 36, y + 15, { align: 'center' });
  doc.text(pdfSafe(mStr), rightX + 48, y + 15, { align: 'center' });
  doc.text(pdfSafe(yStr), rightX + 60, y + 15, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(
    inv.type === 'income' ? `FACTURA N° ${inv.invoiceNo}` : `COMPROBANTE N° ${inv.invoiceNo}`,
    rightX,
    y + 24
  );

  y += 29;

  // Customer info block
  doc.setDrawColor(148, 163, 184);
  doc.roundedRect(margin, y, contentW, 21, 2, 2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Nombre o Razon Social:', margin + 3, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.text(pdfSafe(inv.clientName), margin + 41, y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.text('RIF / C.I.:', margin + 125, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.text(pdfSafe(inv.clientRif || 'N/A'), margin + 143, y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.text('Domicilio Fiscal:', margin + 3, y + 12);
  doc.setFont('helvetica', 'normal');
  doc.text(pdfSafe(inv.clientAddress || 'No especificado'), margin + 32, y + 12);

  doc.setFont('helvetica', 'bold');
  doc.text('Tlf.:', margin + 125, y + 12);
  doc.setFont('helvetica', 'normal');
  doc.text(pdfSafe(inv.clientPhone || 'N/A'), margin + 135, y + 12);

  doc.setFont('helvetica', 'bold');
  doc.text('Atendido por:', margin + 3, y + 18);
  doc.setFont('helvetica', 'normal');
  doc.text(
    pdfSafe(
      `${inv.staffName}${inv.staffShift ? ` (${getShiftShortLabel(inv.staffShift)})` : ''}   |   Hora: ${inv.timeStr}   |   Tasa: ${formatNum(inv.rate, 2)} Bs/$`
    ),
    margin + 27,
    y + 18
  );

  y += 26;

  // Table Header
  const drawTableHeader = (topY: number) => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(51, 65, 85);
    doc.rect(margin, topY, contentW, 8, 'FD');
    doc.line(margin + 24, topY, margin + 24, topY + 8);
    doc.line(margin + 114, topY, margin + 114, topY + 8);
    doc.line(margin + 150, topY, margin + 150, topY + 8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('CANTIDAD', margin + 12, topY + 5.3, { align: 'center' });
    doc.text('DESCRIPCION', margin + 69, topY + 5.3, { align: 'center' });
    doc.text(
      currencyView === 'USD' ? 'P. UNITARIO ($)' : currencyView === 'BS' ? 'P. UNITARIO (Bs)' : 'P. UNITARIO',
      margin + 132,
      topY + 5.3,
      { align: 'center' }
    );
    doc.text(
      currencyView === 'USD' ? 'TOTAL ($)' : currencyView === 'BS' ? 'TOTAL (Bs)' : 'TOTAL',
      margin + 169,
      topY + 5.3,
      { align: 'center' }
    );
    return topY + 8;
  };

  y = drawTableHeader(y);

  const tableEndLimit = 212;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);

  for (const l of inv.lines) {
    const descLines = doc.splitTextToSize(pdfSafe(l.name), 85) as string[];
    const rowH = Math.max(7.5, descLines.length * 4.2 + (currencyView === 'BOTH' ? 3.5 : 2));
    if (y + rowH > tableEndLimit) {
      doc.addPage();
      y = 16;
      y = drawTableHeader(y);
    }

    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, y, contentW, rowH);
    doc.line(margin + 24, y, margin + 24, y + rowH);
    doc.line(margin + 114, y, margin + 114, y + rowH);
    doc.line(margin + 150, y, margin + 150, y + rowH);

    const qtyTxt = `${formatNum(l.qty, unitDecimalPlaces(l.qty, l.unit))} ${l.unit}`;
    doc.text(pdfSafe(qtyTxt), margin + 12, y + 4.8, { align: 'center' });

    let dy = y + 4.8;
    for (const dl of descLines) {
      doc.text(dl, margin + 27, dy);
      dy += 4;
    }

    if (currencyView === 'BOTH') {
      doc.text(formatUsd(l.unitPrice), margin + 147, y + 4.5, { align: 'right' });
      doc.setFontSize(7);
      doc.setTextColor(71, 85, 105);
      doc.text(`${formatNum(l.unitPrice * inv.rate, 2)} Bs`, margin + 147, y + 8, { align: 'right' });
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);

      doc.setFont('helvetica', 'bold');
      doc.text(formatUsd(l.subtotal), margin + contentW - 3, y + 4.5, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(71, 85, 105);
      doc.text(`${formatNum(l.subtotal * inv.rate, 2)} Bs`, margin + contentW - 3, y + 8, { align: 'right' });
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
    } else if (currencyView === 'BS') {
      doc.text(`${formatNum(l.unitPrice * inv.rate, 2)}`, margin + 147, y + 5, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(`${formatNum(l.subtotal * inv.rate, 2)}`, margin + contentW - 3, y + 5, { align: 'right' });
      doc.setFont('helvetica', 'normal');
    } else {
      doc.text(formatUsd(l.unitPrice), margin + 147, y + 5, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(formatUsd(l.subtotal), margin + contentW - 3, y + 5, { align: 'right' });
      doc.setFont('helvetica', 'normal');
    }

    y += rowH;
  }

  // Ensure bottom summary sits neatly
  y = Math.max(y + 4, 214);
  if (y > 245) {
    doc.addPage();
    y = 20;
  }

  // Control No + Recibido por + Totals Box
  doc.setDrawColor(51, 65, 85);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(pdfSafe(`N° DE CONTROL ${inv.controlNo}`), margin, y + 6);

  doc.line(margin + 52, y + 14, margin + 106, y + 14);
  doc.setFontSize(7.5);
  doc.text('RECIBIDO POR', margin + 79, y + 18, { align: 'center' });

  // Totals right table
  const totX = margin + 114;
  const totW = contentW - 114;
  doc.rect(totX, y, totW, 21);
  doc.line(totX, y + 7, totX + totW, y + 7);
  doc.line(totX, y + 14, totX + totW, y + 14);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('SUB-TOTAL:', totX + 2, y + 4.8);
  doc.text(`I.V.A. (${formatNum(inv.ivaPercent, 0)}%):`, totX + 2, y + 11.8);
  doc.text('TOTAL A PAGAR:', totX + 2, y + 18.8);

  doc.setFont('helvetica', 'normal');
  doc.text(pdfSafe(fmtMoneyView(inv.subtotalUsd, inv.rate, currencyView)), totX + totW - 2, y + 4.8, { align: 'right' });
  doc.text(pdfSafe(fmtMoneyView(inv.ivaUsd, inv.rate, currencyView)), totX + totW - 2, y + 11.8, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.text(pdfSafe(fmtMoneyView(inv.totalUsd, inv.rate, currencyView)), totX + totW - 2, y + 18.8, { align: 'right' });

  y += 24;

  // Conditions & Payment Methods Box
  const payDesc = inv.payments
    .map((p) => {
      const amt =
        p.currency === 'VES'
          ? `${formatNum(p.enteredAmount, 2)} Bs (${formatUsd(p.amountUsd)})`
          : formatUsd(p.amountUsd);
      return `${p.method}: ${amt}${p.reference ? ` #${p.reference}` : ''}`;
    })
    .join(' | ');
  const payWrapped = doc.splitTextToSize(pdfSafe(`FORMA DE PAGO: ${payDesc}`), contentW - 6) as string[];
  const boxH = 12 + payWrapped.length * 4.2 + (inv.changeUsd > 0 ? 5 : 0);

  doc.roundedRect(margin, y, contentW, boxH, 2, 2);
  doc.line(margin, y + 7.5, margin + contentW, y + 7.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(
    `CONDICIONES DE PAGO:   CONTADO [${inv.condition === 'Contado' ? 'X' : ' '}]   CREDITO [${inv.condition === 'Crédito' ? 'X' : ' '}]   FECHA: ${pdfSafe(inv.dateStr)}`,
    margin + 3,
    y + 5
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  let py = y + 12;
  for (const pl of payWrapped) {
    doc.text(pl, margin + 3, py);
    py += 4.2;
  }
  if (inv.changeUsd > 0) {
    const chDetail =
      inv.changePayments && inv.changePayments.length > 0
        ? ` [${inv.changePayments
            .map((ch) =>
              ch.currency === 'VES'
                ? `${ch.method}: ${formatNum(ch.enteredAmount, 2)} Bs`
                : `${ch.method}: ${formatUsd(ch.amountUsd)}`
            )
            .join(' + ')}]`
        : '';
    doc.setFont('helvetica', 'bold');
    doc.text(
      pdfSafe(
        `Recibido: ${formatUsd(inv.receivedUsd)}  |  Cambio/Vuelto: ${formatUsd(inv.changeUsd)} (${formatNum(inv.changeUsd * inv.rate, 2)} Bs)${chDetail}`
      ),
      margin + 3,
      py
    );
  }

  y += boxH + 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    pdfSafe(inv.fiscal.footerNote || 'Documento emitido desde sistema de gestion de ventas.'),
    pageW / 2,
    Math.min(270, y),
    { align: 'center' }
  );

  const blob = doc.output('blob');
  return {
    blob,
    filename: `Factura_Fiscal_${inv.invoiceNo}.pdf`,
  };
}

export function generateCashClosingPdf(report: DailyClosingReport): { blob: Blob; filename: string } {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageW = 215.9;
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 14;

  const ensureSpace = (needed: number) => {
    if (y + needed > 264) {
      doc.addPage();
      y = 14;
    }
  };

  // Header
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin, y, contentW, 20, 2.5, 2.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(pdfSafe(`CUADRE DE CAJA Y CIERRE DE VENTAS - ${report.businessName}`), margin + 4, y + 7.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    pdfSafe(
      `Periodo: ${report.periodLabel}  |  Generado: ${report.generatedDateStr} ${report.generatedTimeStr}  |  Por: ${report.generatedBy}  |  Tasa: ${formatNum(report.rate, 2)} Bs/$`
    ),
    margin + 4,
    y + 14.5
  );
  y += 25;

  // KPI Grid (4 boxes)
  const kpiW = (contentW - 9) / 4;
  const kpis = [
    { label: `INGRESOS (${report.saleCount})`, usd: formatUsd(report.incomeUsd), bs: `${formatNum(report.incomeBs, 2)} Bs`, color: [16, 185, 129] as const },
    { label: `GASTOS (${report.expenseCount})`, usd: formatUsd(report.expenseUsd), bs: `${formatNum(report.expenseBs, 2)} Bs`, color: [220, 38, 38] as const },
    { label: 'BALANCE CAJA', usd: formatUsd(report.balanceUsd), bs: `${formatNum(report.balanceBs, 2)} Bs`, color: [30, 41, 59] as const },
    { label: 'GANANCIA EST.', usd: formatUsd(report.profitUsd), bs: `${formatNum(report.profitBs, 2)} Bs`, color: [5, 150, 105] as const },
  ];
  kpis.forEach((k, idx) => {
    const x = margin + idx * (kpiW + 3);
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(x, y, kpiW, 18, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafe(k.label), x + 3, y + 5);
    doc.setFontSize(10.5);
    doc.setTextColor(k.color[0], k.color[1], k.color[2]);
    doc.text(pdfSafe(k.usd), x + 3, y + 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(pdfSafe(k.bs), x + 3, y + 15.5);
  });
  y += 24;

  const sectionTitle = (title: string) => {
    ensureSpace(14);
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentW, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafe(title), margin + 3, y + 4.8);
    y += 9;
  };

  // 1. Payment Methods Breakdown
  sectionTitle('1. DESGLOSE POR MEDIOS DE PAGO');
  if (report.paymentBreakdown.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text('Sin movimientos en este periodo.', margin + 3, y + 4);
    y += 8;
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('METODO', margin + 2, y + 3);
    doc.text('OPS', margin + 72, y + 3, { align: 'right' });
    doc.text('ENTRADAS ($)', margin + 104, y + 3, { align: 'right' });
    doc.text('ENTRADAS (Bs)', margin + 142, y + 3, { align: 'right' });
    doc.text('SALIDAS ($)', margin + 166, y + 3, { align: 'right' });
    doc.text('NETO ($)', margin + contentW - 2, y + 3, { align: 'right' });
    y += 5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    for (const p of report.paymentBreakdown) {
      ensureSpace(7);
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 4.8, margin + contentW, y + 4.8);
      doc.text(pdfSafe(p.method), margin + 2, y + 3.5);
      doc.text(String(p.count), margin + 72, y + 3.5, { align: 'right' });
      doc.text(formatUsd(p.incomeUsd), margin + 104, y + 3.5, { align: 'right' });
      doc.text(`${formatNum(p.incomeBs, 2)}`, margin + 142, y + 3.5, { align: 'right' });
      doc.text(p.expenseUsd > 0 ? `-${formatUsd(p.expenseUsd)}` : '$0,00', margin + 166, y + 3.5, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(formatUsd(p.netUsd), margin + contentW - 2, y + 3.5, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      y += 5.5;
    }
    y += 4;
  }

  // 2. Outgoing Categories & Items (Rubros que salieron)
  sectionTitle('2. RUBROS QUE SALIERON (VENTAS POR CATEGORIA)');
  if (report.outgoingCategories.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text('No hubo salidas por ventas en este periodo.', margin + 3, y + 4);
    y += 8;
  } else {
    for (const grp of report.outgoingCategories) {
      ensureSpace(12);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 64, 175);
      doc.text(pdfSafe(`${grp.category}`), margin + 2, y + 4);
      doc.text(
        pdfSafe(`${formatUsd(grp.totalUsd)} (${formatNum(grp.totalBs, 2)} Bs)`),
        margin + contentW - 2,
        y + 4,
        { align: 'right' }
      );
      y += 6;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(51, 65, 85);
      for (const item of grp.items) {
        ensureSpace(6);
        const qStr = `${formatNum(item.qty, unitDecimalPlaces(item.qty, item.unit))} ${item.unit}`;
        doc.text(pdfSafe(`- ${item.name}`), margin + 6, y + 3.2);
        doc.text(pdfSafe(qStr), margin + 125, y + 3.2, { align: 'right' });
        doc.text(
          pdfSafe(`${formatUsd(item.totalUsd)} (${formatNum(item.totalBs, 2)} Bs)`),
          margin + contentW - 2,
          y + 3.2,
          { align: 'right' }
        );
        y += 4.8;
      }
      y += 2;
    }
    y += 2;
  }

  // 3. Incoming Merchandise / Abonos / Expenses / Withdrawals (Lo que entró / egresos / retiros)
  sectionTitle('3. COMPRAS, ABONOS, GASTOS Y RETIROS');
  if (report.incomingPurchases.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text('Sin compras de inventario, abonos, gastos ni retiros registrados.', margin + 3, y + 4);
    y += 8;
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    for (const inc of report.incomingPurchases) {
      const wrapped = doc.splitTextToSize(
        pdfSafe(`[${inc.kind.toUpperCase()}] ${inc.dateStr} ${inc.timeStr} - ${inc.description} (${inc.staffName})`),
        138
      ) as string[];
      ensureSpace(wrapped.length * 4.5 + 3);
      doc.setTextColor(15, 23, 42);
      let rowY = y + 3.5;
      for (const line of wrapped) {
        doc.text(line, margin + 2, rowY);
        rowY += 4.2;
      }
      doc.setFont('helvetica', 'bold');
      if (inc.kind === 'abono') {
        doc.setTextColor(5, 150, 105);
      } else if (inc.kind === 'retiro') {
        doc.setTextColor(180, 83, 9);
      } else {
        doc.setTextColor(220, 38, 38);
      }
      doc.text(
        pdfSafe(`${inc.kind === 'abono' ? '+' : '-'}${formatUsd(inc.amountUsd)}`),
        margin + contentW - 2,
        y + 3.5,
        { align: 'right' }
      );
      doc.setFont('helvetica', 'normal');
      y = rowY + 1.5;
    }
    y += 2;
  }

  // 4. Staff summary
  if (report.staffBreakdown.length > 0) {
    sectionTitle('4. RESUMEN POR PERSONAL / CAJERO Y TURNO');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    for (const st of report.staffBreakdown) {
      ensureSpace(6);
      const shiftSuffix = st.staffShift ? ` - ${getShiftShortLabel(st.staffShift)}` : '';
      doc.text(
        pdfSafe(`${st.staffName}${shiftSuffix} (${st.salesCount} ventas, ${st.expenseCount} egresos)`),
        margin + 2,
        y + 3.5
      );
      doc.setFont('helvetica', 'bold');
      doc.text(
        pdfSafe(`Ventas: ${formatUsd(st.salesUsd)} (${formatNum(st.salesBs, 2)} Bs)`),
        margin + contentW - 2,
        y + 3.5,
        { align: 'right' }
      );
      doc.setFont('helvetica', 'normal');
      y += 5.5;
    }
  }

  // 5. Arqueo de Gaveta (if present)
  if (report.arqueo) {
    const a = report.arqueo;
    y += 2;
    sectionTitle('5. ARQUEO DE GAVETA Y LOTES PUNTO DE VENTA');
    ensureSpace(34);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(
      pdfSafe(
        `Fondo inicial recibido: ${formatUsd(a.openingCashUsd)} (${formatNum(a.openingCashBs, 2)} Bs)   |   Retiros en turno: -${formatUsd(a.withdrawalsUsd)} (-${formatNum(a.withdrawalsBs, 2)} Bs)`
      ),
      margin + 2,
      y + 3.5
    );
    y += 6.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('CONCEPTO', margin + 2, y + 3);
    doc.text('ESPERADO SISTEMA', margin + 96, y + 3, { align: 'right' });
    doc.text('ENTREGADO / CONTADO', margin + 144, y + 3, { align: 'right' });
    doc.text('DIFERENCIA', margin + contentW - 2, y + 3, { align: 'right' });
    y += 5;

    const arqRows = [
      {
        label: 'Efectivo Divisas ($)',
        exp: formatUsd(a.expectedCashUsd),
        dec: formatUsd(a.declaredCashUsd),
        diff: `${a.diffUsd >= 0 ? '+' : '-'}${formatUsd(Math.abs(a.diffUsd))}`,
        statusDiff: a.diffUsd,
      },
      {
        label: 'Efectivo Bolivares (Bs)',
        exp: `${formatNum(a.expectedCashBs, 2)} Bs`,
        dec: `${formatNum(a.declaredCashBs, 2)} Bs`,
        diff: `${a.diffBs >= 0 ? '+' : '-'}${formatNum(Math.abs(a.diffBs), 2)} Bs`,
        statusDiff: a.diffBs,
      },
      {
        label: `Lotes Punto / Biopago (${a.declaredPosCount} lotes)`,
        exp: `${formatNum(a.expectedPosBs, 2)} Bs`,
        dec: `${formatNum(a.declaredPosBs, 2)} Bs`,
        diff: `${a.diffPosBs >= 0 ? '+' : '-'}${formatNum(Math.abs(a.diffPosBs), 2)} Bs`,
        statusDiff: a.diffPosBs,
      },
    ];

    for (const r of arqRows) {
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 4.8, margin + contentW, y + 4.8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(pdfSafe(r.label), margin + 2, y + 3.5);
      doc.text(pdfSafe(r.exp), margin + 96, y + 3.5, { align: 'right' });
      doc.text(pdfSafe(r.dec), margin + 144, y + 3.5, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      if (Math.abs(r.statusDiff) < 0.01) {
        doc.setTextColor(5, 150, 105);
      } else if (r.statusDiff > 0) {
        doc.setTextColor(37, 99, 235);
      } else {
        doc.setTextColor(220, 38, 38);
      }
      doc.text(pdfSafe(Math.abs(r.statusDiff) < 0.01 ? 'CUADRADO' : r.diff), margin + contentW - 2, y + 3.5, {
        align: 'right',
      });
      y += 5.5;
    }

    if (a.notes) {
      y += 2;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(pdfSafe(`Observaciones de arqueo: ${a.notes}`), margin + 2, y + 3.5);
    }
  }

  const cleanDate = report.generatedDateStr.replace(/[/:]/g, '-');
  const blob = doc.output('blob');
  return {
    blob,
    filename: `Cuadre_Caja_${cleanDate}.pdf`,
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function shareOrDownloadPdf(
  blob: Blob,
  filename: string,
  title: string
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  try {
    const file = new File([blob], filename, { type: 'application/pdf' });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      (!navigator.canShare || navigator.canShare({ files: [file] }))
    ) {
      await navigator.share({
        title,
        files: [file],
      });
      return 'shared';
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'cancelled';
    }
  }
  triggerBlobDownload(blob, filename);
  return 'downloaded';
}

export type ShelfTagSize = 'compact' | 'medium' | 'large';

export function generateShelfPriceTagsPdf(params: {
  businessName: string;
  rate: number;
  items: InventoryItem[];
  size: ShelfTagSize;
}): { blob: Blob; filename: string } {
  const { businessName, rate, items, size } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageW = 215.9;
  const pageH = 279.4;
  const marginX = 10;
  const marginY = 10;
  const gap = 4;

  const cols = size === 'compact' ? 3 : size === 'medium' ? 2 : 2;
  const rows = size === 'compact' ? 5 : size === 'medium' ? 4 : 3;
  const cardW = (pageW - marginX * 2 - gap * (cols - 1)) / cols;
  const cardH = (pageH - marginY * 2 - gap * (rows - 1)) / rows;
  const perPage = cols * rows;

  items.forEach((item, index) => {
    if (index > 0 && index % perPage === 0) {
      doc.addPage();
    }
    const slot = index % perPage;
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const x = marginX + col * (cardW + gap);
    const y = marginY + row * (cardH + gap);

    // Card outline & top accent bar
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, y, cardW, cardH, 2.5, 2.5, 'FD');

    doc.setFillColor(29, 78, 216);
    doc.rect(x + 0.2, y + 0.2, cardW - 0.4, 6.2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(255, 255, 255);
    doc.text(pdfSafe(businessName).slice(0, 28), x + 2.5, y + 4.3);

    if (item.qualityTier) {
      const tierLabel = QUALITY_TIER_META[item.qualityTier].label.toUpperCase();
      doc.setFontSize(6.5);
      doc.text(pdfSafe(tierLabel), x + cardW - 2.5, y + 4.3, { align: 'right' });
    }

    // Product title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(size === 'compact' ? 9.5 : 11);
    doc.setTextColor(15, 23, 42);
    const titleLines = doc.splitTextToSize(pdfSafe(item.name), cardW - 5).slice(0, 2);
    doc.text(titleLines, x + 2.5, y + 11.5);

    // USD Prominent Price
    const priceY = y + (size === 'compact' ? cardH * 0.56 : cardH * 0.54);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(size === 'compact' ? 17 : size === 'medium' ? 21 : 24);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafe(formatUsd(item.salePrice)), x + 2.5, priceY);

    // Unit badge
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(pdfSafe(`x ${item.unit}`), x + cardW - 2.5, priceY, { align: 'right' });

    // Bs converted price
    const bsY = priceY + (size === 'compact' ? 6.5 : 8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(size === 'compact' ? 10 : 12);
    doc.setTextColor(29, 78, 216);
    const bsText = rate > 0 ? `${formatNum(item.salePrice * rate, 2)} Bs` : 'Bs segun tasa';
    doc.text(pdfSafe(bsText), x + 2.5, bsY);

    // Footer pack / barcode
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    const packNote =
      item.unitsPerPack && item.unitsPerPack > 1 && item.packPrice && item.packPrice > 0
        ? `${item.packName || 'Caja'} (${item.unitsPerPack}): ${formatUsd(item.packPrice)}`
        : item.category;
    doc.text(pdfSafe(packNote).slice(0, 32), x + 2.5, y + cardH - 3);
    if (item.barcode) {
      doc.text(pdfSafe(item.barcode).slice(0, 18), x + cardW - 2.5, y + cardH - 3, { align: 'right' });
    }
  });

  const blob = doc.output('blob');
  return {
    blob,
    filename: `Habladores_Precios_${new Date().toISOString().slice(0, 10)}.pdf`,
  };
}
