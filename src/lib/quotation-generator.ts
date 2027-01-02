'use client';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import type { CartItem, CustomerProfile, Quotation } from '@/lib/types';

const LOGO_URL = "https://firebasestorage.googleapis.com/v0/b/studio-1362202148-5dd25.firebasestorage.app/o/logo.png?alt=media&token=4612e27c-9c19-4157-8611-c33c59f4efe5";

export const generateQuotationDataUrl = async (
  quotation: Quotation,
  customer: CustomerProfile | null
): Promise<string> => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageCenter = doc.internal.pageSize.getWidth() / 2;
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 10;

  // Logo
  try {
    doc.addImage(LOGO_URL, 'PNG', pageCenter - 15, y, 30, 30);
    y += 35;
  } catch (e) {
    y += 10;
  }

  // Header
  doc.setFontSize(24);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(46, 125, 52); // Dark Green
  doc.text("COTIZACIÓN FORMAL", pageCenter, y, { align: 'center' });
  y += 10;

  doc.setFontSize(14);
  doc.setTextColor(0, 0, 0);
  doc.text("Pulpería Yorleny", pageCenter, y, { align: 'center' });
  y += 6;

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text("Teupasenti, El Paraíso, Honduras", pageCenter, y, { align: 'center' });
  y += 5;
  doc.text("Tel: 98218472 | Email: galos.corpo@gmail.com", pageCenter, y, { align: 'center' });
  y += 15;

  // Info Section Grid
  doc.setDrawColor(200);
  doc.line(14, y, pageWidth - 14, y);
  y += 8;

  doc.setFont('helvetica', 'bold');
  doc.text("CLIENTE:", 14, y);
  doc.text("DETALLES DE COTIZACIÓN:", 120, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.text(customer ? customer.fullName : "Consumidor Final / Interesado", 14, y);
  doc.text(`Número: ${quotation.id}`, 120, y);
  y += 5;

  if (customer?.identityNumber) {
    doc.text(`ID: ${customer.identityNumber}`, 14, y);
  }
  doc.text(`Fecha: ${new Date(quotation.createdAt).toLocaleDateString('es-HN')}`, 120, y);
  y += 5;

  if (customer?.phoneNumber) {
    doc.text(`Tel: ${customer.phoneNumber}`, 14, y);
  }
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(200, 0, 0);
  doc.text(`VÁLIDA HASTA: ${new Date(quotation.expiryDate).toLocaleDateString('es-HN')}`, 120, y);
  doc.setTextColor(0, 0, 0);
  y += 12;

  // Table
  autoTable(doc, {
    startY: y,
    head: [['Descripción del Artículo', 'Cantidad', 'Precio Unit.', 'Desc. %', 'Total']],
    body: quotation.items.map(item => [
      item.name,
      item.quantity,
      `L ${item.currentUnitPrice.toFixed(2)}`,
      `${item.appliedDiscount}%`,
      `L ${(item.currentUnitPrice * (Number(item.quantity) || 0) * (1 - (Number(item.appliedDiscount) || 0) / 100)).toFixed(2)}`
    ]),
    theme: 'grid',
    headStyles: { fillColor: [46, 125, 52], halign: 'center' },
    columnStyles: {
      0: { cellWidth: 'auto' },
      1: { halign: 'center', cellWidth: 20 },
      2: { halign: 'right', cellWidth: 30 },
      3: { halign: 'center', cellWidth: 20 },
      4: { halign: 'right', cellWidth: 35 },
    },
    styles: { fontSize: 9 },
  });

  y = (doc as any).lastAutoTable.finalY + 10;

  // Totals - Adjusted X positions from 140 to 120 to avoid overlap
  doc.setFontSize(11);
  doc.text(`Subtotal:`, 120, y);
  doc.text(`L ${quotation.subtotal.toFixed(2)}`, 190, y, { align: 'right' });
  y += 6;

  if (quotation.discountApplied > 0) {
      doc.text(`Descuentos:`, 120, y);
      doc.text(`- L ${quotation.discountApplied.toFixed(2)}`, 190, y, { align: 'right' });
      y += 6;
  }

  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(`TOTAL NETO:`, 120, y);
  doc.text(`L ${quotation.total.toFixed(2)}`, 190, y, { align: 'right' });
  y += 15;

  // Barcode for retrieval
  try {
    const canvas = document.createElement('canvas');
    JsBarcode(canvas, `COT-${quotation.id}`, {
      format: 'CODE128',
      width: 2,
      height: 40,
      displayValue: true,
      margin: 0,
      fontSize: 14
    });
    const barcodeDataUrl = canvas.toDataURL('image/png');
    doc.addImage(barcodeDataUrl, 'PNG', 14, y, 60, 15);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'italic');
    doc.text("Escanee este código en caja para procesar la venta", 14, y + 20);
  } catch (e) {
    console.error("Barcode gen failed", e);
  }

  // QRs and Social
  y += 35;
  doc.setDrawColor(230);
  doc.line(14, y, pageWidth - 14, y);
  y += 10;

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text("ENCUÉNTRANOS EN LÍNEA:", pageCenter, y, { align: 'center' });
  y += 5;

  try {
      const fbUrl = "https://www.facebook.com/profile.php?id=61577483142773";
      const waUrl = "https://wa.me/c/50498218472";

      const fbQr = await QRCode.toDataURL(fbUrl, { margin: 1 });
      const waQr = await QRCode.toDataURL(waUrl, { margin: 1 });

      doc.addImage(fbQr, 'PNG', pageCenter - 35, y, 25, 25);
      doc.addImage(waQr, 'PNG', pageCenter + 10, y, 25, 25);
      
      y += 28;
      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.text("Página de Facebook", pageCenter - 22.5, y, { align: 'center' });
      doc.text("Catálogo WhatsApp", pageCenter + 22.5, y, { align: 'center' });

  } catch (e) {
      console.error("QR gen failed", e);
  }

  y += 15;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'italic');
  doc.text("Notas:", 14, y);
  y += 5;
  doc.text("* Esta cotización tiene una validez de 10 días calendario a partir de su emisión.", 14, y);
  y += 4;
  doc.text("* Los artículos están sujetos a disponibilidad de stock en el momento de la compra.", 14, y);
  y += 4;
  doc.text("* Una vez vencido este documento, los precios pueden variar sin previo aviso.", 14, y);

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

export const viewOrPrintQuotation = (quotationDataUrl: string) => {
  const blob = dataURLtoBlob(quotationDataUrl);
  const blobUrl = URL.createObjectURL(blob);
  
  const newWindow = window.open(blobUrl, '_blank');
  if (!newWindow) {
    alert('Bloqueador de ventanas detectado. Por favor permita las ventanas emergentes para ver la cotización.');
  }
};
