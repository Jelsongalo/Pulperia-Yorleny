'use client';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { PaymentRecord, UserProfile } from '@/lib/types';

const LOGO_URL = "https://firebasestorage.googleapis.com/v0/b/studio-1362202148-5dd25.firebasestorage.app/o/logo.png?alt=media&token=4612e27c-9c19-4157-8611-c33c59f4efe5";

export const generatePaymentReceiptDataUrl = async (
  payment: PaymentRecord,
  employee: UserProfile
): Promise<string> => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [80, 200], // Ticket format
  });

  const pageCenter = doc.internal.pageSize.getWidth() / 2;
  let y = 5;

  // Logo
  try {
    doc.addImage(LOGO_URL, 'PNG', pageCenter - 15, y, 30, 30);
    y += 32;
  } catch (e) {
    console.error("Failed to load logo for payment receipt", e);
    y += 5;
  }

  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text("Pulpería Yorleny", pageCenter, y, { align: 'center' });
  y += 6;
  
  doc.setFontSize(10);
  doc.text("Tel: 93480176", pageCenter, y, { align: 'center' });
  y += 6;

  doc.setFontSize(12);
  doc.text("Recibo de Pago de Salario", pageCenter, y, { align: 'center' });
  y += 8;

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Fecha: ${new Date(payment.paymentDate).toLocaleDateString('es-HN')}`, 5, y);
  y += 6;
  
  doc.text("Yorlenybonilla19861@gmail.com", 5, y);
  y += 8;

  doc.setLineWidth(0.2);
  doc.line(5, y, 75, y);
  y += 5;

  // Información del Empleado
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text("Empleado:", 5, y);
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.text(`${employee.firstName} ${employee.lastName}`, 5, y);
  y += 4.5;
  doc.text(`ID: ${employee.identityNumber}`, 5, y);
  y += 4.5;
  doc.text(`Rol: ${employee.role}`, 5, y);
  y += 8;

  // Detalles del pago
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text("Resumen de Liquidación", 5, y);
  y += 6;

  const paymentDetails = [
    { label: "Salario Base", value: `L ${payment.baseSalary.toFixed(2)}` },
    { label: "Adelantos", value: `- L ${payment.advancesDeducted.toFixed(2)}` },
  ];
  
  doc.setFontSize(9);
  paymentDetails.forEach(detail => {
    doc.setFont('helvetica', 'normal');
    doc.text(detail.label, 5, y);
    doc.text(detail.value, 75, y, { align: 'right' });
    y += 5;
  });

  doc.setLineWidth(0.2);
  doc.line(5, y, 75, y);
  y += 6;
  
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text("NETO PAGADO", 5, y);
  doc.text(`L ${payment.amount.toFixed(2)}`, 75, y, { align: 'right' });
  y += 10;

  // Tabla de adelantos (compacta)
  if (payment.advances && payment.advances.length > 0) {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text("Detalle de Adelantos", 5, y);
    y += 2;
    
    autoTable(doc, {
      startY: y,
      head: [['Fecha', 'Motivo', 'Monto']],
      body: payment.advances.map(adv => [
          new Date(adv.date).toLocaleDateString('es-HN'),
          adv.reason,
          `L ${adv.amount.toFixed(2)}`
      ]),
      theme: 'plain',
      styles: { fontSize: 7, cellPadding: 1 },
      headStyles: { fontStyle: 'bold' },
      columnStyles: {
          2: { halign: 'right' },
      },
      margin: { left: 5, right: 5 }
    });
    y = (doc as any).lastAutoTable.finalY + 15;
  } else {
      y += 15;
  }

  // Firmas Apiladas (Vertical)
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  
  doc.line(15, y, 65, y);
  doc.text("Firma Empleado", 40, y + 4, { align: 'center'});
  
  y += 15;
  doc.line(15, y, 65, y);
  doc.text("Firma Autorizada", 40, y + 4, { align: 'center'});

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

export const viewOrPrintPaymentReceipt = (receiptDataUrl: string, autoPrint: boolean = false) => {
  const blob = dataURLtoBlob(receiptDataUrl);
  const blobUrl = URL.createObjectURL(blob);

  if (autoPrint) {
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.src = blobUrl;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => document.body.removeChild(iframe), 1000);
      }, 500);
    };
  } else {
    const newWindow = window.open(blobUrl, '_blank');
    if (!newWindow) {
      alert('Bloqueador de ventanas emergentes activado.');
    }
  }
};