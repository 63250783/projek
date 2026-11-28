import { Router } from 'express';
import { db, logAudit, roundMoney } from '../db';
import { AuthenticatedRequest, requireAuth, requirePermission } from '../auth';
import {
  createJournalEntry,
  ensureOpenPeriod,
  getAccountByCode,
  recalculateProductionCosting,
  recordStockMutation,
  reverseJournalEntry,
  TAHAPAN_PRODUKSI,
} from '../accounting';

export const operasionalRouter = Router();

// ======================== PEMBELIAN ========================
operasionalRouter.get('/pembelian', requireAuth, requirePermission('pembelian', 'lihat'), (_req, res) => {
  const rows = db
    .prepare(`
      SELECT p.*, pm.nama_pemasok, pm.kode_pemasok, u.nama_lengkap AS nama_pembuat, j.nomor_jurnal
      FROM pembelian p
      JOIN pemasok pm ON pm.id = p.pemasok_id
      LEFT JOIN pengguna u ON u.id = p.created_by
      LEFT JOIN jurnal j ON j.id = p.jurnal_id
      WHERE p.deleted_at IS NULL
      ORDER BY p.tanggal_pembelian DESC, p.id DESC
    `)
    .all();
  res.json(rows);
});

operasionalRouter.get('/pembelian/:id', requireAuth, requirePermission('pembelian', 'lihat'), (req, res) => {
  const id = Number(req.params.id);
  const header = db
    .prepare(`
      SELECT p.*, pm.nama_pemasok, pm.alamat AS alamat_pemasok, pm.nomor_telepon AS telp_pemasok,
             u.nama_lengkap AS nama_pembuat, j.nomor_jurnal
      FROM pembelian p
      JOIN pemasok pm ON pm.id = p.pemasok_id
      LEFT JOIN pengguna u ON u.id = p.created_by
      LEFT JOIN jurnal j ON j.id = p.jurnal_id
      WHERE p.id = ? AND p.deleted_at IS NULL
    `)
    .get(id);
  if (!header) {
    res.status(404).json({ error: 'Transaksi pembelian tidak ditemukan.' });
    return;
  }
  const items = db
    .prepare(`
      SELECT dp.*, b.kode_barang, b.nama_barang, b.satuan, b.jenis_barang
      FROM detail_pembelian dp
      JOIN barang b ON b.id = dp.barang_id
      WHERE dp.pembelian_id = ?
    `)
    .all(id);
  const payments = db
    .prepare(`
      SELECT pp.*, a.kode_akun, a.nama_akun, j.nomor_jurnal
      FROM pembayaran_pembelian pp
      JOIN akun a ON a.id = pp.akun_kas_id
      LEFT JOIN jurnal j ON j.id = pp.jurnal_id
      WHERE pp.pembelian_id = ?
      ORDER BY pp.tanggal_bayar ASC, pp.id ASC
    `)
    .all(id);
  res.json({ header, items, payments });
});

