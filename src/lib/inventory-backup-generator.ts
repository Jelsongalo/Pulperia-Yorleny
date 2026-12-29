'use client';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ProductItem } from '@/lib/types';

/**
 * Generates a PDF backup of the inventory for contingency purposes.
 * Products are sorted by their primary barcode (lexicographical order) to facilitate manual lookup.
 */
export const generateInventoryBackupPdf = (
  products: ProductItem[],
  branchName: string,
  title: string = 'Hoja de Contingencia de Inventario'
): string => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageCenter = doc.internal.pageSize.getWidth() / 2;
  let y = 20;

  // Header
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text(title, pageCenter, y, { align: 'center' });
  y += 10;

  doc.setFontSize(12);
  doc.setFont('helvetica', 'normal');
  doc.text(`Sucursal: ${branchName}`, 14, y);
  y += 6;
  doc.text(`Fecha de Generación: ${new Date().toLocaleString('es-HN')}`, 14, y);
  y += 10;

  doc.setFontSize(10);
  doc.setFont('helvetica', 'italic');
  doc.text("Use esta lista como referencia para ventas manuales. Los productos están ordenados por código de barras.", 14, y);
  y += 10;

  // SORTING LOGIC: Sort products by their first barcode as a string
  // This groups codes starting with 1, then 11, 12, 13... then 2, etc.
  const sortedProducts = [...products].sort((a, b) => {
    const codeA = (a.barcodes && a.barcodes.length > 0) ? a.barcodes[0] : 'ZZZZ'; // Put no-barcode items at the end
    const codeB = (b.barcodes && b.barcodes.length > 0) ? b.barcodes[0] : 'ZZZZ';
    return codeA.localeCompare(codeB);
  });

  // Table
  autoTable(doc, {
    startY: y,
    head: [['Código(s)', 'Producto / Talla / Color', 'Stock', 'Precio Venta']],
    body: sortedProducts.map(p => [
      p.barcodes?.join(', ') || 'N/A',
      `${p.name}${p.size ? ` (T: ${p.size})` : ''}${p.color ? ` - ${p.color}` : ''}`,
      p.stockQuantity.toString(),
      `L ${p.price.toFixed(2)}`
    ]),
    theme: 'grid',
    headStyles: { fillColor: [46, 125, 50], halign: 'center' },
    columnStyles: {
      0: { cellWidth: 45, fontSize: 8 },
      1: { cellWidth: 'auto', fontSize: 9 },
      2: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 35, halign: 'right', fontStyle: 'bold' },
    },
    styles: { overflow: 'linebreak' },
    margin: { left: 14, right: 14 },
  });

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

export const viewOrPrintInventoryBackup = (dataUrl: string) => {
  const blob = dataURLtoBlob(dataUrl);
  const blobUrl = URL.createObjectURL(blob);
  
  const newWindow = window.open(blobUrl, '_blank');
  if (!newWindow) {
    alert('Bloqueador de ventanas detectado. Por favor permita las ventanas emergentes para ver la hoja de contingencia.');
  }
};
