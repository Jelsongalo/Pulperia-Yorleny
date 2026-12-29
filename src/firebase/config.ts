
/**
 * Configuración de Firebase con soporte para múltiples formatos de variables de entorno.
 * Prioriza las variables estándar de Firebase para máxima compatibilidad con App Hosting y Vercel.
 */

const getFirebaseConfig = () => {
  const config = {
    apiKey: 
        process.env.NEXT_PUBLIC_FIREBASE_API_KEY || 
        process.env.NEXT_PUBLIC_PROD_FIREBASE_API_KEY || 
        process.env.NEXT_PUBLIC_DEV_FIREBASE_API_KEY,
    authDomain: 
        process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || 
        process.env.NEXT_PUBLIC_PROD_FIREBASE_AUTH_DOMAIN || 
        process.env.NEXT_PUBLIC_DEV_FIREBASE_AUTH_DOMAIN,
    projectId: 
        process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 
        process.env.NEXT_PUBLIC_PROD_FIREBASE_PROJECT_ID || 
        process.env.NEXT_PUBLIC_DEV_FIREBASE_PROJECT_ID,
    storageBucket: 
        process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || 
        process.env.NEXT_PUBLIC_PROD_FIREBASE_STORAGE_BUCKET || 
        process.env.NEXT_PUBLIC_DEV_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: 
        process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || 
        process.env.NEXT_PUBLIC_PROD_FIREBASE_MESSAGING_SENDER_ID || 
        process.env.NEXT_PUBLIC_DEV_FIREBASE_MESSAGING_SENDER_ID,
    appId: 
        process.env.NEXT_PUBLIC_FIREBASE_APP_ID || 
        process.env.NEXT_PUBLIC_PROD_FIREBASE_APP_ID || 
        process.env.NEXT_PUBLIC_DEV_FIREBASE_APP_ID,
  };

  // Log informativo en la consola del navegador para depuración
  if (typeof window !== 'undefined' && process.env.NODE_ENV === 'development') {
    console.log("%c[Firebase] Cargando configuración de entorno", "color: #d4af37; font-weight: bold;");
    if (!config.apiKey) {
        console.warn("[Firebase] Advertencia: No se detectó API Key en las variables de entorno.");
    }
  }
  
  return config;
};

export const firebaseConfig = getFirebaseConfig();
