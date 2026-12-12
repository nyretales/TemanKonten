# TemanKonten AI

Asisten media sosial untuk UMKM Indonesia. React + Vite + Tailwind, dengan proxy serverless Vercel (`api/gemini.js`).

## Jalankan lokal
```bash
npm install
npm run dev
```
(Untuk menguji `/api/gemini` secara lokal, gunakan `npx vercel dev`.)

## Deploy
1. Push folder ini ke GitHub.
2. Di vercel.com → **Add New → Project** → pilih repo → **Deploy** (preset Vite terdeteksi otomatis).
3. Opsional: tambahkan `GEMINI_API_KEY` di **Settings → Environment Variables** lalu redeploy.
   Jika kosong, pengguna memasukkan API Key pribadi lewat tombol **API Key** di aplikasi.
