'use client';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import JsBarcode from 'jsbarcode';
import type { SaleRecord, CustomerProfile, CreditRecord } from '@/lib/types';
import { add } from 'date-fns';

const numeroALetras = (cantidad: number): string => {
    const numero = Math.floor(cantidad);
    const decimales = Math.round((cantidad - numero) * 100);

    const Unidades = (num: number): string => {
        switch(num) {
            case 1: return 'UN';
            case 2: return 'DOS';
            case 3: return 'TRES';
            case 4: return 'CUATRO';
            case 5: return 'CINCO';
            case 6: return 'SEIS';
            case 7: return 'SIETE';
            case 8: return 'OCHO';
            case 9: return 'NUEVE';
            default: return '';
        }
    };

    const Decenas = (num: number): string => {
        let decena = Math.floor(num/10);
        let unidad = num - (decena * 10);
        switch(decena) {
            case 1:
                switch(unidad) {
                    case 0: return 'DIEZ';
                    case 1: return 'ONCE';
                    case 2: return 'DOCE';
                    case 3: return 'TRECE';
                    case 4: return 'CATORCE';
                    case 5: return 'QUINCE';
                    default: return 'DIECI' + Unidades(unidad);
                }
            case 2:
                switch(unidad) {
                    case 0: return 'VEINTE';
                    default: return 'VEINTI' + Unidades(unidad);
                }
            case 3: return DecenasY('TREINTA', unidad);
            case 4: return DecenasY('CUARENTA', unidad);
            case 5: return DecenasY('CINCUENTA', unidad);
            case 6: return DecenasY('SESENTA', unidad);
            case 7: return DecenasY('SETENTA', unidad);
            case 8: return DecenasY('OCHENTA', unidad);
            case 9: return DecenasY('NOVENTA', unidad);
            case 0: return Unidades(unidad);
        }
        return '';
    };

    const DecenasY = (strSin: string, numUnidades: number): string => {
        if (numUnidades > 0)
            return strSin + ' Y ' + Unidades(numUnidades);
        return strSin;
    };

    const Centenas = (num: number): string => {
        let centenas = Math.floor(num / 100);
        let decenas = num - (centenas * 100);

        switch(centenas) {
            case 1:
                if (decenas > 0)
                    return 'CIENTO ' + Decenas(decenas);
                return 'CIEN';
            case 2: return 'DOSCIENTOS ' + Decenas(decenas);
            case 3: return 'TRESCIENTOS ' + Decenas(decenas);
            case 4: return 'CUATROCIENTOS ' + Decenas(decenas);
            case 5: return 'QUINIENTOS ' + Decenas(decenas);
            case 6: return 'SEISCIENTOS ' + Decenas(decenas);
            case 7: return 'SETECIENTOS ' + Decenas(decenas);
            case 8: return 'OCHOCIENTOS ' + Decenas(decenas);
            case 9: return 'NOVECIENTOS ' + Decenas(decenas);
        }
        return Decenas(decenas);
    };

    const Seccion = (num: number, divisor: number, strSingular: string, strPlural: string): string => {
        let cientos = Math.floor(num / divisor);
        let resto = num - (cientos * divisor);
        let letras = '';
        if (cientos > 0) {
            if (cientos > 1)
                letras = Centenas(cientos) + ' ' + strPlural;
            else
                letras = strSingular;
        }
        return letras;
    };

    const Miles = (num: number): string => {
        let divisor = 1000;
        let cientos = Math.floor(num / divisor);
        let resto = num - (cientos * divisor);
        let strMiles = Seccion(num, divisor, 'UN MIL', 'MIL');
        let strCentenas = Centenas(resto);
        if(strMiles === '')
            return strCentenas;

        return (strMiles + ' ' + strCentenas).trim();
    };

    const Millones = (num: number): string => {
        let divisor = 1000000;
        let cientos = Math.floor(num / divisor);
        let resto = num - (cientos * divisor);
        let strMillones = Seccion(num, divisor, 'UN MILLON DE', 'MILLONES DE');
        let strMiles = Miles(resto);

        if(strMillones === '')
            return strMiles;
        
        return (strMillones + ' ' + strMiles).trim();
    };

    const GetLempiras = (num: number): string => {
        if (num === 0) return 'CERO';
        let letras = Millones(num);
        if (num === 1) return letras.replace("UN", "UNO");
        if (letras.endsWith("UN")) {
            letras = letras + "O";
        }
        return letras;
    };

    if (numero === 0) {
        return `CERO LEMPIRAS ${decimales.toString().padStart(2, '0')}/100`;
    }
    
    const lempiras = GetLempiras(numero);
    const moneda = numero === 1 ? 'LEMPIRA' : 'LEMPIRAS';
    const centavos = `${decimales.toString().padStart(2, '0')}/100`;
    
    return `SON: ${lempiras} ${moneda} CON ${centavos}`;
}


