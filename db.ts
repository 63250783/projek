import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const DB_PATH = path.join(DATA_DIR, 'sia_smt.db');

export const db = new Database(DB_PATH);
db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');

export function roundMoney(val: number): number {
  return Math.round((Number(val) || 0) * 100) / 100;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function initSchema(): void {
  const existingPengguna = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'pengguna'`)
    .get() as { sql?: string } | undefined;

  if (existingPengguna?.sql && existingPengguna.sql.includes('Bagian Pembelian')) {
    db.pragma('foreign_keys = OFF');
    const tables = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)
      .all() as { name: string }[];
    for (const t of tables) {
      db.prepare(`DROP TABLE IF EXISTS "${t.name}"`).run();
    }
    db.pragma('foreign_keys = ON');
  }

  const needsFourRoleMigration =
    Boolean(existingPengguna?.sql) &&
    !existingPengguna!.sql!.includes('Bagian Produksi') &&
    !existingPengguna!.sql!.includes('Bagian Pembelian');

  if (needsFourRoleMigration) {
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE pengguna_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        nama_lengkap TEXT NOT NULL,
        email TEXT,
        password_hash TEXT NOT NULL,
        peran TEXT NOT NULL CHECK(peran IN ('Admin', 'Bagian Mandor', 'Bagian Produksi', 'Bagian Pemilik')),
        status_aktif INTEGER NOT NULL DEFAULT 1,
        terakhir_login TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        deleted_at TEXT
      );
      INSERT INTO pengguna_new (id, username, nama_lengkap, email, password_hash, peran, status_aktif, terakhir_login, created_at, updated_at, deleted_at)
      SELECT id, username, nama_lengkap, email, password_hash, peran, status_aktif, terakhir_login, created_at, updated_at, deleted_at FROM pengguna;
      DROP TABLE pengguna;
      ALTER TABLE pengguna_new RENAME TO pengguna;
    `);
    db.pragma('foreign_keys = ON');
  }

  db.exec(`
    -- 1. PENGGUNA
    CREATE TABLE IF NOT EXISTS pengguna (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      nama_lengkap TEXT NOT NULL,
      email TEXT,
      password_hash TEXT NOT NULL,
      peran TEXT NOT NULL CHECK(peran IN ('Admin', 'Bagian Mandor', 'Bagian Produksi', 'Bagian Pemilik')),
      status_aktif INTEGER NOT NULL DEFAULT 1,
      terakhir_login TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_pengguna_username ON pengguna(username);

    -- 2. BARANG
    CREATE TABLE IF NOT EXISTS barang (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode_barang TEXT NOT NULL UNIQUE,
      nama_barang TEXT NOT NULL,
      kategori_barang TEXT NOT NULL,
      jenis_barang TEXT NOT NULL CHECK(jenis_barang IN ('bahan_baku', 'barang_dalam_proses', 'barang_jadi')),
      satuan TEXT NOT NULL,
      stok_saat_ini REAL NOT NULL DEFAULT 0,
      stok_minimum REAL NOT NULL DEFAULT 0,
      harga_standar NUMERIC NOT NULL DEFAULT 0,
      harga_rata_rata NUMERIC NOT NULL DEFAULT 0,
      status_aktif INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_barang_kode ON barang(kode_barang);
    CREATE INDEX IF NOT EXISTS idx_barang_jenis ON barang(jenis_barang);

    -- 3. PEMASOK
    CREATE TABLE IF NOT EXISTS pemasok (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode_pemasok TEXT NOT NULL UNIQUE,
      nama_pemasok TEXT NOT NULL,
      alamat TEXT NOT NULL,
      nomor_telepon TEXT NOT NULL,
      email TEXT,
      kontak_person TEXT,
      status_aktif INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_pemasok_nama ON pemasok(nama_pemasok);

    -- 4. PELANGGAN
    CREATE TABLE IF NOT EXISTS pelanggan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode_pelanggan TEXT NOT NULL UNIQUE,
      nama_pelanggan TEXT NOT NULL,
      nomor_telepon TEXT NOT NULL,
      alamat TEXT NOT NULL,
      kanal_utama TEXT NOT NULL DEFAULT 'WhatsApp' CHECK(kanal_utama IN ('Shopee', 'WhatsApp')),
      tipe_pelanggan TEXT NOT NULL DEFAULT 'eceran' CHECK(tipe_pelanggan IN ('eceran', 'grosir')),
      status_aktif INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_pelanggan_nama ON pelanggan(nama_pelanggan);

    -- 17. AKUN (didefinisikan sebelum tabel yang mereferensikannya)
    CREATE TABLE IF NOT EXISTS akun (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode_akun TEXT NOT NULL UNIQUE,
      nama_akun TEXT NOT NULL,
      kategori_akun TEXT NOT NULL CHECK(kategori_akun IN ('Aset', 'Liabilitas', 'Ekuitas', 'Pendapatan', 'Harga Pokok Penjualan', 'Beban Operasional', 'Beban Lain-lain')),
      sub_kategori TEXT NOT NULL,
      saldo_normal TEXT NOT NULL CHECK(saldo_normal IN ('Debit', 'Kredit')),
      akun_induk_id INTEGER REFERENCES akun(id) ON DELETE SET NULL,
      saldo_awal NUMERIC NOT NULL DEFAULT 0,
      status_aktif INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_akun_kode ON akun(kode_akun);

    -- 18. PERIODE_AKUNTANSI
    CREATE TABLE IF NOT EXISTS periode_akuntansi (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode_periode TEXT NOT NULL UNIQUE,
      nama_periode TEXT NOT NULL,
      tahun INTEGER NOT NULL,
      bulan INTEGER NOT NULL,
      tanggal_mulai TEXT NOT NULL,
      tanggal_selesai TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'terbuka' CHECK(status IN ('terbuka', 'ditutup')),
      ditutup_oleh INTEGER REFERENCES pengguna(id) ON DELETE SET NULL,
      ditutup_pada TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_periode_tgl ON periode_akuntansi(tanggal_mulai, tanggal_selesai);

    -- 19. JURNAL
    CREATE TABLE IF NOT EXISTS jurnal (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nomor_jurnal TEXT NOT NULL UNIQUE,
      tanggal_jurnal TEXT NOT NULL,
      periode_id INTEGER NOT NULL REFERENCES periode_akuntansi(id),
      jenis_jurnal TEXT NOT NULL CHECK(jenis_jurnal IN ('umum', 'pembelian', 'penjualan', 'penerimaan_kas', 'pengeluaran_kas', 'produksi', 'penyesuaian', 'penutup')),
      sumber_transaksi TEXT,
      referensi_id INTEGER,
      referensi_nomor TEXT,
      keterangan TEXT NOT NULL,
      total_debit NUMERIC NOT NULL DEFAULT 0,
      total_kredit NUMERIC NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'posted' CHECK(status IN ('posted', 'reversed')),
      jurnal_pembalik_id INTEGER REFERENCES jurnal(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES pengguna(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_jurnal_tanggal ON jurnal(tanggal_jurnal);
    CREATE INDEX IF NOT EXISTS idx_jurnal_sumber ON jurnal(sumber_transaksi, referensi_id);

    -- 20. DETAIL_JURNAL
    CREATE TABLE IF NOT EXISTS detail_jurnal (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      jurnal_id INTEGER NOT NULL REFERENCES jurnal(id) ON DELETE CASCADE,
      akun_id INTEGER NOT NULL REFERENCES akun(id),
      keterangan TEXT,
      debit NUMERIC NOT NULL DEFAULT 0,
      kredit NUMERIC NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_detail_jurnal_jurnal ON detail_jurnal(jurnal_id);
    CREATE INDEX IF NOT EXISTS idx_detail_jurnal_akun ON detail_jurnal(akun_id);

    -- 5. PEMBELIAN
    CREATE TABLE IF NOT EXISTS pembelian (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nomor_faktur TEXT NOT NULL UNIQUE,
      tanggal_pembelian TEXT NOT NULL,
      tanggal_jatuh_tempo TEXT,
      pemasok_id INTEGER NOT NULL REFERENCES pemasok(id),
      metode_pembayaran TEXT NOT NULL CHECK(metode_pembayaran IN ('tunai', 'transfer', 'kredit')),
      total_pembelian NUMERIC NOT NULL DEFAULT 0,
      total_dibayar NUMERIC NOT NULL DEFAULT 0,
      sisa_utang NUMERIC NOT NULL DEFAULT 0,
      status_pembayaran TEXT NOT NULL CHECK(status_pembayaran IN ('lunas', 'sebagian', 'belum_bayar')),
      status_barang TEXT NOT NULL DEFAULT 'diterima' CHECK(status_barang IN ('diterima', 'draft')),
      keterangan TEXT,
      jurnal_id INTEGER REFERENCES jurnal(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES pengguna(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_pembelian_tanggal ON pembelian(tanggal_pembelian);
    CREATE INDEX IF NOT EXISTS idx_pembelian_pemasok ON pembelian(pemasok_id);

    -- 6. DETAIL_PEMBELIAN
    CREATE TABLE IF NOT EXISTS detail_pembelian (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pembelian_id INTEGER NOT NULL REFERENCES pembelian(id) ON DELETE CASCADE,
      barang_id INTEGER NOT NULL REFERENCES barang(id),
      jumlah REAL NOT NULL,
      harga_beli NUMERIC NOT NULL,
      subtotal NUMERIC NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_detail_pembelian_pid ON detail_pembelian(pembelian_id);

    -- 7. PEMBAYARAN_PEMBELIAN
    CREATE TABLE IF NOT EXISTS pembayaran_pembelian (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nomor_pembayaran TEXT NOT NULL UNIQUE,
      pembelian_id INTEGER NOT NULL REFERENCES pembelian(id),
      tanggal_bayar TEXT NOT NULL,
      jumlah_bayar NUMERIC NOT NULL,
      metode_bayar TEXT NOT NULL CHECK(metode_bayar IN ('tunai', 'transfer')),
      akun_kas_id INTEGER NOT NULL REFERENCES akun(id),
      keterangan TEXT,
      jurnal_id INTEGER REFERENCES jurnal(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES pengguna(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_pembayaran_pembelian_pid ON pembayaran_pembelian(pembelian_id);

    -- 8. MUTASI_STOK
    CREATE TABLE IF NOT EXISTS mutasi_stok (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tanggal_mutasi TEXT NOT NULL,
      barang_id INTEGER NOT NULL REFERENCES barang(id),
      jenis_mutasi TEXT NOT NULL CHECK(jenis_mutasi IN ('masuk', 'keluar', 'penyesuaian')),
      sumber_transaksi TEXT NOT NULL,
      referensi_dokumen TEXT NOT NULL,
      jumlah_masuk REAL NOT NULL DEFAULT 0,
      jumlah_keluar REAL NOT NULL DEFAULT 0,
      harga_satuan NUMERIC NOT NULL DEFAULT 0,
      nilai_mutasi NUMERIC NOT NULL DEFAULT 0,
      saldo_kuantitas REAL NOT NULL DEFAULT 0,
      saldo_nilai NUMERIC NOT NULL DEFAULT 0,
      keterangan TEXT,
      created_by INTEGER REFERENCES pengguna(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_mutasi_stok_barang ON mutasi_stok(barang_id, tanggal_mutasi);

    -- 9. PRODUKSI
    CREATE TABLE IF NOT EXISTS produksi (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nomor_produksi TEXT NOT NULL UNIQUE,
      tanggal_mulai TEXT NOT NULL,
      tanggal_selesai TEXT,
      periode_id INTEGER NOT NULL REFERENCES periode_akuntansi(id),
      status_produksi TEXT NOT NULL DEFAULT 'berjalan' CHECK(status_produksi IN ('direncanakan', 'berjalan', 'selesai', 'ditutup')),
      total_biaya_bahan NUMERIC NOT NULL DEFAULT 0,
      total_biaya_tenaga_kerja NUMERIC NOT NULL DEFAULT 0,
      total_bop NUMERIC NOT NULL DEFAULT 0,
      total_biaya_produksi NUMERIC NOT NULL DEFAULT 0,
      bdp_awal_nilai NUMERIC NOT NULL DEFAULT 0,
      bdp_akhir_nilai NUMERIC NOT NULL DEFAULT 0,
      nilai_produk_selesai NUMERIC NOT NULL DEFAULT 0,
      catatan TEXT,
      jurnal_id INTEGER REFERENCES jurnal(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES pengguna(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_produksi_tanggal ON produksi(tanggal_mulai);

    -- 10. DETAIL_PRODUKSI
    CREATE TABLE IF NOT EXISTS detail_produksi (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      produksi_id INTEGER NOT NULL REFERENCES produksi(id) ON DELETE CASCADE,
      barang_jadi_id INTEGER NOT NULL REFERENCES barang(id),
      target_produksi REAL NOT NULL DEFAULT 0,
      realisasi_produksi REAL NOT NULL DEFAULT 0,
      jumlah_cacat REAL NOT NULL DEFAULT 0,
      jumlah_bdp_awal REAL NOT NULL DEFAULT 0,
      bdp_awal_nilai NUMERIC NOT NULL DEFAULT 0,
      jumlah_bdp_akhir REAL NOT NULL DEFAULT 0,
      tingkat_selesai_bahan REAL NOT NULL DEFAULT 100,
      tingkat_selesai_tk REAL NOT NULL DEFAULT 50,
      tingkat_selesai_bop REAL NOT NULL DEFAULT 50,
      unit_ekuivalen_bahan REAL NOT NULL DEFAULT 0,
      unit_ekuivalen_tk REAL NOT NULL DEFAULT 0,
      unit_ekuivalen_bop REAL NOT NULL DEFAULT 0,
      hpp_per_unit NUMERIC NOT NULL DEFAULT 0,
      total_hpp_selesai NUMERIC NOT NULL DEFAULT 0,
      nilai_bdp_akhir NUMERIC NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_detail_produksi_pid ON detail_produksi(produksi_id);

    -- 11. DETAIL_PROSES (10 Tahapan Produksi)
    CREATE TABLE IF NOT EXISTS detail_proses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      produksi_id INTEGER NOT NULL REFERENCES produksi(id) ON DELETE CASCADE,
      urutan_tahapan INTEGER NOT NULL,
      nama_tahapan TEXT NOT NULL,
      tanggal_mulai TEXT,
      tanggal_selesai TEXT,
      unit_masuk REAL NOT NULL DEFAULT 0,
      unit_selesai REAL NOT NULL DEFAULT 0,
      unit_cacat REAL NOT NULL DEFAULT 0,
      status_proses TEXT NOT NULL DEFAULT 'menunggu' CHECK(status_proses IN ('menunggu', 'berjalan', 'selesai')),
      catatan TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_detail_proses_pid ON detail_proses(produksi_id);

    -- 12. PEMAKAIAN_BAHAN
    CREATE TABLE IF NOT EXISTS pemakaian_bahan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      produksi_id INTEGER NOT NULL REFERENCES produksi(id) ON DELETE CASCADE,
      detail_produksi_id INTEGER REFERENCES detail_produksi(id) ON DELETE SET NULL,
      urutan_tahapan INTEGER NOT NULL DEFAULT 1,
      tanggal_pemakaian TEXT NOT NULL,
      barang_id INTEGER NOT NULL REFERENCES barang(id),
      jumlah_pemakaian REAL NOT NULL,
      harga_satuan NUMERIC NOT NULL,
      total_biaya NUMERIC NOT NULL,
      keterangan TEXT,
      jurnal_id INTEGER REFERENCES jurnal(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES pengguna(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_pemakaian_bahan_pid ON pemakaian_bahan(produksi_id);

    -- 13. BIAYA_PRODUKSI (Tenaga Kerja & BOP)
    CREATE TABLE IF NOT EXISTS biaya_produksi (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      produksi_id INTEGER NOT NULL REFERENCES produksi(id) ON DELETE CASCADE,
      urutan_tahapan INTEGER NOT NULL DEFAULT 1,
      nama_tahapan TEXT NOT NULL,
      tanggal_biaya TEXT NOT NULL,
      kategori_biaya TEXT NOT NULL CHECK(kategori_biaya IN ('tenaga_kerja', 'bop')),
      jenis_overhead TEXT,
      keterangan TEXT,
      dasar_alokasi TEXT,
      nilai_dasar_alokasi REAL NOT NULL DEFAULT 0,
      jam_kerja REAL NOT NULL DEFAULT 0,
      tarif NUMERIC NOT NULL DEFAULT 0,
      total_biaya NUMERIC NOT NULL DEFAULT 0,
      akun_lawan_id INTEGER REFERENCES akun(id),
      jurnal_id INTEGER REFERENCES jurnal(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES pengguna(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_biaya_produksi_pid ON biaya_produksi(produksi_id);

    -- 14. PENJUALAN
    CREATE TABLE IF NOT EXISTS penjualan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nomor_penjualan TEXT NOT NULL UNIQUE,
      tanggal_pesanan TEXT NOT NULL,
      tanggal_jatuh_tempo TEXT,
      pelanggan_id INTEGER NOT NULL REFERENCES pelanggan(id),
      kanal_penjualan TEXT NOT NULL CHECK(kanal_penjualan IN ('Shopee', 'WhatsApp')),
      tipe_pesanan TEXT NOT NULL DEFAULT 'satuan' CHECK(tipe_pesanan IN ('satuan', 'grosir')),
      skema_pembayaran TEXT NOT NULL DEFAULT 'penuh' CHECK(skema_pembayaran IN ('penuh', 'dp_50', 'cod', 'bertahap')),
      total_penjualan NUMERIC NOT NULL DEFAULT 0,
      total_dp NUMERIC NOT NULL DEFAULT 0,
      total_dibayar NUMERIC NOT NULL DEFAULT 0,
      sisa_tagihan NUMERIC NOT NULL DEFAULT 0,
      status_pembayaran TEXT NOT NULL DEFAULT 'belum_bayar' CHECK(status_pembayaran IN ('belum_bayar', 'dp_diterima', 'sebagian', 'lunas')),
      status_pengiriman TEXT NOT NULL DEFAULT 'menunggu' CHECK(status_pengiriman IN ('menunggu', 'dikirim', 'diterima')),
      tanggal_pengiriman TEXT,
      nomor_resi TEXT,
      jasa_pengiriman TEXT,
      tanggal_penyerahan TEXT,
      pendapatan_diakui INTEGER NOT NULL DEFAULT 0,
      total_hpp NUMERIC NOT NULL DEFAULT 0,
      jurnal_penjualan_id INTEGER REFERENCES jurnal(id) ON DELETE SET NULL,
      jurnal_hpp_id INTEGER REFERENCES jurnal(id) ON DELETE SET NULL,
      keterangan TEXT,
      created_by INTEGER REFERENCES pengguna(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_penjualan_tanggal ON penjualan(tanggal_pesanan);
    CREATE INDEX IF NOT EXISTS idx_penjualan_pelanggan ON penjualan(pelanggan_id);
    CREATE INDEX IF NOT EXISTS idx_penjualan_kanal ON penjualan(kanal_penjualan);

    -- 15. DETAIL_PENJUALAN
    CREATE TABLE IF NOT EXISTS detail_penjualan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      penjualan_id INTEGER NOT NULL REFERENCES penjualan(id) ON DELETE CASCADE,
      barang_id INTEGER NOT NULL REFERENCES barang(id),
      jumlah REAL NOT NULL,
      harga_jual NUMERIC NOT NULL,
      subtotal NUMERIC NOT NULL,
      hpp_satuan NUMERIC NOT NULL DEFAULT 0,
      total_hpp NUMERIC NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_detail_penjualan_pid ON detail_penjualan(penjualan_id);

    -- 16. PEMBAYARAN_PENJUALAN
    CREATE TABLE IF NOT EXISTS pembayaran_penjualan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nomor_pembayaran TEXT NOT NULL UNIQUE,
      penjualan_id INTEGER NOT NULL REFERENCES penjualan(id),
      tanggal_bayar TEXT NOT NULL,
      jenis_pembayaran TEXT NOT NULL CHECK(jenis_pembayaran IN ('dp', 'pelunasan', 'penuh', 'cod', 'angsuran')),
      metode_bayar TEXT NOT NULL CHECK(metode_bayar IN ('tunai', 'transfer', 'cod')),
      jumlah_bayar NUMERIC NOT NULL,
      akun_kas_id INTEGER NOT NULL REFERENCES akun(id),
      keterangan TEXT,
      jurnal_id INTEGER REFERENCES jurnal(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES pengguna(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_pembayaran_penjualan_pid ON pembayaran_penjualan(penjualan_id);

    -- TABEL PENDUKUNG TERKONTROL
    CREATE TABLE IF NOT EXISTS pengaturan_sistem (
      kunci TEXT PRIMARY KEY,
      nilai TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hak_akses_peran (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      peran TEXT NOT NULL,
      modul TEXT NOT NULL,
      dapat_lihat INTEGER NOT NULL DEFAULT 0,
      dapat_tambah INTEGER NOT NULL DEFAULT 0,
      dapat_edit INTEGER NOT NULL DEFAULT 0,
      dapat_hapus INTEGER NOT NULL DEFAULT 0,
      UNIQUE(peran, modul)
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pengguna_id INTEGER REFERENCES pengguna(id) ON DELETE SET NULL,
      username TEXT,
      aksi TEXT NOT NULL,
      modul TEXT NOT NULL,
      referensi TEXT,
      detail TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

export function logAudit(
  penggunaId: number | null,
  username: string,
  aksi: string,
  modul: string,
  referensi: string,
  detail: string
): void {
  db.prepare(`
    INSERT INTO audit_log (pengguna_id, username, aksi, modul, referensi, detail)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(penggunaId, username, aksi, modul, referensi, detail);
}
