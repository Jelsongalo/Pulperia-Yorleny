'use client';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CashFlowRecord } from '@/lib/types';

/**
 * Genera un PDF detallado de los movimientos de una sesión de caja.
 * Incluye fondo inicial, movimientos individuales y saldo progresivo.
 */
export const generateMovementReport = (
  movements: CashFlowRecord[],
  openingFund: number,
  registerName: string,
  userName: string,
  branchName: string
): string => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageCenter = doc.internal.pageSize.getWidth() / 2;
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 15;

  // Header
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text("Pulpería Yorleny", pageCenter, y, { align: 'center' });
  y += 8;

  doc.setFontSize(12);
  doc.text("BITÁCORA DE MOVIMIENTOS DE CAJA", pageCenter, y, { align: 'center' });
  y += 10;

  // Info Section
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Sucursal: ${branchName}`, 14, y);
  doc.text(`Caja: ${registerName}`, 100, y);
  y += 5;
  doc.text(`Generado por: ${userName}`, 14, y);
  doc.text(`Fecha/Hora Impresión: ${new Date().toLocaleString('es-HN')}`, 100, y);
  y += 8;

  doc.setLineWidth(0.1);
  doc.line(14, y, pageWidth - 14, y);
  y += 8;

  doc.setFont('helvetica', 'bold');
  doc.text(`FONDO DE APERTURA:`, 14, y);
  doc.text(`L ${openingFund.toFixed(2)}`, pageWidth - 14, y, { align: 'right' });
  y += 10;

  // SORT CRITICAL: Chronological order to calculate running balance
  const sortedMovements = [...movements].sort((a, b) => new Date(a.recordDate).getTime() - new Date(b.recordDate).getTime());

  let runningBalance = openingFund;
  const tableRows = sortedMovements.map(m => {
    const amount = m.type === 'Income' ? m.amount : -m.amount;
    runningBalance += amount;
    return [
      new Date(m.recordDate).toLocaleTimeString('es-HN', { hour: '2-digit', minute: '2-digit' }),
      m.description,
      m.type === 'Income' ? 'INGRESO' : 'EGRESO',
      `L ${m.amount.toFixed(2)}`,
      `L ${runningBalance.toFixed(2)}`
    ];
  });

  autoTable(doc, {
    startY: y,
    head: [['Hora', 'Concepto del Movimiento', 'Tipo', 'Monto', 'Saldo Progresivo']],
    body: tableRows,
    theme: 'grid',
    headStyles: { fillColor: [46, 125, 52], halign: 'center' },
    columnStyles: {
      0: { cellWidth: 18, halign: 'center' },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 20, halign: 'center' },
      3: { cellWidth: 28, halign: 'right' },
      4: { cellWidth: 32, halign: 'right', fontStyle: 'bold' },
    },
    styles: { fontSize: 8 },
  });

  y = (doc as any).lastAutoTable.finalY + 12;

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(`SALDO FINAL CALCULADO:`, pageWidth - 80, y);
  doc.text(`L ${runningBalance.toFixed(2)}`, pageWidth - 14, y, { align: 'right' });

  return doc.output('datauristring');
};

const dataURLtoBlob = (dataurl: string) => {
  const arr = dataurl.split(',');
  const mime = arr[0].match(/:(.*?);/)![1];
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new Blob([u8arr], { type: mime });
};

export const viewOrPrintMovementReport = (dataUrl: string) => {
  const blob = dataURLtoBlob(dataUrl);
  const blobUrl = URL.createObjectURL(blob);
  window.open(blobUrl, '_blank');
};