export const generateInvoiceDataUrl = async (
  sale: SaleRecord,
  customer: CustomerProfile | null,
  status?: 'PAGADO' | 'PENDIENTE DE PAGO' | 'ANULADA'
): Promise<string> => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [80, 297],
  });

  const pageCenter = doc.internal.pageSize.getWidth() / 2;
  let y = 5; 

  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(0, 0, 0);
  doc.text("Pulpería Yorleny", pageCenter, y, { align: 'center' });
  y += 6;
  
  doc.setFontSize(10);
  doc.text('Tel: 93480176', pageCenter, y, { align: 'center' });
  y += 5;

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  const addressLines = doc.splitTextToSize('Aldea el ocotal barrio las flores calle principal', 70);
  doc.text(addressLines, pageCenter, y, { align: 'center' });
  y += (addressLines.length * 3.5);
  doc.text('Yorlenybonilla19861@gmail.com', pageCenter, y, { align: 'center' });
  y += 8;

  let finalStatus = status;
  if (!finalStatus) {
      if (sale.status === 'annulled') {
          finalStatus = 'ANULADA';
      } else if (sale.paymentDetails.amountOnCredit > 0) {
          finalStatus = 'PENDIENTE DE PAGO';
      } else {
          finalStatus = 'PAGADO';
      }
  }

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.setDrawColor(0);
  doc.setLineWidth(0.5);
  doc.rect(5, y, 70, 10);
  doc.text(`*** ${finalStatus} ***`, pageCenter, y + 6.5, { align: 'center' });
  y += 16;

  doc.setTextColor(0, 0, 0);
  doc.setLineDashPattern([0.5, 0.5], 0);
  doc.line(5, y, 75, y);
  y += 5;

  const saleDate = new Date(sale.saleDate);
  doc.setFontSize(9);
  
  doc.setFont('helvetica', 'bold');
  doc.text(`Factura #:`, 5, y);
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.text(sale.id, 5, y);
  y += 6;

  doc.setFont('helvetica', 'bold');
  doc.text(`Fecha:`, 5, y);
  doc.setFont('helvetica', 'normal');
  doc.text(saleDate.toLocaleDateString('es-HN'), 18, y);

  doc.setFont('helvetica', 'bold');
  doc.text(`Hora:`, 45, y);
  doc.setFont('helvetica', 'normal');
  doc.text(saleDate.toLocaleTimeString('es-HN', { hour: '2-digit', minute: '2-digit', hour12: true }), 55, y);
  y += 5;
  
  doc.setFont('helvetica', 'bold');
  doc.text(`Atendido por:`, 5, y);
  doc.setFont('helvetica', 'normal');
  doc.text(sale.sellerName, 28, y, { maxWidth: 50 });
  y += 5;

  doc.setFont('helvetica', 'bold');
  if (customer) {
    doc.text(`Cliente: ${customer.fullName}`, 5, y, { maxWidth: 70 });
    y += 4;
    doc.setFont('helvetica', 'normal');
    doc.text(`ID: ${customer.identityNumber}`, 5, y);
    if(customer.phoneNumber) {
        y += 4;
        doc.text(`Tel: ${customer.phoneNumber}`, 5, y);
    }
  } else {
    doc.text('Cliente: Consumidor Final', 5, y);
  }
  y += 7;

  autoTable(doc, {
    startY: y,
    head: [['Cant', 'Artículo', 'Precio', 'Desc.', 'Total']],
    body: sale.items.map(item => [
        item.quantity,
        item.productName,
        item.salePrice.toFixed(2),
        item.discountApplied.toFixed(2),
        ((item.salePrice * item.quantity) - item.discountApplied).toFixed(2)
    ]),
    theme: 'plain',
    styles: { fontSize: 7, cellPadding: 1, textColor: [0,0,0], font: 'helvetica' },
    headStyles: { fontStyle: 'bold', textColor: [0,0,0] },
    columnStyles: {
        0: { halign: 'center', cellWidth: 8 }, 
        1: { halign: 'left', cellWidth: 'auto' },
        2: { halign: 'right', cellWidth: 12 }, 
        3: { halign: 'right', cellWidth: 12 },
        4: { halign: 'right', cellWidth: 12 },
    },
    margin: { left: 5, right: 5 },
  });

  y = (doc as any).lastAutoTable.finalY + 6;
  
  doc.setFontSize(9);

  const totalsLines = [
      ['Subtotal:', `L ${sale.subtotal.toFixed(2)}`],
      ['Descuento Total:', `L ${sale.discountApplied.toFixed(2)}`],
      ['Puntos Canjeados:', `L ${sale.paymentDetails.pointsUsedValue.toFixed(2)}`],
  ];

  totalsLines.forEach(line => {
      const amountStr = line[1].replace('L ', '');
      const amount = parseFloat(amountStr);
      if (amount !== 0 || line[0] === 'Subtotal:') {
        doc.setFont('helvetica', 'normal');
        doc.text(line[0], 45, y, { align: 'right' });
        doc.setFont('helvetica', 'bold');
        doc.text(line[1], 75, y, { align: 'right' });
        y += 5;
      }
  });

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('Total a Pagar (HNL):', 45, y, { align: 'right' });
  doc.text(`L ${sale.total.toFixed(2)}`, 75, y, { align: 'right' });
  y += 6;

  doc.setFontSize(7);
  doc.setFont('helvetica', 'italic');
  doc.text(numeroALetras(sale.total), 75, y, { align: 'right', maxWidth: 70 });
  y += 6;

  // New Section: Cash Received and Change
  if (sale.paymentDetails.amountPaidInCash > 0) {
      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      doc.text('Efectivo Recibido:', 45, y, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(`L ${(sale.paymentDetails.amountReceived || sale.paymentDetails.amountPaidInCash).toFixed(2)}`, 75, y, { align: 'right' });
      y += 5;

      if ((sale.paymentDetails.changeGiven || 0) > 0) {
          doc.setFont('helvetica', 'normal');
          doc.text('Cambio:', 45, y, { align: 'right' });
          doc.setFont('helvetica', 'bold');
          doc.text(`L ${sale.paymentDetails.changeGiven?.toFixed(2)}`, 75, y, { align: 'right' });
          y += 5;
      }
  }

  if (sale.discountApplied > 0) {
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0, 0, 0);
      doc.text(`Usted ahorró hoy: L ${sale.discountApplied.toFixed(2)}`, 75, y, { align: 'right' });
      y += 5;
  }

  const paymentDetails = [
      ['Pagado en Efectivo:', `L ${sale.paymentDetails.amountPaidInCash.toFixed(2)}`],
      ['Pagado a Crédito:', `L ${sale.paymentDetails.amountOnCredit.toFixed(2)}`],
  ];

  paymentDetails.forEach(line => {
    if (parseFloat(line[1].replace('L ', '')) > 0) {
      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      doc.text(line[0], 45, y, { align: 'right' });
      doc.text(line[1], 75, y, { align: 'right' });
      y += 5;
    }
  });

  if (sale.paymentDetails.amountOnCredit > 0) {
      const dueDate = add(new Date(sale.saleDate), { months: 1 });
      y += 4;
      doc.setFontSize(9);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0, 0, 0); 
      const creditMsg = `NOTA: Tiene un mes para saldar la deuda. Vence el: ${dueDate.toLocaleDateString('es-HN')}`;
      const splitNote = doc.splitTextToSize(creditMsg, 70);
      doc.text(splitNote, pageCenter, y, { align: 'center' });
      y += (splitNote.length * 4) + 2;
  }

  y += 5;
  doc.setLineDashPattern([0.5, 0.5], 0);
  doc.line(5, y, 75, y);
  y += 5;

  try {
      const canvas = document.createElement('canvas');
      JsBarcode(canvas, sale.id, {
          format: 'CODE128',
          width: 2,
          height: 40,
          displayValue: false,
          margin: 0,
      });
      const barcodeDataUrl = canvas.toDataURL('image/png');
      doc.addImage(barcodeDataUrl, 'PNG', pageCenter - 25, y, 50, 10);
      y += 12;
      doc.setFontSize(7);
      doc.setFont('helvetica', 'normal');
      doc.text(sale.id, pageCenter, y, { align: 'center' });
      y += 8;

  } catch (e) {
      console.error("Failed to generate invoice elements", e);
  }

  doc.setFontSize(7);
  doc.setFont('helvetica', 'italic');
  const policyText = 'Política de devolución: Se aceptan cambios y devoluciones dentro de 30 días con su factura original y empaque en perfecto estado. No aplica en artículos en descuento. Aplican restricciones.';
  const policyLines = doc.splitTextToSize(policyText, 70);
  doc.text(policyLines, pageCenter, y, { align: 'center' });
  
  y += (policyLines.length * 3) + 5; 

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('¡Su compra nos inspira a mejorar cada día!', pageCenter, y, { align: 'center' });
  y += 5;
  doc.text('¡Gracias por su preferencia!', pageCenter, y, { align: 'center' });

  y += 50; 
  doc.setLineDashPattern([1, 1], 0);
  doc.setDrawColor(0);
  doc.setLineWidth(0.5);
  doc.line(5, y, 75, y);
  y += 25;
  doc.text(' ', pageCenter, y);

  return doc.output('datauristring');
};