operasionalRouter.post('/pembelian', requireAuth, requirePermission('pembelian', 'tambah'), (req: AuthenticatedRequest, res) => {
  const {
    nomor_faktur,
    tanggal_pembelian,
    tanggal_jatuh_tempo,
    pemasok_id,
    metode_pembayaran,
    jumlah_dibayar_awal,
    keterangan,
    items,
  } = req.body || {};

  if (!nomor_faktur || !tanggal_pembelian || !pemasok_id || !metode_pembayaran || !Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Nomor faktur, tanggal, pemasok, metode pembayaran, dan minimal 1 barang wajib diisi.' });
    return;
  }

  try {
    const result = db.transaction(() => {
      ensureOpenPeriod(tanggal_pembelian);
      const total = roundMoney(items.reduce((s: number, it: any) => s + roundMoney(Number(it.jumlah) * Number(it.harga_beli)), 0));
      if (total <= 0) throw new Error('Total pembelian harus lebih dari 0.');

      let dibayar = 0;
      if (metode_pembayaran === 'tunai' || metode_pembayaran === 'transfer') {
        dibayar = jumlah_dibayar_awal !== undefined ? Math.min(total, roundMoney(Number(jumlah_dibayar_awal))) : total;
      } else {
        dibayar = Math.min(total, roundMoney(Number(jumlah_dibayar_awal || 0)));
      }
      const sisaUtang = roundMoney(total - dibayar);
      const statusBayar = sisaUtang <= 0 ? 'lunas' : dibayar > 0 ? 'sebagian' : 'belum_bayar';

      const ins = db
        .prepare(`
          INSERT INTO pembelian (
            nomor_faktur, tanggal_pembelian, tanggal_jatuh_tempo, pemasok_id, metode_pembayaran,
            total_pembelian, total_dibayar, sisa_utang, status_pembayaran, status_barang, keterangan, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'diterima', ?, ?)
        `)
        .run(
          String(nomor_faktur).trim(),
          tanggal_pembelian,
          tanggal_jatuh_tempo || null,
          Number(pemasok_id),
          metode_pembayaran,
          total,
          dibayar,
          sisaUtang,
          statusBayar,
          keterangan || null,
          req.user!.id
        );
      const pembelianId = Number(ins.lastInsertRowid);

      let totalBahanBaku = 0;
      let totalBarangJadi = 0;

      for (const it of items) {
        const qty = Number(it.jumlah);
        const harga = roundMoney(Number(it.harga_beli));
        if (qty <= 0 || harga < 0) throw new Error('Jumlah dan harga beli barang harus valid.');
        const sub = roundMoney(qty * harga);

        const brg = db.prepare('SELECT jenis_barang FROM barang WHERE id = ? AND deleted_at IS NULL').get(Number(it.barang_id)) as any;
        if (!brg) throw new Error('Barang tidak ditemukan.');
        if (brg.jenis_barang === 'barang_jadi') totalBarangJadi = roundMoney(totalBarangJadi + sub);
        else totalBahanBaku = roundMoney(totalBahanBaku + sub);

        db.prepare(`INSERT INTO detail_pembelian (pembelian_id, barang_id, jumlah, harga_beli, subtotal) VALUES (?, ?, ?, ?, ?)`)
          .run(pembelianId, Number(it.barang_id), qty, harga, sub);

        recordStockMutation({
          tanggal: tanggal_pembelian,
          barangId: Number(it.barang_id),
          jenisMutasi: 'masuk',
          sumberTransaksi: 'PEMBELIAN',
          referensiDokumen: String(nomor_faktur).trim(),
          jumlah: qty,
          hargaSatuan: harga,
          keterangan: `Pembelian langsung ${nomor_faktur}`,
          createdBy: req.user!.id,
        });
      }

      const journalLines = [];
      if (totalBahanBaku > 0) {
        journalLines.push({ akunId: getAccountByCode('1-1400').id, debit: totalBahanBaku, kredit: 0 });
      }
      if (totalBarangJadi > 0) {
        journalLines.push({ akunId: getAccountByCode('1-1600').id, debit: totalBarangJadi, kredit: 0 });
      }
      if (dibayar > 0) {
        const kasCode = metode_pembayaran === 'tunai' ? '1-1100' : '1-1200';
        journalLines.push({ akunId: getAccountByCode(kasCode).id, debit: 0, kredit: dibayar });
      }
      if (sisaUtang > 0) {
        journalLines.push({ akunId: getAccountByCode('2-1100').id, debit: 0, kredit: sisaUtang });
      }

      const jurnalId = createJournalEntry({
        tanggal: tanggal_pembelian,
        jenisJurnal: 'pembelian',
        sumberTransaksi: 'PEMBELIAN',
        referensiId: pembelianId,
        referensiNomor: String(nomor_faktur).trim(),
        keterangan: `Pembelian langsung ${nomor_faktur} (${metode_pembayaran})`,
        lines: journalLines,
        createdBy: req.user!.id,
        preventDuplicate: true,
      });

      db.prepare('UPDATE pembelian SET jurnal_id = ? WHERE id = ?').run(jurnalId, pembelianId);

      if (dibayar > 0) {
        const kasId = getAccountByCode(metode_pembayaran === 'tunai' ? '1-1100' : '1-1200').id;
        db.prepare(`
          INSERT INTO pembayaran_pembelian (
            nomor_pembayaran, pembelian_id, tanggal_bayar, jumlah_bayar, metode_bayar, akun_kas_id, keterangan, jurnal_id, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          `BYR-PB-${pembelianId}-1`,
          pembelianId,
          tanggal_pembelian,
          dibayar,
          metode_pembayaran === 'tunai' ? 'tunai' : 'transfer',
          kasId,
          'Pembayaran saat pembelian',
          jurnalId,
          req.user!.id
        );
      }

      logAudit(req.user!.id, req.user!.username, 'CREATE', 'pembelian', String(nomor_faktur), `Pembelian Rp ${total}`);
      return pembelianId;
    })();

    res.status(201).json({ id: result });
  } catch (err: any) {
    res.status(400).json({ error: err.message?.includes('UNIQUE') ? 'Nomor faktur sudah terdaftar.' : err.message });
  }
});

operasionalRouter.post('/pembelian/:id/bayar', requireAuth, requirePermission('pembelian', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { tanggal_bayar, jumlah_bayar, metode_bayar, akun_kas_id, keterangan } = req.body || {};

  try {
    const payId = db.transaction(() => {
      const pemb = db.prepare('SELECT * FROM pembelian WHERE id = ? AND deleted_at IS NULL').get(id) as any;
      if (!pemb) throw new Error('Transaksi pembelian tidak ditemukan.');
      ensureOpenPeriod(tanggal_bayar);
      const amt = roundMoney(Number(jumlah_bayar));
      if (amt <= 0) throw new Error('Jumlah pembayaran harus lebih dari 0.');
      if (amt > Number(pemb.sisa_utang) + 0.01) {
        throw new Error(`Jumlah pembayaran melebihi sisa utang (Rp ${pemb.sisa_utang}).`);
      }

      const kasId = akun_kas_id
        ? Number(akun_kas_id)
        : getAccountByCode(metode_bayar === 'tunai' ? '1-1100' : '1-1200').id;

      const countPay = (db.prepare('SELECT COUNT(*) AS c FROM pembayaran_pembelian WHERE pembelian_id = ?').get(id) as { c: number }).c + 1;
      const nomorPay = `BYR-PB-${pemb.id}-${countPay}-${Date.now().toString().slice(-4)}`;

      const ins = db
        .prepare(`
          INSERT INTO pembayaran_pembelian (
            nomor_pembayaran, pembelian_id, tanggal_bayar, jumlah_bayar, metode_bayar, akun_kas_id, keterangan, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(nomorPay, id, tanggal_bayar, amt, metode_bayar || 'transfer', kasId, keterangan || `Pembayaran utang ${pemb.nomor_faktur}`, req.user!.id);
      const newPayId = Number(ins.lastInsertRowid);

      const jurnalId = createJournalEntry({
        tanggal: tanggal_bayar,
        jenisJurnal: 'pengeluaran_kas',
        sumberTransaksi: 'PEMBAYARAN_PEMBELIAN',
        referensiId: newPayId,
        referensiNomor: nomorPay,
        keterangan: `Pembayaran utang pembelian ${pemb.nomor_faktur}`,
        lines: [
          { akunId: getAccountByCode('2-1100').id, debit: amt, kredit: 0 },
          { akunId: kasId, debit: 0, kredit: amt },
        ],
        createdBy: req.user!.id,
        preventDuplicate: true,
      });

      db.prepare('UPDATE pembayaran_pembelian SET jurnal_id = ? WHERE id = ?').run(jurnalId, newPayId);

      const newPaid = roundMoney(Number(pemb.total_dibayar) + amt);
      const newSisa = roundMoney(Math.max(0, Number(pemb.total_pembelian) - newPaid));
      const newStatus = newSisa <= 0 ? 'lunas' : 'sebagian';
      db.prepare(`
        UPDATE pembelian SET total_dibayar = ?, sisa_utang = ?, status_pembayaran = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(newPaid, newSisa, newStatus, id);

      logAudit(req.user!.id, req.user!.username, 'PAYMENT', 'pembelian', pemb.nomor_faktur, `Bayar utang Rp ${amt}`);
      return newPayId;
    })();

    res.status(201).json({ id: payId });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// ======================== PERSEDIAAN ========================
operasionalRouter.get('/persediaan/mutasi', requireAuth, requirePermission('persediaan', 'lihat'), (req, res) => {
  const { barang_id, jenis_mutasi, start, end } = req.query;
  let sql = `
    SELECT m.*, b.kode_barang, b.nama_barang, b.satuan, b.jenis_barang, u.nama_lengkap AS nama_user
    FROM mutasi_stok m
    JOIN barang b ON b.id = m.barang_id
    LEFT JOIN pengguna u ON u.id = m.created_by
    WHERE 1=1
  `;
  const params: any[] = [];
  if (barang_id) {
    sql += ' AND m.barang_id = ?';
    params.push(Number(barang_id));
  }
  if (jenis_mutasi) {
    sql += ' AND m.jenis_mutasi = ?';
    params.push(jenis_mutasi);
  }
  if (start) {
    sql += ' AND m.tanggal_mutasi >= ?';
    params.push(start);
  }
  if (end) {
    sql += ' AND m.tanggal_mutasi <= ?';
    params.push(end);
  }
  sql += ' ORDER BY m.tanggal_mutasi DESC, m.id DESC';
  res.json(db.prepare(sql).all(...params));
});

operasionalRouter.get('/persediaan/kartu/:barangId', requireAuth, requirePermission('persediaan', 'lihat'), (req, res) => {
  const barangId = Number(req.params.barangId);
  const barang = db.prepare('SELECT * FROM barang WHERE id = ? AND deleted_at IS NULL').get(barangId);
  if (!barang) {
    res.status(404).json({ error: 'Barang tidak ditemukan.' });
    return;
  }
  const mutasi = db
    .prepare(`
      SELECT m.*, u.nama_lengkap AS nama_user
      FROM mutasi_stok m
      LEFT JOIN pengguna u ON u.id = m.created_by
      WHERE m.barang_id = ?
      ORDER BY m.tanggal_mutasi ASC, m.id ASC
    `)
    .all(barangId);
  res.json({ barang, mutasi });
});

operasionalRouter.post('/persediaan/mutasi', requireAuth, requirePermission('persediaan', 'tambah'), (req: AuthenticatedRequest, res) => {
  const { tanggal, barang_id, jenis_mutasi, jumlah, harga_satuan, referensi_dokumen, akun_lawan_kode, keterangan } = req.body || {};
  if (!tanggal || !barang_id || !['masuk', 'keluar'].includes(jenis_mutasi) || !jumlah || Number(jumlah) <= 0) {
    res.status(400).json({ error: 'Tanggal, barang, jenis mutasi (masuk/keluar), dan jumlah (> 0) wajib diisi.' });
    return;
  }

  try {
    const out = db.transaction(() => {
      ensureOpenPeriod(tanggal);
      const barang = db.prepare('SELECT * FROM barang WHERE id = ? AND deleted_at IS NULL').get(Number(barang_id)) as any;
      if (!barang) throw new Error('Barang tidak ditemukan.');

      const qty = Number(jumlah);
      const prefix = jenis_mutasi === 'masuk' ? 'BM' : 'BK';
      const dok = referensi_dokumen && String(referensi_dokumen).trim()
        ? String(referensi_dokumen).trim()
        : `${prefix}-${tanggal.replace(/-/g, '')}-${Date.now().toString().slice(-4)}`;

      const mut = recordStockMutation({
        tanggal,
        barangId: Number(barang_id),
        jenisMutasi: jenis_mutasi,
        sumberTransaksi: jenis_mutasi === 'masuk' ? 'BARANG_MASUK' : 'BARANG_KELUAR',
        referensiDokumen: dok,
        jumlah: qty,
        hargaSatuan: jenis_mutasi === 'masuk' && harga_satuan !== undefined && Number(harga_satuan) > 0 ? Number(harga_satuan) : undefined,
        keterangan: keterangan || (jenis_mutasi === 'masuk' ? `Penerimaan barang masuk ${barang.nama_barang}` : `Pengeluaran barang gudang ${barang.nama_barang}`),
        createdBy: req.user!.id,
      });

      const akunPersediaan =
        barang.jenis_barang === 'barang_jadi'
          ? getAccountByCode('1-1600').id
          : barang.jenis_barang === 'barang_dalam_proses'
            ? getAccountByCode('1-1500').id
            : getAccountByCode('1-1400').id;

      const defaultLawan = jenis_mutasi === 'masuk' ? '5-3000' : '5-3000';
      const akunLawan = getAccountByCode(akun_lawan_kode || defaultLawan).id;

      const lines =
        jenis_mutasi === 'masuk'
          ? [
              { akunId: akunPersediaan, debit: mut.nilaiMutasi, kredit: 0 },
              { akunId: akunLawan, debit: 0, kredit: mut.nilaiMutasi },
            ]
          : [
              { akunId: akunLawan, debit: mut.nilaiMutasi, kredit: 0 },
              { akunId: akunPersediaan, debit: 0, kredit: mut.nilaiMutasi },
            ];

      createJournalEntry({
        tanggal,
        jenisJurnal: jenis_mutasi === 'masuk' ? 'umum' : 'umum',
        sumberTransaksi: jenis_mutasi === 'masuk' ? 'BARANG_MASUK' : 'BARANG_KELUAR',
        referensiId: Number(barang_id) * 1000 + Number(Date.now().toString().slice(-3)),
        referensiNomor: dok,
        keterangan: `${jenis_mutasi === 'masuk' ? 'Barang Masuk' : 'Barang Keluar'} ${barang.nama_barang} (${qty} ${barang.satuan})`,
        lines,
        createdBy: req.user!.id,
      });

      logAudit(req.user!.id, req.user!.username, 'STOCK_MUTATION', 'persediaan', dok, `${jenis_mutasi.toUpperCase()} ${barang.kode_barang}: ${qty} ${barang.satuan}`);
      return mut;
    })();
    res.status(201).json(out);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

operasionalRouter.post('/persediaan/penyesuaian', requireAuth, requirePermission('persediaan', 'tambah'), (req: AuthenticatedRequest, res) => {
  const { tanggal, barang_id, tipe_koreksi, jumlah, harga_satuan, keterangan } = req.body || {};
  if (!tanggal || !barang_id || !jumlah || Number(jumlah) <= 0) {
    res.status(400).json({ error: 'Tanggal, barang, dan jumlah penyesuaian wajib diisi.' });
    return;
  }

  try {
    const mutResult = db.transaction(() => {
      ensureOpenPeriod(tanggal);
      const barang = db.prepare('SELECT * FROM barang WHERE id = ? AND deleted_at IS NULL').get(Number(barang_id)) as any;
      if (!barang) throw new Error('Barang tidak ditemukan.');

      const delta = tipe_koreksi === 'kurang' ? -Math.abs(Number(jumlah)) : Math.abs(Number(jumlah));
      const dok = `ADJ-${tanggal.replace(/-/g, '')}-${Date.now().toString().slice(-4)}`;

      const mut = recordStockMutation({
        tanggal,
        barangId: Number(barang_id),
        jenisMutasi: 'penyesuaian',
        sumberTransaksi: 'PENYESUAIAN_STOK',
        referensiDokumen: dok,
        jumlah: delta,
        hargaSatuan: harga_satuan ? Number(harga_satuan) : undefined,
        keterangan: keterangan || 'Penyesuaian fisik persediaan',
        createdBy: req.user!.id,
      });

      const akunPersediaan =
        barang.jenis_barang === 'barang_jadi'
          ? getAccountByCode('1-1600').id
          : barang.jenis_barang === 'barang_dalam_proses'
            ? getAccountByCode('1-1500').id
            : getAccountByCode('1-1400').id;
      const akunSelisih = getAccountByCode('5-3000').id;

      const lines =
        delta >= 0
          ? [
              { akunId: akunPersediaan, debit: mut.nilaiMutasi, kredit: 0 },
              { akunId: akunSelisih, debit: 0, kredit: mut.nilaiMutasi },
            ]
          : [
              { akunId: akunSelisih, debit: mut.nilaiMutasi, kredit: 0 },
              { akunId: akunPersediaan, debit: 0, kredit: mut.nilaiMutasi },
            ];

      createJournalEntry({
        tanggal,
        jenisJurnal: 'penyesuaian',
        sumberTransaksi: 'PENYESUAIAN_STOK',
        referensiId: Number(barang_id) * 1000 + Number(Date.now().toString().slice(-3)),
        referensiNomor: dok,
        keterangan: `Penyesuaian stok ${barang.nama_barang} (${delta >= 0 ? '+' : ''}${delta} ${barang.satuan})`,
        lines,
        createdBy: req.user!.id,
      });

      logAudit(req.user!.id, req.user!.username, 'ADJUSTMENT', 'persediaan', dok, `Penyesuaian ${barang.kode_barang}: ${delta}`);
      return mut;
    })();
    res.status(201).json(mutResult);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// ======================== PRODUKSI & PROCESS COSTING ========================
operasionalRouter.get('/produksi', requireAuth, requirePermission('produksi', 'lihat'), (_req, res) => {
  const rows = db
    .prepare(`
      SELECT p.*, pr.nama_periode, pr.kode_periode,
        (SELECT GROUP_CONCAT(b.nama_barang, ', ')
         FROM detail_produksi dp JOIN barang b ON b.id = dp.barang_jadi_id
         WHERE dp.produksi_id = p.id) AS daftar_produk,
        (SELECT COALESCE(SUM(dp.target_produksi), 0) FROM detail_produksi dp WHERE dp.produksi_id = p.id) AS total_target,
        (SELECT COALESCE(SUM(dp.realisasi_produksi), 0) FROM detail_produksi dp WHERE dp.produksi_id = p.id) AS total_realisasi,
        (SELECT COALESCE(SUM(dp.jumlah_cacat), 0) FROM detail_produksi dp WHERE dp.produksi_id = p.id) AS total_cacat,
        (SELECT COALESCE(SUM(dp.jumlah_bdp_akhir), 0) FROM detail_produksi dp WHERE dp.produksi_id = p.id) AS total_bdp_akhir
      FROM produksi p
      JOIN periode_akuntansi pr ON pr.id = p.periode_id
      WHERE p.deleted_at IS NULL
      ORDER BY p.tanggal_mulai DESC, p.id DESC
    `)
    .all();
  res.json(rows);
});

operasionalRouter.get('/produksi/:id', requireAuth, requirePermission('produksi', 'lihat'), (req, res) => {
  const id = Number(req.params.id);
  const header = db
    .prepare(`
      SELECT p.*, pr.nama_periode, pr.kode_periode, j.nomor_jurnal
      FROM produksi p
      JOIN periode_akuntansi pr ON pr.id = p.periode_id
      LEFT JOIN jurnal j ON j.id = p.jurnal_id
      WHERE p.id = ? AND p.deleted_at IS NULL
    `)
    .get(id);
  if (!header) {
    res.status(404).json({ error: 'Data produksi tidak ditemukan.' });
    return;
  }
  const detail_produk = db
    .prepare(`
      SELECT dp.*, b.kode_barang, b.nama_barang, b.satuan
      FROM detail_produksi dp
      JOIN barang b ON b.id = dp.barang_jadi_id
      WHERE dp.produksi_id = ?
    `)
    .all(id);
  const tahapan = db
    .prepare('SELECT * FROM detail_proses WHERE produksi_id = ? ORDER BY urutan_tahapan ASC')
    .all(id);
  const pemakaian_bahan = db
    .prepare(`
      SELECT pb.*, b.kode_barang, b.nama_barang, b.satuan, j.nomor_jurnal
      FROM pemakaian_bahan pb
      JOIN barang b ON b.id = pb.barang_id
      LEFT JOIN jurnal j ON j.id = pb.jurnal_id
      WHERE pb.produksi_id = ?
      ORDER BY pb.tanggal_pemakaian ASC, pb.id ASC
    `)
    .all(id);
  const biaya_produksi = db
    .prepare(`
      SELECT bp.*, a.kode_akun, a.nama_akun, j.nomor_jurnal
      FROM biaya_produksi bp
      LEFT JOIN akun a ON a.id = bp.akun_lawan_id
      LEFT JOIN jurnal j ON j.id = bp.jurnal_id
      WHERE bp.produksi_id = ?
      ORDER BY bp.urutan_tahapan ASC, bp.id ASC
    `)
    .all(id);

  res.json({ header, detail_produk, tahapan, pemakaian_bahan, biaya_produksi });
});

operasionalRouter.post('/produksi', requireAuth, requirePermission('produksi', 'tambah'), (req: AuthenticatedRequest, res) => {
  const { nomor_produksi, tanggal_mulai, catatan, produk_items } = req.body || {};
  if (!nomor_produksi || !tanggal_mulai || !Array.isArray(produk_items) || produk_items.length === 0) {
    res.status(400).json({ error: 'Nomor produksi, tanggal mulai, dan minimal 1 produk jadi wajib diisi.' });
    return;
  }

  try {
    const prodId = db.transaction(() => {
      const periode = ensureOpenPeriod(tanggal_mulai);
      const ins = db
        .prepare(`
          INSERT INTO produksi (nomor_produksi, tanggal_mulai, periode_id, status_produksi, catatan, created_by)
          VALUES (?, ?, ?, 'berjalan', ?, ?)
        `)
        .run(String(nomor_produksi).trim(), tanggal_mulai, periode.id, catatan || null, req.user!.id);
      const id = Number(ins.lastInsertRowid);

      let totalTarget = 0;
      for (const item of produk_items) {
        const tgt = Number(item.target_produksi || 0);
        totalTarget += tgt;
        db.prepare(`
          INSERT INTO detail_produksi (
            produksi_id, barang_jadi_id, target_produksi, realisasi_produksi, jumlah_cacat,
            jumlah_bdp_awal, bdp_awal_nilai, jumlah_bdp_akhir,
            tingkat_selesai_bahan, tingkat_selesai_tk, tingkat_selesai_bop
          ) VALUES (?, ?, ?, 0, 0, ?, ?, ?, 100, 50, 50)
        `).run(
          id,
          Number(item.barang_jadi_id),
          tgt,
          Number(item.jumlah_bdp_awal || 0),
          roundMoney(Number(item.bdp_awal_nilai || 0)),
          tgt
        );
      }

      for (const t of TAHAPAN_PRODUKSI) {
        db.prepare(`
          INSERT INTO detail_proses (produksi_id, urutan_tahapan, nama_tahapan, tanggal_mulai, unit_masuk, unit_selesai, unit_cacat, status_proses)
          VALUES (?, ?, ?, ?, ?, 0, 0, ?)
        `).run(id, t.urutan, t.nama, t.urutan === 1 ? tanggal_mulai : null, t.urutan === 1 ? totalTarget : 0, t.urutan === 1 ? 'berjalan' : 'menunggu');
      }

      recalculateProductionCosting(id);
      logAudit(req.user!.id, req.user!.username, 'CREATE', 'produksi', String(nomor_produksi), `Buat rencana produksi ${nomor_produksi}`);
      return id;
    })();
    res.status(201).json({ id: prodId });
  } catch (err: any) {
    res.status(400).json({ error: err.message?.includes('UNIQUE') ? 'Nomor produksi sudah ada.' : err.message });
  }
});

// Update tahapan proses
operasionalRouter.put('/produksi/:id/tahapan/:tahapId', requireAuth, requirePermission('produksi', 'edit'), (req: AuthenticatedRequest, res) => {
  const prodId = Number(req.params.id);
  const tahapId = Number(req.params.tahapId);
  const { tanggal_mulai, tanggal_selesai, unit_masuk, unit_selesai, unit_cacat, status_proses, catatan } = req.body || {};

  try {
    const prod = db.prepare('SELECT * FROM produksi WHERE id = ? AND deleted_at IS NULL').get(prodId) as any;
    if (!prod) {
      res.status(404).json({ error: 'Produksi tidak ditemukan.' });
      return;
    }
    if (prod.status_produksi === 'selesai' || prod.status_produksi === 'ditutup') {
      res.status(400).json({ error: 'Produksi sudah selesai atau ditutup dan tahapan tidak dapat diubah lagi.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM detail_proses WHERE id = ? AND produksi_id = ?').get(tahapId, prodId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Tahapan produksi tidak ditemukan.' });
      return;
    }

    if (tanggal_mulai) ensureOpenPeriod(tanggal_mulai);
    if (tanggal_selesai) ensureOpenPeriod(tanggal_selesai);

    db.prepare(`
      UPDATE detail_proses
      SET tanggal_mulai = ?, tanggal_selesai = ?, unit_masuk = ?, unit_selesai = ?, unit_cacat = ?, status_proses = ?, catatan = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      tanggal_mulai ?? existing.tanggal_mulai,
      tanggal_selesai ?? existing.tanggal_selesai,
      unit_masuk !== undefined ? Number(unit_masuk) : existing.unit_masuk,
      unit_selesai !== undefined ? Number(unit_selesai) : existing.unit_selesai,
      unit_cacat !== undefined ? Number(unit_cacat) : existing.unit_cacat,
      status_proses ?? existing.status_proses,
      catatan !== undefined ? catatan : existing.catatan,
      tahapId
    );

    logAudit(req.user!.id, req.user!.username, 'UPDATE', 'produksi_tahapan', `${prodId}-${existing.urutan_tahapan}`, `Update tahapan ${existing.nama_tahapan}`);
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Tambah Pemakaian Bahan Baku
operasionalRouter.post('/produksi/:id/bahan', requireAuth, requirePermission('produksi', 'tambah'), (req: AuthenticatedRequest, res) => {
  const prodId = Number(req.params.id);
  const { detail_produksi_id, urutan_tahapan, tanggal_pemakaian, barang_id, jumlah_pemakaian, keterangan } = req.body || {};

  try {
    const out = db.transaction(() => {
      const prod = db.prepare('SELECT * FROM produksi WHERE id = ? AND deleted_at IS NULL').get(prodId) as any;
      if (!prod) throw new Error('Produksi tidak ditemukan.');
      if (prod.status_produksi === 'selesai' || prod.status_produksi === 'ditutup') {
        throw new Error('Produksi sudah selesai dan tidak dapat ditambah pemakaian bahan.');
      }
      ensureOpenPeriod(tanggal_pemakaian);

      const mut = recordStockMutation({
        tanggal: tanggal_pemakaian,
        barangId: Number(barang_id),
        jenisMutasi: 'keluar',
        sumberTransaksi: 'PRODUKSI_BAHAN',
        referensiDokumen: prod.nomor_produksi,
        jumlah: Number(jumlah_pemakaian),
        keterangan: keterangan || `Pemakaian bahan ${prod.nomor_produksi}`,
        createdBy: req.user!.id,
      });

      const ins = db
        .prepare(`
          INSERT INTO pemakaian_bahan (
            produksi_id, detail_produksi_id, urutan_tahapan, tanggal_pemakaian, barang_id,
            jumlah_pemakaian, harga_satuan, total_biaya, keterangan, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          prodId,
          detail_produksi_id ? Number(detail_produksi_id) : null,
          Number(urutan_tahapan || 1),
          tanggal_pemakaian,
          Number(barang_id),
          Number(jumlah_pemakaian),
          mut.hargaSatuan,
          mut.nilaiMutasi,
          keterangan || null,
          req.user!.id
        );
      const pemId = Number(ins.lastInsertRowid);

      const jId = createJournalEntry({
        tanggal: tanggal_pemakaian,
        jenisJurnal: 'produksi',
        sumberTransaksi: 'PEMAKAIAN_BAHAN',
        referensiId: pemId,
        referensiNomor: prod.nomor_produksi,
        keterangan: `Pemakaian bahan baku produksi ${prod.nomor_produksi}`,
        lines: [
          { akunId: getAccountByCode('1-1500').id, debit: mut.nilaiMutasi, kredit: 0 },
          { akunId: getAccountByCode('1-1400').id, debit: 0, kredit: mut.nilaiMutasi },
        ],
        createdBy: req.user!.id,
        preventDuplicate: true,
      });
      db.prepare('UPDATE pemakaian_bahan SET jurnal_id = ? WHERE id = ?').run(jId, pemId);

      const updated = recalculateProductionCosting(prodId);
      logAudit(req.user!.id, req.user!.username, 'CREATE', 'pemakaian_bahan', prod.nomor_produksi, `Pemakaian bahan Rp ${mut.nilaiMutasi}`);
      return updated;
    })();
    res.status(201).json(out);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Tambah Biaya Tenaga Kerja / BOP
operasionalRouter.post('/produksi/:id/biaya', requireAuth, requirePermission('produksi', 'tambah'), (req: AuthenticatedRequest, res) => {
  const prodId = Number(req.params.id);
  const {
    urutan_tahapan,
    tanggal_biaya,
    kategori_biaya,
    jenis_overhead,
    keterangan,
    dasar_alokasi,
    nilai_dasar_alokasi,
    jam_kerja,
    tarif,
    akun_lawan_kode,
  } = req.body || {};

  try {
    const out = db.transaction(() => {
      const prod = db.prepare('SELECT * FROM produksi WHERE id = ? AND deleted_at IS NULL').get(prodId) as any;
      if (!prod) throw new Error('Produksi tidak ditemukan.');
      if (prod.status_produksi === 'selesai' || prod.status_produksi === 'ditutup') {
        throw new Error('Produksi sudah selesai dan tidak dapat ditambah biaya baru.');
      }
      ensureOpenPeriod(tanggal_biaya);

      const qtyBase = kategori_biaya === 'tenaga_kerja' ? Number(jam_kerja || 0) : Number(nilai_dasar_alokasi || 0);
      const rate = roundMoney(Number(tarif || 0));
      const totalBiaya = roundMoney(qtyBase * rate);
      if (totalBiaya <= 0) throw new Error('Total biaya produksi harus lebih dari 0.');

      const urutan = Number(urutan_tahapan || 1);
      const namaTahapan = TAHAPAN_PRODUKSI[urutan - 1]?.nama || `Tahap ${urutan}`;
      const defaultAkun =
        kategori_biaya === 'tenaga_kerja'
          ? '2-1300'
          : jenis_overhead === 'Penyusutan Mesin'
            ? '1-2110'
            : '2-1400';
      const akunLawan = getAccountByCode(akun_lawan_kode || defaultAkun);

      const ins = db
        .prepare(`
          INSERT INTO biaya_produksi (
            produksi_id, urutan_tahapan, nama_tahapan, tanggal_biaya, kategori_biaya,
            jenis_overhead, keterangan, dasar_alokasi, nilai_dasar_alokasi, jam_kerja, tarif, total_biaya, akun_lawan_id, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          prodId,
          urutan,
          namaTahapan,
          tanggal_biaya,
          kategori_biaya,
          jenis_overhead || null,
          keterangan || null,
          dasar_alokasi || (kategori_biaya === 'tenaga_kerja' ? 'Jam Tenaga Kerja' : 'Jam Mesin'),
          qtyBase,
          kategori_biaya === 'tenaga_kerja' ? qtyBase : 0,
          rate,
          totalBiaya,
          akunLawan.id,
          req.user!.id
        );
      const biayaId = Number(ins.lastInsertRowid);

      const jId = createJournalEntry({
        tanggal: tanggal_biaya,
        jenisJurnal: 'produksi',
        sumberTransaksi: kategori_biaya === 'tenaga_kerja' ? 'BIAYA_TK' : 'BIAYA_BOP',
        referensiId: biayaId,
        referensiNomor: prod.nomor_produksi,
        keterangan: `${kategori_biaya === 'tenaga_kerja' ? 'Tenaga Kerja' : `BOP (${jenis_overhead || 'Umum'})`} ${prod.nomor_produksi} - ${namaTahapan}`,
        lines: [
          { akunId: getAccountByCode('1-1500').id, debit: totalBiaya, kredit: 0 },
          { akunId: akunLawan.id, debit: 0, kredit: totalBiaya },
        ],
        createdBy: req.user!.id,
        preventDuplicate: true,
      });
      db.prepare('UPDATE biaya_produksi SET jurnal_id = ? WHERE id = ?').run(jId, biayaId);

      const updated = recalculateProductionCosting(prodId);
      logAudit(req.user!.id, req.user!.username, 'CREATE', 'biaya_produksi', prod.nomor_produksi, `${kategori_biaya} Rp ${totalBiaya}`);
      return updated;
    })();
    res.status(201).json(out);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Update Realisasi, Cacat, BDP Akhir & Tingkat Penyelesaian (Unit Ekuivalen & HPP)
operasionalRouter.put('/produksi/:id/costing', requireAuth, requirePermission('produksi', 'edit'), (req: AuthenticatedRequest, res) => {
  const prodId = Number(req.params.id);
  const { detail_id, realisasi_produksi, jumlah_cacat, jumlah_bdp_akhir, tingkat_selesai_bahan, tingkat_selesai_tk, tingkat_selesai_bop } = req.body || {};

  try {
    const updated = db.transaction(() => {
      const prod = db.prepare('SELECT * FROM produksi WHERE id = ? AND deleted_at IS NULL').get(prodId) as any;
      if (!prod) throw new Error('Produksi tidak ditemukan.');
      if (prod.status_produksi === 'selesai') {
        throw new Error('Produksi yang sudah diselesaikan ke gudang tidak dapat diubah lagi.');
      }
      db.prepare(`
        UPDATE detail_produksi
        SET realisasi_produksi = ?, jumlah_cacat = ?, jumlah_bdp_akhir = ?,
            tingkat_selesai_bahan = ?, tingkat_selesai_tk = ?, tingkat_selesai_bop = ?,
            updated_at = datetime('now')
        WHERE id = ? AND produksi_id = ?
      `).run(
        Number(realisasi_produksi || 0),
        Number(jumlah_cacat || 0),
        Number(jumlah_bdp_akhir || 0),
        Number(tingkat_selesai_bahan ?? 100),
        Number(tingkat_selesai_tk ?? 50),
        Number(tingkat_selesai_bop ?? 50),
        Number(detail_id),
        prodId
      );
      return recalculateProductionCosting(prodId);
    })();
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Selesaikan Produksi -> Transfer Produk Selesai dari BDP ke Persediaan Barang Jadi
operasionalRouter.post('/produksi/:id/selesai', requireAuth, requirePermission('produksi', 'edit'), (req: AuthenticatedRequest, res) => {
  const prodId = Number(req.params.id);
  const { tanggal_selesai } = req.body || {};

  try {
    const out = db.transaction(() => {
      const prod = db.prepare('SELECT * FROM produksi WHERE id = ? AND deleted_at IS NULL').get(prodId) as any;
      if (!prod) throw new Error('Data produksi tidak ditemukan.');
      if (prod.status_produksi === 'selesai') {
        throw new Error('Produksi ini sudah diselesaikan sebelumnya.');
      }

      const tglSelesai = tanggal_selesai || new Date().toISOString().slice(0, 10);
      ensureOpenPeriod(tglSelesai);

      const recalculated = recalculateProductionCosting(prodId);
      const details = db.prepare('SELECT * FROM detail_produksi WHERE produksi_id = ?').all(prodId) as any[];
      const totalSelesaiQty = details.reduce((s, d) => s + Number(d.realisasi_produksi || 0), 0);
      if (totalSelesaiQty <= 0) {
        throw new Error('Jumlah realisasi produk selesai masih 0. Isi realisasi & BDP akhir terlebih dahulu.');
      }

      for (const d of details) {
        if (Number(d.realisasi_produksi) > 0) {
          recordStockMutation({
            tanggal: tglSelesai,
            barangId: d.barang_jadi_id,
            jenisMutasi: 'masuk',
            sumberTransaksi: 'PRODUKSI_SELESAI',
            referensiDokumen: prod.nomor_produksi,
            jumlah: Number(d.realisasi_produksi),
            hargaSatuan: Number(d.hpp_per_unit),
            keterangan: `Produk selesai produksi ${prod.nomor_produksi}`,
            createdBy: req.user!.id,
          });
        }
      }

      const nilaiSelesai = roundMoney(Number(recalculated.nilai_produk_selesai));
      if (nilaiSelesai > 0) {
        const jId = createJournalEntry({
          tanggal: tglSelesai,
          jenisJurnal: 'produksi',
          sumberTransaksi: 'PRODUKSI_SELESAI',
          referensiId: prodId,
          referensiNomor: prod.nomor_produksi,
          keterangan: `Pemindahan produk selesai ${prod.nomor_produksi} ke Persediaan Barang Jadi (BDP Akhir: Rp ${recalculated.bdp_akhir_nilai})`,
          lines: [
            { akunId: getAccountByCode('1-1600').id, debit: nilaiSelesai, kredit: 0 },
            { akunId: getAccountByCode('1-1500').id, debit: 0, kredit: nilaiSelesai },
          ],
          createdBy: req.user!.id,
          preventDuplicate: true,
        });
        db.prepare(`UPDATE produksi SET jurnal_id = ? WHERE id = ?`).run(jId, prodId);
      }

      db.prepare(`
        UPDATE produksi SET status_produksi = 'selesai', tanggal_selesai = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(tglSelesai, prodId);

      logAudit(req.user!.id, req.user!.username, 'COMPLETE', 'produksi', prod.nomor_produksi, `Selesai produksi nilai Rp ${nilaiSelesai}`);
      return db.prepare('SELECT * FROM produksi WHERE id = ?').get(prodId);
    })();
    res.json(out);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// ======================== PENJUALAN & PENGIRIMAN & PEMBAYARAN ========================
operasionalRouter.get('/penjualan', requireAuth, requirePermission('penjualan', 'lihat'), (req, res) => {
  const { kanal } = req.query;
  let sql = `
    SELECT pj.*, pl.nama_pelanggan, pl.kode_pelanggan, pl.nomor_telepon AS telp_pelanggan,
           u.nama_lengkap AS nama_pembuat, j1.nomor_jurnal AS nomor_jurnal_penjualan, j2.nomor_jurnal AS nomor_jurnal_hpp
    FROM penjualan pj
    JOIN pelanggan pl ON pl.id = pj.pelanggan_id
    LEFT JOIN pengguna u ON u.id = pj.created_by
    LEFT JOIN jurnal j1 ON j1.id = pj.jurnal_penjualan_id
    LEFT JOIN jurnal j2 ON j2.id = pj.jurnal_hpp_id
    WHERE pj.deleted_at IS NULL
  `;
  const params: any[] = [];
  if (kanal === 'Shopee' || kanal === 'WhatsApp') {
    sql += ' AND pj.kanal_penjualan = ?';
    params.push(kanal);
  }
  sql += ' ORDER BY pj.tanggal_pesanan DESC, pj.id DESC';
  res.json(db.prepare(sql).all(...params));
});

operasionalRouter.get('/penjualan/:id', requireAuth, requirePermission('penjualan', 'lihat'), (req, res) => {
  const id = Number(req.params.id);
  const header = db
    .prepare(`
      SELECT pj.*, pl.nama_pelanggan, pl.alamat AS alamat_pelanggan, pl.nomor_telepon AS telp_pelanggan,
             u.nama_lengkap AS nama_pembuat, j1.nomor_jurnal AS nomor_jurnal_penjualan, j2.nomor_jurnal AS nomor_jurnal_hpp
      FROM penjualan pj
      JOIN pelanggan pl ON pl.id = pj.pelanggan_id
      LEFT JOIN pengguna u ON u.id = pj.created_by
      LEFT JOIN jurnal j1 ON j1.id = pj.jurnal_penjualan_id
      LEFT JOIN jurnal j2 ON j2.id = pj.jurnal_hpp_id
      WHERE pj.id = ? AND pj.deleted_at IS NULL
    `)
    .get(id);
  if (!header) {
    res.status(404).json({ error: 'Transaksi penjualan tidak ditemukan.' });
    return;
  }
  const items = db
    .prepare(`
      SELECT dp.*, b.kode_barang, b.nama_barang, b.satuan
      FROM detail_penjualan dp
      JOIN barang b ON b.id = dp.barang_id
      WHERE dp.penjualan_id = ?
    `)
    .all(id);
  const payments = db
    .prepare(`
      SELECT pp.*, a.kode_akun, a.nama_akun, j.nomor_jurnal
      FROM pembayaran_penjualan pp
      JOIN akun a ON a.id = pp.akun_kas_id
      LEFT JOIN jurnal j ON j.id = pp.jurnal_id
      WHERE pp.penjualan_id = ?
      ORDER BY pp.tanggal_bayar ASC, pp.id ASC
    `)
    .all(id);
  res.json({ header, items, payments });
});

operasionalRouter.post('/penjualan', requireAuth, requirePermission('penjualan', 'tambah'), (req: AuthenticatedRequest, res) => {
  const {
    nomor_penjualan,
    tanggal_pesanan,
    tanggal_jatuh_tempo,
    pelanggan_id,
    kanal_penjualan,
    tipe_pesanan,
    skema_pembayaran,
    bayar_sekarang,
    metode_bayar_awal,
    keterangan,
    items,
  } = req.body || {};

  if (!nomor_penjualan || !tanggal_pesanan || !pelanggan_id || !kanal_penjualan || !Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Nomor penjualan, tanggal, pelanggan, kanal, dan minimal 1 produk wajib diisi.' });
    return;
  }

  try {
    const penjId = db.transaction(() => {
      ensureOpenPeriod(tanggal_pesanan);
      const total = roundMoney(items.reduce((s: number, it: any) => s + roundMoney(Number(it.jumlah) * Number(it.harga_jual)), 0));
      if (total <= 0) throw new Error('Total penjualan harus lebih dari 0.');

      // Cek ketersediaan stok barang jadi sebelum simpan pesanan
      for (const it of items) {
        const brg = db.prepare('SELECT nama_barang, stok_saat_ini, satuan FROM barang WHERE id = ? AND deleted_at IS NULL').get(Number(it.barang_id)) as any;
        if (!brg) throw new Error('Produk tidak ditemukan.');
        if (Number(brg.stok_saat_ini) < Number(it.jumlah)) {
          throw new Error(`Stok "${brg.nama_barang}" tidak mencukupi (tersedia: ${brg.stok_saat_ini} ${brg.satuan}).`);
        }
      }

      const payInit = roundMoney(Number(bayar_sekarang || 0));
      if (payInit > total) throw new Error('Pembayaran awal tidak boleh melebihi total tagihan.');

      const dpVal = skema_pembayaran === 'dp_50' ? payInit : 0;
      const sisa = roundMoney(total - payInit);
      const statusBayar = sisa <= 0 ? 'lunas' : skema_pembayaran === 'dp_50' && payInit > 0 ? 'dp_diterima' : payInit > 0 ? 'sebagian' : 'belum_bayar';

      const ins = db
        .prepare(`
          INSERT INTO penjualan (
            nomor_penjualan, tanggal_pesanan, tanggal_jatuh_tempo, pelanggan_id, kanal_penjualan, tipe_pesanan, skema_pembayaran,
            total_penjualan, total_dp, total_dibayar, sisa_tagihan, status_pembayaran, status_pengiriman, keterangan, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'menunggu', ?, ?)
        `)
        .run(
          String(nomor_penjualan).trim(),
          tanggal_pesanan,
          tanggal_jatuh_tempo || null,
          Number(pelanggan_id),
          kanal_penjualan,
          tipe_pesanan || 'satuan',
          skema_pembayaran || 'penuh',
          total,
          dpVal,
          payInit,
          sisa,
          statusBayar,
          keterangan || null,
          req.user!.id
        );
      const id = Number(ins.lastInsertRowid);

      for (const it of items) {
        const qty = Number(it.jumlah);
        const hj = roundMoney(Number(it.harga_jual));
        db.prepare(`INSERT INTO detail_penjualan (penjualan_id, barang_id, jumlah, harga_jual, subtotal) VALUES (?, ?, ?, ?, ?)`)
          .run(id, Number(it.barang_id), qty, hj, roundMoney(qty * hj));
      }

      // Pembayaran sebelum barang dikirim dicatat sebagai Uang Muka Pelanggan (2-1200)
      if (payInit > 0) {
        const metode = metode_bayar_awal || 'transfer';
        const kasKode = metode === 'tunai' ? '1-1100' : '1-1200';
        const kasId = getAccountByCode(kasKode).id;
        const jenisPay = skema_pembayaran === 'dp_50' ? 'dp' : 'penuh';
        const noPay = `BYR-PJ-${id}-1`;

        const payIns = db
          .prepare(`
            INSERT INTO pembayaran_penjualan (
              nomor_pembayaran, penjualan_id, tanggal_bayar, jenis_pembayaran, metode_bayar, jumlah_bayar, akun_kas_id, keterangan, created_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(noPay, id, tanggal_pesanan, jenisPay, metode, payInit, kasId, 'Penerimaan uang muka / pembayaran sebelum pengiriman', req.user!.id);

        const jId = createJournalEntry({
          tanggal: tanggal_pesanan,
          jenisJurnal: 'penerimaan_kas',
          sumberTransaksi: 'PEMBAYARAN_PENJUALAN',
          referensiId: Number(payIns.lastInsertRowid),
          referensiNomor: nomor_penjualan,
          keterangan: `Penerimaan ${jenisPay.toUpperCase()} penjualan ${nomor_penjualan} (Uang Muka Pelanggan)`,
          lines: [
            { akunId: kasId, debit: payInit, kredit: 0 },
            { akunId: getAccountByCode('2-1200').id, debit: 0, kredit: payInit },
          ],
          createdBy: req.user!.id,
          preventDuplicate: true,
        });
        db.prepare('UPDATE pembayaran_penjualan SET jurnal_id = ? WHERE id = ?').run(jId, Number(payIns.lastInsertRowid));
      }

      logAudit(req.user!.id, req.user!.username, 'CREATE', 'penjualan', String(nomor_penjualan), `Pesanan ${kanal_penjualan} Rp ${total}`);
      return id;
    })();
    res.status(201).json({ id: penjId });
  } catch (err: any) {
    res.status(400).json({ error: err.message?.includes('UNIQUE') ? 'Nomor penjualan sudah digunakan.' : err.message });
  }
});

// Pengiriman & Pengakuan Pendapatan + HPP
operasionalRouter.post('/penjualan/:id/kirim', requireAuth, requirePermission('penjualan', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { tanggal_pengiriman, nomor_resi, jasa_pengiriman, tanggal_penyerahan, status_pengiriman } = req.body || {};

  try {
    const updated = db.transaction(() => {
      const penj = db.prepare('SELECT * FROM penjualan WHERE id = ? AND deleted_at IS NULL').get(id) as any;
      if (!penj) throw new Error('Transaksi penjualan tidak ditemukan.');
      if (penj.pendapatan_diakui === 1) {
        // Hanya update tracking resi jika pendapatan sudah diakui (cegah pengakuan ganda)
        db.prepare(`
          UPDATE penjualan SET status_pengiriman = ?, nomor_resi = ?, jasa_pengiriman = ?, updated_at = datetime('now')
          WHERE id = ?
        `).run(status_pengiriman || penj.status_pengiriman, nomor_resi || penj.nomor_resi, jasa_pengiriman || penj.jasa_pengiriman, id);
        return db.prepare('SELECT * FROM penjualan WHERE id = ?').get(id);
      }

      const tglKirim = tanggal_pengiriman || new Date().toISOString().slice(0, 10);
      const tglAkui = tanggal_penyerahan || tglKirim;
      ensureOpenPeriod(tglAkui);

      const dets = db.prepare('SELECT * FROM detail_penjualan WHERE penjualan_id = ?').all(id) as any[];
      let totalHpp = 0;
      for (const d of dets) {
        const mut = recordStockMutation({
          tanggal: tglAkui,
          barangId: d.barang_id,
          jenisMutasi: 'keluar',
          sumberTransaksi: 'PENJUALAN',
          referensiDokumen: penj.nomor_penjualan,
          jumlah: Number(d.jumlah),
          keterangan: `Pengiriman penjualan ${penj.nomor_penjualan}`,
          createdBy: req.user!.id,
        });
        totalHpp = roundMoney(totalHpp + mut.nilaiMutasi);
        db.prepare('UPDATE detail_penjualan SET hpp_satuan = ?, total_hpp = ? WHERE id = ?').run(mut.hargaSatuan, mut.nilaiMutasi, d.id);
      }

      // Jurnal Pengakuan Penjualan:
      // Debit Uang Muka Pelanggan (jika sudah bayar sebelum kirim) + Debit Piutang Usaha (sisa tagihan)
      // Kredit Penjualan Shopee / WhatsApp
      const uangMuka = Math.min(Number(penj.total_penjualan), Number(penj.total_dibayar));
      const piutang = roundMoney(Number(penj.total_penjualan) - uangMuka);
      const akunPendapatan = getAccountByCode(penj.kanal_penjualan === 'Shopee' ? '4-1100' : '4-1200').id;

      const linesRev = [];
      if (uangMuka > 0) linesRev.push({ akunId: getAccountByCode('2-1200').id, debit: uangMuka, kredit: 0 });
      if (piutang > 0) linesRev.push({ akunId: getAccountByCode('1-1300').id, debit: piutang, kredit: 0 });
      linesRev.push({ akunId: akunPendapatan, debit: 0, kredit: Number(penj.total_penjualan) });

      const jRev = createJournalEntry({
        tanggal: tglAkui,
        jenisJurnal: 'penjualan',
        sumberTransaksi: 'PENJUALAN_PENGAKUAN',
        referensiId: id,
        referensiNomor: penj.nomor_penjualan,
        keterangan: `Pengakuan pendapatan penjualan ${penj.kanal_penjualan} ${penj.nomor_penjualan}`,
        lines: linesRev,
        createdBy: req.user!.id,
        preventDuplicate: true,
      });

      const jHpp = createJournalEntry({
        tanggal: tglAkui,
        jenisJurnal: 'penjualan',
        sumberTransaksi: 'PENJUALAN_HPP',
        referensiId: id,
        referensiNomor: penj.nomor_penjualan,
        keterangan: `Pengakuan HPP penjualan ${penj.nomor_penjualan}`,
        lines: [
          { akunId: getAccountByCode('5-1000').id, debit: totalHpp, kredit: 0 },
          { akunId: getAccountByCode('1-1600').id, debit: 0, kredit: totalHpp },
        ],
        createdBy: req.user!.id,
        preventDuplicate: true,
      });

      db.prepare(`
        UPDATE penjualan
        SET status_pengiriman = ?, tanggal_pengiriman = ?, nomor_resi = ?, jasa_pengiriman = ?,
            tanggal_penyerahan = ?, pendapatan_diakui = 1, total_hpp = ?,
            jurnal_penjualan_id = ?, jurnal_hpp_id = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(
        status_pengiriman || 'dikirim',
        tglKirim,
        nomor_resi || null,
        jasa_pengiriman || null,
        tglAkui,
        totalHpp,
        jRev,
        jHpp,
        id
      );

      logAudit(req.user!.id, req.user!.username, 'DELIVER', 'penjualan', penj.nomor_penjualan, `Kirim & akui pendapatan Rp ${penj.total_penjualan}, HPP Rp ${totalHpp}`);
      return db.prepare('SELECT * FROM penjualan WHERE id = ?').get(id);
    })();
    res.json(updated);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Pembayaran / Pelunasan Penjualan
operasionalRouter.post('/penjualan/:id/bayar', requireAuth, requirePermission('penjualan', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { tanggal_bayar, jenis_pembayaran, metode_bayar, jumlah_bayar, akun_kas_id, keterangan } = req.body || {};

  try {
    const payId = db.transaction(() => {
      const penj = db.prepare('SELECT * FROM penjualan WHERE id = ? AND deleted_at IS NULL').get(id) as any;
      if (!penj) throw new Error('Transaksi penjualan tidak ditemukan.');
      ensureOpenPeriod(tanggal_bayar);

      const amt = roundMoney(Number(jumlah_bayar));
      if (amt <= 0) throw new Error('Jumlah pembayaran harus lebih dari 0.');
      if (amt > Number(penj.sisa_tagihan) + 0.01) {
        throw new Error(`Jumlah pembayaran melebihi sisa tagihan (Rp ${penj.sisa_tagihan}).`);
      }

      const kasId = akun_kas_id
        ? Number(akun_kas_id)
        : getAccountByCode(metode_bayar === 'tunai' ? '1-1100' : '1-1200').id;

      const countPay = (db.prepare('SELECT COUNT(*) AS c FROM pembayaran_penjualan WHERE penjualan_id = ?').get(id) as { c: number }).c + 1;
      const nomorPay = `BYR-PJ-${id}-${countPay}-${Date.now().toString().slice(-4)}`;

      const ins = db
        .prepare(`
          INSERT INTO pembayaran_penjualan (
            nomor_pembayaran, penjualan_id, tanggal_bayar, jenis_pembayaran, metode_bayar, jumlah_bayar, akun_kas_id, keterangan, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          nomorPay,
          id,
          tanggal_bayar,
          jenis_pembayaran || (penj.pendapatan_diakui ? 'pelunasan' : 'dp'),
          metode_bayar || 'transfer',
          amt,
          kasId,
          keterangan || `Pembayaran ${penj.nomor_penjualan}`,
          req.user!.id
        );
      const newPayId = Number(ins.lastInsertRowid);

      // Jika pendapatan sudah diakui -> Kredit Piutang Usaha (1-1300)
      // Jika barang belum dikirim/diakui -> Kredit Uang Muka Pelanggan (2-1200)
      const kreditAkunId = penj.pendapatan_diakui === 1 ? getAccountByCode('1-1300').id : getAccountByCode('2-1200').id;
      const jId = createJournalEntry({
        tanggal: tanggal_bayar,
        jenisJurnal: 'penerimaan_kas',
        sumberTransaksi: 'PEMBAYARAN_PENJUALAN',
        referensiId: newPayId,
        referensiNomor: nomorPay,
        keterangan: `${penj.pendapatan_diakui === 1 ? 'Pelunasan piutang' : 'Uang muka pelanggan'} ${penj.nomor_penjualan}`,
        lines: [
          { akunId: kasId, debit: amt, kredit: 0 },
          { akunId: kreditAkunId, debit: 0, kredit: amt },
        ],
        createdBy: req.user!.id,
        preventDuplicate: true,
      });
      db.prepare('UPDATE pembayaran_penjualan SET jurnal_id = ? WHERE id = ?').run(jId, newPayId);

      const newPaid = roundMoney(Number(penj.total_dibayar) + amt);
      const newDp = jenis_pembayaran === 'dp' ? roundMoney(Number(penj.total_dp) + amt) : Number(penj.total_dp);
      const newSisa = roundMoney(Math.max(0, Number(penj.total_penjualan) - newPaid));
      const newStatus = newSisa <= 0 ? 'lunas' : jenis_pembayaran === 'dp' && newPaid === newDp ? 'dp_diterima' : 'sebagian';

      db.prepare(`
        UPDATE penjualan SET total_dp = ?, total_dibayar = ?, sisa_tagihan = ?, status_pembayaran = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(newDp, newPaid, newSisa, newStatus, id);

      logAudit(req.user!.id, req.user!.username, 'PAYMENT', 'penjualan', penj.nomor_penjualan, `Terima bayar Rp ${amt}`);
      return newPayId;
    })();
    res.status(201).json({ id: payId });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Pembatalan Penjualan / Pembelian dengan reversal
operasionalRouter.delete('/penjualan/:id', requireAuth, requirePermission('penjualan', 'hapus'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  try {
    db.transaction(() => {
      const penj = db.prepare('SELECT * FROM penjualan WHERE id = ? AND deleted_at IS NULL').get(id) as any;
      if (!penj) throw new Error('Penjualan tidak ditemukan.');
      if (penj.pendapatan_diakui === 1 || Number(penj.total_dibayar) > 0) {
        throw new Error('Penjualan yang sudah memiliki pembayaran atau sudah dikirim tidak dapat dihapus langsung. Gunakan jurnal pembalik/penyesuaian.');
      }
      db.prepare(`UPDATE penjualan SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(id);
      logAudit(req.user!.id, req.user!.username, 'DELETE', 'penjualan', penj.nomor_penjualan, 'Hapus draft penjualan');
    })();
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

operasionalRouter.delete('/pembelian/:id', requireAuth, requirePermission('pembelian', 'hapus'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  try {
    db.transaction(() => {
      const pemb = db.prepare('SELECT * FROM pembelian WHERE id = ? AND deleted_at IS NULL').get(id) as any;
      if (!pemb) throw new Error('Pembelian tidak ditemukan.');
      if (pemb.jurnal_id) {
        const today = new Date().toISOString().slice(0, 10);
        reverseJournalEntry(pemb.jurnal_id, today, req.user!.id, `Pembatalan faktur pembelian ${pemb.nomor_faktur}`);
      }
      const dets = db.prepare('SELECT * FROM detail_pembelian WHERE pembelian_id = ?').all(id) as any[];
      for (const d of dets) {
        recordStockMutation({
          tanggal: new Date().toISOString().slice(0, 10),
          barangId: d.barang_id,
          jenisMutasi: 'keluar',
          sumberTransaksi: 'BATAL_PEMBELIAN',
          referensiDokumen: pemb.nomor_faktur,
          jumlah: Number(d.jumlah),
          keterangan: `Koreksi pembatalan pembelian ${pemb.nomor_faktur}`,
          createdBy: req.user!.id,
        });
      }
      db.prepare(`UPDATE pembelian SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(id);
      logAudit(req.user!.id, req.user!.username, 'DELETE', 'pembelian', pemb.nomor_faktur, 'Pembatalan pembelian & jurnal pembalik');
    })();
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});
