import { db, roundMoney } from './db';

export const TAHAPAN_PRODUKSI = [
  { urutan: 1, nama: 'Peleburan' },
  { urutan: 2, nama: 'Pencetakan' },
  { urutan: 3, nama: 'Pemotongan' },
  { urutan: 4, nama: 'Penekukan/Pengepresan' },
  { urutan: 5, nama: 'Pengeboran' },
  { urutan: 6, nama: 'Pengetapan/Perapihan' },
  { urutan: 7, nama: 'Pengelasan/Penyambungan' },
  { urutan: 8, nama: 'Pembersihan' },
  { urutan: 9, nama: 'Pelapisan' },
  { urutan: 10, nama: 'Pengecekan dan Pengemasan' },
] as const;

export function getAccountByCode(kode: string): { id: number; kode_akun: string; nama_akun: string } {
  const row = db
    .prepare('SELECT id, kode_akun, nama_akun FROM akun WHERE kode_akun = ? AND deleted_at IS NULL')
    .get(kode) as { id: number; kode_akun: string; nama_akun: string } | undefined;
  if (!row) {
    throw new Error(`Akun akuntansi dengan kode ${kode} tidak ditemukan.`);
  }
  return row;
}

export function ensureOpenPeriod(tanggal: string): { id: number; kode_periode: string; status: string } {
  // Expected format YYYY-MM-DD
  const parts = tanggal.split('-');
  if (parts.length !== 3) {
    throw new Error(`Format tanggal tidak valid: ${tanggal}`);
  }
  const tahun = Number(parts[0]);
  const bulan = Number(parts[1]);
  const kodePeriode = `${tahun}-${String(bulan).padStart(2, '0')}`;

  let periode = db
    .prepare('SELECT id, kode_periode, status FROM periode_akuntansi WHERE kode_periode = ?')
    .get(kodePeriode) as { id: number; kode_periode: string; status: string } | undefined;

  if (!periode) {
    const namaBulan = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
    ][bulan - 1] || `Bulan ${bulan}`;
    const lastDay = new Date(tahun, bulan, 0).getDate();
    const start = `${kodePeriode}-01`;
    const end = `${kodePeriode}-${String(lastDay).padStart(2, '0')}`;
    const res = db
      .prepare(`
        INSERT INTO periode_akuntansi (kode_periode, nama_periode, tahun, bulan, tanggal_mulai, tanggal_selesai, status)
        VALUES (?, ?, ?, ?, ?, ?, 'terbuka')
      `)
      .run(kodePeriode, `${namaBulan} ${tahun}`, tahun, bulan, start, end);
    periode = { id: Number(res.lastInsertRowid), kode_periode: kodePeriode, status: 'terbuka' };
  }

  if (periode.status === 'ditutup') {
    throw new Error(`Periode akuntansi ${periode.kode_periode} sudah ditutup. Transaksi tidak dapat dicatat atau diubah pada periode terkunci.`);
  }

  return periode;
}

export interface JournalLineInput {
  akunId: number;
  keterangan?: string;
  debit: number;
  kredit: number;
}

export interface CreateJournalInput {
  tanggal: string;
  jenisJurnal: 'umum' | 'pembelian' | 'penjualan' | 'penerimaan_kas' | 'pengeluaran_kas' | 'produksi' | 'penyesuaian' | 'penutup';
  sumberTransaksi?: string;
  referensiId?: number | null;
  referensiNomor?: string | null;
  keterangan: string;
  lines: JournalLineInput[];
  createdBy?: number | null;
  preventDuplicate?: boolean;
  allowClosedPeriod?: boolean;
}

