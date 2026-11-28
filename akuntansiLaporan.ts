import { Router } from 'express';
import { db, logAudit, roundMoney } from '../db';
import { AuthenticatedRequest, requireAuth, requirePermission } from '../auth';
import { createJournalEntry, getAccountByCode, reverseJournalEntry } from '../accounting';

export const akuntansiLaporanRouter = Router();

// ======================== JURNAL & AKUNTANSI ========================
akuntansiLaporanRouter.get('/akuntansi/jurnal', requireAuth, requirePermission('akuntansi', 'lihat'), (req, res) => {
  const { jenis, start, end, q } = req.query;
  let sql = `
    SELECT j.*, p.kode_periode, p.nama_periode, u.nama_lengkap AS nama_pembuat
    FROM jurnal j
    JOIN periode_akuntansi p ON p.id = j.periode_id
    LEFT JOIN pengguna u ON u.id = j.created_by
    WHERE 1=1
  `;
  const params: any[] = [];
  if (jenis && jenis !== 'semua') {
    sql += ' AND j.jenis_jurnal = ?';
    params.push(jenis);
  }
  if (start) {
    sql += ' AND j.tanggal_jurnal >= ?';
    params.push(start);
  }
  if (end) {
    sql += ' AND j.tanggal_jurnal <= ?';
    params.push(end);
  }
  if (q) {
    sql += ' AND (j.nomor_jurnal LIKE ? OR j.keterangan LIKE ? OR j.referensi_nomor LIKE ?)';
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  sql += ' ORDER BY j.tanggal_jurnal DESC, j.id DESC';
  const rows = db.prepare(sql).all(...params) as any[];

  const getLines = db.prepare(`
    SELECT dj.*, a.kode_akun, a.nama_akun, a.kategori_akun
    FROM detail_jurnal dj
    JOIN akun a ON a.id = dj.akun_id
    WHERE dj.jurnal_id = ?
    ORDER BY dj.debit DESC, dj.id ASC
  `);
  for (const r of rows) {
    r.lines = getLines.all(r.id);
  }
  res.json(rows);
});

akuntansiLaporanRouter.post('/akuntansi/jurnal', requireAuth, requirePermission('akuntansi', 'tambah'), (req: AuthenticatedRequest, res) => {
  const { tanggal_jurnal, jenis_jurnal, keterangan, lines } = req.body || {};
  if (!tanggal_jurnal || !keterangan || !Array.isArray(lines) || lines.length < 2) {
    res.status(400).json({ error: 'Tanggal, keterangan, dan minimal 2 baris jurnal wajib diisi.' });
    return;
  }
  try {
    const jurnalId = db.transaction(() => {
      const id = createJournalEntry({
        tanggal: tanggal_jurnal,
        jenisJurnal: jenis_jurnal || 'umum',
        sumberTransaksi: 'MANUAL',
        keterangan,
        lines: lines.map((l: any) => ({
          akunId: Number(l.akun_id),
          keterangan: l.keterangan || keterangan,
          debit: Number(l.debit || 0),
          kredit: Number(l.kredit || 0),
        })),
        createdBy: req.user!.id,
      });
      logAudit(req.user!.id, req.user!.username, 'CREATE', 'jurnal', String(id), `Jurnal manual: ${keterangan}`);
      return id;
    })();
    res.status(201).json({ id: jurnalId });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

akuntansiLaporanRouter.post('/akuntansi/jurnal/:id/balik', requireAuth, requirePermission('akuntansi', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { tanggal_pembalik, alasan } = req.body || {};
  try {
    const revId = db.transaction(() => {
      const rId = reverseJournalEntry(id, tanggal_pembalik || new Date().toISOString().slice(0, 10), req.user!.id, alasan);
      logAudit(req.user!.id, req.user!.username, 'REVERSE', 'jurnal', String(id), `Pembalik jurnal ID ${id}`);
      return rId;
    })();
    res.status(201).json({ id: revId });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

akuntansiLaporanRouter.get('/akuntansi/buku-besar', requireAuth, requirePermission('akuntansi', 'lihat'), (req, res) => {
  const akunId = Number(req.query.akun_id);
  const start = String(req.query.start || '2026-01-01');
  const end = String(req.query.end || '2026-12-31');
  if (!akunId) {
    res.status(400).json({ error: 'Pilih akun terlebih dahulu.' });
    return;
  }

  const akun = db.prepare('SELECT * FROM akun WHERE id = ? AND deleted_at IS NULL').get(akunId) as any;
  if (!akun) {
    res.status(404).json({ error: 'Akun tidak ditemukan.' });
    return;
  }

  const prevSum = db
    .prepare(`
      SELECT COALESCE(SUM(dj.debit), 0) AS d, COALESCE(SUM(dj.kredit), 0) AS k
      FROM detail_jurnal dj
      JOIN jurnal j ON j.id = dj.jurnal_id
      WHERE dj.akun_id = ? AND j.status IN ('posted', 'reversed') AND j.tanggal_jurnal < ?
    `)
    .get(akunId, start) as { d: number; k: number };

  const saldoAwal =
    akun.saldo_normal === 'Debit'
      ? roundMoney(Number(akun.saldo_awal) + prevSum.d - prevSum.k)
      : roundMoney(Number(akun.saldo_awal) + prevSum.k - prevSum.d);

  const mutasi = db
    .prepare(`
      SELECT dj.*, j.nomor_jurnal, j.tanggal_jurnal, j.jenis_jurnal, j.referensi_nomor, j.keterangan AS ket_jurnal
      FROM detail_jurnal dj
      JOIN jurnal j ON j.id = dj.jurnal_id
      WHERE dj.akun_id = ? AND j.status IN ('posted', 'reversed') AND j.tanggal_jurnal >= ? AND j.tanggal_jurnal <= ?
      ORDER BY j.tanggal_jurnal ASC, j.id ASC, dj.id ASC
    `)
    .all(akunId, start, end) as any[];

  let running = saldoAwal;
  const rows = mutasi.map((m) => {
    const delta = akun.saldo_normal === 'Debit' ? Number(m.debit) - Number(m.kredit) : Number(m.kredit) - Number(m.debit);
    running = roundMoney(running + delta);
    return {
      ...m,
      saldo_berjalan: running,
    };
  });

  res.json({ akun, saldo_awal: saldoAwal, saldo_akhir: running, rows });
});

akuntansiLaporanRouter.get('/akuntansi/neraca-saldo', requireAuth, requirePermission('akuntansi', 'lihat'), (req, res) => {
  const end = String(req.query.end || '2026-12-31');
  const accounts = db
    .prepare(`
      SELECT a.id, a.kode_akun, a.nama_akun, a.kategori_akun, a.sub_kategori, a.saldo_normal, a.saldo_awal,
        COALESCE(SUM(CASE WHEN j.status IN ('posted', 'reversed') AND j.tanggal_jurnal <= ? THEN dj.debit ELSE 0 END), 0) AS mutasi_debit,
        COALESCE(SUM(CASE WHEN j.status IN ('posted', 'reversed') AND j.tanggal_jurnal <= ? THEN dj.kredit ELSE 0 END), 0) AS mutasi_kredit
      FROM akun a
      LEFT JOIN detail_jurnal dj ON dj.akun_id = a.id
      LEFT JOIN jurnal j ON j.id = dj.jurnal_id
      WHERE a.deleted_at IS NULL
      GROUP BY a.id
      ORDER BY a.kode_akun ASC
    `)
    .all(end, end) as any[];

  let totalDebit = 0;
  let totalKredit = 0;
  const rows = accounts
    .map((a) => {
      const netDebit = roundMoney(
        (a.saldo_normal === 'Debit' ? Number(a.saldo_awal) : -Number(a.saldo_awal)) +
          Number(a.mutasi_debit) -
          Number(a.mutasi_kredit)
      );
      const saldo_debit = netDebit > 0 ? netDebit : 0;
      const saldo_kredit = netDebit < 0 ? Math.abs(netDebit) : 0;
      totalDebit = roundMoney(totalDebit + saldo_debit);
      totalKredit = roundMoney(totalKredit + saldo_kredit);
      return {
        id: a.id,
        kode_akun: a.kode_akun,
        nama_akun: a.nama_akun,
        kategori_akun: a.kategori_akun,
        saldo_debit,
        saldo_kredit,
      };
    })
    .filter((r) => r.saldo_debit > 0 || r.saldo_kredit > 0);

  res.json({ end, rows, total_debit: totalDebit, total_kredit: totalKredit, seimbang: Math.abs(totalDebit - totalKredit) < 0.01 });
});

akuntansiLaporanRouter.post('/akuntansi/tutup-buku', requireAuth, requirePermission('akuntansi', 'edit'), (req: AuthenticatedRequest, res) => {
  const { periode_id } = req.body || {};
  try {
    const result = db.transaction(() => {
      const periode = db.prepare('SELECT * FROM periode_akuntansi WHERE id = ?').get(Number(periode_id)) as any;
      if (!periode) throw new Error('Periode akuntansi tidak ditemukan.');
      if (periode.status === 'ditutup') throw new Error(`Periode ${periode.nama_periode} sudah ditutup sebelumnya.`);

      // Cek apakah ada produksi berjalan atau penjualan belum selesai? Info saja, tetap boleh tutup buku atau buat jurnal penutup nominal
      const nominalBalances = db
        .prepare(`
          SELECT a.id, a.kode_akun, a.nama_akun, a.kategori_akun, a.saldo_normal,
            COALESCE(SUM(CASE WHEN j.status IN ('posted', 'reversed') AND j.tanggal_jurnal >= ? AND j.tanggal_jurnal <= ? THEN dj.debit ELSE 0 END), 0) AS d,
            COALESCE(SUM(CASE WHEN j.status IN ('posted', 'reversed') AND j.tanggal_jurnal >= ? AND j.tanggal_jurnal <= ? THEN dj.kredit ELSE 0 END), 0) AS k
          FROM akun a
          LEFT JOIN detail_jurnal dj ON dj.akun_id = a.id
          LEFT JOIN jurnal j ON j.id = dj.jurnal_id
          WHERE a.deleted_at IS NULL
            AND a.kategori_akun IN ('Pendapatan', 'Harga Pokok Penjualan', 'Beban Operasional', 'Beban Lain-lain')
          GROUP BY a.id
        `)
        .all(periode.tanggal_mulai, periode.tanggal_selesai, periode.tanggal_mulai, periode.tanggal_selesai) as any[];

      const closingLines: { akunId: number; debit: number; kredit: number }[] = [];
      let netIncome = 0;

      for (const acc of nominalBalances) {
        const netCreditMinusDebit = roundMoney(Number(acc.k) - Number(acc.d));
        if (Math.abs(netCreditMinusDebit) < 0.01) continue;
        netIncome = roundMoney(netIncome + netCreditMinusDebit);
        if (netCreditMinusDebit > 0) {
          // Saldo kredit (Pendapatan) ditutup dengan Debit
          closingLines.push({ akunId: acc.id, debit: netCreditMinusDebit, kredit: 0 });
        } else {
          // Saldo debit (HPP/Beban) ditutup dengan Kredit
          closingLines.push({ akunId: acc.id, debit: 0, kredit: Math.abs(netCreditMinusDebit) });
        }
      }

      let closingJournalId: number | null = null;
      if (closingLines.length > 0) {
        if (Math.abs(netIncome) >= 0.01) {
          const labaDitahanId = getAccountByCode('3-2000').id;
          if (netIncome > 0) {
            closingLines.push({ akunId: labaDitahanId, debit: 0, kredit: netIncome });
          } else {
            closingLines.push({ akunId: labaDitahanId, debit: Math.abs(netIncome), kredit: 0 });
          }
        }
        closingJournalId = createJournalEntry({
          tanggal: periode.tanggal_selesai,
          jenisJurnal: 'penutup',
          sumberTransaksi: 'TUTUP_BUKU',
          referensiId: periode.id,
          referensiNomor: periode.kode_periode,
          keterangan: `Jurnal Penutup Periode ${periode.nama_periode} ke Laba Ditahan`,
          lines: closingLines,
          createdBy: req.user!.id,
          preventDuplicate: true,
          allowClosedPeriod: true,
        });
      }

      db.prepare(`
        UPDATE periode_akuntansi
        SET status = 'ditutup', ditutup_oleh = ?, ditutup_pada = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).run(req.user!.id, periode.id);

      logAudit(req.user!.id, req.user!.username, 'CLOSE_PERIOD', 'akuntansi', periode.kode_periode, `Tutup buku ${periode.nama_periode}, Laba/Rugi: Rp ${netIncome}`);
      return { periode: periode.nama_periode, laba_bersih_ditutup: netIncome, closing_jurnal_id: closingJournalId };
    })();
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// ======================== LAPORAN KEUANGAN (100% DARI JURNAL & BUKU BESAR) ========================
function getPeriodAccountActivity(start: string, end: string) {
  return db
    .prepare(`
      SELECT a.id, a.kode_akun, a.nama_akun, a.kategori_akun, a.sub_kategori, a.saldo_normal,
        COALESCE(SUM(CASE WHEN j.status IN ('posted', 'reversed') AND j.jenis_jurnal != 'penutup' AND j.tanggal_jurnal >= ? AND j.tanggal_jurnal <= ? THEN dj.debit ELSE 0 END), 0) AS debit,
        COALESCE(SUM(CASE WHEN j.status IN ('posted', 'reversed') AND j.jenis_jurnal != 'penutup' AND j.tanggal_jurnal >= ? AND j.tanggal_jurnal <= ? THEN dj.kredit ELSE 0 END), 0) AS kredit
      FROM akun a
      LEFT JOIN detail_jurnal dj ON dj.akun_id = a.id
      LEFT JOIN jurnal j ON j.id = dj.jurnal_id
      WHERE a.deleted_at IS NULL
      GROUP BY a.id
      ORDER BY a.kode_akun ASC
    `)
    .all(start, end, start, end) as any[];
}

function getCumulativeAccountBalance(end: string) {
  return db
    .prepare(`
      SELECT a.id, a.kode_akun, a.nama_akun, a.kategori_akun, a.sub_kategori, a.saldo_normal, a.saldo_awal,
        COALESCE(SUM(CASE WHEN j.status IN ('posted', 'reversed') AND j.tanggal_jurnal <= ? THEN dj.debit ELSE 0 END), 0) AS debit,
        COALESCE(SUM(CASE WHEN j.status IN ('posted', 'reversed') AND j.tanggal_jurnal <= ? THEN dj.kredit ELSE 0 END), 0) AS kredit
      FROM akun a
      LEFT JOIN detail_jurnal dj ON dj.akun_id = a.id
      LEFT JOIN jurnal j ON j.id = dj.jurnal_id
      WHERE a.deleted_at IS NULL
      GROUP BY a.id
      ORDER BY a.kode_akun ASC
    `)
    .all(end, end) as any[];
}

akuntansiLaporanRouter.get('/laporan-keuangan/laba-rugi', requireAuth, requirePermission('laporan_keuangan', 'lihat'), (req, res) => {
  const start = String(req.query.start || '2026-11-01');
  const end = String(req.query.end || '2026-11-30');
  const rows = getPeriodAccountActivity(start, end);

  const pendapatan: any[] = [];
  const hpp: any[] = [];
  const bebanOperasional: any[] = [];
  const bebanAdministrasi: any[] = [];
  const pendapatanLain: any[] = [];
  const bebanLain: any[] = [];

  for (const r of rows) {
    const valCredit = roundMoney(Number(r.kredit) - Number(r.debit));
    const valDebit = roundMoney(Number(r.debit) - Number(r.kredit));
    if (r.kategori_akun === 'Pendapatan') {
      if (r.kode_akun === '4-2000') {
        if (valCredit !== 0) pendapatanLain.push({ ...r, nilai: valCredit });
      } else if (valCredit !== 0) {
        pendapatan.push({ ...r, nilai: valCredit });
      }
    } else if (r.kategori_akun === 'Harga Pokok Penjualan') {
      if (valDebit !== 0) hpp.push({ ...r, nilai: valDebit });
    } else if (r.kategori_akun === 'Beban Operasional') {
      if (valDebit !== 0) {
        if (r.sub_kategori === 'Beban Administrasi') bebanAdministrasi.push({ ...r, nilai: valDebit });
        else bebanOperasional.push({ ...r, nilai: valDebit });
      }
    } else if (r.kategori_akun === 'Beban Lain-lain') {
      if (valDebit !== 0) bebanLain.push({ ...r, nilai: valDebit });
    }
  }

  const totalPendapatan = roundMoney(pendapatan.reduce((s, x) => s + x.nilai, 0));
  const totalHpp = roundMoney(hpp.reduce((s, x) => s + x.nilai, 0));
  const labaKotor = roundMoney(totalPendapatan - totalHpp);
  const totalBebanOps = roundMoney(bebanOperasional.reduce((s, x) => s + x.nilai, 0));
  const totalBebanAdm = roundMoney(bebanAdministrasi.reduce((s, x) => s + x.nilai, 0));
  const totalPendapatanLain = roundMoney(pendapatanLain.reduce((s, x) => s + x.nilai, 0));
  const totalBebanLain = roundMoney(bebanLain.reduce((s, x) => s + x.nilai, 0));
  const labaSebelumPajak = roundMoney(labaKotor - totalBebanOps - totalBebanAdm + totalPendapatanLain - totalBebanLain);
  const pajak = 0;
  const labaBersih = roundMoney(labaSebelumPajak - pajak);

  res.json({
    start,
    end,
    pendapatan,
    hpp,
    beban_operasional: bebanOperasional,
    beban_administrasi: bebanAdministrasi,
    pendapatan_lain: pendapatanLain,
    beban_lain: bebanLain,
    ringkasan: {
      penjualan_bersih: totalPendapatan,
      hpp: totalHpp,
      laba_kotor: labaKotor,
      total_beban_operasional: totalBebanOps,
      total_beban_administrasi: totalBebanAdm,
      pendapatan_lain: totalPendapatanLain,
      beban_lain: totalBebanLain,
      laba_sebelum_pajak: labaSebelumPajak,
      pajak,
      laba_bersih: labaBersih,
    },
  });
});

akuntansiLaporanRouter.get('/laporan-keuangan/neraca', requireAuth, requirePermission('laporan_keuangan', 'lihat'), (req, res) => {
  const end = String(req.query.end || '2026-11-30');
  const rows = getCumulativeAccountBalance(end);

  const asetLancar: any[] = [];
  const asetTidakLancar: any[] = [];
  const liabilitasPendek: any[] = [];
  const liabilitasPanjang: any[] = [];
  const ekuitas: any[] = [];
  let labaBerjalanBelumTutup = 0;

  for (const r of rows) {
    const netDebit = roundMoney(Number(r.debit) - Number(r.kredit));
    const netCredit = roundMoney(Number(r.kredit) - Number(r.debit));

    if (r.kategori_akun === 'Aset') {
      const nilai = r.saldo_normal === 'Debit' ? netDebit : -netCredit;
      if (nilai !== 0) {
        if (r.sub_kategori === 'Aset Tidak Lancar') asetTidakLancar.push({ ...r, nilai });
        else asetLancar.push({ ...r, nilai });
      }
    } else if (r.kategori_akun === 'Liabilitas') {
      const nilai = netCredit;
      if (nilai !== 0) {
        if (r.sub_kategori === 'Liabilitas Jangka Panjang') liabilitasPanjang.push({ ...r, nilai });
        else liabilitasPendek.push({ ...r, nilai });
      }
    } else if (r.kategori_akun === 'Ekuitas') {
      const nilai = r.saldo_normal === 'Kredit' ? netCredit : -netDebit;
      if (nilai !== 0 && r.kode_akun !== '3-9000') {
        ekuitas.push({ ...r, nilai });
      }
    } else {
      // Nominal accounts unclosed so far -> Laba/Rugi Berjalan
      labaBerjalanBelumTutup = roundMoney(labaBerjalanBelumTutup + netCredit);
    }
  }

  if (Math.abs(labaBerjalanBelumTutup) >= 0.01) {
    ekuitas.push({
      id: 0,
      kode_akun: '3-9999',
      nama_akun: 'Laba / (Rugi) Periode Berjalan',
      kategori_akun: 'Ekuitas',
      sub_kategori: 'Ekuitas',
      nilai: labaBerjalanBelumTutup,
    });
  }

  const totalAsetLancar = roundMoney(asetLancar.reduce((s, x) => s + x.nilai, 0));
  const totalAsetTidakLancar = roundMoney(asetTidakLancar.reduce((s, x) => s + x.nilai, 0));
  const totalAset = roundMoney(totalAsetLancar + totalAsetTidakLancar);

  const totalLiabilitasPendek = roundMoney(liabilitasPendek.reduce((s, x) => s + x.nilai, 0));
  const totalLiabilitasPanjang = roundMoney(liabilitasPanjang.reduce((s, x) => s + x.nilai, 0));
  const totalLiabilitas = roundMoney(totalLiabilitasPendek + totalLiabilitasPanjang);

  const totalEkuitas = roundMoney(ekuitas.reduce((s, x) => s + x.nilai, 0));
  const totalLiabilitasDanEkuitas = roundMoney(totalLiabilitas + totalEkuitas);

  res.json({
    end,
    aset_lancar: asetLancar,
    aset_tidak_lancar: asetTidakLancar,
    liabilitas_pendek: liabilitasPendek,
    liabilitas_panjang: liabilitasPanjang,
    ekuitas,
    ringkasan: {
      total_aset_lancar: totalAsetLancar,
      total_aset_tidak_lancar: totalAsetTidakLancar,
      total_aset: totalAset,
      total_liabilitas_pendek: totalLiabilitasPendek,
      total_liabilitas_panjang: totalLiabilitasPanjang,
      total_liabilitas: totalLiabilitas,
      total_ekuitas: totalEkuitas,
      total_liabilitas_ekuitas: totalLiabilitasDanEkuitas,
      seimbang: Math.abs(totalAset - totalLiabilitasDanEkuitas) < 0.01,
    },
  });
});

akuntansiLaporanRouter.get('/laporan-keuangan/arus-kas', requireAuth, requirePermission('laporan_keuangan', 'lihat'), (req, res) => {
  const start = String(req.query.start || '2026-11-01');
  const end = String(req.query.end || '2026-11-30');

  const kasIds = (
    db.prepare(`SELECT id FROM akun WHERE kode_akun IN ('1-1100', '1-1200') AND deleted_at IS NULL`).all() as { id: number }[]
  ).map((x) => x.id);

  if (kasIds.length === 0) {
    res.json({ start, end, operasi: [], investasi: [], pendanaan: [], saldo_awal: 0, saldo_akhir: 0 });
    return;
  }

  const placeholders = kasIds.map(() => '?').join(',');
  const prevRow = db
    .prepare(`
      SELECT COALESCE(SUM(dj.debit - dj.kredit), 0) AS saldo
      FROM detail_jurnal dj
      JOIN jurnal j ON j.id = dj.jurnal_id
      WHERE dj.akun_id IN (${placeholders}) AND j.status IN ('posted', 'reversed')
        AND (j.tanggal_jurnal < ? OR (j.tanggal_jurnal >= ? AND j.tanggal_jurnal <= ? AND j.sumber_transaksi = 'SALDO_AWAL'))
    `)
    .get(...kasIds, start, start, end) as { saldo: number };
  const saldoAwal = roundMoney(prevRow.saldo);

  const cashJournals = db
    .prepare(`
      SELECT DISTINCT j.id, j.nomor_jurnal, j.tanggal_jurnal, j.jenis_jurnal, j.sumber_transaksi, j.keterangan,
        (SELECT COALESCE(SUM(dj2.debit - dj2.kredit), 0) FROM detail_jurnal dj2 WHERE dj2.jurnal_id = j.id AND dj2.akun_id IN (${placeholders})) AS arus_kas
      FROM jurnal j
      JOIN detail_jurnal dj ON dj.jurnal_id = j.id
      WHERE dj.akun_id IN (${placeholders}) AND j.status IN ('posted', 'reversed')
        AND COALESCE(j.sumber_transaksi, '') != 'SALDO_AWAL'
        AND j.tanggal_jurnal >= ? AND j.tanggal_jurnal <= ?
      ORDER BY j.tanggal_jurnal ASC, j.id ASC
    `)
    .all(...kasIds, ...kasIds, start, end) as any[];

  const operasi: any[] = [];
  const investasi: any[] = [];
  const pendanaan: any[] = [];

  const getCounterparts = db.prepare(`
    SELECT a.kode_akun, a.kategori_akun FROM detail_jurnal dj JOIN akun a ON a.id = dj.akun_id
    WHERE dj.jurnal_id = ? AND a.id NOT IN (${placeholders})
  `);

  for (const cj of cashJournals) {
    const amt = roundMoney(Number(cj.arus_kas));
    if (Math.abs(amt) < 0.01) continue;
    const cps = getCounterparts.all(cj.id, ...kasIds) as { kode_akun: string; kategori_akun: string }[];
    const hasInvest = cps.some((c) => c.kode_akun.startsWith('1-2'));
    const hasPendanaan = cps.some((c) => c.kode_akun.startsWith('2-2') || c.kategori_akun === 'Ekuitas');
    const item = {
      id: cj.id,
      nomor_jurnal: cj.nomor_jurnal,
      tanggal: cj.tanggal_jurnal,
      keterangan: cj.keterangan,
      jumlah: amt,
    };
    if (hasInvest) investasi.push(item);
    else if (hasPendanaan) pendanaan.push(item);
    else operasi.push(item);
  }

  const totalOperasi = roundMoney(operasi.reduce((s, x) => s + x.jumlah, 0));
  const totalInvestasi = roundMoney(investasi.reduce((s, x) => s + x.jumlah, 0));
  const totalPendanaan = roundMoney(pendanaan.reduce((s, x) => s + x.jumlah, 0));
  const kenaikanKas = roundMoney(totalOperasi + totalInvestasi + totalPendanaan);
  const saldoAkhir = roundMoney(saldoAwal + kenaikanKas);

  res.json({
    start,
    end,
    operasi,
    investasi,
    pendanaan,
    ringkasan: {
      arus_operasi: totalOperasi,
      arus_investasi: totalInvestasi,
      arus_pendanaan: totalPendanaan,
      kenaikan_kas: kenaikanKas,
      saldo_kas_awal: saldoAwal,
      saldo_kas_akhir: saldoAkhir,
    },
  });
});

akuntansiLaporanRouter.get('/laporan-keuangan/perubahan-ekuitas', requireAuth, requirePermission('laporan_keuangan', 'lihat'), (req, res) => {
  const start = String(req.query.start || '2026-11-01');
  const end = String(req.query.end || '2026-11-30');

  const modalAwalRow = db
    .prepare(`
      SELECT COALESCE(SUM(dj.kredit - dj.debit), 0) AS total
      FROM detail_jurnal dj
      JOIN jurnal j ON j.id = dj.jurnal_id
      JOIN akun a ON a.id = dj.akun_id
      WHERE j.status IN ('posted', 'reversed') AND j.tanggal_jurnal < ?
        AND (a.kategori_akun IN ('Ekuitas', 'Pendapatan', 'Harga Pokok Penjualan', 'Beban Operasional', 'Beban Lain-lain'))
    `)
    .get(start) as { total: number };

  const tambahanModalRow = db
    .prepare(`
      SELECT COALESCE(SUM(dj.kredit - dj.debit), 0) AS total
      FROM detail_jurnal dj
      JOIN jurnal j ON j.id = dj.jurnal_id
      JOIN akun a ON a.id = dj.akun_id
      WHERE j.status IN ('posted', 'reversed') AND j.tanggal_jurnal >= ? AND j.tanggal_jurnal <= ?
        AND a.kode_akun = '3-1000'
    `)
    .get(start, end) as { total: number };

  const priveRow = db
    .prepare(`
      SELECT COALESCE(SUM(dj.debit - dj.kredit), 0) AS total
      FROM detail_jurnal dj
      JOIN jurnal j ON j.id = dj.jurnal_id
      JOIN akun a ON a.id = dj.akun_id
      WHERE j.status IN ('posted', 'reversed') AND j.tanggal_jurnal >= ? AND j.tanggal_jurnal <= ?
        AND a.kode_akun = '3-3000'
    `)
    .get(start, end) as { total: number };

  const labaRow = db
    .prepare(`
      SELECT COALESCE(SUM(dj.kredit - dj.debit), 0) AS total
      FROM detail_jurnal dj
      JOIN jurnal j ON j.id = dj.jurnal_id
      JOIN akun a ON a.id = dj.akun_id
      WHERE j.status IN ('posted', 'reversed') AND j.jenis_jurnal != 'penutup'
        AND j.tanggal_jurnal >= ? AND j.tanggal_jurnal <= ?
        AND a.kategori_akun IN ('Pendapatan', 'Harga Pokok Penjualan', 'Beban Operasional', 'Beban Lain-lain')
    `)
    .get(start, end) as { total: number };

  const modalAwal = roundMoney(modalAwalRow.total);
  const tambahanModal = roundMoney(tambahanModalRow.total);
  const labaBersih = roundMoney(labaRow.total);
  const prive = roundMoney(priveRow.total);
  const modalAkhir = roundMoney(modalAwal + tambahanModal + labaBersih - prive);

  res.json({
    start,
    end,
    modal_awal: modalAwal,
    tambahan_modal: tambahanModal,
    laba_rugi_berjalan: labaBersih,
    prive_dividen: prive,
    modal_akhir: modalAkhir,
  });
});

akuntansiLaporanRouter.get('/laporan-keuangan/hpp-produksi', requireAuth, requirePermission('laporan_keuangan', 'lihat'), (req, res) => {
  const start = String(req.query.start || '2026-11-01');
  const end = String(req.query.end || '2026-11-30');

  const getLedgerSum = (kode: string, beforeStart: boolean) => {
    const cond = beforeStart ? 'j.tanggal_jurnal < ?' : 'j.tanggal_jurnal >= ? AND j.tanggal_jurnal <= ?';
    const args = beforeStart ? [kode, start] : [kode, start, end];
    return db
      .prepare(`
        SELECT COALESCE(SUM(dj.debit), 0) AS debit, COALESCE(SUM(dj.kredit), 0) AS kredit
        FROM detail_jurnal dj
        JOIN jurnal j ON j.id = dj.jurnal_id
        JOIN akun a ON a.id = dj.akun_id
        WHERE a.kode_akun = ? AND j.status IN ('posted', 'reversed') AND ${cond}
      `)
      .get(...args) as { debit: number; kredit: number };
  };

  // Bahan Baku (1-1400)
  const bbAwalRow = getLedgerSum('1-1400', true);
  const bbAwal = roundMoney(bbAwalRow.debit - bbAwalRow.kredit);
  const bbPeriod = getLedgerSum('1-1400', false);
  const pembelianBB = roundMoney(bbPeriod.debit);
  const bbTersedia = roundMoney(bbAwal + pembelianBB);
  const pemakaianBB = roundMoney(bbPeriod.kredit);
  const bbAkhir = roundMoney(bbTersedia - pemakaianBB);

  // Biaya TK & BOP yang masuk ke BDP (1-1500)
  const bdpAwalRow = getLedgerSum('1-1500', true);
  const bdpAwal = roundMoney(bdpAwalRow.debit - bdpAwalRow.kredit);

  const tkRow = db
    .prepare(`
      SELECT COALESCE(SUM(dj.debit), 0) AS total
      FROM detail_jurnal dj JOIN jurnal j ON j.id = dj.jurnal_id
      WHERE j.status IN ('posted', 'reversed') AND j.sumber_transaksi = 'BIAYA_TK' AND j.tanggal_jurnal >= ? AND j.tanggal_jurnal <= ?
        AND dj.akun_id = (SELECT id FROM akun WHERE kode_akun = '1-1500')
    `)
    .get(start, end) as { total: number };
  const biayaTK = roundMoney(tkRow.total);

  const bopRow = db
    .prepare(`
      SELECT COALESCE(SUM(dj.debit), 0) AS total
      FROM detail_jurnal dj JOIN jurnal j ON j.id = dj.jurnal_id
      WHERE j.status IN ('posted', 'reversed') AND j.sumber_transaksi = 'BIAYA_BOP' AND j.tanggal_jurnal >= ? AND j.tanggal_jurnal <= ?
        AND dj.akun_id = (SELECT id FROM akun WHERE kode_akun = '1-1500')
    `)
    .get(start, end) as { total: number };
  const biayaBop = roundMoney(bopRow.total);

  const totalBiayaProduksi = roundMoney(pemakaianBB + biayaTK + biayaBop);

  const bdpPeriod = getLedgerSum('1-1500', false);
  const hppProduksi = roundMoney(bdpPeriod.kredit);
  const bdpAkhir = roundMoney(bdpAwal + bdpPeriod.debit - bdpPeriod.kredit);

  res.json({
    start,
    end,
    persediaan_bahan_baku_awal: bbAwal,
    pembelian_bahan_baku: pembelianBB,
    bahan_baku_tersedia: bbTersedia,
    persediaan_bahan_baku_akhir: bbAkhir,
    pemakaian_bahan_baku: pemakaianBB,
    biaya_tenaga_kerja_langsung: biayaTK,
    biaya_overhead_pabrik: biayaBop,
    total_biaya_produksi: totalBiayaProduksi,
    bdp_awal: bdpAwal,
    bdp_akhir: bdpAkhir,
    harga_pokok_produksi: hppProduksi,
  });
});

akuntansiLaporanRouter.get('/laporan-keuangan/hpp-penjualan', requireAuth, requirePermission('laporan_keuangan', 'lihat'), (req, res) => {
  const start = String(req.query.start || '2026-11-01');
  const end = String(req.query.end || '2026-11-30');

  const getLedgerSum = (kode: string, beforeStart: boolean) => {
    const cond = beforeStart ? 'j.tanggal_jurnal < ?' : 'j.tanggal_jurnal >= ? AND j.tanggal_jurnal <= ?';
    const args = beforeStart ? [kode, start] : [kode, start, end];
    return db
      .prepare(`
        SELECT COALESCE(SUM(dj.debit), 0) AS debit, COALESCE(SUM(dj.kredit), 0) AS kredit
        FROM detail_jurnal dj
        JOIN jurnal j ON j.id = dj.jurnal_id
        JOIN akun a ON a.id = dj.akun_id
        WHERE a.kode_akun = ? AND j.status IN ('posted', 'reversed') AND ${cond}
      `)
      .get(...args) as { debit: number; kredit: number };
  };

  const bjAwalRow = getLedgerSum('1-1600', true);
  const bjAwal = roundMoney(bjAwalRow.debit - bjAwalRow.kredit);
  const bjPeriod = getLedgerSum('1-1600', false);
  const hppProduksiMasuk = roundMoney(bjPeriod.debit);
  const barangTersediaDijual = roundMoney(bjAwal + hppProduksiMasuk);
  const hppKeluar = roundMoney(bjPeriod.kredit);
  const bjAkhir = roundMoney(barangTersediaDijual - hppKeluar);

  const hppAkunPeriod = getLedgerSum('5-1000', false);

  res.json({
    start,
    end,
    persediaan_barang_jadi_awal: bjAwal,
    harga_pokok_produksi: hppProduksiMasuk,
    barang_tersedia_untuk_dijual: barangTersediaDijual,
    persediaan_barang_jadi_akhir: bjAkhir,
    harga_pokok_penjualan: roundMoney(hppAkunPeriod.debit - hppAkunPeriod.kredit) || hppKeluar,
  });
});

// ======================== DASHBOARD UTAMA ========================
akuntansiLaporanRouter.get('/dashboard', requireAuth, requirePermission('dashboard', 'lihat'), (req, res) => {
  const periode = String(req.query.periode || '2026-11'); // YYYY-MM or 'all'
  const start = periode === 'all' ? '2026-01-01' : `${periode}-01`;
  const end =
    periode === 'all'
      ? '2026-12-31'
      : (() => {
          const [y, m] = periode.split('-').map(Number);
          const last = new Date(y, m, 0).getDate();
          return `${periode}-${String(last).padStart(2, '0')}`;
        })();

  const penjPeriod = db
    .prepare(`SELECT COALESCE(SUM(total_penjualan), 0) AS total FROM penjualan WHERE deleted_at IS NULL AND tanggal_pesanan >= ? AND tanggal_pesanan <= ?`)
    .get(start, end) as { total: number };
  const pembPeriod = db
    .prepare(`SELECT COALESCE(SUM(total_pembelian), 0) AS total FROM pembelian WHERE deleted_at IS NULL AND tanggal_pembelian >= ? AND tanggal_pembelian <= ?`)
    .get(start, end) as { total: number };
  const stokAgg = db
    .prepare(`SELECT COALESCE(SUM(stok_saat_ini), 0) AS qty, COALESCE(SUM(stok_saat_ini * harga_rata_rata), 0) AS nilai FROM barang WHERE deleted_at IS NULL`)
    .get() as { qty: number; nilai: number };
  const prodAgg = db
    .prepare(`SELECT COALESCE(SUM(total_biaya_produksi), 0) AS biaya, COALESCE(SUM(nilai_produk_selesai), 0) AS hpp FROM produksi WHERE deleted_at IS NULL AND tanggal_mulai >= ? AND tanggal_mulai <= ?`)
    .get(start, end) as { biaya: number; hpp: number };

  // Laba Kotor & Laba Bersih dari jurnal periode
  const plRows = getPeriodAccountActivity(start, end);
  let rev = 0;
  let hpp = 0;
  let exp = 0;
  let revLain = 0;
  for (const r of plRows) {
    const c = Number(r.kredit) - Number(r.debit);
    const d = Number(r.debit) - Number(r.kredit);
    if (r.kategori_akun === 'Pendapatan') {
      if (r.kode_akun === '4-2000') revLain += c;
      else rev += c;
    } else if (r.kategori_akun === 'Harga Pokok Penjualan') hpp += d;
    else if (r.kategori_akun === 'Beban Operasional' || r.kategori_akun === 'Beban Lain-lain') exp += d;
  }
  const labaKotor = roundMoney(rev - hpp);
  const labaBersih = roundMoney(labaKotor - exp + revLain);

  const piutangAgg = db
    .prepare(`SELECT COALESCE(SUM(sisa_tagihan), 0) AS total FROM penjualan WHERE deleted_at IS NULL AND pendapatan_diakui = 1 AND sisa_tagihan > 0`)
    .get() as { total: number };
  const utangAgg = db
    .prepare(`SELECT COALESCE(SUM(sisa_utang), 0) AS total FROM pembelian WHERE deleted_at IS NULL AND sisa_utang > 0`)
    .get() as { total: number };

  // Monthly trends across available months
  const monthlySales = db
    .prepare(`
      SELECT substr(tanggal_pesanan, 1, 7) AS bulan,
        COALESCE(SUM(total_penjualan), 0) AS penjualan,
        COALESCE(SUM(CASE WHEN kanal_penjualan = 'Shopee' THEN total_penjualan ELSE 0 END), 0) AS shopee,
        COALESCE(SUM(CASE WHEN kanal_penjualan = 'WhatsApp' THEN total_penjualan ELSE 0 END), 0) AS whatsapp,
        COALESCE(SUM(total_hpp), 0) AS hpp
      FROM penjualan WHERE deleted_at IS NULL
      GROUP BY substr(tanggal_pesanan, 1, 7)
      ORDER BY bulan ASC
    `)
    .all() as any[];

  const monthlyPurchases = db
    .prepare(`
      SELECT substr(tanggal_pembelian, 1, 7) AS bulan, COALESCE(SUM(total_pembelian), 0) AS pembelian
      FROM pembelian WHERE deleted_at IS NULL
      GROUP BY substr(tanggal_pembelian, 1, 7)
      ORDER BY bulan ASC
    `)
    .all() as any[];

  const monthlyProduction = db
    .prepare(`
      SELECT substr(tanggal_mulai, 1, 7) AS bulan,
        COALESCE(SUM(total_biaya_bahan), 0) AS bahan,
        COALESCE(SUM(total_biaya_tenaga_kerja), 0) AS tenaga_kerja,
        COALESCE(SUM(total_bop), 0) AS bop,
        COALESCE(SUM(total_biaya_produksi), 0) AS total_biaya
      FROM produksi WHERE deleted_at IS NULL
      GROUP BY substr(tanggal_mulai, 1, 7)
      ORDER BY bulan ASC
    `)
    .all() as any[];

  const monthlyJournalPL = db
    .prepare(`
      SELECT substr(j.tanggal_jurnal, 1, 7) AS bulan,
        COALESCE(SUM(CASE WHEN a.kategori_akun = 'Pendapatan' THEN dj.kredit - dj.debit ELSE 0 END), 0) AS pendapatan,
        COALESCE(SUM(CASE WHEN a.kategori_akun = 'Harga Pokok Penjualan' THEN dj.debit - dj.kredit ELSE 0 END), 0) AS hpp_jurnal,
        COALESCE(SUM(CASE WHEN a.kategori_akun IN ('Beban Operasional', 'Beban Lain-lain') THEN dj.debit - dj.kredit ELSE 0 END), 0) AS beban
      FROM detail_jurnal dj
      JOIN jurnal j ON j.id = dj.jurnal_id
      JOIN akun a ON a.id = dj.akun_id
      WHERE j.status IN ('posted', 'reversed') AND j.jenis_jurnal != 'penutup'
      GROUP BY substr(j.tanggal_jurnal, 1, 7)
      ORDER BY bulan ASC
    `)
    .all() as any[];

  const monthsSet = new Set([
    ...monthlySales.map((m) => m.bulan),
    ...monthlyPurchases.map((m) => m.bulan),
    ...monthlyProduction.map((m) => m.bulan),
    ...monthlyJournalPL.map((m) => m.bulan),
  ]);
  const months = Array.from(monthsSet).sort();

  const chartBulanan = months.map((m) => {
    const s = monthlySales.find((x) => x.bulan === m) || { penjualan: 0, shopee: 0, whatsapp: 0, hpp: 0 };
    const p = monthlyPurchases.find((x) => x.bulan === m) || { pembelian: 0 };
    const pr = monthlyProduction.find((x) => x.bulan === m) || { bahan: 0, tenaga_kerja: 0, bop: 0, total_biaya: 0 };
    const pl = monthlyJournalPL.find((x) => x.bulan === m) || { pendapatan: 0, hpp_jurnal: 0, beban: 0 };
    const pendapatanBulan = roundMoney(pl.pendapatan);
    const totalBebanBulan = roundMoney(Number(pl.hpp_jurnal) + Number(pl.beban));
    const labaKotorBulan = roundMoney(pendapatanBulan - Number(pl.hpp_jurnal));
    const labaBersihBulan = roundMoney(pendapatanBulan - totalBebanBulan);
    return {
      bulan: m,
      penjualan: roundMoney(s.penjualan),
      pembelian: roundMoney(p.pembelian),
      biaya_produksi: roundMoney(pr.total_biaya),
      shopee: roundMoney(s.shopee),
      whatsapp: roundMoney(s.whatsapp),
      pendapatan: pendapatanBulan,
      hpp_beban: totalBebanBulan,
      laba_kotor: labaKotorBulan,
      laba_bersih: labaBersihBulan,
    };
  });

  const kanalBreakdown = db
    .prepare(`
      SELECT kanal_penjualan AS kanal, COUNT(*) AS jumlah_transaksi, COALESCE(SUM(total_penjualan), 0) AS total
      FROM penjualan
      WHERE deleted_at IS NULL AND tanggal_pesanan >= ? AND tanggal_pesanan <= ?
      GROUP BY kanal_penjualan
    `)
    .all(start, end);

  const transaksiTerbaru = db
    .prepare(`
      SELECT 'Penjualan' AS tipe, nomor_penjualan AS nomor, tanggal_pesanan AS tanggal, kanal_penjualan AS detail, total_penjualan AS nilai, status_pembayaran AS status
      FROM penjualan WHERE deleted_at IS NULL
      UNION ALL
      SELECT 'Pembelian' AS tipe, nomor_faktur AS nomor, tanggal_pembelian AS tanggal, metode_pembayaran AS detail, total_pembelian AS nilai, status_pembayaran AS status
      FROM pembelian WHERE deleted_at IS NULL
      ORDER BY tanggal DESC LIMIT 8
    `)
    .all();

  const stokMenipis = db
    .prepare(`SELECT id, kode_barang, nama_barang, jenis_barang, satuan, stok_saat_ini, stok_minimum FROM barang WHERE deleted_at IS NULL AND stok_saat_ini <= stok_minimum ORDER BY stok_saat_ini ASC`)
    .all();

  const piutangBelumLunas = db
    .prepare(`
      SELECT pj.id, pj.nomor_penjualan, pj.tanggal_pesanan, pj.kanal_penjualan, pj.total_penjualan, pj.sisa_tagihan, pj.status_pembayaran, pl.nama_pelanggan
      FROM penjualan pj JOIN pelanggan pl ON pl.id = pj.pelanggan_id
      WHERE pj.deleted_at IS NULL AND pj.sisa_tagihan > 0
      ORDER BY pj.tanggal_pesanan ASC
    `)
    .all();

  const utangBelumLunas = db
    .prepare(`
      SELECT pb.id, pb.nomor_faktur, pb.tanggal_pembelian, pb.tanggal_jatuh_tempo, pb.total_pembelian, pb.sisa_utang, pb.status_pembayaran, pm.nama_pemasok
      FROM pembelian pb JOIN pemasok pm ON pm.id = pb.pemasok_id
      WHERE pb.deleted_at IS NULL AND pb.sisa_utang > 0
      ORDER BY pb.tanggal_pembelian ASC
    `)
    .all();

  const produksiBerjalan = db
    .prepare(`
      SELECT p.*,
        (SELECT GROUP_CONCAT(b.nama_barang, ', ') FROM detail_produksi dp JOIN barang b ON b.id = dp.barang_jadi_id WHERE dp.produksi_id = p.id) AS produk,
        (SELECT COUNT(*) FROM detail_proses pr WHERE pr.produksi_id = p.id AND pr.status_proses = 'selesai') AS tahap_selesai
      FROM produksi p
      WHERE p.deleted_at IS NULL AND p.status_produksi IN ('direncanakan', 'berjalan')
      ORDER BY p.tanggal_mulai DESC
    `)
    .all();

  const notifikasi = [
    ...(stokMenipis as any[]).map((s) => ({
      id: `stok-${s.id}`,
      kategori: 'Persediaan',
      judul: `Stok menipis: ${s.nama_barang}`,
      detail: `Sisa ${s.stok_saat_ini} ${s.satuan} (min. ${s.stok_minimum} ${s.satuan})`,
      modul: 'persediaan',
    })),
    ...(db.prepare(`SELECT id, nomor_penjualan, kanal_penjualan FROM penjualan WHERE deleted_at IS NULL AND status_pengiriman = 'menunggu'`).all() as any[]).map((p) => ({
      id: `kirim-${p.id}`,
      kategori: 'Penjualan',
      judul: `Menunggu pengiriman: ${p.nomor_penjualan}`,
      detail: `Kanal ${p.kanal_penjualan} belum dikirim & pendapatan belum diakui`,
      modul: 'penjualan',
    })),
    ...(utangBelumLunas as any[]).map((u) => ({
      id: `utang-${u.id}`,
      kategori: 'Utang Pemasok',
      judul: `Tagihan belum lunas: ${u.nomor_faktur}`,
      detail: `${u.nama_pemasok} · Sisa Rp ${Number(u.sisa_utang).toLocaleString('id-ID')}`,
      modul: 'pembelian',
    })),
  ];

  res.json({
    periode,
    start,
    end,
    kpi: {
      total_penjualan: roundMoney(penjPeriod.total),
      total_pembelian: roundMoney(pembPeriod.total),
      total_persediaan_qty: Number(stokAgg.qty.toFixed(2)),
      nilai_persediaan: roundMoney(stokAgg.nilai),
      total_biaya_produksi: roundMoney(prodAgg.biaya),
      harga_pokok_produksi: roundMoney(prodAgg.hpp),
      laba_kotor: labaKotor,
      laba_bersih: labaBersih,
      piutang_pelanggan: roundMoney(piutangAgg.total),
      utang_pemasok: roundMoney(utangAgg.total),
    },
    chart_bulanan: chartBulanan,
    kanal_breakdown: kanalBreakdown,
    komposisi_biaya_produksi: monthlyProduction,
    transaksi_terbaru: transaksiTerbaru,
    stok_menipis: stokMenipis,
    piutang_belum_lunas: piutangBelumLunas,
    utang_belum_lunas: utangBelumLunas,
    produksi_berjalan: produksiBerjalan,
    notifikasi,
  });
});

// ======================== LAPORAN MANAJERIAL ========================
akuntansiLaporanRouter.get('/laporan-manajerial', requireAuth, requirePermission('laporan_manajerial', 'lihat'), (req, res) => {
  const start = String(req.query.start || '2026-10-01');
  const end = String(req.query.end || '2026-11-30');

  const penjualanPerPeriode = db
    .prepare(`
      SELECT pj.tanggal_pesanan, pj.nomor_penjualan, pj.kanal_penjualan, pj.tipe_pesanan,
             pl.nama_pelanggan, pj.total_penjualan, pj.total_dibayar, pj.sisa_tagihan,
             pj.status_pembayaran, pj.status_pengiriman, pj.total_hpp,
             (pj.total_penjualan - pj.total_hpp) AS laba_kotor
      FROM penjualan pj
      JOIN pelanggan pl ON pl.id = pj.pelanggan_id
      WHERE pj.deleted_at IS NULL AND pj.tanggal_pesanan >= ? AND pj.tanggal_pesanan <= ?
      ORDER BY pj.tanggal_pesanan DESC
    `)
    .all(start, end);

  const penjualanPerKanal = db
    .prepare(`
      SELECT kanal_penjualan, COUNT(*) AS jumlah_order,
             COALESCE(SUM(total_penjualan), 0) AS total_penjualan,
             COALESCE(SUM(total_hpp), 0) AS total_hpp,
             COALESCE(SUM(total_penjualan - total_hpp), 0) AS laba_kotor
      FROM penjualan
      WHERE deleted_at IS NULL AND tanggal_pesanan >= ? AND tanggal_pesanan <= ?
      GROUP BY kanal_penjualan
    `)
    .all(start, end);

  const penjualanPerPelanggan = db
    .prepare(`
      SELECT pl.kode_pelanggan, pl.nama_pelanggan, pl.kanal_utama, pl.tipe_pelanggan,
             COUNT(pj.id) AS jumlah_transaksi,
             COALESCE(SUM(pj.total_penjualan), 0) AS total_penjualan,
             COALESCE(SUM(pj.sisa_tagihan), 0) AS sisa_piutang
      FROM pelanggan pl
      LEFT JOIN penjualan pj ON pj.pelanggan_id = pl.id AND pj.deleted_at IS NULL AND pj.tanggal_pesanan >= ? AND pj.tanggal_pesanan <= ?
      WHERE pl.deleted_at IS NULL
      GROUP BY pl.id
      ORDER BY total_penjualan DESC
    `)
    .all(start, end);

  const produkTerlarisDanMargin = db
    .prepare(`
      SELECT b.id, b.kode_barang, b.nama_barang, b.satuan,
             COALESCE(SUM(dp.jumlah), 0) AS qty_terjual,
             COALESCE(SUM(dp.subtotal), 0) AS total_penjualan,
             COALESCE(SUM(dp.total_hpp), 0) AS total_hpp,
             COALESCE(SUM(dp.subtotal - dp.total_hpp), 0) AS laba_kotor,
             CASE WHEN COALESCE(SUM(dp.subtotal), 0) > 0
                  THEN ROUND((COALESCE(SUM(dp.subtotal - dp.total_hpp), 0) / SUM(dp.subtotal)) * 100, 2)
                  ELSE 0 END AS margin_persen
      FROM barang b
      LEFT JOIN detail_penjualan dp ON dp.barang_id = b.id
      LEFT JOIN penjualan pj ON pj.id = dp.penjualan_id AND pj.deleted_at IS NULL AND pj.tanggal_pesanan >= ? AND pj.tanggal_pesanan <= ?
      WHERE b.deleted_at IS NULL AND b.jenis_barang = 'barang_jadi'
      GROUP BY b.id
      ORDER BY qty_terjual DESC, total_penjualan DESC
    `)
    .all(start, end);

  const pembelianPerPemasok = db
    .prepare(`
      SELECT pm.kode_pemasok, pm.nama_pemasok,
             COUNT(pb.id) AS jumlah_faktur,
             COALESCE(SUM(pb.total_pembelian), 0) AS total_pembelian,
             COALESCE(SUM(CASE WHEN pb.metode_pembayaran IN ('tunai','transfer') THEN pb.total_pembelian ELSE 0 END), 0) AS pembelian_tunai_transfer,
             COALESCE(SUM(CASE WHEN pb.metode_pembayaran = 'kredit' THEN pb.total_pembelian ELSE 0 END), 0) AS pembelian_kredit,
             COALESCE(SUM(pb.sisa_utang), 0) AS sisa_utang
      FROM pemasok pm
      LEFT JOIN pembelian pb ON pb.pemasok_id = pm.id AND pb.deleted_at IS NULL AND pb.tanggal_pembelian >= ? AND pb.tanggal_pembelian <= ?
      WHERE pm.deleted_at IS NULL
      GROUP BY pm.id
      ORDER BY total_pembelian DESC
    `)
    .all(start, end);

  const persediaanRingkasan = db
    .prepare(`
      SELECT b.id, b.kode_barang, b.nama_barang, b.jenis_barang, b.satuan, b.stok_saat_ini, b.stok_minimum, b.harga_rata_rata,
             ROUND(b.stok_saat_ini * b.harga_rata_rata, 2) AS nilai_persediaan,
             COALESCE((SELECT SUM(m.jumlah_masuk) FROM mutasi_stok m WHERE m.barang_id = b.id AND m.tanggal_mutasi >= ? AND m.tanggal_mutasi <= ?), 0) AS total_masuk,
             COALESCE((SELECT SUM(m.jumlah_keluar) FROM mutasi_stok m WHERE m.barang_id = b.id AND m.tanggal_mutasi >= ? AND m.tanggal_mutasi <= ?), 0) AS total_keluar
      FROM barang b
      WHERE b.deleted_at IS NULL
      ORDER BY b.jenis_barang ASC, total_keluar DESC
    `)
    .all(start, end, start, end);

  const piutangUmur = db
    .prepare(`
      SELECT pj.nomor_penjualan, pj.tanggal_pesanan, pj.tanggal_jatuh_tempo, pj.kanal_penjualan,
             pl.nama_pelanggan, pj.total_penjualan, pj.total_dibayar, pj.sisa_tagihan, pj.status_pembayaran,
             CAST(julianday(?) - julianday(pj.tanggal_pesanan) AS INTEGER) AS umur_hari
      FROM penjualan pj
      JOIN pelanggan pl ON pl.id = pj.pelanggan_id
      WHERE pj.deleted_at IS NULL AND pj.sisa_tagihan > 0
      ORDER BY umur_hari DESC
    `)
    .all(end);

  const utangUmur = db
    .prepare(`
      SELECT pb.nomor_faktur, pb.tanggal_pembelian, pb.tanggal_jatuh_tempo, pb.metode_pembayaran,
             pm.nama_pemasok, pb.total_pembelian, pb.total_dibayar, pb.sisa_utang, pb.status_pembayaran,
             CAST(julianday(?) - julianday(pb.tanggal_pembelian) AS INTEGER) AS umur_hari
      FROM pembelian pb
      JOIN pemasok pm ON pm.id = pb.pemasok_id
      WHERE pb.deleted_at IS NULL AND pb.sisa_utang > 0
      ORDER BY umur_hari DESC
    `)
    .all(end);

  const produksiRingkasan = db
    .prepare(`
      SELECT p.id, p.nomor_produksi, p.tanggal_mulai, p.tanggal_selesai, p.status_produksi,
             p.total_biaya_bahan, p.total_biaya_tenaga_kerja, p.total_bop, p.total_biaya_produksi,
             p.bdp_awal_nilai, p.bdp_akhir_nilai, p.nilai_produk_selesai,
             dp.target_produksi, dp.realisasi_produksi, dp.jumlah_cacat, dp.jumlah_bdp_akhir, dp.hpp_per_unit,
             b.nama_barang AS produk_nama,
             CASE WHEN dp.target_produksi > 0 THEN ROUND((dp.realisasi_produksi / dp.target_produksi) * 100, 1) ELSE 0 END AS efisiensi_persen,
             CASE WHEN p.tanggal_selesai IS NOT NULL THEN CAST(julianday(p.tanggal_selesai) - julianday(p.tanggal_mulai) AS INTEGER) ELSE NULL END AS durasi_hari
      FROM produksi p
      JOIN detail_produksi dp ON dp.produksi_id = p.id
      JOIN barang b ON b.id = dp.barang_jadi_id
      WHERE p.deleted_at IS NULL AND p.tanggal_mulai >= ? AND p.tanggal_mulai <= ?
      ORDER BY p.tanggal_mulai DESC
    `)
    .all(start, end);

  const biayaPerTahapan = db
    .prepare(`
      SELECT dp.urutan_tahapan, dp.nama_tahapan,
             COALESCE((SELECT SUM(pb.total_biaya) FROM pemakaian_bahan pb JOIN produksi p ON p.id = pb.produksi_id WHERE pb.urutan_tahapan = dp.urutan_tahapan AND p.deleted_at IS NULL AND p.tanggal_mulai >= ? AND p.tanggal_mulai <= ?), 0) AS biaya_bahan,
             COALESCE((SELECT SUM(bp.total_biaya) FROM biaya_produksi bp JOIN produksi p ON p.id = bp.produksi_id WHERE bp.urutan_tahapan = dp.urutan_tahapan AND bp.kategori_biaya = 'tenaga_kerja' AND p.deleted_at IS NULL AND p.tanggal_mulai >= ? AND p.tanggal_mulai <= ?), 0) AS biaya_tk,
             COALESCE((SELECT SUM(bp.total_biaya) FROM biaya_produksi bp JOIN produksi p ON p.id = bp.produksi_id WHERE bp.urutan_tahapan = dp.urutan_tahapan AND bp.kategori_biaya = 'bop' AND p.deleted_at IS NULL AND p.tanggal_mulai >= ? AND p.tanggal_mulai <= ?), 0) AS biaya_bop
      FROM (SELECT DISTINCT urutan_tahapan, nama_tahapan FROM detail_proses) dp
      ORDER BY dp.urutan_tahapan ASC
    `)
    .all(start, end, start, end, start, end);

  const mutasiStok = db
    .prepare(`
      SELECT m.*, b.kode_barang, b.nama_barang, b.satuan, b.jenis_barang, u.nama_lengkap AS nama_user
      FROM mutasi_stok m
      JOIN barang b ON b.id = m.barang_id
      LEFT JOIN pengguna u ON u.id = m.created_by
      WHERE m.tanggal_mutasi >= ? AND m.tanggal_mutasi <= ?
      ORDER BY m.tanggal_mutasi DESC, m.id DESC
    `)
    .all(start, end);

  const penjualanTrenHarian = db
    .prepare(`
      SELECT tanggal_pesanan AS tanggal,
             COUNT(*) AS jumlah_order,
             COALESCE(SUM(total_penjualan), 0) AS total_penjualan,
             COALESCE(SUM(total_penjualan - total_hpp), 0) AS laba_kotor
      FROM penjualan
      WHERE deleted_at IS NULL AND tanggal_pesanan >= ? AND tanggal_pesanan <= ?
      GROUP BY tanggal_pesanan
      ORDER BY tanggal_pesanan ASC
    `)
    .all(start, end);

  const pembelianPerBarang = db
    .prepare(`
      SELECT b.kode_barang, b.nama_barang, b.jenis_barang, b.satuan,
             COALESCE(SUM(dp.jumlah), 0) AS total_qty,
             COALESCE(SUM(dp.subtotal), 0) AS total_nilai,
             COALESCE(MIN(dp.harga_beli), 0) AS harga_terendah,
             COALESCE(ROUND(AVG(dp.harga_beli), 2), 0) AS harga_rata_rata,
             COALESCE(MAX(dp.harga_beli), 0) AS harga_tertinggi
      FROM detail_pembelian dp
      JOIN pembelian pb ON pb.id = dp.pembelian_id
      JOIN barang b ON b.id = dp.barang_id
      WHERE pb.deleted_at IS NULL AND pb.tanggal_pembelian >= ? AND pb.tanggal_pembelian <= ?
      GROUP BY b.id
      ORDER BY total_nilai DESC
    `)
    .all(start, end);

  const pembayaranPiutang = db
    .prepare(`
      SELECT pp.nomor_pembayaran, pp.tanggal_bayar, pp.jenis_pembayaran, pp.metode_bayar, pp.jumlah_bayar,
             pj.nomor_penjualan, pl.nama_pelanggan, a.nama_akun
      FROM pembayaran_penjualan pp
      JOIN penjualan pj ON pj.id = pp.penjualan_id
      JOIN pelanggan pl ON pl.id = pj.pelanggan_id
      JOIN akun a ON a.id = pp.akun_kas_id
      WHERE pj.deleted_at IS NULL AND pp.tanggal_bayar >= ? AND pp.tanggal_bayar <= ?
      ORDER BY pp.tanggal_bayar DESC, pp.id DESC
    `)
    .all(start, end);

  const pembayaranUtang = db
    .prepare(`
      SELECT pp.nomor_pembayaran, pp.tanggal_bayar, pp.metode_bayar, pp.jumlah_bayar,
             pb.nomor_faktur, pm.nama_pemasok, a.nama_akun
      FROM pembayaran_pembelian pp
      JOIN pembelian pb ON pb.id = pp.pembelian_id
      JOIN pemasok pm ON pm.id = pb.pemasok_id
      JOIN akun a ON a.id = pp.akun_kas_id
      WHERE pb.deleted_at IS NULL AND pp.tanggal_bayar >= ? AND pp.tanggal_bayar <= ?
      ORDER BY pp.tanggal_bayar DESC, pp.id DESC
    `)
    .all(start, end);

  const produksiPerProduk = db
    .prepare(`
      SELECT b.kode_barang, b.nama_barang, b.satuan,
             COUNT(DISTINCT p.id) AS jumlah_batch,
             COALESCE(SUM(dp.target_produksi), 0) AS total_target,
             COALESCE(SUM(dp.realisasi_produksi), 0) AS total_realisasi,
             COALESCE(SUM(dp.total_hpp_selesai), 0) AS total_hpp_selesai,
             COALESCE(SUM(dp.nilai_bdp_akhir), 0) AS total_bdp_akhir,
             CASE WHEN COALESCE(SUM(dp.realisasi_produksi), 0) > 0
                  THEN ROUND(SUM(dp.total_hpp_selesai) / SUM(dp.realisasi_produksi), 2)
                  ELSE 0 END AS hpp_rata_unit
      FROM detail_produksi dp
      JOIN produksi p ON p.id = dp.produksi_id
      JOIN barang b ON b.id = dp.barang_jadi_id
      WHERE p.deleted_at IS NULL AND p.tanggal_mulai >= ? AND p.tanggal_mulai <= ?
      GROUP BY b.id
      ORDER BY total_hpp_selesai DESC
    `)
    .all(start, end);

  res.json({
    start,
    end,
    penjualan_periode: penjualanPerPeriode,
    penjualan_tren_harian: penjualanTrenHarian,
    penjualan_kanal: penjualanPerKanal,
    penjualan_pelanggan: penjualanPerPelanggan,
    produk_terlaris_margin: produkTerlarisDanMargin,
    pembelian_pemasok: pembelianPerPemasok,
    pembelian_per_barang: pembelianPerBarang,
    persediaan_ringkasan: persediaanRingkasan,
    mutasi_stok: mutasiStok,
    piutang_umur: piutangUmur,
    pembayaran_piutang: pembayaranPiutang,
    utang_umur: utangUmur,
    pembayaran_utang: pembayaranUtang,
    produksi_ringkasan: produksiRingkasan,
    produksi_per_produk: produksiPerProduk,
    biaya_per_tahapan: biayaPerTahapan,
  });
});
