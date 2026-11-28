import React, { useEffect, useState } from 'react';
import { CreditCard, Eye, Plus, Printer, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import { formatAngka, formatRupiah, formatTanggal, todayISO } from '../utils/format';
import {
  ColumnDef,
  CompanyInfo,
  CompanyLogo,
  ConfirmDialog,
  DataTable,
  Modal,
  StatusText,
} from '../components/CommonUI';

export function PembelianPage({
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
  const perm = permissions.find((p) => p.modul === 'pembelian');
  const canTambah = user?.peran === 'Admin' || perm?.dapat_tambah === 1;
  const canEdit = user?.peran === 'Admin' || perm?.dapat_edit === 1;
  const canHapus = user?.peran === 'Admin' || perm?.dapat_hapus === 1;

  const [rows, setRows] = useState<any[]>([]);
  const [pemasokList, setPemasokList] = useState<any[]>([]);
  const [barangList, setBarangList] = useState<any[]>([]);
  const [akunKasList, setAkunKasList] = useState<any[]>([]);
  const [selectedDetail, setSelectedDetail] = useState<any>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<any>(null);
  const [confirmVoid, setConfirmVoid] = useState<any>(null);
  const [filterStatus, setFilterStatus] = useState('semua');

  // Form Pembelian Baru
  const [form, setForm] = useState({
    nomor_faktur: `INV-PB-${Date.now().toString().slice(-6)}`,
    tanggal_pembelian: todayISO(),
    tanggal_jatuh_tempo: '',
    pemasok_id: '',
    metode_pembayaran: 'kredit' as 'tunai' | 'transfer' | 'kredit',
    jumlah_dibayar_awal: 0,
    keterangan: '',
    items: [{ barang_id: '', jumlah: 1, harga_beli: 0 }],
  });

  // Form Bayar Utang
  const [payForm, setPayForm] = useState({
    tanggal_bayar: todayISO(),
    jumlah_bayar: 0,
    metode_bayar: 'transfer' as 'tunai' | 'transfer',
    akun_kas_id: '',
    keterangan: '',
  });

  const loadAll = async () => {
    try {
      const [pRows, sup, brg, ak] = await Promise.all([
        api.get('/api/pembelian'),
        api.get('/api/pemasok'),
        api.get('/api/barang'),
        api.get('/api/akun'),
      ]);
      setRows(pRows);
      setPemasokList(sup.filter((s: any) => s.status_aktif));
      setBarangList(brg.filter((b: any) => b.status_aktif && b.jenis_barang !== 'barang_dalam_proses'));
      setAkunKasList(ak.filter((a: any) => a.kode_akun === '1-1100' || a.kode_akun === '1-1200'));
      if (pRows.length > 0 && activeTab === 'pembelian_detail' && !selectedDetail) {
        const det = await api.get(`/api/pembelian/${pRows[0].id}`);
        setSelectedDetail(det);
      }
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadAll();
  }, [activeTab]);

  const openDetail = async (id: number) => {
    try {
      const det = await api.get(`/api/pembelian/${id}`);
      setSelectedDetail(det);
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const totalForm = form.items.reduce((s, it) => s + Number(it.jumlah || 0) * Number(it.harga_beli || 0), 0);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        pemasok_id: Number(form.pemasok_id),
        jumlah_dibayar_awal:
          form.metode_pembayaran === 'kredit' ? Number(form.jumlah_dibayar_awal || 0) : totalForm,
        items: form.items.map((it) => ({
          barang_id: Number(it.barang_id),
          jumlah: Number(it.jumlah),
          harga_beli: Number(it.harga_beli),
        })),
      };
      const res = await api.post('/api/pembelian', payload);
      onToast('Transaksi pembelian disimpan. Stok gudang & jurnal akuntansi otomatis diperbarui.');
      setCreateOpen(false);
      setForm({
        nomor_faktur: `INV-PB-${Date.now().toString().slice(-6)}`,
        tanggal_pembelian: todayISO(),
        tanggal_jatuh_tempo: '',
        pemasok_id: '',
        metode_pembayaran: 'kredit',
        jumlah_dibayar_awal: 0,
        keterangan: '',
        items: [{ barang_id: '', jumlah: 1, harga_beli: 0 }],
      });
      await loadAll();
      if (res?.id) openDetail(res.id);
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    try {
      await api.post(`/api/pembelian/${payTarget.id}/bayar`, payForm);
      onToast('Pembayaran utang pembelian tercatat dan jurnal pengeluaran kas terbentuk.');
      setPayTarget(null);
      await loadAll();
      if (selectedDetail?.header?.id === payTarget.id) openDetail(payTarget.id);
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleVoid = async () => {
    if (!confirmVoid) return;
    try {
      await api.delete(`/api/pembelian/${confirmVoid.id}`);
      onToast('Pembelian dibatalkan beserta jurnal pembalik & koreksi stok.');
      setConfirmVoid(null);
      setSelectedDetail(null);
      loadAll();
    } catch (err: any) {
      onToast(err.message, 'error');
      setConfirmVoid(null);
    }
  };

  const filteredRows = rows.filter((r) => {
    if (activeTab === 'pembelian_pembayaran') return Number(r.sisa_utang) > 0;
    if (filterStatus !== 'semua') return r.status_pembayaran === filterStatus;
    return true;
  });

  const columns: ColumnDef[] = [
    { key: 'tanggal_pembelian', header: 'Tanggal', render: (r) => formatTanggal(r.tanggal_pembelian), exportFormat: 'tanggal' },
    { key: 'nomor_faktur', header: 'No. Faktur' },
    { key: 'nama_pemasok', header: 'Pemasok' },
    { key: 'metode_pembayaran', header: 'Metode', render: (r) => r.metode_pembayaran.toUpperCase() },
    { key: 'total_pembelian', header: 'Total', align: 'right', render: (r) => formatRupiah(r.total_pembelian), exportFormat: 'rupiah' },
    { key: 'total_dibayar', header: 'Dibayar', align: 'right', render: (r) => formatRupiah(r.total_dibayar), exportFormat: 'rupiah' },
    { key: 'sisa_utang', header: 'Sisa Utang', align: 'right', render: (r) => formatRupiah(r.sisa_utang), exportFormat: 'rupiah' },
    { key: 'status_pembayaran', header: 'Status', render: (r) => <StatusText status={r.status_pembayaran} /> },
    {
      key: '_actions',
      header: 'Aksi',
      align: 'center',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => openDetail(r.id)}
            className="p-1.5 rounded text-slate-600 hover:text-[#0F294A] hover:bg-slate-100"
            title="Detail & Cetak Bukti"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canEdit && Number(r.sisa_utang) > 0 && (
            <button
              type="button"
              onClick={() => {
                setPayTarget(r);
                setPayForm({
                  tanggal_bayar: todayISO(),
                  jumlah_bayar: Number(r.sisa_utang),
                  metode_bayar: 'transfer',
                  akun_kas_id: akunKasList[1]?.id || akunKasList[0]?.id || '',
                  keterangan: `Pelunasan ${r.nomor_faktur}`,
                });
              }}
              className="p-1.5 rounded text-emerald-700 hover:bg-emerald-50"
              title="Bayar Utang"
            >
              <CreditCard className="w-3.5 h-3.5" />
            </button>
          )}
          {canHapus && (
            <button
              type="button"
              onClick={() => setConfirmVoid(r)}
              className="p-1.5 rounded text-slate-500 hover:text-red-700 hover:bg-red-50"
              title="Batalkan Transaksi"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const tabTitles: Record<string, string> = {
    pembelian_transaksi: 'Transaksi Pembelian Langsung (Tanpa PO)',
    pembelian_detail: 'Detail & Bukti Pembelian',
    pembelian_pembayaran: 'Pembayaran Utang Pembelian',
    pembelian_riwayat: 'Riwayat Pembelian Pemasok',
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F294A]">{tabTitles[activeTab] || 'Modul Pembelian'}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pembelian langsung ke pemasok (tunai, transfer, kredit) terintegrasi ke persediaan dan jurnal otomatis
          </p>
        </div>
      </div>

      {activeTab === 'pembelian_detail' && selectedDetail && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 print-container">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div className="flex items-center gap-3">
              <CompanyLogo logoUrl={company.logo_url} name={company.nama_perusahaan} className="w-12 h-12" />
              <div>
                <h2 className="text-base font-bold text-[#0F294A]">BUKTI PEMBELIAN BAHAN BAKU</h2>
                <p className="text-xs text-slate-600">{company.nama_perusahaan}</p>
              </div>
            </div>
            <div className="text-right text-xs space-y-0.5">
              <p className="font-mono font-bold text-sm text-slate-900">{selectedDetail.header.nomor_faktur}</p>
              <p className="text-slate-600">Tanggal: {formatTanggal(selectedDetail.header.tanggal_pembelian)}</p>
              <p className="text-slate-600">Jurnal: {selectedDetail.header.nomor_jurnal || '-'}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 text-xs border-b border-slate-100">
            <div>
              <p className="text-slate-500">Pemasok</p>
              <p className="font-semibold text-slate-900">{selectedDetail.header.nama_pemasok}</p>
              <p className="text-slate-600">{selectedDetail.header.alamat_pemasok} · {selectedDetail.header.telp_pemasok}</p>
            </div>
            <div className="sm:text-right">
              <p className="text-slate-500">Metode & Status Pembayaran</p>
              <p className="font-semibold text-slate-900 uppercase">{selectedDetail.header.metode_pembayaran}</p>
              <StatusText status={selectedDetail.header.status_pembayaran} />
            </div>
          </div>

          <table className="w-full text-xs my-4 border-collapse">
            <thead>
              <tr className="bg-slate-50 border-y border-slate-200 text-slate-600">
                <th className="py-2 px-3 text-left">Kode</th>
                <th className="py-2 px-3 text-left">Nama Barang</th>
                <th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 px-3 text-right">Harga Beli</th>
                <th className="py-2 px-3 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {selectedDetail.items.map((it: any) => (
                <tr key={it.id}>
                  <td className="py-2 px-3 font-mono">{it.kode_barang}</td>
                  <td className="py-2 px-3">{it.nama_barang}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{formatAngka(it.jumlah)} {it.satuan}</td>
                  <td className="py-2 px-3 text-right tabular-nums font-mono-num">{formatRupiah(it.harga_beli)}</td>
                  <td className="py-2 px-3 text-right tabular-nums font-mono-num font-medium">{formatRupiah(it.subtotal)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-200 font-semibold">
              <tr>
                <td colSpan={4} className="py-2 px-3 text-right">Total Pembelian</td>
                <td className="py-2 px-3 text-right tabular-nums font-mono-num">{formatRupiah(selectedDetail.header.total_pembelian)}</td>
              </tr>
              <tr>
                <td colSpan={4} className="py-1 px-3 text-right text-slate-600 font-normal">Total Dibayar</td>
                <td className="py-1 px-3 text-right tabular-nums font-mono-num text-emerald-700">{formatRupiah(selectedDetail.header.total_dibayar)}</td>
              </tr>
              <tr>
                <td colSpan={4} className="py-1 px-3 text-right text-slate-600 font-normal">Sisa Utang Usaha</td>
                <td className="py-1 px-3 text-right tabular-nums font-mono-num text-red-700">{formatRupiah(selectedDetail.header.sisa_utang)}</td>
              </tr>
            </tfoot>
          </table>

          <div className="flex justify-end gap-2 no-print">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F294A] rounded-lg hover:bg-[#173a66]"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak Bukti Pembelian
            </button>
          </div>
        </div>
      )}

      <DataTable
        title={tabTitles[activeTab] || 'Daftar Pembelian'}
        data={filteredRows}
        columns={columns}
        company={company}
        preparerName={user.nama_lengkap}
        exportFilename="laporan_pembelian"
        filters={
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="semua">Semua Status Bayar</option>
            <option value="lunas">Lunas</option>
            <option value="sebagian">Dibayar Sebagian</option>
            <option value="belum_bayar">Belum Bayar</option>
          </select>
        }
        actions={
          canTambah ? (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a66] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Input Pembelian
            </button>
          ) : undefined
        }
      />

      {/* Modal Detail Cepat jika dibuka dari tab selain Detail */}
      <Modal
        open={Boolean(selectedDetail) && activeTab !== 'pembelian_detail'}
        onClose={() => setSelectedDetail(null)}
        title={`Detail Pembelian ${selectedDetail?.header?.nomor_faktur || ''}`}
        maxWidth="max-w-3xl"
      >
        {selectedDetail && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
              <div>
                <p className="text-slate-500">Pemasok</p>
                <p className="font-semibold text-slate-900">{selectedDetail.header.nama_pemasok}</p>
              </div>
              <div>
                <p className="text-slate-500">Tanggal / Metode</p>
                <p className="font-semibold text-slate-900">
                  {formatTanggal(selectedDetail.header.tanggal_pembelian)} · {selectedDetail.header.metode_pembayaran.toUpperCase()}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Nomor Jurnal</p>
                <p className="font-mono font-semibold text-[#0F294A]">{selectedDetail.header.nomor_jurnal}</p>
              </div>
            </div>

            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-slate-50 border-y border-slate-200">
                  <th className="py-2 px-3 text-left">Barang</th>
                  <th className="py-2 px-3 text-right">Qty</th>
                  <th className="py-2 px-3 text-right">Harga Beli</th>
                  <th className="py-2 px-3 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedDetail.items.map((it: any) => (
                  <tr key={it.id}>
                    <td className="py-2 px-3">{it.kode_barang} - {it.nama_barang}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{formatAngka(it.jumlah)} {it.satuan}</td>
                    <td className="py-2 px-3 text-right tabular-nums font-mono-num">{formatRupiah(it.harga_beli)}</td>
                    <td className="py-2 px-3 text-right tabular-nums font-mono-num font-semibold">{formatRupiah(it.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {selectedDetail.payments.length > 0 && (
              <div>
                <p className="font-semibold text-slate-800 mb-1.5">Riwayat Pembayaran</p>
                <div className="space-y-1">
                  {selectedDetail.payments.map((p: any) => (
                    <div key={p.id} className="flex justify-between py-1 border-b border-slate-100">
                      <span>{formatTanggal(p.tanggal_bayar)} · {p.nomor_pembayaran} ({p.nama_akun})</span>
                      <span className="font-mono-num font-semibold text-emerald-700">{formatRupiah(p.jumlah_bayar)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-between items-center pt-3 border-t border-slate-200">
              <div className="space-x-4">
                <span>Total: <strong>{formatRupiah(selectedDetail.header.total_pembelian)}</strong></span>
                <span>Sisa Utang: <strong className="text-red-700">{formatRupiah(selectedDetail.header.sisa_utang)}</strong></span>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0F294A] text-white rounded-lg"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak Bukti
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Input Pembelian Baru */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Input Transaksi Pembelian Langsung" maxWidth="max-w-3xl">
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nomor Faktur</label>
              <input
                required
                value={form.nomor_faktur}
                onChange={(e) => setForm({ ...form, nomor_faktur: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tanggal Pembelian</label>
              <input
                type="date"
                required
                value={form.tanggal_pembelian}
                onChange={(e) => setForm({ ...form, tanggal_pembelian: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Pemasok</label>
              <select
                required
                value={form.pemasok_id}
                onChange={(e) => setForm({ ...form, pemasok_id: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Pilih Pemasok --</option>
                {pemasokList.map((p) => (
                  <option key={p.id} value={p.id}>{p.nama_pemasok}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="font-semibold text-slate-800">Daftar Barang Dibeli</label>
              <button
                type="button"
                onClick={() => setForm({ ...form, items: [...form.items, { barang_id: '', jumlah: 1, harga_beli: 0 }] })}
                className="text-[#0F294A] font-medium hover:underline"
              >
                + Tambah Baris Barang
              </button>
            </div>
            <div className="space-y-2">
              {form.items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-lg border border-slate-200">
                  <div className="col-span-5">
                    <select
                      required
                      value={it.barang_id}
                      onChange={(e) => {
                        const brg = barangList.find((b) => String(b.id) === e.target.value);
                        const next = [...form.items];
                        next[idx] = { ...next[idx], barang_id: e.target.value, harga_beli: brg ? Number(brg.harga_standar) : 0 };
                        setForm({ ...form, items: next });
                      }}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="">-- Pilih Barang --</option>
                      {barangList.map((b) => (
                        <option key={b.id} value={b.id}>{b.kode_barang} - {b.nama_barang} ({b.satuan})</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={it.jumlah}
                      onChange={(e) => {
                        const next = [...form.items];
                        next[idx].jumlah = Number(e.target.value);
                        setForm({ ...form, items: next });
                      }}
                      placeholder="Qty"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-right"
                    />
                  </div>
                  <div className="col-span-2">
                    <input
                      type="number"
                      min="0"
                      required
                      value={it.harga_beli}
                      onChange={(e) => {
                        const next = [...form.items];
                        next[idx].harga_beli = Number(e.target.value);
                        setForm({ ...form, items: next });
                      }}
                      placeholder="Harga"
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-right"
                    />
                  </div>
                  <div className="col-span-2 text-right font-mono-num font-semibold text-slate-800">
                    {formatRupiah(Number(it.jumlah || 0) * Number(it.harga_beli || 0))}
                  </div>
                  <div className="col-span-1 text-right">
                    {form.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, items: form.items.filter((_, i) => i !== idx) })}
                        className="text-red-600 hover:underline"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Metode Pembayaran</label>
              <select
                value={form.metode_pembayaran}
                onChange={(e) => setForm({ ...form, metode_pembayaran: e.target.value as any })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="tunai">Tunai (Kas)</option>
                <option value="transfer">Transfer Bank</option>
                <option value="kredit">Kredit / Termin</option>
              </select>
            </div>
            {form.metode_pembayaran === 'kredit' && (
              <>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Uang Muka / Bayar Sebagian (Rp)</label>
                  <input
                    type="number"
                    min="0"
                    max={totalForm}
                    value={form.jumlah_dibayar_awal}
                    onChange={(e) => setForm({ ...form, jumlah_dibayar_awal: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Jatuh Tempo</label>
                  <input
                    type="date"
                    value={form.tanggal_jatuh_tempo}
                    onChange={(e) => setForm({ ...form, tanggal_jatuh_tempo: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </>
            )}
          </div>

          <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-200">
            <div>
              <span className="text-slate-600">Total Pembelian:</span>{' '}
              <span className="font-bold text-sm text-[#0F294A] font-mono-num">{formatRupiah(totalForm)}</span>
            </div>
            <div>
              <span className="text-slate-600">Sisa Utang:</span>{' '}
              <span className="font-bold text-sm text-red-700 font-mono-num">
                {formatRupiah(form.metode_pembayaran === 'kredit' ? Math.max(0, totalForm - Number(form.jumlah_dibayar_awal || 0)) : 0)}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 border border-slate-300 rounded-lg">
              Batal
            </button>
            <button type="submit" className="px-5 py-2 bg-[#0F294A] text-white font-semibold rounded-lg hover:bg-[#173a66]">
              Simpan Pembelian & Post Jurnal
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Bayar Utang */}
      <Modal open={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={`Pembayaran Utang ${payTarget?.nomor_faktur || ''}`}>
        <form onSubmit={handlePaySubmit} className="space-y-4 text-xs">
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex justify-between">
            <span>Sisa Utang Saat Ini</span>
            <strong className="text-red-700 font-mono-num">{formatRupiah(payTarget?.sisa_utang)}</strong>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tanggal Bayar</label>
              <input
                type="date"
                required
                value={payForm.tanggal_bayar}
                onChange={(e) => setPayForm({ ...payForm, tanggal_bayar: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Jumlah Bayar (Rp)</label>
              <input
                type="number"
                required
                min="1"
                max={Number(payTarget?.sisa_utang || 0)}
                value={payForm.jumlah_bayar}
                onChange={(e) => setPayForm({ ...payForm, jumlah_bayar: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Metode</label>
              <select
                value={payForm.metode_bayar}
                onChange={(e) => setPayForm({ ...payForm, metode_bayar: e.target.value as any })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="transfer">Transfer Bank</option>
                <option value="tunai">Tunai (Kas)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Akun Kas / Bank</label>
              <select
                value={payForm.akun_kas_id}
                onChange={(e) => setPayForm({ ...payForm, akun_kas_id: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {akunKasList.map((a) => (
                  <option key={a.id} value={a.id}>{a.kode_akun} - {a.nama_akun}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setPayTarget(null)} className="px-4 py-2 border border-slate-300 rounded-lg">
              Batal
            </button>
            <button type="submit" className="px-5 py-2 bg-emerald-700 text-white font-semibold rounded-lg hover:bg-emerald-800">
              Catat Pembayaran & Jurnal
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmVoid)}
        title="Batalkan Transaksi Pembelian?"
        message={`Pembelian ${confirmVoid?.nomor_faktur} akan dibatalkan. Sistem akan membuat jurnal pembalik otomatis dan mengurangi stok barang terkait.`}
        onConfirm={handleVoid}
        onCancel={() => setConfirmVoid(null)}
      />
    </div>
  );
}
