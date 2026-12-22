// Konfigurasi proyek. Isi dari Firebase Console → Project settings → Your apps (Web).
// Nilai ini memang publik; keamanan ditegakkan oleh firestore.rules dan Apps Script.
export const FIREBASE_VERSION = '13.5.1';

export const firebaseConfig = {
  apiKey: 'ISI_API_KEY',
  authDomain: 'ISI_PROJECT_ID.firebaseapp.com',
  projectId: 'ISI_PROJECT_ID',
  appId: 'ISI_APP_ID',
};

// URL Web App Apps Script (Deploy → Web app → URL yang berakhiran /exec).
export const GATEWAY_URL = 'ISI_URL_APPS_SCRIPT';

// Pengembangan lokal: http://localhost:5000/?emulator memakai Firebase Emulator (auth 9099, firestore 8080).
export const USE_EMULATORS = ['localhost', '127.0.0.1'].includes(location.hostname)
  && new URLSearchParams(location.search).has('emulator');
