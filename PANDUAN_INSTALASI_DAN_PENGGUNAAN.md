# Dokumentasi Instalasi dan Penggunaan — SIA PT Sinar Mulya Teknika

## 1. Ringkasan Sistem
**SIA PT Sinar Mulya Teknika** adalah Sistem Informasi Akuntansi manufaktur terintegrasi yang mencakup:
- Autentikasi berbasis peran (4 peran: Admin, Bagian Mandor, Bagian Produksi, Bagian Pemilik).
- Master Data (Pengguna, Barang, Pemasok, Pelanggan, Daftar Akun, Periode Akuntansi).
- Pembelian langsung tanpa PO (tunai, transfer, kredit, pembayaran bertahap, jurnal otomatis).
- Persediaan satu gudang (kartu persediaan, mutasi stok, stok minimum, penyesuaian stok, metode Moving Average).
- Produksi & HPP metode **Process Costing** (10 tahapan produksi, pemakaian bahan baku, tenaga kerja, BOP, unit ekuivalen, BDP akhir periode).
- Penjualan kanal **Shopee** dan **WhatsApp** (satuan, grosir DP 50%, COD, pemisahan Uang Muka Pelanggan & pengakuan pendapatan + HPP saat penyerahan).
- Akuntansi double-entry (Jurnal Umum/Otomatis/Penyesuaian/Pembalik, Buku Besar, Neraca Saldo, Tutup Buku).
- Laporan Keuangan (Laba Rugi, Neraca, Arus Kas, Perubahan Ekuitas, HPP Produksi, HPP Penjualan) & 13 Laporan Manajerial dengan ekspor **PDF**, **Excel**, dan **Cetak**.

## 2. Teknologi & Struktur Database
- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + jsPDF + SheetJS (xlsx).
- **Backend**: Node.js + Express + TypeScript (`server.ts`).
- **Database**: SQLite relasional (`better-sqlite3`, `PRAGMA foreign_keys = ON`) untuk eksekusi langsung di lingkungan pengembangan, disertai skrip DDL MySQL resmi di `database/mysql_schema.sql` (20 entitas utama).

## 3. Cara Menjalankan Aplikasi
1. Instal dependensi: `npm install`
2. Jalankan mode pengembangan: `npm run dev` (berjalan pada port `3000`)
3. Build produksi: `npm run build` lalu `npm start`

## 4. Akun Data Pengujian (Dummy)
Password seluruh akun pengujian: `SinarMulya2026!`
- `admin` — Admin (akses penuh master data, pembelian, penjualan, pembayaran, jurnal, dan laporan)
- `mandor` — Bagian Mandor (mengelola persediaan gudang, barang masuk, dan barang keluar)
- `produksi` — Bagian Produksi (mencatat tahapan produksi, pemakaian bahan, biaya produksi, HPP, dan barang dalam proses)
- `pemilik` — Bagian Pemilik (melihat dashboard, laporan keuangan, dan laporan manajerial)

## 5. Alur Pengujian Skenario Akuntansi
1. **Pembelian Tunai/Kredit & Bayar Sebagian**: Buka `Pembelian → Transaksi Pembelian`, input faktur baru, lalu cek saldo stok di `Persediaan` dan jurnal di `Akuntansi → Jurnal Pembelian`.
2. **Produksi Process Costing & BDP**: Buka `Produksi dan HPP`, catat pemakaian bahan baku, tenaga kerja, dan BOP, atur unit selesai vs BDP akhir + % penyelesaian di `Perhitungan HPP`, lalu klik **Selesaikan & Masuk Gudang**.
3. **Penjualan WhatsApp DP 50%**: Buka `Penjualan → Transaksi Penjualan`, buat pesanan grosir DP 50%. Cek `Akuntansi → Neraca Saldo` (DP tercatat di `2-1200 Uang Muka Pelanggan`). Setelah barang dikirim di `Pengiriman Barang`, pendapatan dan HPP otomatis diakui, lalu pelunasan mengurangi `Piutang Usaha`.
4. **Laporan Keuangan & Tutup Buku**: Buka `Laporan Keuangan` untuk memeriksa keseimbangan Neraca (`Aset = Liabilitas + Ekuitas`), Laba Rugi, dan Arus Kas, serta gunakan `Akuntansi → Tutup Buku` untuk mengunci periode.
