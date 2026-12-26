# 💰 Dompetku Pintar

Aplikasi pencatat keuangan pribadi berbentuk PWA. Data disimpan di perangkat, bisa dipakai offline, dan opsional dicadangkan ke Google Drive.

**Coba di sini:** https://achvatarch.github.io/dompetku-pintar-apk/index.html

## ✨ Fitur

- Dompet Tunai, Non-Tunai, dan E-Wallet
- Catat pemasukan, pengeluaran, dan transfer
- Kategori yang bisa diatur sendiri
- Riwayat dan laporan keuangan
- Kunci aplikasi dengan PIN
- Export dan import backup (JSON)
- Auto save ke Google Drive setelah login
- Bisa dipasang di layar utama HP

## 📲 Cara Pasang

1. Buka link aplikasi di Chrome (Android).
2. Ketuk menu **⋮** lalu **Tambahkan ke layar utama** atau **Instal aplikasi**.

## 🛠️ Teknologi

- HTML, CSS, dan JavaScript tanpa framework
- IndexedDB untuk penyimpanan lokal
- Service Worker untuk mode offline
- Google Drive API (`appDataFolder`) untuk backup
- Cloudflare Workers + KV untuk sesi login Google
- GitHub Pages untuk hosting

## 🚀 Menjalankan di Komputer

```bash
git clone https://github.com/achvatarch/dompetku-pintar-apk.git
cd dompetku-pintar-apk
python -m http.server 8000
```

Buka `http://localhost:8000`. Login Google hanya berjalan di alamat yang terdaftar di Worker.

## ☁️ Setup Login Google (untuk fork)

1. Buat OAuth client (Web application) di Google Cloud Console dan aktifkan **Google Drive API**.
2. Buat Cloudflare Worker dari `worker.js`, lalu ganti `APP_URL` dengan alamat aplikasimu.
3. Tambahkan binding KV bernama `SESSIONS`.
4. Isi variabel `GOOGLE_CLIENT_ID` dan secret `GOOGLE_CLIENT_SECRET`.
5. Daftarkan `https://<worker-kamu>.workers.dev/auth/callback` sebagai Authorized redirect URI.
6. Isi `WORKER_URL` di `drive-sync.js`.

> ⚠️ Jangan pernah commit client secret ke repository.

## 🔒 Privasi

- Data transaksi disimpan di perangkat. Kalau login, backup disimpan di folder aplikasi pada Google Drive milik pengguna.
- Data transaksi tidak melewati Worker. Worker hanya menyimpan token login Google untuk memperbarui akses.

Detail selengkapnya ada di [`privacy.html`](privacy.html).
