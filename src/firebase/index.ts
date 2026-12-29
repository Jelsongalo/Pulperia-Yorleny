
'use client';

import { firebaseConfig } from '@/firebase/config';
import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore'

/**
 * Inicializa Firebase de forma segura.
 * Intenta primero la inicialización automática (ideal para Firebase App Hosting)
 * y recurre al objeto firebaseConfig dinámico si es necesario.
 */
export function initializeFirebase() {
  if (!getApps().length) {
    let firebaseApp: FirebaseApp;
    
    try {
      // Intenta inicializar sin argumentos para entornos que proveen variables automáticamente
      firebaseApp = initializeApp();
    } catch (e) {
      // Fallback al objeto configurado por variables de entorno (Dev/Prod)
      console.log(`Inicializando Firebase en modo: ${process.env.NODE_ENV}`);
      firebaseApp = initializeApp(firebaseConfig);
    }

    return getSdks(firebaseApp);
  }

  // Si ya está inicializado, retorna las instancias existentes
  return getSdks(getApp());
}

export function getSdks(firebaseApp: FirebaseApp) {
  return {
    firebaseApp,
    auth: getAuth(firebaseApp),
    firestore: getFirestore(firebaseApp)
  };
}

export * from './provider';
export * from './client-provider';
export * from './firestore/use-collection';
export * from './firestore/use-doc';
export * from './errors';
export * from './error-emitter';