export const generateCreditPaymentReceipt = async (
  credit: CreditRecord,
  customer: CustomerProfile,
): Promise<string> => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [80, 200],
  });

  const pageCenter = doc.internal.pageSize.getWidth() / 2;
  let y = 5;

  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text("Pulpería Yorleny", pageCenter, y, { align: 'center' });
  y += 6;
  
  doc.setFontSize(10);
  doc.text('Tel: 93480176', pageCenter, y, { align: 'center' });
  y += 5;

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text('COMPROBANTE DE PAGO', pageCenter, y, { align: 'center' });
  y += 8;

  doc.setLineWidth(0.2);
  doc.line(5, y, 75, y);
  y += 5;

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(`Cliente: ${customer.fullName}`, 5, y);
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.text(`Identidad: ${customer.identityNumber}`, 5, y);
  y += 6;

  doc.text(`Fecha Pago: ${new Date().toLocaleDateString('es-HN')}`, 5, y);
  y += 6;

  doc.setFont('helvetica', 'bold');
  doc.text("DETALLE DEL PAGO", 5, y);
  y += 5;
  
  doc.setFont('helvetica', 'normal');
  const description = credit.description || `Pago de crédito de venta #${credit.saleId.substring(0,8)}`;
  const descLines = doc.splitTextToSize(description, 70);
  doc.text(descLines, 5, y);
  y += (descLines.length * 4) + 2;

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text("MONTO PAGADO:", 5, y);
  doc.text(`L ${credit.amount.toFixed(2)}`, 75, y, { align: 'right' });
  y += 8;

  doc.setFontSize(8);
  doc.setFont('helvetica', 'italic');
  doc.text(numeroALetras(credit.amount), 75, y, { align: 'right', maxWidth: 70 });
  y += 10;

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text("¡Cuenta Saldada!", pageCenter, y, { align: 'center' });
  y += 5;
  doc.text("Gracias por su cumplimiento.", pageCenter, y, { align: 'center' });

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

export const viewOrPrintInvoice = (invoiceDataUrl: string, autoPrint: boolean = false) => {
  const blob = dataURLtoBlob(invoiceDataUrl);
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
      alert('Bloqueador de ventanas detectado. Por favor permita las ventanas emergentes para ver la factura.');
    }
  }
};
