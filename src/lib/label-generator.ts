
'use client';
import JsBarcode from 'jsbarcode';
import type { ProductItem } from '@/lib/types';

/**
 * Generates an array of individual barcode label images (PNG Data URIs).
 * Each unique barcode in the products list gets one image.
 * For products with multiple barcodes, we use the first one (primary/system-generated).
 *
 * @param products The array of product items.
 * @returns An array of objects containing the product name and its label as a data URI.
 */
export const generateLabelImages = (products: ProductItem[]): { name: string, barcode: string, dataUri: string }[] => {
    const labels: { name: string, barcode: string, dataUri: string }[] = [];
    const processedBarcodes = new Set<string>();

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    const width = 600;
    const height = 300;
    canvas.width = width;
    canvas.height = height;

    products.forEach(product => {
        // Use the first barcode as the representative one for printing
        const primaryBarcode = product.barcodes?.[0];
        
        if (!primaryBarcode || processedBarcodes.has(primaryBarcode)) {
            return;
        }

        if (!ctx) return;

        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, width, height);

        ctx.strokeStyle = '#cccccc';
        ctx.lineWidth = 4;
        ctx.strokeRect(10, 10, width - 20, height - 20);

        ctx.fillStyle = 'black';
        ctx.font = 'bold 36px Arial';
        ctx.textAlign = 'left';
        ctx.fillText(product.name.toUpperCase(), 30, 60, width - 60);

        try {
            const barcodeCanvas = document.createElement('canvas');
            JsBarcode(barcodeCanvas, primaryBarcode, {
                format: 'CODE128',
                width: 4,
                height: 100,
                displayValue: false,
                margin: 0,
            });
            
            const barcodeWidth = width - 100;
            const barcodeX = (width - barcodeWidth) / 2;
            ctx.drawImage(barcodeCanvas, barcodeX, 85, barcodeWidth, 120);
        } catch (e) {
            console.error('Error generating barcode:', e);
        }

        ctx.font = '24px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(primaryBarcode, width / 2, 230);

        ctx.font = 'bold 48px Arial';
        ctx.textAlign = 'right';
        ctx.fillText(`L ${product.price.toFixed(2)}`, width - 30, 280);

        labels.push({
            name: product.name,
            barcode: primaryBarcode,
            dataUri: canvas.toDataURL('image/png')
        });

        processedBarcodes.add(primaryBarcode);
    });

    return labels;
};

export const viewOrPrintLabels = (labels: { name: string, barcode: string, dataUri: string }[]) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
        alert('No se pudo abrir la ventana de visualización. Por favor, deshabilite el bloqueador de ventanas emergentes.');
        return;
    }

    const title = `Etiquetas Individuales - ${new Date().toLocaleDateString()}`;
    
    let htmlContent = `
        <html>
            <head>
                <title>${title}</title>
                <style>
                    body { font-family: sans-serif; padding: 20px; background: #f4f4f4; }
                    .container { max-width: 800px; margin: 0 auto; background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
                    h1 { color: #333; text-align: center; }
                    p { text-align: center; color: #666; margin-bottom: 30px; }
                    .label-card { border: 1px solid #ddd; padding: 15px; margin-bottom: 20px; display: flex; flex-direction: column; align-items: center; }
                    .label-info { margin-bottom: 10px; font-weight: bold; width: 100%; display: flex; justify-content: space-between; }
                    img { max-width: 100%; border: 1px solid #eee; }
                    .btn { display: inline-block; padding: 10px 20px; background: #d4af37; color: white; text-decoration: none; border-radius: 4px; margin-top: 10px; font-size: 14px; }
                    .btn:hover { background: #b08d2c; }
                </style>
            </head>
            <body>
                <div class="container">
                    <h1>Etiquetas para Impresión</h1>
                    <p>Haga clic derecho en la imagen y elija "Guardar imagen como..." o use el botón de descarga. Luego puede imprimir la cantidad necesaria en su máquina de etiquetas.</p>
                    ${labels.map(label => `
                        <div class="label-card">
                            <div class="label-info">
                                <span>${label.name}</span>
                                <span style="color: #888;">Cód: ${label.barcode}</span>
                            </div>
                            <img src="${label.dataUri}" alt="${label.name}" />
                            <a href="${label.dataUri}" download="etiqueta_${label.barcode}.png" class="btn">Descargar Imagen</a>
                        </div>
                    `).join('')}
                </div>
            </body>
        </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
};
