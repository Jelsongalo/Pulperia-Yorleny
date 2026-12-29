'use client';
import jsPDF from 'jspdf';
import type { CustomerProfile, CreditRecord, SaleRecord } from '@/lib/types';

/**
 * Genera un PDF corto (80mm) con el estado de puntos y deudas del cliente.
 */
export const generateCustomerStatusReport = (
  customer: CustomerProfile,
  credits: CreditRecord[],
  sales: SaleRecord[]
): string => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [80, 150], // Formato ticket, altura variable
  });

  const pageCenter = doc.internal.pageSize.getWidth() / 2;
  let y = 5; // Margen superior reducido para evitar papel en blanco

  // Encabezado
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text("Pulpería Yorleny", pageCenter, y, { align: 'center' });
  y += 5;
  
  doc.setFontSize(9);
  doc.text("Tel: 93480176", pageCenter, y, { align: 'center' });
  y += 5;
  
  doc.text("ESTADO DE CUENTA", pageCenter, y, { align: 'center' });
  y += 8;

  // Info Cliente
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.text(`Cliente: ${customer.fullName}`, 5, y);
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.text(`ID: ${customer.identityNumber}`, 5, y);
  y += 4;
  doc.text(`Fecha: ${new Date().toLocaleDateString('es-HN')}`, 5, y);
  y += 6;

  doc.setLineWidth(0.2);
  doc.line(5, y, 75, y);
  y += 5;

  // Cálculos de Puntos
  const totalRedeemed = sales.reduce((acc, s) => acc + (s.paymentDetails?.pointsUsedValue || 0), 0);
  
  doc.setFont('helvetica', 'bold');
  doc.text("SISTEMA DE PUNTOS", 5, y);
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.text("Puntos Disponibles:", 5, y);
  doc.text(`L ${customer.accumulatedPoints.toFixed(2)}`, 75, y, { align: 'right' });
  y += 4;
  doc.text("Total Canjeados:", 5, y);
  doc.text(`L ${totalRedeemed.toFixed(2)}`, 75, y, { align: 'right' });
  y += 6;

  doc.line(5, y, 75, y);
  y += 5;

  // Cálculos de Créditos
  const now = new Date();
  const unpaid = credits.filter(c => !c.isPaid);
  const totalDebt = unpaid.reduce((acc, c) => acc + c.amount, 0);
  const overdueDebt = unpaid.reduce((acc, c) => {
      const dueDate = new Date(c.dueDate);
      return dueDate < now ? acc + c.amount : acc;
  }, 0);

  doc.setFont('helvetica', 'bold');
  doc.text("ESTADO DE CRÉDITOS", 5, y);
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.text("Deuda Total:", 5, y);
  doc.text(`L ${totalDebt.toFixed(2)}`, 75, y, { align: 'right' });
  y += 4;
  
  if (overdueDebt > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(200, 0, 0); // Rojo para mora
      doc.text("MONTO EN MORA:", 5, y);
      doc.text(`L ${overdueDebt.toFixed(2)}`, 75, y, { align: 'right' });
      doc.setTextColor(0, 0, 0);
  } else {
      doc.text("Mora (Vencido):", 5, y);
      doc.text("L 0.00", 75, y, { align: 'right' });
  }
  y += 10;

  // Footer breve
  doc.setFontSize(7);
  doc.setFont('helvetica', 'italic');
  doc.text("Este documento es solo para fines informativos.", pageCenter, y, { align: 'center' });
  y += 4;
  doc.text("¡Gracias por su preferencia!", pageCenter, y, { align: 'center' });

  return doc.output('datauristring');
};

export const viewOrPrintStatusReport = (dataUrl: string) => {
  const blob = dataURLtoBlob(dataUrl);
  const blobUrl = URL.createObjectURL(blob);
  const newWindow = window.open(blobUrl, '_blank');
  if (!newWindow) {
    alert('Permita las ventanas emergentes para ver el reporte.');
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
