import React, { useEffect, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, SlidersHorizontal } from 'lucide-react';
import { api } from '../services/api';
import { formatAngka, formatRupiah, formatTanggal, todayISO } from '../utils/format';
import { ColumnDef, CompanyInfo, DataTable, Modal, StatusText } from '../components/CommonUI';

const AKUN_LAWAN_MUTASI = [
  { kode: '5-3000', label: '5-3000 - Selisih Penyesuaian Persediaan' },
  { kode: '1-1100', label: '1-1100 - Kas Kecil & Operasional' },
  { kode: '1-1200', label: '1-1200 - Bank BCA Operasional' },
  { kode: '5-1000', label: '5-1000 - Harga Pokok Penjualan (HPP)' },
  { kode: '6-1400', label: '6-1400 - Beban Administrasi & Operasional' },
  { kode: '3-1000', label: '3-1000 - Modal Disetor (Setoran Fisik)' },
  { kode: '4-2000', label: '4-2000 - Pendapatan Lain-lain' },
];

export function PersediaanPage({
  activeTab,
  company,
  user,
  permissions = [],
  onToast,
}: {
  activeTab: string;
  company: CompanyInfo;
  user: any;
  permissions?: any[];
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const perm = permissions.find((p) => p.modul === 'persediaan');
  const canTambah = user?.peran === 'Admin' || perm?.dapat_tambah === 1;

  const [barangList, setBarangList] = useState<any[]>([]);
  const [mutasiList, setMutasiList] = useState<any[]>([]);
  const [kartuData, setKartuData] = useState<any>(null);
  const [selectedBarangId, setSelectedBarangId] = useState<string>('');
  const [adjOpen, setAdjOpen] = useState(false);
  const [mutOpen, setMutOpen] = useState<'masuk' | 'keluar' | null>(null);
  const [mutForm, setMutForm] = useState({
    tanggal: todayISO(),
    barang_id: '',
    referensi_dokumen: '',
    jumlah: 1,
    harga_satuan: 0,
    akun_lawan_kode: '5-3000',
    keterangan: '',
  });
  const [adjForm, setAdjForm] = useState({
    tanggal: todayISO(),
    barang_id: '',
    tipe_koreksi: 'tambah',
    jumlah: 1,
    harga_satuan: 0,
    keterangan: 'Penyesuaian stok opname gudang',
  });

  const loadData = async () => {
    try {
      const [brg, mut] = await Promise.all([api.get('/api/barang'), api.get('/api/persediaan/mutasi')]);
      setBarangList(brg);
      setMutasiList(mut);
      if (brg.length > 0 && !selectedBarangId) {
        setSelectedBarangId(String(brg[0].id));
      }
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadData();
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'persediaan_kartu' && selectedBarangId) {
      api.get(`/api/persediaan/kartu/${selectedBarangId}`).then(setKartuData).catch(() => {});
    }
  }, [activeTab, selectedBarangId]);

  const openMutModal = (jenis: 'masuk' | 'keluar') => {
    const first = barangList[0];
    setMutForm({
      tanggal: todayISO(),
      barang_id: first?.id ? String(first.id) : '',
      referensi_dokumen: `${jenis === 'masuk' ? 'BM' : 'BK'}-${todayISO().replace(/-/g, '')}-${Date.now().toString().slice(-3)}`,
      jumlah: 1,
      harga_satuan: Number(first?.harga_rata_rata || first?.harga_standar || 0),
      akun_lawan_kode: '5-3000',
      keterangan: jenis === 'masuk' ? 'Penerimaan barang masuk ke gudang' : 'Pengeluaran barang dari gudang',
    });
    setMutOpen(jenis);
  };

  const handleMutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mutOpen) return;
    try {
      await api.post('/api/persediaan/mutasi', {
        ...mutForm,
        jenis_mutasi: mutOpen,
        barang_id: Number(mutForm.barang_id),
        jumlah: Number(mutForm.jumlah),
        harga_satuan: mutOpen === 'masuk' ? Number(mutForm.harga_satuan || 0) : undefined,
      });
      onToast(
        mutOpen === 'masuk'
          ? 'Barang masuk berhasil dicatat ke kartu persediaan & jurnal akuntansi.'
          : 'Barang keluar berhasil dicatat ke kartu persediaan & jurnal akuntansi.'
      );
      setMutOpen(null);
      loadData();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleAdjSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/persediaan/penyesuaian', {
        ...adjForm,
        barang_id: Number(adjForm.barang_id),
        jumlah: Number(adjForm.jumlah),
        harga_satuan: Number(adjForm.harga_satuan || 0),
      });
      onToast('Penyesuaian stok berhasil disimpan beserta jurnal akuntansi.');
      setAdjOpen(false);
      loadData();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const totalNilaiGudang = barangList.reduce((s, b) => s + Number(b.nilai_persediaan || 0), 0);

  const tabTitles: Record<string, string> = {
    persediaan_stok: 'Daftar Stok Barang (Gudang Tunggal)',
    persediaan_masuk: 'Riwayat Barang Masuk',
    persediaan_keluar: 'Riwayat Barang Keluar',
    persediaan_mutasi: 'Seluruh Mutasi Stok Gudang',
    persediaan_kartu: 'Kartu Persediaan Per Barang',
    persediaan_minimum: 'Monitoring Stok Minimum',
    persediaan_penyesuaian: 'Penyesuaian Persediaan (Stock Opname)',
  };

  const stokCols: ColumnDef[] = [
    { key: 'kode_barang', header: 'Kode' },
    { key: 'nama_barang', header: 'Nama Barang' },
    {
      key: 'jenis_barang',
      header: 'Jenis',
      render: (r) =>
        r.jenis_barang === 'bahan_baku' ? 'Bahan Baku' : r.jenis_barang === 'barang_jadi' ? 'Barang Jadi' : 'BDP',
    },
    { key: 'satuan', header: 'Satuan' },
    { key: 'stok_saat_ini', header: 'Stok Tersedia', align: 'right', render: (r) => formatAngka(r.stok_saat_ini), exportFormat: 'angka' },
    { key: 'stok_minimum', header: 'Stok Min.', align: 'right', render: (r) => formatAngka(r.stok_minimum), exportFormat: 'angka' },
    { key: 'harga_rata_rata', header: 'Harga Rata-rata', align: 'right', render: (r) => formatRupiah(r.harga_rata_rata), exportFormat: 'rupiah' },
    { key: 'nilai_persediaan', header: 'Nilai Persediaan', align: 'right', render: (r) => formatRupiah(r.nilai_persediaan), exportFormat: 'rupiah' },
    {
      key: 'status_stok',
      header: 'Status',
      render: (r) => (
        <StatusText
          status={Number(r.stok_saat_ini) <= Number(r.stok_minimum) ? 'belum_bayar' : 'aktif'}
          label={Number(r.stok_saat_ini) <= Number(r.stok_minimum) ? 'Stok Menipis' : 'Aman'}
        />
      ),
      exportValue: (r) => (Number(r.stok_saat_ini) <= Number(r.stok_minimum) ? 'Stok Menipis' : 'Aman'),
    },
  ];

  const mutasiCols: ColumnDef[] = [
    { key: 'tanggal_mutasi', header: 'Tanggal', render: (r) => formatTanggal(r.tanggal_mutasi), exportFormat: 'tanggal' },
    { key: 'kode_barang', header: 'Kode' },
    { key: 'nama_barang', header: 'Nama Barang' },
    { key: 'sumber_transaksi', header: 'Sumber' },
    { key: 'referensi_dokumen', header: 'No. Referensi' },
    { key: 'jumlah_masuk', header: 'Masuk', align: 'right', render: (r) => (r.jumlah_masuk > 0 ? `+${formatAngka(r.jumlah_masuk)}` : '-'), exportFormat: 'angka' },
    { key: 'jumlah_keluar', header: 'Keluar', align: 'right', render: (r) => (r.jumlah_keluar > 0 ? `-${formatAngka(r.jumlah_keluar)}` : '-'), exportFormat: 'angka' },
    { key: 'harga_satuan', header: 'Harga Satuan', align: 'right', render: (r) => formatRupiah(r.harga_satuan), exportFormat: 'rupiah' },
    { key: 'saldo_kuantitas', header: 'Saldo Qty', align: 'right', render: (r) => formatAngka(r.saldo_kuantitas), exportFormat: 'angka' },
    { key: 'saldo_nilai', header: 'Saldo Nilai', align: 'right', render: (r) => formatRupiah(r.saldo_nilai), exportFormat: 'rupiah' },
  ];

  const filteredMutasi =
    activeTab === 'persediaan_masuk'
      ? mutasiList.filter((m) => Number(m.jumlah_masuk) > 0)
      : activeTab === 'persediaan_keluar'
        ? mutasiList.filter((m) => Number(m.jumlah_keluar) > 0)
        : activeTab === 'persediaan_penyesuaian'
          ? mutasiList.filter((m) => m.jenis_mutasi === 'penyesuaian')
          : mutasiList;

  const minStockList = barangList.filter((b) => Number(b.stok_saat_ini) <= Number(b.stok_minimum) * 1.25);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F294A]">{tabTitles[activeTab] || 'Persediaan Gudang'}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Metode Penilaian Aktif: <strong>{company.metode_penilaian_persediaan === 'standard_cost' ? 'Harga Standar' : 'Rata-Rata Tertimbang Bergerak (Moving Average)'}</strong> · Total Nilai Gudang: <strong className="text-[#0F294A]">{formatRupiah(totalNilaiGudang)}</strong>
          </p>
        </div>
        {canTambah && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openMutModal('masuk')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
            >
              <ArrowDownCircle className="w-3.5 h-3.5" />
              Catat Barang Masuk
            </button>
            <button
              type="button"
              onClick={() => openMutModal('keluar')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F294A] bg-white border border-[#0F294A] rounded-lg hover:bg-slate-50"
            >
              <ArrowUpCircle className="w-3.5 h-3.5" />
              Catat Barang Keluar
            </button>
            <button
              type="button"
              onClick={() => {
                setAdjForm({
                  tanggal: todayISO(),
                  barang_id: barangList[0]?.id ? String(barangList[0].id) : '',
                  tipe_koreksi: 'tambah',
                  jumlah: 1,
                  harga_satuan: Number(barangList[0]?.harga_rata_rata || 0),
                  keterangan: 'Penyesuaian stok opname',
                });
                setAdjOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a66]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Penyesuaian Stok
            </button>
          </div>
        )}
      </div>

      {activeTab === 'persediaan_stok' && (
        <DataTable
          title="Daftar Stok Barang Gudang"
          data={barangList}
          columns={stokCols}
          company={company}
          preparerName={user.nama_lengkap}
          exportFilename="daftar_stok_barang"
          totalsRow={{ kode_barang: 'TOTAL', nilai_persediaan: totalNilaiGudang }}
        />
      )}

      {activeTab === 'persediaan_minimum' && (
        <DataTable
          title="Daftar Barang Mencapai / Mendekati Stok Minimum"
          data={minStockList}
          columns={stokCols}
          company={company}
          preparerName={user.nama_lengkap}
          exportFilename="stok_minimum"
          emptyMessage="Semua barang memiliki stok aman di atas batas minimum."
        />
      )}

      {(activeTab === 'persediaan_masuk' ||
        activeTab === 'persediaan_keluar' ||
        activeTab === 'persediaan_mutasi' ||
        activeTab === 'persediaan_penyesuaian') && (
        <DataTable
          title={tabTitles[activeTab]}
          data={filteredMutasi}
          columns={mutasiCols}
          company={company}
          preparerName={user.nama_lengkap}
          exportFilename={activeTab}
        />
      )}

      {activeTab === 'persediaan_kartu' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold text-slate-700">Pilih Barang:</label>
              <select
                value={selectedBarangId}
                onChange={(e) => setSelectedBarangId(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white min-w-[260px]"
              >
                {barangList.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.kode_barang} - {b.nama_barang} ({b.satuan})
                  </option>
                ))}
              </select>
            </div>
            {kartuData?.barang && (
              <div className="flex flex-wrap items-center gap-5 text-xs">
                <span>Saldo Kuantitas: <strong className="font-mono-num text-[#0F294A]">{formatAngka(kartuData.barang.stok_saat_ini)} {kartuData.barang.satuan}</strong></span>
                <span>Harga Rata-rata: <strong className="font-mono-num">{formatRupiah(kartuData.barang.harga_rata_rata)}</strong></span>
                <span>Nilai Persediaan: <strong className="font-mono-num text-emerald-700">{formatRupiah(Number(kartuData.barang.stok_saat_ini) * Number(kartuData.barang.harga_rata_rata))}</strong></span>
              </div>
            )}
          </div>

          <DataTable
            title={`Kartu Persediaan - ${kartuData?.barang?.nama_barang || ''}`}
            data={kartuData?.mutasi || []}
            columns={[
              { key: 'tanggal_mutasi', header: 'Tanggal', render: (r) => formatTanggal(r.tanggal_mutasi), exportFormat: 'tanggal' },
              { key: 'referensi_dokumen', header: 'Referensi' },
              { key: 'sumber_transaksi', header: 'Sumber' },
              { key: 'keterangan', header: 'Keterangan' },
              { key: 'jumlah_masuk', header: 'Masuk', align: 'right', render: (r) => (r.jumlah_masuk > 0 ? formatAngka(r.jumlah_masuk) : '-'), exportFormat: 'angka' },
              { key: 'jumlah_keluar', header: 'Keluar', align: 'right', render: (r) => (r.jumlah_keluar > 0 ? formatAngka(r.jumlah_keluar) : '-'), exportFormat: 'angka' },
              { key: 'harga_satuan', header: 'Harga/Unit', align: 'right', render: (r) => formatRupiah(r.harga_satuan), exportFormat: 'rupiah' },
              { key: 'saldo_kuantitas', header: 'Saldo Qty', align: 'right', render: (r) => formatAngka(r.saldo_kuantitas), exportFormat: 'angka' },
              { key: 'saldo_nilai', header: 'Saldo Nilai', align: 'right', render: (r) => formatRupiah(r.saldo_nilai), exportFormat: 'rupiah' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename={`kartu_persediaan_${kartuData?.barang?.kode_barang || 'item'}`}
          />
        </div>
      )}

      <Modal open={adjOpen} onClose={() => setAdjOpen(false)} title="Penyesuaian Persediaan (Stock Opname)">
        <form onSubmit={handleAdjSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tanggal Penyesuaian</label>
              <input
                type="date"
                required
                value={adjForm.tanggal}
                onChange={(e) => setAdjForm({ ...adjForm, tanggal: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Barang</label>
              <select
                required
                value={adjForm.barang_id}
                onChange={(e) => {
                  const brg = barangList.find((b) => String(b.id) === e.target.value);
                  setAdjForm({ ...adjForm, barang_id: e.target.value, harga_satuan: Number(brg?.harga_rata_rata || 0) });
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {barangList.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.kode_barang} - {b.nama_barang} (Stok: {b.stok_saat_ini} {b.satuan})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tipe Koreksi</label>
              <select
                value={adjForm.tipe_koreksi}
                onChange={(e) => setAdjForm({ ...adjForm, tipe_koreksi: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="tambah">Penambahan Stok (+)</option>
                <option value="kurang">Pengurangan Stok (-)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Jumlah Selisih</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={adjForm.jumlah}
                onChange={(e) => setAdjForm({ ...adjForm, jumlah: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Keterangan / Alasan Penyesuaian</label>
              <input
                required
                value={adjForm.keterangan}
                onChange={(e) => setAdjForm({ ...adjForm, keterangan: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setAdjOpen(false)} className="px-4 py-2 border border-slate-300 rounded-lg">
              Batal
            </button>
            <button type="submit" className="px-5 py-2 bg-[#0F294A] text-white font-semibold rounded-lg">
              Simpan Penyesuaian & Jurnal
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(mutOpen)}
        onClose={() => setMutOpen(null)}
        title={mutOpen === 'masuk' ? 'Catat Barang Masuk Gudang' : 'Catat Barang Keluar Gudang'}
      >
        <form onSubmit={handleMutSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tanggal Mutasi</label>
              <input
                type="date"
                required
                value={mutForm.tanggal}
                onChange={(e) => setMutForm({ ...mutForm, tanggal: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">No. Dokumen Referensi</label>
              <input
                required
                value={mutForm.referensi_dokumen}
                onChange={(e) => setMutForm({ ...mutForm, referensi_dokumen: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Barang Gudang</label>
              <select
                required
                value={mutForm.barang_id}
                onChange={(e) => {
                  const brg = barangList.find((b) => String(b.id) === e.target.value);
                  setMutForm({
                    ...mutForm,
                    barang_id: e.target.value,
                    harga_satuan: Number(brg?.harga_rata_rata || brg?.harga_standar || 0),
                  });
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {barangList.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.kode_barang} - {b.nama_barang} (Stok: {formatAngka(b.stok_saat_ini)} {b.satuan})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Jumlah {mutOpen === 'masuk' ? 'Masuk' : 'Keluar'}
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={mutForm.jumlah}
                onChange={(e) => setMutForm({ ...mutForm, jumlah: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            {mutOpen === 'masuk' && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">Harga Satuan (Rp)</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={mutForm.harga_satuan}
                  onChange={(e) => setMutForm({ ...mutForm, harga_satuan: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            )}
            <div className={mutOpen === 'masuk' ? 'sm:col-span-2' : ''}>
              <label className="block font-medium text-slate-700 mb-1">Akun Lawan Jurnal</label>
              <select
                value={mutForm.akun_lawan_kode}
                onChange={(e) => setMutForm({ ...mutForm, akun_lawan_kode: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {AKUN_LAWAN_MUTASI.map((a) => (
                  <option key={a.kode} value={a.kode}>
                    {a.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Keterangan</label>
              <input
                required
                value={mutForm.keterangan}
                onChange={(e) => setMutForm({ ...mutForm, keterangan: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setMutOpen(null)} className="px-4 py-2 border border-slate-300 rounded-lg">
              Batal
            </button>
            <button
              type="submit"
              className={`px-5 py-2 text-white font-semibold rounded-lg ${
                mutOpen === 'masuk' ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-[#0F294A] hover:bg-[#173a66]'
              }`}
            >
              Simpan {mutOpen === 'masuk' ? 'Barang Masuk' : 'Barang Keluar'} & Jurnal
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
