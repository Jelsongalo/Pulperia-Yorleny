'use client';

/**
 * Genera un código de barras puramente aleatorio de 8 dígitos.
 * Se cambió de 12 a 8 dígitos por solicitud del usuario para mayor brevedad.
 */
export const generateBarcode = (): string => {
    // Generar un número aleatorio de 8 dígitos
    // Rango: 10,000,000 a 99,999,999
    const min = Math.pow(10, 7);
    const max = Math.pow(10, 8) - 1;
    const randomNumber = Math.floor(min + Math.random() * (max - min + 1));
    
    return randomNumber.toString();
};
