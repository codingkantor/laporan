// Keadaan global aplikasi. Router merender ulang saat keadaan berubah.
export const state = {
  ready: false,        // auth sudah memberi hasil pertama
  user: null,          // Firebase User
  profile: undefined,  // undefined = belum termuat, null = belum ada
  adminUids: [],
  adminsLoaded: false, // daftar admin sudah terbaca untuk pengguna ini
  online: navigator.onLine,
  pendingUploads: 0,   // jumlah item antrean (foto/PDF) yang belum terkirim
  updateReady: null,   // versi baru yang sudah terunduh lengkap dan menunggu dipakai
};

export const isAdmin = () => !!state.user && state.adminUids.includes(state.user.uid);
export const isApproved = () => isAdmin() || state.profile?.status === 'disetujui';

const listeners = new Set();
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export function setState(patch) {
  Object.assign(state, patch);
  listeners.forEach((fn) => fn(state));
}
