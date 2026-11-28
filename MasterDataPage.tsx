import React, { useEffect, useState } from 'react';
import { Edit2, Plus, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import { formatAngka, formatRupiah, formatTanggal } from '../utils/format';
import { ColumnDef, CompanyInfo, ConfirmDialog, DataTable, Modal, StatusText } from '../components/CommonUI';

const JENIS_BARANG_LABELS: Record<string, string> = {
  bahan_baku: 'Bahan Baku',
  barang_dalam_proses: 'Barang Dalam Proses',
  barang_jadi: 'Barang Jadi',
};

const KATEGORI_AKUN = [
  'Aset',
  'Liabilitas',
  'Ekuitas',
  'Pendapatan',
  'Harga Pokok Penjualan',
  'Beban Operasional',
  'Beban Lain-lain',
];

const ROLES = [
  'Admin',
  'Bagian Mandor',
  'Bagian Produksi',
  'Bagian Pemilik',
];

export function MasterDataPage({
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
  const perm = permissions.find((p) => p.modul === 'master_data');
  const canTambah = user?.peran === 'Admin' || perm?.dapat_tambah === 1;
  const canEdit = user?.peran === 'Admin' || perm?.dapat_edit === 1;
  const canHapus = user?.peran === 'Admin' || perm?.dapat_hapus === 1;
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [confirmDel, setConfirmDel] = useState<any>(null);
  const [filterJenis, setFilterJenis] = useState('semua');

  const endpointMap: Record<string, string> = {
    master_pengguna: '/api/pengguna',
    master_barang: '/api/barang',
    master_pemasok: '/api/pemasok',
    master_pelanggan: '/api/pelanggan',
    master_akun: '/api/akun',
    master_periode: '/api/periode',
  };

  const titleMap: Record<string, string> = {
    master_pengguna: 'Master Data Pengguna',
    master_barang: 'Master Data Barang',
    master_pemasok: 'Master Data Pemasok',
    master_pelanggan: 'Master Data Pelanggan',
    master_akun: 'Master Data Akun (Chart of Accounts)',
    master_periode: 'Master Periode Akuntansi',
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const ep = endpointMap[activeTab] || '/api/barang';
      const data = await api.get(ep);
      setRows(data);
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setFilterJenis('semua');
    loadData();
  }, [activeTab]);

  const openCreate = () => {
    setEditing(null);
    if (activeTab === 'master_pengguna') setForm({ peran: 'Bagian Mandor', status_aktif: 1 });
    else if (activeTab === 'master_barang') setForm({ jenis_barang: 'bahan_baku', satuan: 'Unit', stok_minimum: 10, harga_standar: 0, status_aktif: 1 });
    else if (activeTab === 'master_pelanggan') setForm({ kanal_utama: 'WhatsApp', tipe_pelanggan: 'eceran' });
    else if (activeTab === 'master_akun') setForm({ kategori_akun: 'Aset', sub_kategori: 'Aset Lancar', saldo_normal: 'Debit', status_aktif: 1 });
    else if (activeTab === 'master_periode') setForm({ tahun: 2026, bulan: 12 });
    else setForm({});
    setModalOpen(true);
  };

  const openEdit = (row: any) => {
    setEditing(row);
    setForm({ ...row, password: '' });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ep = endpointMap[activeTab];
    try {
      if (editing) {
        await api.put(`${ep}/${editing.id}`, form);
        onToast('Data berhasil diperbarui.');
      } else {
        await api.post(ep, form);
        onToast('Data baru berhasil ditambahkan.');
      }
      setModalOpen(false);
      loadData();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleDelete = async () => {
    if (!confirmDel) return;
    const ep = endpointMap[activeTab];
    try {
      await api.delete(`${ep}/${confirmDel.id}`);
      onToast('Data berhasil dihapus/dinonaktifkan.');
      setConfirmDel(null);
      loadData();
    } catch (err: any) {
      onToast(err.message, 'error');
      setConfirmDel(null);
    }
  };

  const displayRows =
    activeTab === 'master_barang' && filterJenis !== 'semua'
      ? rows.filter((r) => r.jenis_barang === filterJenis)
      : rows;

  const getColumns = (): ColumnDef[] => {
    const actionCol: ColumnDef = {
      key: '_actions',
      header: 'Aksi',
      align: 'center',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          {activeTab !== 'master_periode' && (
            <>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openEdit(r)}
                  className="p-1.5 rounded text-slate-600 hover:text-[#0F294A] hover:bg-slate-100"
                  title="Edit"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
              )}
              {canHapus && (
                <button
                  type="button"
                  onClick={() => setConfirmDel(r)}
                  className="p-1.5 rounded text-slate-500 hover:text-red-700 hover:bg-red-50"
                  title="Hapus"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      ),
    };

    if (activeTab === 'master_pengguna') {
      return [
        { key: 'username', header: 'Username' },
        { key: 'nama_lengkap', header: 'Nama Lengkap' },
        { key: 'email', header: 'Email' },
        { key: 'peran', header: 'Peran' },
        {
          key: 'status_aktif',
          header: 'Status',
          render: (r) => <StatusText status={r.status_aktif ? 'aktif' : 'nonaktif'} />,
          exportValue: (r) => (r.status_aktif ? 'Aktif' : 'Nonaktif'),
        },
        actionCol,
      ];
    }

    if (activeTab === 'master_barang') {
      return [
        { key: 'kode_barang', header: 'Kode' },
        { key: 'nama_barang', header: 'Nama Barang' },
        { key: 'kategori_barang', header: 'Kategori' },
        {
          key: 'jenis_barang',
          header: 'Jenis',
          render: (r) => JENIS_BARANG_LABELS[r.jenis_barang] || r.jenis_barang,
          exportValue: (r) => JENIS_BARANG_LABELS[r.jenis_barang] || r.jenis_barang,
        },
        { key: 'satuan', header: 'Satuan' },
        { key: 'stok_saat_ini', header: 'Stok', align: 'right', render: (r) => formatAngka(r.stok_saat_ini), exportFormat: 'angka' },
        { key: 'stok_minimum', header: 'Min.', align: 'right', render: (r) => formatAngka(r.stok_minimum), exportFormat: 'angka' },
        { key: 'harga_standar', header: 'Harga Standar', align: 'right', render: (r) => formatRupiah(r.harga_standar), exportFormat: 'rupiah' },
        {
          key: 'status_aktif',
          header: 'Status',
          render: (r) => <StatusText status={r.status_aktif ? 'aktif' : 'nonaktif'} />,
        },
        actionCol,
      ];
    }

    if (activeTab === 'master_pemasok') {
      return [
        { key: 'kode_pemasok', header: 'Kode' },
        { key: 'nama_pemasok', header: 'Nama Pemasok' },
        { key: 'kontak_person', header: 'Kontak' },
        { key: 'nomor_telepon', header: 'Telepon' },
        { key: 'alamat', header: 'Alamat' },
        actionCol,
      ];
    }

    if (activeTab === 'master_pelanggan') {
      return [
        { key: 'kode_pelanggan', header: 'Kode' },
        { key: 'nama_pelanggan', header: 'Nama Pelanggan' },
        { key: 'kanal_utama', header: 'Kanal' },
        { key: 'tipe_pelanggan', header: 'Tipe', render: (r) => (r.tipe_pelanggan === 'grosir' ? 'Grosir' : 'Eceran') },
        { key: 'nomor_telepon', header: 'Telepon' },
        { key: 'alamat', header: 'Alamat' },
        actionCol,
      ];
    }

    if (activeTab === 'master_akun') {
      return [
        { key: 'kode_akun', header: 'Kode Akun' },
        { key: 'nama_akun', header: 'Nama Akun' },
        { key: 'kategori_akun', header: 'Kategori' },
        { key: 'sub_kategori', header: 'Sub Kategori' },
        { key: 'saldo_normal', header: 'Saldo Normal' },
        {
          key: 'status_aktif',
          header: 'Status',
          render: (r) => <StatusText status={r.status_aktif ? 'aktif' : 'nonaktif'} />,
        },
        actionCol,
      ];
    }

    return [
      { key: 'kode_periode', header: 'Kode Periode' },
      { key: 'nama_periode', header: 'Nama Periode' },
      { key: 'tanggal_mulai', header: 'Mulai', render: (r) => formatTanggal(r.tanggal_mulai), exportFormat: 'tanggal' },
      { key: 'tanggal_selesai', header: 'Selesai', render: (r) => formatTanggal(r.tanggal_selesai), exportFormat: 'tanggal' },
      { key: 'status', header: 'Status', render: (r) => <StatusText status={r.status} /> },
    ];
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F294A]">{titleMap[activeTab]}</h1>
          <p className="text-xs text-slate-500 mt-0.5">Kelola data referensi terpadu untuk seluruh modul SIA</p>
        </div>
      </div>

      <DataTable
        title={titleMap[activeTab]}
        data={displayRows}
        columns={getColumns()}
        company={company}
        preparerName={user.nama_lengkap}
        exportFilename={activeTab}
        emptyMessage={loading ? 'Memuat data...' : 'Belum ada data.'}
        filters={
          activeTab === 'master_barang' ? (
            <select
              value={filterJenis}
              onChange={(e) => setFilterJenis(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="semua">Semua Jenis Barang</option>
              <option value="bahan_baku">Bahan Baku</option>
              <option value="barang_dalam_proses">Barang Dalam Proses (BDP)</option>
              <option value="barang_jadi">Barang Jadi</option>
            </select>
          ) : null
        }
        actions={
          canTambah ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a66] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Data
            </button>
          ) : null
        }
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${titleMap[activeTab]}` : `Tambah ${titleMap[activeTab]}`}
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {activeTab === 'master_pengguna' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Username</label>
                  <input
                    required
                    disabled={Boolean(editing)}
                    value={form.username || ''}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Nama Lengkap</label>
                  <input
                    required
                    value={form.nama_lengkap || ''}
                    onChange={(e) => setForm({ ...form, nama_lengkap: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email || ''}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Peran Pengguna</label>
                  <select
                    value={form.peran || 'Bagian Mandor'}
                    onChange={(e) => setForm({ ...form, peran: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {editing ? 'Password Baru (kosongkan jika tidak diubah)' : 'Password'}
                  </label>
                  <input
                    type="password"
                    required={!editing}
                    value={form.password || ''}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={form.status_aktif ?? 1}
                    onChange={(e) => setForm({ ...form, status_aktif: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={1}>Aktif</option>
                    <option value={0}>Nonaktif</option>
                  </select>
                </div>
              </div>
            </>
          )}

          {activeTab === 'master_barang' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kode Barang</label>
                <input
                  required
                  value={form.kode_barang || ''}
                  onChange={(e) => setForm({ ...form, kode_barang: e.target.value })}
                  placeholder="Contoh: BB-007"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Barang</label>
                <input
                  required
                  value={form.nama_barang || ''}
                  onChange={(e) => setForm({ ...form, nama_barang: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kategori Barang</label>
                <input
                  required
                  value={form.kategori_barang || ''}
                  onChange={(e) => setForm({ ...form, kategori_barang: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Jenis Barang</label>
                <select
                  value={form.jenis_barang || 'bahan_baku'}
                  onChange={(e) => setForm({ ...form, jenis_barang: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="bahan_baku">Bahan Baku</option>
                  <option value="barang_dalam_proses">Barang Dalam Proses (BDP)</option>
                  <option value="barang_jadi">Barang Jadi</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Satuan</label>
                <input
                  required
                  value={form.satuan || ''}
                  onChange={(e) => setForm({ ...form, satuan: e.target.value })}
                  placeholder="Kg, Lembar, Unit, Pcs"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Stok Minimum</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.stok_minimum ?? 0}
                  onChange={(e) => setForm({ ...form, stok_minimum: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Harga Standar (Rp)</label>
                <input
                  type="number"
                  value={form.harga_standar ?? 0}
                  onChange={(e) => setForm({ ...form, harga_standar: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Status Aktif</label>
                <select
                  value={form.status_aktif ?? 1}
                  onChange={(e) => setForm({ ...form, status_aktif: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value={1}>Aktif</option>
                  <option value={0}>Nonaktif</option>
                </select>
              </div>
            </div>
          )}

          {activeTab === 'master_pemasok' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Pemasok</label>
                <input
                  required
                  value={form.nama_pemasok || ''}
                  onChange={(e) => setForm({ ...form, nama_pemasok: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nomor Telepon</label>
                <input
                  required
                  value={form.nomor_telepon || ''}
                  onChange={(e) => setForm({ ...form, nomor_telepon: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kontak Person</label>
                <input
                  value={form.kontak_person || ''}
                  onChange={(e) => setForm({ ...form, kontak_person: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={form.email || ''}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Alamat Lengkap</label>
                <textarea
                  required
                  rows={2}
                  value={form.alamat || ''}
                  onChange={(e) => setForm({ ...form, alamat: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {activeTab === 'master_pelanggan' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Pelanggan</label>
                <input
                  required
                  value={form.nama_pelanggan || ''}
                  onChange={(e) => setForm({ ...form, nama_pelanggan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nomor Telepon / WA</label>
                <input
                  required
                  value={form.nomor_telepon || ''}
                  onChange={(e) => setForm({ ...form, nomor_telepon: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kanal Utama</label>
                <select
                  value={form.kanal_utama || 'WhatsApp'}
                  onChange={(e) => setForm({ ...form, kanal_utama: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="Shopee">Shopee</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Tipe Pelanggan</label>
                <select
                  value={form.tipe_pelanggan || 'eceran'}
                  onChange={(e) => setForm({ ...form, tipe_pelanggan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="eceran">Eceran / Satuan</option>
                  <option value="grosir">Grosir (DP 50%)</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Alamat</label>
                <textarea
                  required
                  rows={2}
                  value={form.alamat || ''}
                  onChange={(e) => setForm({ ...form, alamat: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {activeTab === 'master_akun' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kode Akun</label>
                <input
                  required
                  disabled={Boolean(editing)}
                  value={form.kode_akun || ''}
                  onChange={(e) => setForm({ ...form, kode_akun: e.target.value })}
                  placeholder="Contoh: 6-1600"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Akun</label>
                <input
                  required
                  value={form.nama_akun || ''}
                  onChange={(e) => setForm({ ...form, nama_akun: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kategori Akun</label>
                <select
                  value={form.kategori_akun || 'Aset'}
                  onChange={(e) => setForm({ ...form, kategori_akun: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {KATEGORI_AKUN.map((k) => (
                    <option key={k} value={k}>{k}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Sub Kategori</label>
                <input
                  required
                  value={form.sub_kategori || ''}
                  onChange={(e) => setForm({ ...form, sub_kategori: e.target.value })}
                  placeholder="Aset Lancar, Beban Operasional, dll."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Saldo Normal</label>
                <select
                  value={form.saldo_normal || 'Debit'}
                  onChange={(e) => setForm({ ...form, saldo_normal: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Debit">Debit</option>
                  <option value="Kredit">Kredit</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Akun Induk (Opsional)</label>
                <select
                  value={form.akun_induk_id || ''}
                  onChange={(e) => setForm({ ...form, akun_induk_id: e.target.value ? Number(e.target.value) : null })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Tidak Ada --</option>
                  {rows.map((a) => (
                    <option key={a.id} value={a.id}>{a.kode_akun} - {a.nama_akun}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {activeTab === 'master_periode' && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Tahun</label>
                <input
                  type="number"
                  required
                  value={form.tahun || 2026}
                  onChange={(e) => setForm({ ...form, tahun: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Bulan (1-12)</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  required
                  value={form.bulan || 12}
                  onChange={(e) => setForm({ ...form, bulan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a66]"
            >
              Simpan Data
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDel)}
        title="Konfirmasi Penghapusan"
        message="Apakah Anda yakin ingin menonaktifkan/menghapus data ini? Data transaksi yang sudah tercatat tidak akan hilang dari riwayat."
        onConfirm={handleDelete}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  );
}
