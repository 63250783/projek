import { db, hashPassword, roundMoney } from './db';
import {
  createJournalEntry,
  getAccountByCode,
  recalculateProductionCosting,
  recordStockMutation,
  TAHAPAN_PRODUKSI,
} from './accounting';

export const ALL_MODULES = [
  'dashboard',
  'master_data',
  'pembelian',
  'persediaan',
  'produksi',
  'penjualan',
  'akuntansi',
  'laporan_keuangan',
  'laporan_manajerial',
  'pengaturan',
] as const;

export const ROLES = [
  'Admin',
  'Bagian Mandor',
  'Bagian Produksi',
  'Bagian Pemilik',
] as const;

const DEFAULT_ROLE_MATRIX: Record<string, { view: string[]; write: string[] }> = {
  Admin: {
    view: [...ALL_MODULES],
    write: [...ALL_MODULES],
  },
  'Bagian Mandor': {
    view: ['dashboard', 'persediaan'],
    write: ['persediaan'],
  },
  'Bagian Produksi': {
    view: ['dashboard', 'produksi', 'persediaan'],
    write: ['produksi'],
  },
  'Bagian Pemilik': {
    view: ['dashboard', 'laporan_keuangan', 'laporan_manajerial'],
    write: [],
  },
};

export function ensureProduksiRoleAndPermissions(): void {
  const existingPermCount = db
    .prepare(`SELECT COUNT(*) AS cnt FROM hak_akses_peran WHERE peran = 'Bagian Produksi'`)
    .get() as { cnt: number };

  const tx = db.transaction(() => {
    if (existingPermCount.cnt === 0) {
      const insertPerm = db.prepare(`
        INSERT OR IGNORE INTO hak_akses_peran (peran, modul, dapat_lihat, dapat_tambah, dapat_edit, dapat_hapus)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      const cfg = DEFAULT_ROLE_MATRIX['Bagian Produksi'];
      for (const mod of ALL_MODULES) {
        const canView = cfg.view.includes(mod) ? 1 : 0;
        const canWrite = cfg.write.includes(mod) ? 1 : 0;
        insertPerm.run('Bagian Produksi', mod, canView, canWrite, canWrite, 0);
      }
      // Align Bagian Mandor so Mandor focuses on persediaan and Produksi owns produksi
      db.prepare(`
        UPDATE hak_akses_peran
        SET dapat_lihat = 0, dapat_tambah = 0, dapat_edit = 0, dapat_hapus = 0
        WHERE peran = 'Bagian Mandor' AND modul = 'produksi'
      `).run();
    }

    const existingUser = db
      .prepare(`SELECT id FROM pengguna WHERE username = 'produksi'`)
      .get();
    if (!existingUser) {
      db.prepare(`
        INSERT INTO pengguna (username, nama_lengkap, email, password_hash, peran, status_aktif)
        VALUES (?, ?, ?, ?, ?, 1)
      `).run(
        'produksi',
        'Agus Setiawan (Bagian Produksi)',
        'produksi@sinarmulyateknika.co.id',
        hashPassword('SinarMulya2026!'),
        'Bagian Produksi'
      );
    }
  });
  tx();
}

export function seedDatabaseIfEmpty(): void {
  const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM pengguna').get() as { cnt: number };
  if (userCount.cnt > 0) return;

  const seedTx = db.transaction(() => {
    // 1. Pengaturan Sistem
    const settings: [string, string][] = [
      ['nama_perusahaan', 'PT Sinar Mulya Teknika'],
      ['alamat_perusahaan', 'Jl. Industri Raya Blok C-12, Kawasan Jababeka II, Cikarang, Bekasi 17530'],
      ['telepon_perusahaan', '(021) 8934-5521'],
      ['email_perusahaan', 'akuntansi@sinarmulyateknika.co.id'],
      ['npwp_perusahaan', '01.482.991.7-413.000'],
      ['logo_url', '/src/assets/images/company_logo_smt_1795679456660.jpg'],
      ['metode_penilaian_persediaan', 'moving_average'],
      ['kebijakan_pengakuan_pendapatan', 'saat_penyerahan'],
      ['mode_pengujian_dummy', 'aktif'],
    ];
    const insertSetting = db.prepare(`INSERT INTO pengaturan_sistem (kunci, nilai) VALUES (?, ?)`);
    for (const [k, v] of settings) insertSetting.run(k, v);

    // 2. Pengguna (4 Peran - Data Pengujian)
    const demoPassHash = hashPassword('SinarMulya2026!');
    const users = [
      ['admin', 'Hendra Wijaya (Admin Pengujian)', 'admin@sinarmulyateknika.co.id', 'Admin'],
      ['mandor', 'Budi Santoso (Bagian Mandor)', 'mandor@sinarmulyateknika.co.id', 'Bagian Mandor'],
      ['produksi', 'Agus Setiawan (Bagian Produksi)', 'produksi@sinarmulyateknika.co.id', 'Bagian Produksi'],
      ['pemilik', 'Ir. Sinar Mulya (Bagian Pemilik)', 'pemilik@sinarmulyateknika.co.id', 'Bagian Pemilik'],
    ];
    const insertUser = db.prepare(`
      INSERT INTO pengguna (username, nama_lengkap, email, password_hash, peran, status_aktif)
      VALUES (?, ?, ?, ?, ?, 1)
    `);
    for (const [u, n, e, r] of users) {
      insertUser.run(u, n, e, demoPassHash, r);
    }

    // 3. Hak Akses Peran
    const insertPerm = db.prepare(`
      INSERT INTO hak_akses_peran (peran, modul, dapat_lihat, dapat_tambah, dapat_edit, dapat_hapus)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const role of ROLES) {
      const cfg = DEFAULT_ROLE_MATRIX[role];
      for (const mod of ALL_MODULES) {
        const canView = cfg.view.includes(mod) ? 1 : 0;
        const canWrite = cfg.write.includes(mod) ? 1 : 0;
        const canDelete = role === 'Admin' ? 1 : 0;
        insertPerm.run(role, mod, canView, canWrite, canWrite, canDelete);
      }
    }

    // 4. Periode Akuntansi
    db.prepare(`
      INSERT INTO periode_akuntansi (kode_periode, nama_periode, tahun, bulan, tanggal_mulai, tanggal_selesai, status)
      VALUES
        ('2026-10', 'Oktober 2026', 2026, 10, '2026-10-01', '2026-10-31', 'terbuka'),
        ('2026-11', 'November 2026', 2026, 11, '2026-11-01', '2026-11-30', 'terbuka')
    `).run();

    // 5. Chart of Accounts (AKUN)
    const accounts: [string, string, string, string, 'Debit' | 'Kredit'][] = [
      ['1-1100', 'Kas Kecil & Operasional', 'Aset', 'Aset Lancar', 'Debit'],
      ['1-1200', 'Bank BCA Operasional', 'Aset', 'Aset Lancar', 'Debit'],
      ['1-1300', 'Piutang Usaha', 'Aset', 'Aset Lancar', 'Debit'],
      ['1-1400', 'Persediaan Bahan Baku', 'Aset', 'Aset Lancar', 'Debit'],
      ['1-1500', 'Persediaan Barang Dalam Proses (BDP)', 'Aset', 'Aset Lancar', 'Debit'],
      ['1-1600', 'Persediaan Barang Jadi', 'Aset', 'Aset Lancar', 'Debit'],
      ['1-1700', 'Biaya Dibayar Dimuka', 'Aset', 'Aset Lancar', 'Debit'],
      ['1-2100', 'Mesin & Peralatan Pabrik', 'Aset', 'Aset Tidak Lancar', 'Debit'],
      ['1-2110', 'Akumulasi Penyusutan Mesin', 'Aset', 'Aset Tidak Lancar', 'Kredit'],
      ['2-1100', 'Utang Usaha', 'Liabilitas', 'Liabilitas Jangka Pendek', 'Kredit'],
      ['2-1200', 'Uang Muka Pelanggan', 'Liabilitas', 'Liabilitas Jangka Pendek', 'Kredit'],
      ['2-1300', 'Utang Gaji & Upah Produksi', 'Liabilitas', 'Liabilitas Jangka Pendek', 'Kredit'],
      ['2-1400', 'Utang Biaya Overhead & Utilitas', 'Liabilitas', 'Liabilitas Jangka Pendek', 'Kredit'],
      ['2-2100', 'Utang Bank Jangka Panjang', 'Liabilitas', 'Liabilitas Jangka Panjang', 'Kredit'],
      ['3-1000', 'Modal Disetor', 'Ekuitas', 'Ekuitas', 'Kredit'],
      ['3-2000', 'Laba Ditahan', 'Ekuitas', 'Ekuitas', 'Kredit'],
      ['3-3000', 'Prive / Dividen Pemilik', 'Ekuitas', 'Ekuitas', 'Debit'],
      ['3-9000', 'Ikhtisar Laba Rugi', 'Ekuitas', 'Ekuitas', 'Kredit'],
      ['4-1100', 'Penjualan Kanal Shopee', 'Pendapatan', 'Pendapatan', 'Kredit'],
      ['4-1200', 'Penjualan Kanal WhatsApp', 'Pendapatan', 'Pendapatan', 'Kredit'],
      ['4-2000', 'Pendapatan Lain-lain', 'Pendapatan', 'Pendapatan Lain-lain', 'Kredit'],
      ['5-1000', 'Harga Pokok Penjualan (HPP)', 'Harga Pokok Penjualan', 'HPP', 'Debit'],
      ['5-2100', 'Biaya Tenaga Kerja Langsung', 'Harga Pokok Penjualan', 'HPP', 'Debit'],
      ['5-2200', 'Biaya Overhead Pabrik (BOP)', 'Harga Pokok Penjualan', 'HPP', 'Debit'],
      ['5-3000', 'Selisih Penyesuaian Persediaan', 'Harga Pokok Penjualan', 'HPP', 'Debit'],
      ['6-1100', 'Beban Gaji Administrasi & Penjualan', 'Beban Operasional', 'Beban Administrasi', 'Debit'],
      ['6-1200', 'Beban Komisi & Layanan Shopee', 'Beban Operasional', 'Beban Operasional', 'Debit'],
      ['6-1300', 'Beban Pengiriman & Ekspedisi', 'Beban Operasional', 'Beban Operasional', 'Debit'],
      ['6-1400', 'Beban Administrasi & ATK Kantor', 'Beban Operasional', 'Beban Administrasi', 'Debit'],
      ['6-1500', 'Beban Listrik & Utilitas Kantor', 'Beban Operasional', 'Beban Operasional', 'Debit'],
      ['7-1100', 'Beban Administrasi Bank & Lainnya', 'Beban Lain-lain', 'Beban Lain-lain', 'Debit'],
    ];
    const insertAkun = db.prepare(`
      INSERT INTO akun (kode_akun, nama_akun, kategori_akun, sub_kategori, saldo_normal, saldo_awal, status_aktif)
      VALUES (?, ?, ?, ?, ?, 0, 1)
    `);
    for (const [k, n, kat, sub, sn] of accounts) {
      insertAkun.run(k, n, kat, sub, sn);
    }

    // Saldo Awal Neraca per 01-10-2026 via Jurnal Saldo Awal
    createJournalEntry({
      tanggal: '2026-10-01',
      jenisJurnal: 'umum',
      sumberTransaksi: 'SALDO_AWAL',
      referensiId: 1,
      referensiNomor: 'SA-202610',
      keterangan: 'Pencatatan Saldo Awal Neraca PT Sinar Mulya Teknika [Data Pengujian]',
      lines: [
        { akunId: getAccountByCode('1-1100').id, debit: 45000000, kredit: 0 },
        { akunId: getAccountByCode('1-1200').id, debit: 285000000, kredit: 0 },
        { akunId: getAccountByCode('1-2100').id, debit: 420000000, kredit: 0 },
        { akunId: getAccountByCode('1-2110').id, debit: 0, kredit: 65000000 },
        { akunId: getAccountByCode('2-2100').id, debit: 0, kredit: 80000000 },
        { akunId: getAccountByCode('3-1000').id, debit: 0, kredit: 480000000 },
        { akunId: getAccountByCode('3-2000').id, debit: 0, kredit: 125000000 },
      ],
      createdBy: 1,
    });

    // 6. Data Barang (Bahan Baku, BDP, Barang Jadi)
    const items = [
      ['BB-001', 'Plat Besi Baja 2mm (120x240)', 'Logam Lembaran', 'bahan_baku', 'Lembar', 20, 420000],
      ['BB-002', 'Pipa Galvanis 1.5 Inch (6m)', 'Logam Pipa', 'bahan_baku', 'Batang', 25, 185000],
      ['BB-003', 'Kawat Las Elektroda E6013', 'Consumable Las', 'bahan_baku', 'Kg', 30, 38000],
      ['BB-004', 'Cat Powder Coating Hitam Doff', 'Pelapisan', 'bahan_baku', 'Kg', 15, 95000],
      ['BB-005', 'Baut & Mur Flange M10', 'Pengencang', 'bahan_baku', 'Pcs', 200, 3500],
      ['BB-006', 'Cairan Pembersih Logam Industrial', 'Kimia Pembersih', 'bahan_baku', 'Liter', 20, 45000],
      ['BDP-001', 'BDP Komponen Fabrikasi Logam', 'Barang Dalam Proses', 'barang_dalam_proses', 'Unit', 0, 120000],
      ['BJ-001', 'Bracket Heavy Duty SMT-B10', 'Komponen Konstruksi', 'barang_jadi', 'Unit', 25, 145000],
      ['BJ-002', 'Rangka Panel Kontrol SMT-P25', 'Panel Industri', 'barang_jadi', 'Unit', 10, 520000],
      ['BJ-003', 'Engsel Pintu Industri SMT-E08', 'Hardware Pintu', 'barang_jadi', 'Unit', 30, 95000],
      ['BJ-004', 'Dudukan Mesin Presisi SMT-D40', 'Komponen Mesin', 'barang_jadi', 'Unit', 8, 680000],
    ];
    const insertBarang = db.prepare(`
      INSERT INTO barang (kode_barang, nama_barang, kategori_barang, jenis_barang, satuan, stok_saat_ini, stok_minimum, harga_standar, harga_rata_rata, status_aktif)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, 1)
    `);
    for (const [k, n, kat, j, s, min, h] of items) {
      insertBarang.run(k, n, kat, j, s, min, h, h);
    }

    // 7. Data Pemasok
    const suppliers = [
      ['PMS-001', 'PT Baja Nusantara Steel', 'Jl. Raya Bekasi Km 28, Medan Satria, Bekasi', '021-8891-2240', 'sales@bajanusantara.co.id', 'Bapak Hendri'],
      ['PMS-002', 'CV Karya Logam Mandiri', 'Jl. Jababeka IV Blok V-14, Cikarang', '021-8910-4412', 'order@karyalogam.id', 'Ibu Melati'],
      ['PMS-003', 'PT Kimia Coating Indonesia', 'Jl. MM2100 Blok E-8, Cibitung', '021-8998-3310', 'cs@kimiacoating.co.id', 'Bapak Darmawan'],
      ['PMS-004', 'UD Teknik Baut Sejahtera', 'Jl. Pangeran Jayakarta No. 45, Jakarta Pusat', '021-6245-1190', 'udbaut@gmail.com', 'Bapak Surya'],
    ];
    const insertSup = db.prepare(`
      INSERT INTO pemasok (kode_pemasok, nama_pemasok, alamat, nomor_telepon, email, kontak_person, status_aktif)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `);
    for (const s of suppliers) insertSup.run(...s);

    // 8. Data Pelanggan
    const customers = [
      ['PLG-001', 'Pembeli Shopee - Ritel Nasional', '0812-0000-1111', 'Marketplace Shopee Indonesia (Multi Alamat)', 'Shopee', 'eceran'],
      ['PLG-002', 'PT Maju Jaya Konstruksi (WA Grosir)', '0813-8822-4410', 'Jl. Gatot Subroto Kav 32, Jakarta Selatan', 'WhatsApp', 'grosir'],
      ['PLG-003', 'CV Karya Teknik Perkasa (WA Grosir)', '0811-9450-7788', 'Jl. Soekarno Hatta No. 118, Bandung', 'WhatsApp', 'grosir'],
      ['PLG-004', 'Bengkel Las Cahaya Abadi (WA Satuan)', '0856-7712-3390', 'Jl. Raya Narogong Km 12, Bogor', 'WhatsApp', 'eceran'],
      ['PLG-005', 'Toko Besi Sentosa Surabaya (WA Grosir)', '0812-3390-5501', 'Jl. Dupak Rukun No. 89, Surabaya', 'WhatsApp', 'grosir'],
    ];
    const insertCust = db.prepare(`
      INSERT INTO pelanggan (kode_pelanggan, nama_pelanggan, nomor_telepon, alamat, kanal_utama, tipe_pelanggan, status_aktif)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `);
    for (const c of customers) insertCust.run(...c);

    // Helper untuk membuat pembelian dummy + stok + jurnal
    const createSeedPurchase = (opts: {
      faktur: string;
      tanggal: string;
      jatuhTempo: string | null;
      pemasokId: number;
      metode: 'tunai' | 'transfer' | 'kredit';
      dibayar: number;
      items: { barangId: number; qty: number; harga: number }[];
      ket: string;
    }) => {
      const total = roundMoney(opts.items.reduce((s, i) => s + roundMoney(i.qty * i.harga), 0));
      const dibayar = Math.min(total, roundMoney(opts.dibayar));
      const sisa = roundMoney(total - dibayar);
      const statusBayar = sisa === 0 ? 'lunas' : dibayar > 0 ? 'sebagian' : 'belum_bayar';

      const pRes = db.prepare(`
        INSERT INTO pembelian (
          nomor_faktur, tanggal_pembelian, tanggal_jatuh_tempo, pemasok_id, metode_pembayaran,
          total_pembelian, total_dibayar, sisa_utang, status_pembayaran, status_barang, keterangan, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'diterima', ?, 1)
      `).run(opts.faktur, opts.tanggal, opts.jatuhTempo, opts.pemasokId, opts.metode, total, dibayar, sisa, statusBayar, opts.ket);
      const pembelianId = Number(pRes.lastInsertRowid);

      for (const item of opts.items) {
        const sub = roundMoney(item.qty * item.harga);
        db.prepare(`INSERT INTO detail_pembelian (pembelian_id, barang_id, jumlah, harga_beli, subtotal) VALUES (?, ?, ?, ?, ?)`)
          .run(pembelianId, item.barangId, item.qty, item.harga, sub);
        recordStockMutation({
          tanggal: opts.tanggal,
          barangId: item.barangId,
          jenisMutasi: 'masuk',
          sumberTransaksi: 'PEMBELIAN',
          referensiDokumen: opts.faktur,
          jumlah: item.qty,
          hargaSatuan: item.harga,
          keterangan: `Pembelian ${opts.faktur} [Data Pengujian]`,
          createdBy: 1,
        });
      }

      const lines = [{ akunId: getAccountByCode('1-1400').id, debit: total, kredit: 0 }];
      if (dibayar > 0) {
        const kasCode = opts.metode === 'tunai' ? '1-1100' : '1-1200';
        lines.push({ akunId: getAccountByCode(kasCode).id, debit: 0, kredit: dibayar });
      }
      if (sisa > 0) {
        lines.push({ akunId: getAccountByCode('2-1100').id, debit: 0, kredit: sisa });
      }
      const jId = createJournalEntry({
        tanggal: opts.tanggal,
        jenisJurnal: 'pembelian',
        sumberTransaksi: 'PEMBELIAN',
        referensiId: pembelianId,
        referensiNomor: opts.faktur,
        keterangan: `Pembelian bahan baku ${opts.faktur} (${opts.metode}) [Data Pengujian]`,
        lines,
        createdBy: 1,
        preventDuplicate: true,
      });
      db.prepare('UPDATE pembelian SET jurnal_id = ? WHERE id = ?').run(jId, pembelianId);

      if (dibayar > 0) {
        const kasId = getAccountByCode(opts.metode === 'tunai' ? '1-1100' : '1-1200').id;
        db.prepare(`
          INSERT INTO pembayaran_pembelian (nomor_pembayaran, pembelian_id, tanggal_bayar, jumlah_bayar, metode_bayar, akun_kas_id, keterangan, jurnal_id, created_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
        `).run(`PAY-PB-${pembelianId}-1`, pembelianId, opts.tanggal, dibayar, opts.metode === 'tunai' ? 'tunai' : 'transfer', kasId, 'Pembayaran awal faktur', jId);
      }
      return pembelianId;
    };

    // Skenario 1 & 2: Pembelian Oktober & November 2026
    createSeedPurchase({
      faktur: 'INV-BNS-2610-01',
      tanggal: '2026-10-03',
      jatuhTempo: null,
      pemasokId: 1,
      metode: 'transfer',
      dibayar: 42300000,
      items: [
        { barangId: 1, qty: 65, harga: 420000 }, // 27.300.000
        { barangId: 2, qty: 80, harga: 187500 }, // 15.000.000
      ],
      ket: 'Pembelian bahan baku utama Oktober [Data Pengujian]',
    });

    const pbKredit1 = createSeedPurchase({
      faktur: 'INV-KLM-2610-08',
      tanggal: '2026-10-05',
      jatuhTempo: '2026-11-05',
      pemasokId: 2,
      metode: 'kredit',
      dibayar: 4000000,
      items: [
        { barangId: 3, qty: 120, harga: 38000 }, // 4.560.000
        { barangId: 4, qty: 45, harga: 95000 }, // 4.275.000
        { barangId: 5, qty: 900, harga: 3500 }, // 3.150.000
        { barangId: 6, qty: 50, harga: 45000 }, // 2.250.000
      ],
      ket: 'Pembelian consumable & pelapisan kredit [Data Pengujian]',
    });

    // Skenario 3: Pembayaran utang sebagian pada Oktober 2026
    const bayarSebagian = 5000000;
    const jPayPb = createJournalEntry({
      tanggal: '2026-10-20',
      jenisJurnal: 'pengeluaran_kas',
      sumberTransaksi: 'PEMBAYARAN_PEMBELIAN',
      referensiId: 991,
      referensiNomor: 'BYR-PB-2610-001',
      keterangan: 'Pembayaran utang sebagian INV-KLM-2610-08 [Data Pengujian]',
      lines: [
        { akunId: getAccountByCode('2-1100').id, debit: bayarSebagian, kredit: 0 },
        { akunId: getAccountByCode('1-1200').id, debit: 0, kredit: bayarSebagian },
      ],
      createdBy: 1,
    });
    db.prepare(`
      INSERT INTO pembayaran_pembelian (nomor_pembayaran, pembelian_id, tanggal_bayar, jumlah_bayar, metode_bayar, akun_kas_id, keterangan, jurnal_id, created_by)
      VALUES ('BYR-PB-2610-001', ?, '2026-10-20', ?, 'transfer', ?, 'Angsuran utang pemasok', ?, 1)
    `).run(pbKredit1, bayarSebagian, getAccountByCode('1-1200').id, jPayPb);
    db.prepare(`UPDATE pembelian SET total_dibayar = total_dibayar + ?, sisa_utang = sisa_utang - ?, status_pembayaran = 'sebagian' WHERE id = ?`)
      .run(bayarSebagian, bayarSebagian, pbKredit1);

    // Pembelian November 2026 (Tunai & Kredit)
    createSeedPurchase({
      faktur: 'INV-BNS-2611-02',
      tanggal: '2026-11-04',
      jatuhTempo: '2026-12-04',
      pemasokId: 1,
      metode: 'kredit',
      dibayar: 10000000,
      items: [
        { barangId: 1, qty: 50, harga: 425000 }, // 21.250.000
        { barangId: 2, qty: 60, harga: 185000 }, // 11.100.000
      ],
      ket: 'Pembelian bahan baku batch November (DP + Kredit) [Data Pengujian]',
    });

    createSeedPurchase({
      faktur: 'INV-UBS-2611-05',
      tanggal: '2026-11-08',
      jatuhTempo: null,
      pemasokId: 4,
      metode: 'tunai',
      dibayar: 3650000,
      items: [
        { barangId: 5, qty: 600, harga: 3500 }, // 2.100.000
        { barangId: 3, qty: 40, harga: 38750 }, // 1.550.000
      ],
      ket: 'Pembelian tunai baut & kawat las [Data Pengujian]',
    });

    // Helper Produksi Seed
    const createSeedProduction = (opts: {
      nomor: string;
      tglMulai: string;
      tglSelesai: string | null;
      periodeId: number;
      status: 'berjalan' | 'selesai';
      produkId: number;
      target: number;
      realisasi: number;
      cacat: number;
      bdpAwalQty: number;
      bdpAwalNilai: number;
      bdpAkhirQty: number;
      pctBahan: number;
      pctTk: number;
      pctBop: number;
      tahapSelesaiSampai: number;
      bahanList: { barangId: number; qty: number; tahapan: number }[];
      biayaTK: { tahapan: number; jam: number; tarif: number }[];
      biayaBOP: { tahapan: number; jenis: string; dasar: string; nilaiDasar: number; tarif: number; akunKode: string }[];
    }) => {
      const prodRes = db.prepare(`
        INSERT INTO produksi (nomor_produksi, tanggal_mulai, tanggal_selesai, periode_id, status_produksi, catatan, created_by)
        VALUES (?, ?, ?, ?, ?, 'Produksi Process Costing 10 Tahapan [Data Pengujian]', 2)
      `).run(opts.nomor, opts.tglMulai, opts.tglSelesai, opts.periodeId, opts.status);
      const prodId = Number(prodRes.lastInsertRowid);

      const detProdRes = db.prepare(`
        INSERT INTO detail_produksi (
          produksi_id, barang_jadi_id, target_produksi, realisasi_produksi, jumlah_cacat,
          jumlah_bdp_awal, bdp_awal_nilai, jumlah_bdp_akhir,
          tingkat_selesai_bahan, tingkat_selesai_tk, tingkat_selesai_bop
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        prodId, opts.produkId, opts.target, opts.realisasi, opts.cacat,
        opts.bdpAwalQty, opts.bdpAwalNilai, opts.bdpAkhirQty,
        opts.pctBahan, opts.pctTk, opts.pctBop
      );
      const detProdId = Number(detProdRes.lastInsertRowid);

      // 10 Tahapan
      for (const t of TAHAPAN_PRODUKSI) {
        const st = t.urutan <= opts.tahapSelesaiSampai ? 'selesai' : t.urutan === opts.tahapSelesaiSampai + 1 && opts.status === 'berjalan' ? 'berjalan' : 'menunggu';
        const uMasuk = opts.target;
        const uSelesai = st === 'selesai' ? opts.realisasi : 0;
        const uCacat = t.urutan === opts.tahapSelesaiSampai ? opts.cacat : 0;
        db.prepare(`
          INSERT INTO detail_proses (produksi_id, urutan_tahapan, nama_tahapan, tanggal_mulai, tanggal_selesai, unit_masuk, unit_selesai, unit_cacat, status_proses)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(prodId, t.urutan, t.nama, opts.tglMulai, st === 'selesai' ? (opts.tglSelesai || opts.tglMulai) : null, uMasuk, uSelesai, uCacat, st);
      }

      // Pemakaian Bahan Baku
      for (const b of opts.bahanList) {
        const mut = recordStockMutation({
          tanggal: opts.tglMulai,
          barangId: b.barangId,
          jenisMutasi: 'keluar',
          sumberTransaksi: 'PRODUKSI_BAHAN',
          referensiDokumen: opts.nomor,
          jumlah: b.qty,
          keterangan: `Pemakaian bahan baku ${opts.nomor} Tahap ${b.tahapan}`,
          createdBy: 2,
        });
        const jBahan = createJournalEntry({
          tanggal: opts.tglMulai,
          jenisJurnal: 'produksi',
          sumberTransaksi: 'PEMAKAIAN_BAHAN',
          referensiId: prodId * 100 + b.barangId,
          referensiNomor: opts.nomor,
          keterangan: `Pemakaian bahan baku produksi ${opts.nomor} [Data Pengujian]`,
          lines: [
            { akunId: getAccountByCode('1-1500').id, debit: mut.nilaiMutasi, kredit: 0 },
            { akunId: getAccountByCode('1-1400').id, debit: 0, kredit: mut.nilaiMutasi },
          ],
          createdBy: 2,
        });
        db.prepare(`
          INSERT INTO pemakaian_bahan (produksi_id, detail_produksi_id, urutan_tahapan, tanggal_pemakaian, barang_id, jumlah_pemakaian, harga_satuan, total_biaya, jurnal_id, created_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 2)
        `).run(prodId, detProdId, b.tahapan, opts.tglMulai, b.barangId, b.qty, mut.hargaSatuan, mut.nilaiMutasi, jBahan);
      }

      // Biaya Tenaga Kerja
      for (const tk of opts.biayaTK) {
        const tot = roundMoney(tk.jam * tk.tarif);
        const namaT = TAHAPAN_PRODUKSI[tk.tahapan - 1]?.nama || 'Produksi';
        const jTK = createJournalEntry({
          tanggal: opts.tglMulai,
          jenisJurnal: 'produksi',
          sumberTransaksi: 'BIAYA_TK',
          referensiId: prodId * 100 + tk.tahapan,
          referensiNomor: opts.nomor,
          keterangan: `Biaya tenaga kerja langsung ${opts.nomor} - ${namaT} [Data Pengujian]`,
          lines: [
            { akunId: getAccountByCode('1-1500').id, debit: tot, kredit: 0 },
            { akunId: getAccountByCode('2-1300').id, debit: 0, kredit: tot },
          ],
          createdBy: 2,
        });
        db.prepare(`
          INSERT INTO biaya_produksi (produksi_id, urutan_tahapan, nama_tahapan, tanggal_biaya, kategori_biaya, keterangan, dasar_alokasi, nilai_dasar_alokasi, jam_kerja, tarif, total_biaya, akun_lawan_id, jurnal_id, created_by)
          VALUES (?, ?, ?, ?, 'tenaga_kerja', ?, 'Jam Tenaga Kerja', ?, ?, ?, ?, ?, ?, 2)
        `).run(prodId, tk.tahapan, namaT, opts.tglMulai, `Upah operator ${namaT}`, tk.jam, tk.jam, tk.tarif, tot, getAccountByCode('2-1300').id, jTK);
      }

      // Biaya Overhead Pabrik (BOP)
      for (let idx = 0; idx < opts.biayaBOP.length; idx++) {
        const bop = opts.biayaBOP[idx];
        const tot = roundMoney(bop.nilaiDasar * bop.tarif);
        const namaT = TAHAPAN_PRODUKSI[bop.tahapan - 1]?.nama || 'Produksi';
        const akunLawanId = getAccountByCode(bop.akunKode).id;
        const jBop = createJournalEntry({
          tanggal: opts.tglMulai,
          jenisJurnal: 'produksi',
          sumberTransaksi: 'BIAYA_BOP',
          referensiId: prodId * 1000 + idx + 1,
          referensiNomor: opts.nomor,
          keterangan: `BOP (${bop.jenis}) ${opts.nomor} - ${namaT} [Data Pengujian]`,
          lines: [
            { akunId: getAccountByCode('1-1500').id, debit: tot, kredit: 0 },
            { akunId: akunLawanId, debit: 0, kredit: tot },
          ],
          createdBy: 2,
        });
        db.prepare(`
          INSERT INTO biaya_produksi (produksi_id, urutan_tahapan, nama_tahapan, tanggal_biaya, kategori_biaya, jenis_overhead, keterangan, dasar_alokasi, nilai_dasar_alokasi, jam_kerja, tarif, total_biaya, akun_lawan_id, jurnal_id, created_by)
          VALUES (?, ?, ?, ?, 'bop', ?, ?, ?, ?, 0, ?, ?, ?, ?, 2)
        `).run(prodId, bop.tahapan, namaT, opts.tglMulai, bop.jenis, `Alokasi ${bop.jenis}`, bop.dasar, bop.nilaiDasar, bop.tarif, tot, akunLawanId, jBop);
      }

      const updatedProd = recalculateProductionCosting(prodId);

      // Jika selesai, transfer nilai produk selesai dari BDP ke Barang Jadi
      if (opts.status === 'selesai') {
        const det = db.prepare('SELECT * FROM detail_produksi WHERE id = ?').get(detProdId) as any;
        recordStockMutation({
          tanggal: opts.tglSelesai || opts.tglMulai,
          barangId: opts.produkId,
          jenisMutasi: 'masuk',
          sumberTransaksi: 'PRODUKSI_SELESAI',
          referensiDokumen: opts.nomor,
          jumlah: opts.realisasi,
          hargaSatuan: det.hpp_per_unit,
          keterangan: `Barang jadi selesai produksi ${opts.nomor} [Data Pengujian]`,
          createdBy: 2,
        });
        const jSelesai = createJournalEntry({
          tanggal: opts.tglSelesai || opts.tglMulai,
          jenisJurnal: 'produksi',
          sumberTransaksi: 'PRODUKSI_SELESAI',
          referensiId: prodId,
          referensiNomor: opts.nomor,
          keterangan: `Penyelesaian produksi ${opts.nomor} ke Persediaan Barang Jadi [Data Pengujian]`,
          lines: [
            { akunId: getAccountByCode('1-1600').id, debit: updatedProd.nilai_produk_selesai, kredit: 0 },
            { akunId: getAccountByCode('1-1500').id, debit: 0, kredit: updatedProd.nilai_produk_selesai },
          ],
          createdBy: 2,
          preventDuplicate: true,
        });
        db.prepare('UPDATE produksi SET jurnal_id = ? WHERE id = ?').run(jSelesai, prodId);
      }

      return { prodId, updatedProd };
    };

    // Skenario 7, 8, 9: Produksi Oktober 2026 (selesai 180 unit, 20 unit BDP akhir)
    const prodOkt = createSeedProduction({
      nomor: 'PRD-202610-001',
      tglMulai: '2026-10-08',
      tglSelesai: '2026-10-26',
      periodeId: 1,
      status: 'selesai',
      produkId: 8, // Bracket Heavy Duty SMT-B10
      target: 200,
      realisasi: 180,
      cacat: 0,
      bdpAwalQty: 0,
      bdpAwalNilai: 0,
      bdpAkhirQty: 20,
      pctBahan: 100,
      pctTk: 60,
      pctBop: 60,
      tahapSelesaiSampai: 10,
      bahanList: [
        { barangId: 1, qty: 25, tahapan: 1 },
        { barangId: 3, qty: 35, tahapan: 7 },
        { barangId: 4, qty: 18, tahapan: 9 },
        { barangId: 5, qty: 360, tahapan: 10 },
      ],
      biayaTK: [
        { tahapan: 1, jam: 40, tarif: 32000 },
        { tahapan: 3, jam: 36, tarif: 30000 },
        { tahapan: 7, jam: 55, tarif: 35000 },
        { tahapan: 9, jam: 30, tarif: 30000 },
      ],
      biayaBOP: [
        { tahapan: 1, jenis: 'Listrik', dasar: 'Jam Mesin', nilaiDasar: 60, tarif: 28000, akunKode: '2-1400' },
        { tahapan: 4, jenis: 'Penyusutan Mesin', dasar: 'Jam Mesin', nilaiDasar: 80, tarif: 22000, akunKode: '1-2110' },
        { tahapan: 7, jenis: 'Pemeliharaan Mesin', dasar: 'Jam Tenaga Kerja', nilaiDasar: 55, tarif: 15000, akunKode: '2-1400' },
      ],
    });

    // Produksi ke-2 Oktober (Rangka Panel Kontrol SMT-P25 - selesai penuh 40 unit)
    createSeedProduction({
      nomor: 'PRD-202610-002',
      tglMulai: '2026-10-12',
      tglSelesai: '2026-10-29',
      periodeId: 1,
      status: 'selesai',
      produkId: 9, // Rangka Panel Kontrol SMT-P25
      target: 40,
      realisasi: 40,
      cacat: 0,
      bdpAwalQty: 0,
      bdpAwalNilai: 0,
      bdpAkhirQty: 0,
      pctBahan: 100,
      pctTk: 100,
      pctBop: 100,
      tahapSelesaiSampai: 10,
      bahanList: [
        { barangId: 1, qty: 20, tahapan: 1 },
        { barangId: 2, qty: 45, tahapan: 3 },
        { barangId: 3, qty: 30, tahapan: 7 },
        { barangId: 4, qty: 12, tahapan: 9 },
        { barangId: 6, qty: 18, tahapan: 8 },
      ],
      biayaTK: [
        { tahapan: 2, jam: 45, tarif: 34000 },
        { tahapan: 4, jam: 40, tarif: 32000 },
        { tahapan: 7, jam: 50, tarif: 36000 },
        { tahapan: 10, jam: 25, tarif: 30000 },
      ],
      biayaBOP: [
        { tahapan: 1, jenis: 'Listrik', dasar: 'Jam Mesin', nilaiDasar: 70, tarif: 28000, akunKode: '2-1400' },
        { tahapan: 4, jenis: 'Penyusutan Mesin', dasar: 'Jam Mesin', nilaiDasar: 75, tarif: 22000, akunKode: '1-2110' },
      ],
    });

    // Produksi November 2026: batch lanjutan (membawa BDP Awal dari Oktober + produksi berjalan tahap 7)
    createSeedProduction({
      nomor: 'PRD-202611-001',
      tglMulai: '2026-11-05',
      tglSelesai: null,
      periodeId: 2,
      status: 'berjalan',
      produkId: 8, // Bracket Heavy Duty SMT-B10
      target: 150,
      realisasi: 90,
      cacat: 2,
      bdpAwalQty: 20,
      bdpAwalNilai: prodOkt.updatedProd.bdp_akhir_nilai,
      bdpAkhirQty: 78,
      pctBahan: 100,
      pctTk: 65,
      pctBop: 65,
      tahapSelesaiSampai: 7,
      bahanList: [
        { barangId: 1, qty: 22, tahapan: 1 },
        { barangId: 3, qty: 25, tahapan: 7 },
        { barangId: 5, qty: 250, tahapan: 6 },
      ],
      biayaTK: [
        { tahapan: 1, jam: 35, tarif: 32000 },
        { tahapan: 5, jam: 32, tarif: 31000 },
        { tahapan: 7, jam: 44, tarif: 35000 },
      ],
      biayaBOP: [
        { tahapan: 1, jenis: 'Listrik', dasar: 'Jam Mesin', nilaiDasar: 50, tarif: 28000, akunKode: '2-1400' },
        { tahapan: 5, jenis: 'Penyusutan Mesin', dasar: 'Jam Mesin', nilaiDasar: 60, tarif: 22000, akunKode: '1-2110' },
      ],
    });

    // Produksi November 2026 batch ke-2: Engsel Pintu Industri SMT-E08 (selesai 120 unit)
    createSeedProduction({
      nomor: 'PRD-202611-002',
      tglMulai: '2026-11-06',
      tglSelesai: '2026-11-16',
      periodeId: 2,
      status: 'selesai',
      produkId: 10, // Engsel Pintu Industri SMT-E08
      target: 120,
      realisasi: 120,
      cacat: 0,
      bdpAwalQty: 0,
      bdpAwalNilai: 0,
      bdpAkhirQty: 0,
      pctBahan: 100,
      pctTk: 100,
      pctBop: 100,
      tahapSelesaiSampai: 10,
      bahanList: [
        { barangId: 1, qty: 12, tahapan: 1 },
        { barangId: 6, qty: 10, tahapan: 8 },
        { barangId: 4, qty: 8, tahapan: 9 },
      ],
      biayaTK: [
        { tahapan: 3, jam: 25, tarif: 30000 },
        { tahapan: 6, jam: 20, tarif: 30000 },
        { tahapan: 10, jam: 18, tarif: 28000 },
      ],
      biayaBOP: [
        { tahapan: 3, jenis: 'Listrik', dasar: 'Jumlah Unit', nilaiDasar: 120, tarif: 5500, akunKode: '2-1400' },
        { tahapan: 4, jenis: 'Penyusutan Mesin', dasar: 'Jam Mesin', nilaiDasar: 40, tarif: 20000, akunKode: '1-2110' },
      ],
    });

    // Helper Penjualan Seed
    const createSeedSale = (opts: {
      nomor: string;
      tglOrder: string;
      pelangganId: number;
      kanal: 'Shopee' | 'WhatsApp';
      tipe: 'satuan' | 'grosir';
      skema: 'penuh' | 'dp_50' | 'cod' | 'bertahap';
      items: { barangId: number; qty: number; hargaJual: number }[];
      dpBayar?: { tgl: string; jumlah: number; jenis: 'dp' | 'penuh' | 'cod'; metode: 'tunai' | 'transfer' | 'cod' };
      dikirim?: { tglKirim: string; resi: string; jasa: string; tglTerima: string };
      pelunasan?: { tgl: string; jumlah: number; metode: 'tunai' | 'transfer' | 'cod' };
      ket: string;
    }) => {
      const total = roundMoney(opts.items.reduce((s, i) => s + roundMoney(i.qty * i.hargaJual), 0));
      const res = db.prepare(`
        INSERT INTO penjualan (
          nomor_penjualan, tanggal_pesanan, pelanggan_id, kanal_penjualan, tipe_pesanan, skema_pembayaran,
          total_penjualan, total_dp, total_dibayar, sisa_tagihan, status_pembayaran, status_pengiriman, keterangan, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'belum_bayar', 'menunggu', ?, 1)
      `).run(opts.nomor, opts.tglOrder, opts.pelangganId, opts.kanal, opts.tipe, opts.skema, total, total, opts.ket);
      const penjId = Number(res.lastInsertRowid);

      for (const it of opts.items) {
        db.prepare(`INSERT INTO detail_penjualan (penjualan_id, barang_id, jumlah, harga_jual, subtotal) VALUES (?, ?, ?, ?, ?)`)
          .run(penjId, it.barangId, it.qty, it.hargaJual, roundMoney(it.qty * it.hargaJual));
      }

      let dibayar = 0;
      let dp = 0;

      // 1. Pembayaran awal / DP sebelum barang diserahkan -> masuk Uang Muka Pelanggan (2-1200)
      if (opts.dpBayar) {
        const kasKode = opts.dpBayar.metode === 'tunai' ? '1-1100' : '1-1200';
        const jDp = createJournalEntry({
          tanggal: opts.dpBayar.tgl,
          jenisJurnal: 'penerimaan_kas',
          sumberTransaksi: 'PEMBAYARAN_PENJUALAN_DP',
          referensiId: penjId * 10 + 1,
          referensiNomor: opts.nomor,
          keterangan: `Penerimaan ${opts.dpBayar.jenis.toUpperCase()} ${opts.nomor} (Uang Muka Pelanggan) [Data Pengujian]`,
          lines: [
            { akunId: getAccountByCode(kasKode).id, debit: opts.dpBayar.jumlah, kredit: 0 },
            { akunId: getAccountByCode('2-1200').id, debit: 0, kredit: opts.dpBayar.jumlah },
          ],
          createdBy: 1,
        });
        db.prepare(`
          INSERT INTO pembayaran_penjualan (nomor_pembayaran, penjualan_id, tanggal_bayar, jenis_pembayaran, metode_bayar, jumlah_bayar, akun_kas_id, keterangan, jurnal_id, created_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'Pembayaran awal / DP sebelum pengiriman', ?, 1)
        `).run(`PAY-PJ-${penjId}-1`, penjId, opts.dpBayar.tgl, opts.dpBayar.jenis, opts.dpBayar.metode, opts.dpBayar.jumlah, getAccountByCode(kasKode).id, jDp);
        dibayar = roundMoney(dibayar + opts.dpBayar.jumlah);
        if (opts.dpBayar.jenis === 'dp') dp = opts.dpBayar.jumlah;
      }

      // 2. Pengiriman & Pengakuan Pendapatan + HPP
      let diakui = 0;
      let totalHpp = 0;
      if (opts.dikirim) {
        const dets = db.prepare('SELECT * FROM detail_penjualan WHERE penjualan_id = ?').all(penjId) as any[];
        for (const d of dets) {
          const mut = recordStockMutation({
            tanggal: opts.dikirim.tglTerima,
            barangId: d.barang_id,
            jenisMutasi: 'keluar',
            sumberTransaksi: 'PENJUALAN',
            referensiDokumen: opts.nomor,
            jumlah: d.jumlah,
            keterangan: `Pengiriman penjualan ${opts.nomor} [Data Pengujian]`,
            createdBy: 1,
          });
          totalHpp = roundMoney(totalHpp + mut.nilaiMutasi);
          db.prepare('UPDATE detail_penjualan SET hpp_satuan = ?, total_hpp = ? WHERE id = ?').run(mut.hargaSatuan, mut.nilaiMutasi, d.id);
        }

        const akunPendapatan = getAccountByCode(opts.kanal === 'Shopee' ? '4-1100' : '4-1200').id;
        const sisaTagihanSaatKirim = roundMoney(total - dibayar);
        const linesRev = [];
        if (dibayar > 0) {
          linesRev.push({ akunId: getAccountByCode('2-1200').id, debit: dibayar, kredit: 0 });
        }
        if (sisaTagihanSaatKirim > 0) {
          linesRev.push({ akunId: getAccountByCode('1-1300').id, debit: sisaTagihanSaatKirim, kredit: 0 });
        }
        linesRev.push({ akunId: akunPendapatan, debit: 0, kredit: total });

        const jRev = createJournalEntry({
          tanggal: opts.dikirim.tglTerima,
          jenisJurnal: 'penjualan',
          sumberTransaksi: 'PENJUALAN_PENGAKUAN',
          referensiId: penjId,
          referensiNomor: opts.nomor,
          keterangan: `Pengakuan penjualan ${opts.kanal} ${opts.nomor} [Data Pengujian]`,
          lines: linesRev,
          createdBy: 1,
          preventDuplicate: true,
        });

        const jHpp = createJournalEntry({
          tanggal: opts.dikirim.tglTerima,
          jenisJurnal: 'penjualan',
          sumberTransaksi: 'PENJUALAN_HPP',
          referensiId: penjId,
          referensiNomor: opts.nomor,
          keterangan: `Pengakuan HPP penjualan ${opts.nomor} [Data Pengujian]`,
          lines: [
            { akunId: getAccountByCode('5-1000').id, debit: totalHpp, kredit: 0 },
            { akunId: getAccountByCode('1-1600').id, debit: 0, kredit: totalHpp },
          ],
          createdBy: 1,
          preventDuplicate: true,
        });

        diakui = 1;
        db.prepare(`
          UPDATE penjualan
          SET status_pengiriman = 'diterima', tanggal_pengiriman = ?, nomor_resi = ?, jasa_pengiriman = ?,
              tanggal_penyerahan = ?, pendapatan_diakui = 1, total_hpp = ?, jurnal_penjualan_id = ?, jurnal_hpp_id = ?
          WHERE id = ?
        `).run(opts.dikirim.tglKirim, opts.dikirim.resi, opts.dikirim.jasa, opts.dikirim.tglTerima, totalHpp, jRev, jHpp, penjId);
      }

      // 3. Pelunasan setelah pengiriman (Debit Kas/Bank, Kredit Piutang Usaha)
      if (opts.pelunasan && diakui === 1) {
        const kasKode = opts.pelunasan.metode === 'tunai' ? '1-1100' : '1-1200';
        const jPel = createJournalEntry({
          tanggal: opts.pelunasan.tgl,
          jenisJurnal: 'penerimaan_kas',
          sumberTransaksi: 'PEMBAYARAN_PENJUALAN_PIUTANG',
          referensiId: penjId * 10 + 2,
          referensiNomor: opts.nomor,
          keterangan: `Pelunasan piutang penjualan ${opts.nomor} [Data Pengujian]`,
          lines: [
            { akunId: getAccountByCode(kasKode).id, debit: opts.pelunasan.jumlah, kredit: 0 },
            { akunId: getAccountByCode('1-1300').id, debit: 0, kredit: opts.pelunasan.jumlah },
          ],
          createdBy: 1,
        });
        db.prepare(`
          INSERT INTO pembayaran_penjualan (nomor_pembayaran, penjualan_id, tanggal_bayar, jenis_pembayaran, metode_bayar, jumlah_bayar, akun_kas_id, keterangan, jurnal_id, created_by)
          VALUES (?, ?, ?, 'pelunasan', ?, ?, ?, 'Pelunasan setelah pengiriman', ?, 1)
        `).run(`PAY-PJ-${penjId}-2`, penjId, opts.pelunasan.tgl, opts.pelunasan.metode, opts.pelunasan.jumlah, getAccountByCode(kasKode).id, jPel);
        dibayar = roundMoney(dibayar + opts.pelunasan.jumlah);
      }

      const sisaAkhir = roundMoney(total - dibayar);
      const statusBayar = sisaAkhir <= 0 ? 'lunas' : dp > 0 && dibayar === dp ? 'dp_diterima' : dibayar > 0 ? 'sebagian' : 'belum_bayar';
      db.prepare(`
        UPDATE penjualan SET total_dp = ?, total_dibayar = ?, sisa_tagihan = ?, status_pembayaran = ? WHERE id = ?
      `).run(dp, dibayar, sisaAkhir, statusBayar, penjId);
    };

    // Skenario 4, 5, 6, 10: Transaksi Penjualan Shopee & WhatsApp
    // 1. Shopee Oktober (Transfer, Lunas & Terkirim)
    createSeedSale({
      nomor: 'PJ-SHP-2610-001',
      tglOrder: '2026-10-27',
      pelangganId: 1,
      kanal: 'Shopee',
      tipe: 'satuan',
      skema: 'penuh',
      items: [{ barangId: 8, qty: 35, hargaJual: 245000 }], // 8.575.000
      dpBayar: { tgl: '2026-10-27', jumlah: 8575000, jenis: 'penuh', metode: 'transfer' },
      dikirim: { tglKirim: '2026-10-28', resi: 'SPXID049928172', jasa: 'SPX Express', tglTerima: '2026-10-30' },
      ket: 'Pesanan satuan Shopee Oktober [Data Pengujian]',
    });

    // 2. WhatsApp Grosir Oktober (DP 50% + Pelunasan setelah kirim)
    createSeedSale({
      nomor: 'PJ-WA-2610-002',
      tglOrder: '2026-10-26',
      pelangganId: 2,
      kanal: 'WhatsApp',
      tipe: 'grosir',
      skema: 'dp_50',
      items: [
        { barangId: 8, qty: 60, hargaJual: 225000 }, // 13.500.000
        { barangId: 9, qty: 20, hargaJual: 780000 }, // 15.600.000 => Total 29.100.000
      ],
      dpBayar: { tgl: '2026-10-26', jumlah: 14550000, jenis: 'dp', metode: 'transfer' },
      dikirim: { tglKirim: '2026-10-30', resi: 'JNE-TRK-99102', jasa: 'JNE Trucking', tglTerima: '2026-10-31' },
      pelunasan: { tgl: '2026-11-02', jumlah: 14550000, metode: 'transfer' },
      ket: 'Pesanan grosir WhatsApp DP 50% PT Maju Jaya [Data Pengujian]',
    });

    // 3. Shopee November (COD, dikirim & dilunasi saat terima)
    createSeedSale({
      nomor: 'PJ-SHP-2611-003',
      tglOrder: '2026-11-10',
      pelangganId: 1,
      kanal: 'Shopee',
      tipe: 'satuan',
      skema: 'cod',
      items: [
        { barangId: 8, qty: 25, hargaJual: 245000 }, // 6.125.000
        { barangId: 10, qty: 40, hargaJual: 135000 }, // 5.400.000 => Total 11.525.000
      ],
      dikirim: { tglKirim: '2026-11-11', resi: 'JNT-88210491', jasa: 'J&T Express COD', tglTerima: '2026-11-14' },
      pelunasan: { tgl: '2026-11-15', jumlah: 11525000, metode: 'cod' },
      ket: 'Pesanan Shopee COD November [Data Pengujian]',
    });

    // 4. WhatsApp Grosir November (Sudah kirim, belum dilunasi -> Piutang Usaha!)
    createSeedSale({
      nomor: 'PJ-WA-2611-004',
      tglOrder: '2026-11-14',
      pelangganId: 3,
      kanal: 'WhatsApp',
      tipe: 'grosir',
      skema: 'dp_50',
      items: [
        { barangId: 9, qty: 12, hargaJual: 775000 }, // 9.300.000
        { barangId: 10, qty: 50, hargaJual: 128000 }, // 6.400.000 => Total 15.700.000
      ],
      dpBayar: { tgl: '2026-11-14', jumlah: 7850000, jenis: 'dp', metode: 'transfer' },
      dikirim: { tglKirim: '2026-11-18', resi: 'DAKOTA-77218', jasa: 'Dakota Cargo', tglTerima: '2026-11-20' },
      ket: 'Grosir WhatsApp CV Karya Teknik - menunggu pelunasan 50% [Data Pengujian]',
    });

    // 5. WhatsApp Grosir November (Baru bayar DP 50%, barang BELUM dikirim -> Uang Muka Pelanggan!)
    createSeedSale({
      nomor: 'PJ-WA-2611-005',
      tglOrder: '2026-11-22',
      pelangganId: 5,
      kanal: 'WhatsApp',
      tipe: 'grosir',
      skema: 'dp_50',
      items: [
        { barangId: 8, qty: 40, hargaJual: 225000 }, // 9.000.000
        { barangId: 10, qty: 20, hargaJual: 130000 }, // 2.600.000 => Total 11.600.000
      ],
      dpBayar: { tgl: '2026-11-22', jumlah: 5800000, jenis: 'dp', metode: 'transfer' },
      ket: 'Pesanan grosir DP 50% menunggu pengiriman ke Surabaya [Data Pengujian]',
    });

    // Beban Operasional Bulanan (Oktober & November 2026)
    createJournalEntry({
      tanggal: '2026-10-31',
      jenisJurnal: 'pengeluaran_kas',
      sumberTransaksi: 'BEBAN_OPERASIONAL',
      referensiId: 101,
      referensiNomor: 'EXP-2610-01',
      keterangan: 'Pembayaran gaji admin & penjualan serta komisi Shopee Oktober 2026 [Data Pengujian]',
      lines: [
        { akunId: getAccountByCode('6-1100').id, debit: 6500000, kredit: 0 },
        { akunId: getAccountByCode('6-1200').id, debit: 420000, kredit: 0 },
        { akunId: getAccountByCode('6-1400').id, debit: 850000, kredit: 0 },
        { akunId: getAccountByCode('1-1200').id, debit: 0, kredit: 7770000 },
      ],
      createdBy: 1,
    });

    createJournalEntry({
      tanggal: '2026-11-20',
      jenisJurnal: 'pengeluaran_kas',
      sumberTransaksi: 'BEBAN_OPERASIONAL',
      referensiId: 102,
      referensiNomor: 'EXP-2611-01',
      keterangan: 'Pembayaran gaji admin, listrik kantor, dan ekspedisi November 2026 [Data Pengujian]',
      lines: [
        { akunId: getAccountByCode('6-1100').id, debit: 6500000, kredit: 0 },
        { akunId: getAccountByCode('6-1300').id, debit: 1150000, kredit: 0 },
        { akunId: getAccountByCode('6-1500').id, debit: 950000, kredit: 0 },
        { akunId: getAccountByCode('1-1200').id, debit: 0, kredit: 8600000 },
      ],
      createdBy: 1,
    });
  });

  seedTx();
}
