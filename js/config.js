// Konfigurasi proyek. Isi dari Firebase Console → Project settings → Your apps (Web).
// Nilai ini memang publik; keamanan ditegakkan oleh firestore.rules dan Apps Script.
export const FIREBASE_VERSION = '13.5.1';

export const firebaseConfig = {
  apiKey: 'AIzaSyAOu67BYG8nUMS3kRw6KXjmugcisgV9yq8',
  authDomain: 'laporan-bps8109.firebaseapp.com',
  projectId: 'laporan-bps8109',
  appId: '1:946692239761:web:7d90861914c81f59f52a30',
};

// URL Web App Apps Script (Deploy → Web app → URL yang berakhiran /exec).
export const GATEWAY_URL = 'ISI_URL_APPS_SCRIPT';

// Pengembangan lokal: http://localhost:5000/?emulator memakai Firebase Emulator (auth 9099, firestore 8080).
export const USE_EMULATORS = ['localhost', '127.0.0.1'].includes(location.hostname)
  && new URLSearchParams(location.search).has('emulator');
