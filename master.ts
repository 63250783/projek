import { Router } from 'express';
import { db, hashPassword, logAudit, roundMoney } from '../db';
import { AuthenticatedRequest, requireAuth, requirePermission } from '../auth';

export const masterRouter = Router();

// Publik (untuk halaman pembuka & login agar menampilkan logo/profil perusahaan terbaru)
masterRouter.get('/public/company', (_req, res) => {
  const rows = db.prepare('SELECT kunci, nilai FROM pengaturan_sistem').all() as { kunci: string; nilai: string }[];
  const map: Record<string, string> = {};
  for (const r of rows) map[r.kunci] = r.nilai;
  res.json(map);
});

// ======================== PENGGUNA ========================
masterRouter.get('/pengguna', requireAuth, requirePermission('master_data', 'lihat'), (_req, res) => {
  const rows = db
    .prepare(`
      SELECT id, username, nama_lengkap, email, peran, status_aktif, terakhir_login, created_at, updated_at
      FROM pengguna
      WHERE deleted_at IS NULL
      ORDER BY id ASC
    `)
    .all();
  res.json(rows);
});

const ALLOWED_ROLES = ['Admin', 'Bagian Mandor', 'Bagian Produksi', 'Bagian Pemilik'];

masterRouter.post('/pengguna', requireAuth, requirePermission('master_data', 'tambah'), (req: AuthenticatedRequest, res) => {
  const { username, nama_lengkap, email, password, peran, status_aktif } = req.body || {};
  if (!username || !nama_lengkap || !password || !peran) {
    res.status(400).json({ error: 'Username, nama lengkap, password, dan peran wajib diisi.' });
    return;
  }
  if (!ALLOWED_ROLES.includes(String(peran))) {
    res.status(400).json({ error: `Peran tidak valid. Pilihan yang diizinkan: ${ALLOWED_ROLES.join(', ')}.` });
    return;
  }
  if (String(password).length < 6) {
    res.status(400).json({ error: 'Password minimal 6 karakter.' });
    return;
  }
  try {
    const result = db
      .prepare(`
        INSERT INTO pengguna (username, nama_lengkap, email, password_hash, peran, status_aktif)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(
        String(username).trim(),
        String(nama_lengkap).trim(),
        email ? String(email).trim() : null,
        hashPassword(String(password)),
        peran,
        status_aktif === 0 ? 0 : 1
      );
    logAudit(req.user!.id, req.user!.username, 'CREATE', 'pengguna', String(username), `Tambah pengguna ${nama_lengkap} (${peran})`);
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  } catch (err: any) {
    res.status(400).json({ error: err.message?.includes('UNIQUE') ? 'Username sudah terdaftar.' : err.message });
  }
});

masterRouter.put('/pengguna/:id', requireAuth, requirePermission('master_data', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const { nama_lengkap, email, peran, status_aktif, password } = req.body || {};
  const existing = db.prepare('SELECT * FROM pengguna WHERE id = ? AND deleted_at IS NULL').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  if (peran !== undefined && !ALLOWED_ROLES.includes(String(peran))) {
    res.status(400).json({ error: `Peran tidak valid. Pilihan yang diizinkan: ${ALLOWED_ROLES.join(', ')}.` });
    return;
  }
  if (password && String(password).length > 0 && String(password).length < 6) {
    res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
    return;
  }

  const newHash = password && String(password).length >= 6 ? hashPassword(String(password)) : existing.password_hash;
  db.prepare(`
    UPDATE pengguna
    SET nama_lengkap = ?, email = ?, peran = ?, status_aktif = ?, password_hash = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    nama_lengkap ?? existing.nama_lengkap,
    email !== undefined ? email : existing.email,
    peran ?? existing.peran,
    status_aktif !== undefined ? (status_aktif ? 1 : 0) : existing.status_aktif,
    newHash,
    id
  );
  logAudit(req.user!.id, req.user!.username, 'UPDATE', 'pengguna', existing.username, `Edit pengguna ${existing.username}`);
  res.json({ success: true });
});

masterRouter.delete('/pengguna/:id', requireAuth, requirePermission('master_data', 'hapus'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  if (id === req.user!.id) {
    res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang digunakan.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM pengguna WHERE id = ? AND deleted_at IS NULL').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  db.prepare(`UPDATE pengguna SET status_aktif = 0, deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(id);
  logAudit(req.user!.id, req.user!.username, 'DELETE', 'pengguna', existing.username, `Nonaktifkan/hapus pengguna ${existing.username}`);
  res.json({ success: true });
});

// ======================== BARANG ========================
masterRouter.get('/barang', requireAuth, (_req, res) => {
  const rows = db
    .prepare(`
      SELECT *, ROUND(stok_saat_ini * harga_rata_rata, 2) AS nilai_persediaan
      FROM barang
      WHERE deleted_at IS NULL
      ORDER BY jenis_barang ASC, kode_barang ASC
    `)
    .all();
  res.json(rows);
});

masterRouter.post('/barang', requireAuth, requirePermission('master_data', 'tambah'), (req: AuthenticatedRequest, res) => {
  const { kode_barang, nama_barang, kategori_barang, jenis_barang, satuan, stok_minimum, harga_standar, status_aktif } = req.body || {};
  if (!kode_barang || !nama_barang || !kategori_barang || !jenis_barang || !satuan) {
    res.status(400).json({ error: 'Kode, nama, kategori, jenis barang, dan satuan wajib diisi.' });
    return;
  }
  try {
    const harga = roundMoney(Number(harga_standar || 0));
    const result = db
      .prepare(`
        INSERT INTO barang (kode_barang, nama_barang, kategori_barang, jenis_barang, satuan, stok_saat_ini, stok_minimum, harga_standar, harga_rata_rata, status_aktif)
        VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
      `)
      .run(
        String(kode_barang).trim().toUpperCase(),
        String(nama_barang).trim(),
        String(kategori_barang).trim(),
        jenis_barang,
        String(satuan).trim(),
        Number(stok_minimum || 0),
        harga,
        harga,
        status_aktif === 0 ? 0 : 1
      );
    logAudit(req.user!.id, req.user!.username, 'CREATE', 'barang', String(kode_barang), `Tambah barang ${nama_barang}`);
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  } catch (err: any) {
    res.status(400).json({ error: err.message?.includes('UNIQUE') ? 'Kode barang sudah terdaftar.' : err.message });
  }
});

masterRouter.put('/barang/:id', requireAuth, requirePermission('master_data', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM barang WHERE id = ? AND deleted_at IS NULL').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Barang tidak ditemukan.' });
    return;
  }
  const { kode_barang, nama_barang, kategori_barang, jenis_barang, satuan, stok_minimum, harga_standar, status_aktif } = req.body || {};
  try {
    db.prepare(`
      UPDATE barang
      SET kode_barang = ?, nama_barang = ?, kategori_barang = ?, jenis_barang = ?, satuan = ?,
          stok_minimum = ?, harga_standar = ?, status_aktif = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      kode_barang ? String(kode_barang).trim().toUpperCase() : existing.kode_barang,
      nama_barang ?? existing.nama_barang,
      kategori_barang ?? existing.kategori_barang,
      jenis_barang ?? existing.jenis_barang,
      satuan ?? existing.satuan,
      stok_minimum !== undefined ? Number(stok_minimum) : existing.stok_minimum,
      harga_standar !== undefined ? roundMoney(Number(harga_standar)) : existing.harga_standar,
      status_aktif !== undefined ? (status_aktif ? 1 : 0) : existing.status_aktif,
      id
    );
    logAudit(req.user!.id, req.user!.username, 'UPDATE', 'barang', existing.kode_barang, `Edit barang ${nama_barang || existing.nama_barang}`);
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

masterRouter.delete('/barang/:id', requireAuth, requirePermission('master_data', 'hapus'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM barang WHERE id = ? AND deleted_at IS NULL').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Barang tidak ditemukan.' });
    return;
  }
  if (Number(existing.stok_saat_ini) > 0) {
    res.status(400).json({ error: 'Barang masih memiliki saldo stok. Lakukan penyesuaian stok ke 0 atau nonaktifkan status aktif.' });
    return;
  }
  db.prepare(`UPDATE barang SET status_aktif = 0, deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(id);
  logAudit(req.user!.id, req.user!.username, 'DELETE', 'barang', existing.kode_barang, `Hapus barang ${existing.nama_barang}`);
  res.json({ success: true });
});

// ======================== PEMASOK ========================
masterRouter.get('/pemasok', requireAuth, (_req, res) => {
  const rows = db.prepare('SELECT * FROM pemasok WHERE deleted_at IS NULL ORDER BY nama_pemasok ASC').all();
  res.json(rows);
});

masterRouter.post('/pemasok', requireAuth, requirePermission('master_data', 'tambah'), (req: AuthenticatedRequest, res) => {
  const { kode_pemasok, nama_pemasok, alamat, nomor_telepon, email, kontak_person } = req.body || {};
  if (!nama_pemasok || !alamat || !nomor_telepon) {
    res.status(400).json({ error: 'Nama pemasok, alamat, dan nomor telepon wajib diisi.' });
    return;
  }
  const cnt = (db.prepare('SELECT COUNT(*) AS c FROM pemasok').get() as { c: number }).c + 1;
  const kode = kode_pemasok ? String(kode_pemasok).trim().toUpperCase() : `PMS-${String(cnt).padStart(3, '0')}`;
  try {
    const r = db
      .prepare(`
        INSERT INTO pemasok (kode_pemasok, nama_pemasok, alamat, nomor_telepon, email, kontak_person, status_aktif)
        VALUES (?, ?, ?, ?, ?, ?, 1)
      `)
      .run(kode, String(nama_pemasok).trim(), String(alamat).trim(), String(nomor_telepon).trim(), email || null, kontak_person || null);
    logAudit(req.user!.id, req.user!.username, 'CREATE', 'pemasok', kode, `Tambah pemasok ${nama_pemasok}`);
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

masterRouter.put('/pemasok/:id', requireAuth, requirePermission('master_data', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM pemasok WHERE id = ? AND deleted_at IS NULL').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Pemasok tidak ditemukan.' });
    return;
  }
  const { nama_pemasok, alamat, nomor_telepon, email, kontak_person, status_aktif } = req.body || {};
  db.prepare(`
    UPDATE pemasok SET nama_pemasok = ?, alamat = ?, nomor_telepon = ?, email = ?, kontak_person = ?, status_aktif = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    nama_pemasok ?? existing.nama_pemasok,
    alamat ?? existing.alamat,
    nomor_telepon ?? existing.nomor_telepon,
    email !== undefined ? email : existing.email,
    kontak_person !== undefined ? kontak_person : existing.kontak_person,
    status_aktif !== undefined ? (status_aktif ? 1 : 0) : existing.status_aktif,
    id
  );
  logAudit(req.user!.id, req.user!.username, 'UPDATE', 'pemasok', existing.kode_pemasok, `Edit pemasok ${nama_pemasok || existing.nama_pemasok}`);
  res.json({ success: true });
});

masterRouter.delete('/pemasok/:id', requireAuth, requirePermission('master_data', 'hapus'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM pemasok WHERE id = ? AND deleted_at IS NULL').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Pemasok tidak ditemukan.' });
    return;
  }
  db.prepare(`UPDATE pemasok SET status_aktif = 0, deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(id);
  logAudit(req.user!.id, req.user!.username, 'DELETE', 'pemasok', existing.kode_pemasok, `Hapus pemasok ${existing.nama_pemasok}`);
  res.json({ success: true });
});

// ======================== PELANGGAN ========================
masterRouter.get('/pelanggan', requireAuth, (_req, res) => {
  const rows = db.prepare('SELECT * FROM pelanggan WHERE deleted_at IS NULL ORDER BY nama_pelanggan ASC').all();
  res.json(rows);
});

masterRouter.post('/pelanggan', requireAuth, requirePermission('master_data', 'tambah'), (req: AuthenticatedRequest, res) => {
  const { kode_pelanggan, nama_pelanggan, nomor_telepon, alamat, kanal_utama, tipe_pelanggan } = req.body || {};
  if (!nama_pelanggan || !nomor_telepon || !alamat) {
    res.status(400).json({ error: 'Nama pelanggan, nomor telepon, dan alamat wajib diisi.' });
    return;
  }
  const cnt = (db.prepare('SELECT COUNT(*) AS c FROM pelanggan').get() as { c: number }).c + 1;
  const kode = kode_pelanggan ? String(kode_pelanggan).trim().toUpperCase() : `PLG-${String(cnt).padStart(3, '0')}`;
  try {
    const r = db
      .prepare(`
        INSERT INTO pelanggan (kode_pelanggan, nama_pelanggan, nomor_telepon, alamat, kanal_utama, tipe_pelanggan, status_aktif)
        VALUES (?, ?, ?, ?, ?, ?, 1)
      `)
      .run(
        kode,
        String(nama_pelanggan).trim(),
        String(nomor_telepon).trim(),
        String(alamat).trim(),
        kanal_utama || 'WhatsApp',
        tipe_pelanggan || 'eceran'
      );
    logAudit(req.user!.id, req.user!.username, 'CREATE', 'pelanggan', kode, `Tambah pelanggan ${nama_pelanggan}`);
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

masterRouter.put('/pelanggan/:id', requireAuth, requirePermission('master_data', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM pelanggan WHERE id = ? AND deleted_at IS NULL').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });
    return;
  }
  const { nama_pelanggan, nomor_telepon, alamat, kanal_utama, tipe_pelanggan, status_aktif } = req.body || {};
  db.prepare(`
    UPDATE pelanggan SET nama_pelanggan = ?, nomor_telepon = ?, alamat = ?, kanal_utama = ?, tipe_pelanggan = ?, status_aktif = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    nama_pelanggan ?? existing.nama_pelanggan,
    nomor_telepon ?? existing.nomor_telepon,
    alamat ?? existing.alamat,
    kanal_utama ?? existing.kanal_utama,
    tipe_pelanggan ?? existing.tipe_pelanggan,
    status_aktif !== undefined ? (status_aktif ? 1 : 0) : existing.status_aktif,
    id
  );
  logAudit(req.user!.id, req.user!.username, 'UPDATE', 'pelanggan', existing.kode_pelanggan, `Edit pelanggan ${nama_pelanggan || existing.nama_pelanggan}`);
  res.json({ success: true });
});

masterRouter.delete('/pelanggan/:id', requireAuth, requirePermission('master_data', 'hapus'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM pelanggan WHERE id = ? AND deleted_at IS NULL').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });
    return;
  }
  db.prepare(`UPDATE pelanggan SET status_aktif = 0, deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(id);
  logAudit(req.user!.id, req.user!.username, 'DELETE', 'pelanggan', existing.kode_pelanggan, `Hapus pelanggan ${existing.nama_pelanggan}`);
  res.json({ success: true });
});

// ======================== AKUN (COA) ========================
masterRouter.get('/akun', requireAuth, (_req, res) => {
  const rows = db
    .prepare(`
      SELECT a.*, p.nama_akun AS nama_induk,
        COALESCE((SELECT SUM(dj.debit) FROM detail_jurnal dj JOIN jurnal j ON j.id = dj.jurnal_id WHERE dj.akun_id = a.id AND j.status IN ('posted', 'reversed')), 0) AS total_debit,
        COALESCE((SELECT SUM(dj.kredit) FROM detail_jurnal dj JOIN jurnal j ON j.id = dj.jurnal_id WHERE dj.akun_id = a.id AND j.status IN ('posted', 'reversed')), 0) AS total_kredit
      FROM akun a
      LEFT JOIN akun p ON p.id = a.akun_induk_id
      WHERE a.deleted_at IS NULL
      ORDER BY a.kode_akun ASC
    `)
    .all();
  res.json(rows);
});

masterRouter.post('/akun', requireAuth, requirePermission('master_data', 'tambah'), (req: AuthenticatedRequest, res) => {
  const { kode_akun, nama_akun, kategori_akun, sub_kategori, saldo_normal, akun_induk_id, status_aktif } = req.body || {};
  if (!kode_akun || !nama_akun || !kategori_akun || !saldo_normal) {
    res.status(400).json({ error: 'Kode akun, nama akun, kategori, dan saldo normal wajib diisi.' });
    return;
  }
  try {
    const r = db
      .prepare(`
        INSERT INTO akun (kode_akun, nama_akun, kategori_akun, sub_kategori, saldo_normal, akun_induk_id, saldo_awal, status_aktif)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
      `)
      .run(
        String(kode_akun).trim(),
        String(nama_akun).trim(),
        kategori_akun,
        sub_kategori || kategori_akun,
        saldo_normal,
        akun_induk_id ? Number(akun_induk_id) : null,
        status_aktif === 0 ? 0 : 1
      );
    logAudit(req.user!.id, req.user!.username, 'CREATE', 'akun', String(kode_akun), `Tambah akun ${nama_akun}`);
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch (err: any) {
    res.status(400).json({ error: err.message?.includes('UNIQUE') ? 'Kode akun sudah digunakan.' : err.message });
  }
});

masterRouter.put('/akun/:id', requireAuth, requirePermission('master_data', 'edit'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM akun WHERE id = ? AND deleted_at IS NULL').get(id) as any;
  if (!existing) {
    res.status(404).json({ error: 'Akun tidak ditemukan.' });
    return;
  }
  const { nama_akun, kategori_akun, sub_kategori, saldo_normal, akun_induk_id, status_aktif } = req.body || {};
  db.prepare(`
    UPDATE akun SET nama_akun = ?, kategori_akun = ?, sub_kategori = ?, saldo_normal = ?, akun_induk_id = ?, status_aktif = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    nama_akun ?? existing.nama_akun,
    kategori_akun ?? existing.kategori_akun,
    sub_kategori ?? existing.sub_kategori,
    saldo_normal ?? existing.saldo_normal,
    akun_induk_id !== undefined ? (akun_induk_id ? Number(akun_induk_id) : null) : existing.akun_induk_id,
    status_aktif !== undefined ? (status_aktif ? 1 : 0) : existing.status_aktif,
    id
  );
  logAudit(req.user!.id, req.user!.username, 'UPDATE', 'akun', existing.kode_akun, `Edit akun ${nama_akun || existing.nama_akun}`);
  res.json({ success: true });
});

masterRouter.delete('/akun/:id', requireAuth, requirePermission('master_data', 'hapus'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const used = db.prepare('SELECT COUNT(*) AS c FROM detail_jurnal WHERE akun_id = ?').get(id) as { c: number };
  if (used.c > 0) {
    res.status(400).json({ error: 'Akun sudah memiliki transaksi jurnal sehingga tidak dapat dihapus. Anda dapat menonaktifkan statusnya.' });
    return;
  }
  db.prepare(`UPDATE akun SET status_aktif = 0, deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).run(id);
  res.json({ success: true });
});

// ======================== PERIODE AKUNTANSI ========================
masterRouter.get('/periode', requireAuth, (_req, res) => {
  const rows = db
    .prepare(`
      SELECT p.*, u.nama_lengkap AS nama_penutup
      FROM periode_akuntansi p
      LEFT JOIN pengguna u ON u.id = p.ditutup_oleh
      ORDER BY p.tahun DESC, p.bulan DESC
    `)
    .all();
  res.json(rows);
});

masterRouter.post('/periode', requireAuth, requirePermission('master_data', 'tambah'), (req: AuthenticatedRequest, res) => {
  const { tahun, bulan } = req.body || {};
  const y = Number(tahun);
  const m = Number(bulan);
  if (!y || !m || m < 1 || m > 12) {
    res.status(400).json({ error: 'Tahun dan bulan (1-12) wajib diisi dengan benar.' });
    return;
  }
  const kode = `${y}-${String(m).padStart(2, '0')}`;
  const namaBulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][m - 1];
  const lastDay = new Date(y, m, 0).getDate();
  try {
    const r = db
      .prepare(`
        INSERT INTO periode_akuntansi (kode_periode, nama_periode, tahun, bulan, tanggal_mulai, tanggal_selesai, status)
        VALUES (?, ?, ?, ?, ?, ?, 'terbuka')
      `)
      .run(kode, `${namaBulan} ${y}`, y, m, `${kode}-01`, `${kode}-${String(lastDay).padStart(2, '0')}`);
    logAudit(req.user!.id, req.user!.username, 'CREATE', 'periode_akuntansi', kode, `Buat periode ${namaBulan} ${y}`);
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  } catch (err: any) {
    res.status(400).json({ error: err.message?.includes('UNIQUE') ? 'Periode sudah ada.' : err.message });
  }
});

// ======================== PENGATURAN, HAK AKSES, AUDIT & BACKUP ========================
masterRouter.get('/pengaturan', requireAuth, requirePermission('pengaturan', 'lihat'), (_req, res) => {
  const rows = db.prepare('SELECT kunci, nilai FROM pengaturan_sistem').all() as { kunci: string; nilai: string }[];
  const map: Record<string, string> = {};
  for (const r of rows) map[r.kunci] = r.nilai;
  res.json(map);
});

masterRouter.put('/pengaturan', requireAuth, requirePermission('pengaturan', 'edit'), (req: AuthenticatedRequest, res) => {
  const updates = req.body || {};
  const stmt = db.prepare(`
    INSERT INTO pengaturan_sistem (kunci, nilai, updated_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai, updated_at = datetime('now')
  `);
  const tx = db.transaction(() => {
    for (const [k, v] of Object.entries(updates)) {
      if (typeof v === 'string') {
        stmt.run(k, v);
      }
    }
  });
  tx();
  logAudit(req.user!.id, req.user!.username, 'UPDATE', 'pengaturan', 'sistem', 'Pembaruan profil perusahaan / pengaturan sistem');
  res.json({ success: true });
});

masterRouter.get('/hak-akses', requireAuth, requirePermission('pengaturan', 'lihat'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM hak_akses_peran ORDER BY peran ASC, id ASC').all();
  res.json(rows);
});

masterRouter.put('/hak-akses', requireAuth, requirePermission('pengaturan', 'edit'), (req: AuthenticatedRequest, res) => {
  const { items } = req.body || {};
  if (!Array.isArray(items)) {
    res.status(400).json({ error: 'Format data hak akses tidak valid.' });
    return;
  }
  const stmt = db.prepare(`
    INSERT INTO hak_akses_peran (peran, modul, dapat_lihat, dapat_tambah, dapat_edit, dapat_hapus)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(peran, modul) DO UPDATE SET
      dapat_lihat = excluded.dapat_lihat,
      dapat_tambah = excluded.dapat_tambah,
      dapat_edit = excluded.dapat_edit,
      dapat_hapus = excluded.dapat_hapus
  `);
  const tx = db.transaction(() => {
    for (const item of items) {
      if (item.peran === 'Admin') continue; // Admin always retains full access
      stmt.run(
        item.peran,
        item.modul,
        item.dapat_lihat ? 1 : 0,
        item.dapat_tambah ? 1 : 0,
        item.dapat_edit ? 1 : 0,
        item.dapat_hapus ? 1 : 0
      );
    }
  });
  tx();
  logAudit(req.user!.id, req.user!.username, 'UPDATE', 'hak_akses', 'matrix', 'Pembaruan matriks hak akses peran');
  res.json({ success: true });
});

masterRouter.get('/audit-log', requireAuth, requirePermission('pengaturan', 'lihat'), (req, res) => {
  const limit = Math.min(200, Number(req.query.limit || 50));
  const rows = db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?').all(limit);
  res.json(rows);
});

const BACKUP_TABLES = [
  'pengguna', 'barang', 'pemasok', 'pelanggan', 'akun', 'periode_akuntansi',
  'jurnal', 'detail_jurnal', 'pembelian', 'detail_pembelian', 'pembayaran_pembelian',
  'mutasi_stok', 'produksi', 'detail_produksi', 'detail_proses', 'pemakaian_bahan',
  'biaya_produksi', 'penjualan', 'detail_penjualan', 'pembayaran_penjualan',
  'pengaturan_sistem', 'hak_akses_peran', 'audit_log',
];

masterRouter.get('/backup', requireAuth, requirePermission('pengaturan', 'lihat'), (req: AuthenticatedRequest, res) => {
  const dump: Record<string, any[]> = {};
  for (const tbl of BACKUP_TABLES) {
    dump[tbl] = db.prepare(`SELECT * FROM ${tbl}`).all();
  }
  logAudit(req.user!.id, req.user!.username, 'BACKUP', 'database', 'all', 'Ekspor backup database JSON');
  res.json({
    exportedAt: new Date().toISOString(),
    app: 'SIA PT Sinar Mulya Teknika',
    version: '1.0',
    tables: dump,
  });
});

masterRouter.post('/restore', requireAuth, requirePermission('pengaturan', 'edit'), (req: AuthenticatedRequest, res) => {
  const { tables } = req.body || {};
  if (!tables || typeof tables !== 'object') {
    res.status(400).json({ error: 'File backup tidak valid (objek tables tidak ditemukan).' });
    return;
  }
  try {
    db.pragma('foreign_keys = OFF');
    const restoreTx = db.transaction(() => {
      for (const tbl of [...BACKUP_TABLES].reverse()) {
        if (Array.isArray(tables[tbl])) {
          db.prepare(`DELETE FROM ${tbl}`).run();
        }
      }
      for (const tbl of BACKUP_TABLES) {
        const rows = tables[tbl];
        if (!Array.isArray(rows) || rows.length === 0) continue;
        const allowedCols = new Set(
          (db.prepare(`PRAGMA table_info(${tbl})`).all() as { name: string }[]).map((c) => c.name)
        );
        const cols = Object.keys(rows[0]).filter((c) => allowedCols.has(c));
        if (cols.length === 0) {
          throw new Error(`Kolom pada tabel ${tbl} tidak valid.`);
        }
        const placeholders = cols.map(() => '?').join(', ');
        const stmt = db.prepare(`INSERT INTO ${tbl} (${cols.join(', ')}) VALUES (${placeholders})`);
        for (const r of rows) {
          if (!r || typeof r !== 'object') continue;
          stmt.run(...cols.map((c) => r[c] ?? null));
        }
      }
    });
    restoreTx();
    db.pragma('foreign_keys = ON');
    logAudit(req.user!.id, req.user!.username, 'RESTORE', 'database', 'all', 'Restore database dari file backup');
    res.json({ success: true });
  } catch (err: any) {
    db.pragma('foreign_keys = ON');
    res.status(400).json({ error: `Gagal melakukan restore database: ${err.message}` });
  }
});