export function createJournalEntry(input: CreateJournalInput): number {
  const cleanLines = input.lines
    .map((l) => ({
      akunId: l.akunId,
      keterangan: l.keterangan || input.keterangan,
      debit: roundMoney(l.debit),
      kredit: roundMoney(l.kredit),
    }))
    .filter((l) => l.debit > 0 || l.kredit > 0);

  if (cleanLines.length < 2) {
    throw new Error('Jurnal wajib memiliki minimal 2 baris (debit dan kredit).');
  }

  const totalDebit = roundMoney(cleanLines.reduce((s, l) => s + l.debit, 0));
  const totalKredit = roundMoney(cleanLines.reduce((s, l) => s + l.kredit, 0));

  if (Math.abs(totalDebit - totalKredit) > 0.01) {
    throw new Error(
      `Jurnal tidak seimbang: Total Debit (${totalDebit}) tidak sama dengan Total Kredit (${totalKredit}).`
    );
  }

  if (input.preventDuplicate && input.sumberTransaksi && input.referensiId != null) {
    const existing = db
      .prepare(`
        SELECT id FROM jurnal
        WHERE sumber_transaksi = ? AND referensi_id = ? AND status = 'posted'
      `)
      .get(input.sumberTransaksi, input.referensiId) as { id: number } | undefined;
    if (existing) {
      return existing.id;
    }
  }

  let periode: { id: number; kode_periode: string; status: string };
  if (input.allowClosedPeriod) {
    const ym = input.tanggal.slice(0, 7);
    const found = db
      .prepare('SELECT id, kode_periode, status FROM periode_akuntansi WHERE kode_periode = ?')
      .get(ym) as { id: number; kode_periode: string; status: string } | undefined;
    periode = found || ensureOpenPeriod(input.tanggal);
  } else {
    periode = ensureOpenPeriod(input.tanggal);
  }

  const ymCompact = input.tanggal.slice(0, 7).replace('-', '');
  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM jurnal WHERE nomor_jurnal LIKE ?`)
    .get(`JRN-${ymCompact}-%`) as { cnt: number };
  const seq = (countRow?.cnt || 0) + 1;
  const nomorJurnal = `JRN-${ymCompact}-${String(seq).padStart(4, '0')}`;

  const res = db
    .prepare(`
      INSERT INTO jurnal (
        nomor_jurnal, tanggal_jurnal, periode_id, jenis_jurnal,
        sumber_transaksi, referensi_id, referensi_nomor,
        keterangan, total_debit, total_kredit, status, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'posted', ?)
    `)
    .run(
      nomorJurnal,
      input.tanggal,
      periode.id,
      input.jenisJurnal,
      input.sumberTransaksi || null,
      input.referensiId ?? null,
      input.referensiNomor || null,
      input.keterangan,
      totalDebit,
      totalKredit,
      input.createdBy ?? null
    );

  const jurnalId = Number(res.lastInsertRowid);
  const insertLine = db.prepare(`
    INSERT INTO detail_jurnal (jurnal_id, akun_id, keterangan, debit, kredit)
    VALUES (?, ?, ?, ?, ?)
  `);

  for (const line of cleanLines) {
    insertLine.run(jurnalId, line.akunId, line.keterangan, line.debit, line.kredit);
  }

  return jurnalId;
}

export function reverseJournalEntry(jurnalId: number, tanggalPembalik: string, userId: number | null, alasan?: string): number {
  const orig = db.prepare('SELECT * FROM jurnal WHERE id = ?').get(jurnalId) as any;
  if (!orig) throw new Error('Jurnal tidak ditemukan.');
  if (orig.status === 'reversed') throw new Error('Jurnal ini sudah pernah dibalik.');

  const lines = db.prepare('SELECT * FROM detail_jurnal WHERE jurnal_id = ?').all(jurnalId) as any[];
  const reversedLines: JournalLineInput[] = lines.map((l) => ({
    akunId: l.akun_id,
    keterangan: `Pembalik: ${l.keterangan || orig.keterangan}`,
    debit: l.kredit,
    kredit: l.debit,
  }));

  const revId = createJournalEntry({
    tanggal: tanggalPembalik,
    jenisJurnal: 'penyesuaian',
    sumberTransaksi: 'PEMBALIK_JURNAL',
    referensiId: jurnalId,
    referensiNomor: orig.nomor_jurnal,
    keterangan: alasan ? `Jurnal Pembalik (${orig.nomor_jurnal}): ${alasan}` : `Jurnal Pembalik untuk ${orig.nomor_jurnal}`,
    lines: reversedLines,
    createdBy: userId,
  });

  db.prepare(`UPDATE jurnal SET status = 'reversed', jurnal_pembalik_id = ?, updated_at = datetime('now') WHERE id = ?`).run(
    revId,
    jurnalId
  );

  return revId;
}

export interface StockMutationInput {
  tanggal: string;
  barangId: number;
  jenisMutasi: 'masuk' | 'keluar' | 'penyesuaian';
  sumberTransaksi: string;
  referensiDokumen: string;
  jumlah: number; // positive for in, negative or positive depending on jenisMutasi
  hargaSatuan?: number;
  keterangan?: string;
  createdBy?: number | null;
  allowNegativeOverride?: boolean;
}

export function recordStockMutation(input: StockMutationInput): {
  hargaSatuan: number;
  nilaiMutasi: number;
  saldoKuantitas: number;
  saldoNilai: number;
} {
  const barang = db
    .prepare('SELECT * FROM barang WHERE id = ? AND deleted_at IS NULL')
    .get(input.barangId) as any;
  if (!barang) {
    throw new Error(`Barang ID ${input.barangId} tidak ditemukan.`);
  }

  const settingRow = db
    .prepare(`SELECT nilai FROM pengaturan_sistem WHERE kunci = 'metode_penilaian_persediaan'`)
    .get() as { nilai: string } | undefined;
  const metode = settingRow?.nilai || 'moving_average';

  const currentQty = Number(barang.stok_saat_ini || 0);
  const currentAvg = Number(barang.harga_rata_rata || barang.harga_standar || 0);
  const currentValue = roundMoney(currentQty * currentAvg);

  let qtyIn = 0;
  let qtyOut = 0;
  let unitPrice = Number(input.hargaSatuan ?? currentAvg);

  if (input.jenisMutasi === 'masuk') {
    if (input.jumlah <= 0) throw new Error('Jumlah barang masuk harus lebih dari 0.');
    qtyIn = input.jumlah;
    unitPrice = roundMoney(input.hargaSatuan ?? currentAvg);
  } else if (input.jenisMutasi === 'keluar') {
    if (input.jumlah <= 0) throw new Error('Jumlah barang keluar harus lebih dari 0.');
    qtyOut = input.jumlah;
    unitPrice = roundMoney(currentAvg > 0 ? currentAvg : Number(barang.harga_standar || 0));
  } else {
    // penyesuaian: input.jumlah can be positive (add) or negative (subtract)
    if (input.jumlah >= 0) {
      qtyIn = input.jumlah;
      unitPrice = roundMoney(input.hargaSatuan ?? (currentAvg > 0 ? currentAvg : Number(barang.harga_standar || 0)));
    } else {
      qtyOut = Math.abs(input.jumlah);
      unitPrice = roundMoney(currentAvg > 0 ? currentAvg : Number(barang.harga_standar || 0));
    }
  }

  const newQty = Number((currentQty + qtyIn - qtyOut).toFixed(4));
  if (newQty < 0 && !input.allowNegativeOverride) {
    throw new Error(
      `Stok "${barang.nama_barang}" tidak mencukupi (tersedia: ${currentQty} ${barang.satuan}, dibutuhkan: ${qtyOut} ${barang.satuan}).`
    );
  }

  const mutasiValue = roundMoney((qtyIn > 0 ? qtyIn : qtyOut) * unitPrice);
  let newAvg = currentAvg;
  let newValue = 0;

  if (qtyIn > 0) {
    if (metode === 'moving_average') {
      const totalVal = currentValue + mutasiValue;
      newAvg = newQty > 0 ? roundMoney(totalVal / newQty) : unitPrice;
      newValue = roundMoney(totalVal);
    } else {
      // standard_cost
      newAvg = Number(barang.harga_standar || unitPrice);
      newValue = roundMoney(newQty * newAvg);
    }
  } else {
    newValue = roundMoney(Math.max(0, currentValue - mutasiValue));
    newAvg = newQty > 0 ? roundMoney(newValue / newQty) : currentAvg;
  }

  db.prepare(`
    UPDATE barang
    SET stok_saat_ini = ?, harga_rata_rata = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(newQty, newAvg, input.barangId);

  db.prepare(`
    INSERT INTO mutasi_stok (
      tanggal_mutasi, barang_id, jenis_mutasi, sumber_transaksi, referensi_dokumen,
      jumlah_masuk, jumlah_keluar, harga_satuan, nilai_mutasi,
      saldo_kuantitas, saldo_nilai, keterangan, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.tanggal,
    input.barangId,
    input.jenisMutasi,
    input.sumberTransaksi,
    input.referensiDokumen,
    qtyIn,
    qtyOut,
    unitPrice,
    mutasiValue,
    newQty,
    newValue,
    input.keterangan || null,
    input.createdBy ?? null
  );

  return {
    hargaSatuan: unitPrice,
    nilaiMutasi: mutasiValue,
    saldoKuantitas: newQty,
    saldoNilai: newValue,
  };
}

export function recalculateProductionCosting(produksiId: number): any {
  const prod = db.prepare('SELECT * FROM produksi WHERE id = ? AND deleted_at IS NULL').get(produksiId) as any;
  if (!prod) throw new Error('Data produksi tidak ditemukan.');

  const sumBahan = db
    .prepare('SELECT COALESCE(SUM(total_biaya), 0) AS total FROM pemakaian_bahan WHERE produksi_id = ?')
    .get(produksiId) as { total: number };
  const sumTK = db
    .prepare(`SELECT COALESCE(SUM(total_biaya), 0) AS total FROM biaya_produksi WHERE produksi_id = ? AND kategori_biaya = 'tenaga_kerja'`)
    .get(produksiId) as { total: number };
  const sumBOP = db
    .prepare(`SELECT COALESCE(SUM(total_biaya), 0) AS total FROM biaya_produksi WHERE produksi_id = ? AND kategori_biaya = 'bop'`)
    .get(produksiId) as { total: number };

  const totalBahan = roundMoney(sumBahan.total);
  const totalTK = roundMoney(sumTK.total);
  const totalBOP = roundMoney(sumBOP.total);
  const totalBiayaProduksi = roundMoney(totalBahan + totalTK + totalBOP);

  const details = db.prepare('SELECT * FROM detail_produksi WHERE produksi_id = ?').all(produksiId) as any[];
  const totalBdpAwal = roundMoney(details.reduce((s, d) => s + Number(d.bdp_awal_nilai || 0), 0));

  // Total weighted target / realization share if multiple finished products in one production batch
  const totalWeight = details.reduce(
    (s, d) => s + Math.max(1, Number(d.realisasi_produksi || 0) + Number(d.jumlah_bdp_akhir || 0)),
    0
  );

  let sumNilaiSelesai = 0;
  let sumNilaiBdpAkhir = 0;

  const updateDetail = db.prepare(`
    UPDATE detail_produksi
    SET unit_ekuivalen_bahan = ?,
        unit_ekuivalen_tk = ?,
        unit_ekuivalen_bop = ?,
        hpp_per_unit = ?,
        total_hpp_selesai = ?,
        nilai_bdp_akhir = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `);

  for (const d of details) {
    const selesai = Number(d.realisasi_produksi || 0);
    const bdpAkhir = Number(d.jumlah_bdp_akhir || 0);
    const share = totalWeight > 0 ? Math.max(1, selesai + bdpAkhir) / totalWeight : 1 / Math.max(1, details.length);

    const pctBahan = Number(d.tingkat_selesai_bahan ?? 100) / 100;
    const pctTK = Number(d.tingkat_selesai_tk ?? 50) / 100;
    const pctBOP = Number(d.tingkat_selesai_bop ?? 50) / 100;

    const ueBahan = Number((selesai + bdpAkhir * pctBahan).toFixed(4));
    const ueTK = Number((selesai + bdpAkhir * pctTK).toFixed(4));
    const ueBOP = Number((selesai + bdpAkhir * pctBOP).toFixed(4));

    const bdpAwalItem = Number(d.bdp_awal_nilai || 0);
    // Split BDP Awal proportionally across elements (45% Bahan, 30% TK, 25% BOP) + current period costs
    const biayaBahan = roundMoney(totalBahan * share + bdpAwalItem * 0.45);
    const biayaTK = roundMoney(totalTK * share + bdpAwalItem * 0.30);
    const biayaBOP = roundMoney(totalBOP * share + bdpAwalItem * 0.25);
    const totalBiayaItem = roundMoney(biayaBahan + biayaTK + biayaBOP);

    const rateBahan = ueBahan > 0 ? biayaBahan / ueBahan : 0;
    const rateTK = ueTK > 0 ? biayaTK / ueTK : 0;
    const rateBOP = ueBOP > 0 ? biayaBOP / ueBOP : 0;

    const hppPerUnit = selesai > 0 ? roundMoney(rateBahan + rateTK + rateBOP) : 0;
    const totalHppSelesai = selesai > 0 ? Math.min(totalBiayaItem, roundMoney(selesai * hppPerUnit)) : 0;
    const nilaiBdpAkhir = roundMoney(Math.max(0, totalBiayaItem - totalHppSelesai));

    sumNilaiSelesai = roundMoney(sumNilaiSelesai + totalHppSelesai);
    sumNilaiBdpAkhir = roundMoney(sumNilaiBdpAkhir + nilaiBdpAkhir);

    updateDetail.run(ueBahan, ueTK, ueBOP, hppPerUnit, totalHppSelesai, nilaiBdpAkhir, d.id);
  }

  db.prepare(`
    UPDATE produksi
    SET total_biaya_bahan = ?,
        total_biaya_tenaga_kerja = ?,
        total_bop = ?,
        total_biaya_produksi = ?,
        bdp_awal_nilai = ?,
        bdp_akhir_nilai = ?,
        nilai_produk_selesai = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    totalBahan,
    totalTK,
    totalBOP,
    totalBiayaProduksi,
    totalBdpAwal,
    sumNilaiBdpAkhir,
    sumNilaiSelesai,
    produksiId
  );

  return db.prepare('SELECT * FROM produksi WHERE id = ?').get(produksiId);
}
