'use client';
import jsPDF from 'jspdf';
import type { CompanyDebt, DebtPayment } from '@/lib/types';

const LOGO_URL = "https://firebasestorage.googleapis.com/v0/b/studio-1362202148-5dd25.firebasestorage.app/o/logo.png?alt=media&token=4612e27c-9c19-4157-8611-c33c59f4efe5";

/**
 * Genera un PDF de recibo de egreso para pagos realizados por la empresa.
 */
export const generateCompanyDebtReceipt = (
  debt: CompanyDebt,
  payment: DebtPayment
): string => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [80, 180], // Formato Ticket
  });

  const pageCenter = doc.internal.pageSize.getWidth() / 2;
  let y = 5;

  // Header Logo
  try {
    doc.addImage(LOGO_URL, 'PNG', pageCenter - 15, y, 30, 30);
    y += 32;
  } catch (e) {
    y += 5;
  }

  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text("Pulpería Yorleny", pageCenter, y, { align: 'center' });
  y += 6;
  
  doc.setFontSize(10);
  doc.text('COMPROBANTE DE EGRESO', pageCenter, y, { align: 'center' });
  y += 8;

  doc.setLineWidth(0.2);
  doc.line(5, y, 75, y);
  y += 6;

  // Información del Pago
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(`Beneficiario:`, 5, y);
  doc.setFont('helvetica', 'normal');
  doc.text(debt.entityName, 25, y, { maxWidth: 50 });
  y += 6;

  doc.setFont('helvetica', 'bold');
  doc.text(`Fecha:`, 5, y);
  doc.setFont('helvetica', 'normal');
  doc.text(new Date(payment.date).toLocaleString('es-HN'), 25, y);
  y += 6;

  doc.setFont('helvetica', 'bold');
  doc.text(`Fuente:`, 5, y);
  doc.setFont('helvetica', 'normal');
  doc.text(payment.source === 'bank' ? 'TRANSFERENCIA BANCARIA' : 'CAJA DE SUCURSAL', 25, y);
  y += 8;

  doc.setLineWidth(0.1);
  doc.line(5, y, 75, y);
  y += 6;

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text("MONTO PAGADO:", 5, y);
  doc.text(`L ${payment.amount.toFixed(2)}`, 75, y, { align: 'right' });
  y += 8;

  if (payment.description) {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text("Nota del Abono:", 5, y);
    y += 4;
    doc.setFont('helvetica', 'normal');
    const splitNote = doc.splitTextToSize(payment.description, 70);
    doc.text(splitNote, 5, y);
    y += (splitNote.length * 4) + 4;
  }

  doc.line(5, y, 75, y);
  y += 6;

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text("Saldo Pendiente Actual:", 5, y);
  doc.setFont('helvetica', 'bold');
  doc.text(`L ${debt.remainingBalance.toFixed(2)}`, 75, y, { align: 'right' });
  y += 15;

  // Firmas
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.line(15, y, 65, y);
  doc.text("Firma Recibí Conforme", 40, y + 4, { align: 'center'});
  y += 15;
  doc.line(15, y, 65, y);
  doc.text("Firma Entregado por", 40, y + 4, { align: 'center'});

  return doc.output('datauristring');
};

export const viewOrPrintCompanyDebtReceipt = (dataUrl: string) => {
  const blob = dataURLtoBlob(dataUrl);
  const blobUrl = URL.createObjectURL(blob);
  const newWindow = window.open(blobUrl, '_blank');
  if (!newWindow) {
    alert('Permita las ventanas emergentes para visualizar el recibo.');
  }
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
