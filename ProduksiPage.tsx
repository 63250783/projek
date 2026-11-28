import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, Plus } from 'lucide-react';
import { api } from '../services/api';
import { formatAngka, formatRupiah, formatTanggal, todayISO } from '../utils/format';
import {
  ColumnDef,
  CompanyInfo,
  ConfirmDialog,
  DataTable,
  Modal,
  MultiSeriesBarChart,
  StatusText,
} from '../components/CommonUI';

const TAHAPAN_NAMES = [
  '1. Peleburan',
  '2. Pencetakan',
  '3. Pemotongan',
  '4. Penekukan/Pengepresan',
  '5. Pengeboran',
  '6. Pengetapan/Perapihan',
  '7. Pengelasan/Penyambungan',
  '8. Pembersihan',
  '9. Pelapisan',
  '10. Pengecekan dan Pengemasan',
];

export function ProduksiPage({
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
  const perm = permissions.find((p) => p.modul === 'produksi');
  const canTambah = user?.peran === 'Admin' || perm?.dapat_tambah === 1;
  const canEdit = user?.peran === 'Admin' || perm?.dapat_edit === 1;

  const [list, setList] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [barangJadiList, setBarangJadiList] = useState<any[]>([]);
  const [bahanBakuList, setBahanBakuList] = useState<any[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);

  const [newProd, setNewProd] = useState({
    nomor_produksi: `PRD-${todayISO().slice(0, 7).replace('-', '')}-${Date.now().toString().slice(-3)}`,
    tanggal_mulai: todayISO(),
    catatan: '',
    produk_items: [{ barang_jadi_id: '', target_produksi: 100, jumlah_bdp_awal: 0, bdp_awal_nilai: 0 }],
  });

  const [bahanForm, setBahanForm] = useState({
    urutan_tahapan: 1,
    tanggal_pemakaian: todayISO(),
    barang_id: '',
    jumlah_pemakaian: 1,
    keterangan: '',
  });

  const [tkForm, setTkForm] = useState({
    urutan_tahapan: 1,
    tanggal_biaya: todayISO(),
    jam_kerja: 8,
    tarif: 32000,
    keterangan: 'Upah operator produksi',
  });

  const [bopForm, setBopForm] = useState({
    urutan_tahapan: 1,
    tanggal_biaya: todayISO(),
    jenis_overhead: 'Listrik',
    dasar_alokasi: 'Jam Mesin',
    nilai_dasar_alokasi: 20,
    tarif: 28000,
    keterangan: 'Alokasi BOP mesin produksi',
  });

  const [costingEdit, setCostingEdit] = useState<any>(null);

  const loadList = async () => {
    try {
      const [prods, brg] = await Promise.all([api.get('/api/produksi'), api.get('/api/barang')]);
      setList(prods);
      setBarangJadiList(brg.filter((b: any) => b.jenis_barang === 'barang_jadi' && b.status_aktif));
      setBahanBakuList(brg.filter((b: any) => b.jenis_barang === 'bahan_baku' && b.status_aktif));
      if (prods.length > 0 && !selectedId) {
        setSelectedId(prods[0].id);
      }
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const loadDetail = async (id: number) => {
    try {
      const det = await api.get(`/api/produksi/${id}`);
      setDetail(det);
      if (det?.detail_produk?.[0]) {
        const dp = det.detail_produk[0];
        setCostingEdit({
          detail_id: dp.id,
          realisasi_produksi: dp.realisasi_produksi,
          jumlah_cacat: dp.jumlah_cacat,
          jumlah_bdp_akhir: dp.jumlah_bdp_akhir,
          tingkat_selesai_bahan: dp.tingkat_selesai_bahan,
          tingkat_selesai_tk: dp.tingkat_selesai_tk,
          tingkat_selesai_bop: dp.tingkat_selesai_bop,
        });
      }
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadList();
  }, [activeTab]);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId]);

  const handleCreateProd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/produksi', {
        ...newProd,
        produk_items: newProd.produk_items.map((p) => ({
          barang_jadi_id: Number(p.barang_jadi_id),
          target_produksi: Number(p.target_produksi),
          jumlah_bdp_awal: Number(p.jumlah_bdp_awal || 0),
          bdp_awal_nilai: Number(p.bdp_awal_nilai || 0),
        })),
      });
      onToast('Batch produksi dan 10 tahapan proses berhasil dibuat.');
      setCreateOpen(false);
      await loadList();
      if (res?.id) setSelectedId(res.id);
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleAddBahan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    try {
      await api.post(`/api/produksi/${selectedId}/bahan`, {
        ...bahanForm,
        barang_id: Number(bahanForm.barang_id),
        jumlah_pemakaian: Number(bahanForm.jumlah_pemakaian),
      });
      onToast('Pemakaian bahan baku tercatat. Persediaan berkurang & jurnal BDP terbentuk.');
      await loadDetail(selectedId);
      await loadList();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleAddBiaya = async (kategori: 'tenaga_kerja' | 'bop', e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    try {
      const payload =
        kategori === 'tenaga_kerja'
          ? { ...tkForm, kategori_biaya: 'tenaga_kerja' }
          : { ...bopForm, kategori_biaya: 'bop' };
      await api.post(`/api/produksi/${selectedId}/biaya`, payload);
      onToast(
        kategori === 'tenaga_kerja'
          ? 'Biaya tenaga kerja langsung tercatat ke BDP.'
          : 'Biaya overhead pabrik (BOP) tercatat ke BDP.'
      );
      await loadDetail(selectedId);
      await loadList();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleUpdateTahap = async (tahap: any, patch: Record<string, any>) => {
    if (!selectedId) return;
    try {
      await api.put(`/api/produksi/${selectedId}/tahapan/${tahap.id}`, { ...tahap, ...patch });
      onToast(`Tahapan "${tahap.nama_tahapan}" diperbarui.`);
      loadDetail(selectedId);
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleSaveCosting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !costingEdit) return;
    try {
      await api.put(`/api/produksi/${selectedId}/costing`, costingEdit);
      onToast('Perhitungan Unit Ekuivalen, BDP Akhir, dan HPP per unit berhasil diperbarui.');
      await loadDetail(selectedId);
      await loadList();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleFinishProd = async () => {
    if (!selectedId) return;
    try {
      await api.post(`/api/produksi/${selectedId}/selesai`, { tanggal_selesai: todayISO() });
      onToast('Produksi selesai! Produk jadi masuk gudang & jurnal BDP -> Barang Jadi terbentuk.');
      setConfirmFinish(false);
      await loadDetail(selectedId);
      await loadList();
    } catch (err: any) {
      onToast(err.message, 'error');
      setConfirmFinish(false);
    }
  };

  const tabTitles: Record<string, string> = {
    produksi_data: 'Data Produksi Manufaktur',
    produksi_detail: 'Detail Produksi & Rekap Biaya',
    produksi_tahapan: 'Monitoring 10 Tahapan Produksi',
    produksi_bahan: 'Pemakaian Bahan Baku Produksi',
    produksi_tk: 'Biaya Tenaga Kerja Langsung',
    produksi_bop: 'Biaya Overhead Pabrik (BOP)',
    produksi_hpp: 'Perhitungan HPP (Process Costing)',
    produksi_bdp: 'Monitoring Barang Dalam Proses (BDP)',
    produksi_laporan: 'Laporan Biaya Produksi',
  };

  const prodCols: ColumnDef[] = [
    { key: 'nomor_produksi', header: 'No. Produksi' },
    { key: 'tanggal_mulai', header: 'Tgl Mulai', render: (r) => formatTanggal(r.tanggal_mulai), exportFormat: 'tanggal' },
    { key: 'daftar_produk', header: 'Produk Jadi' },
    { key: 'total_target', header: 'Target', align: 'right', render: (r) => formatAngka(r.total_target), exportFormat: 'angka' },
    { key: 'total_realisasi', header: 'Selesai', align: 'right', render: (r) => formatAngka(r.total_realisasi), exportFormat: 'angka' },
    { key: 'total_bdp_akhir', header: 'BDP Akhir', align: 'right', render: (r) => formatAngka(r.total_bdp_akhir), exportFormat: 'angka' },
    { key: 'total_biaya_produksi', header: 'Total Biaya', align: 'right', render: (r) => formatRupiah(r.total_biaya_produksi), exportFormat: 'rupiah' },
    { key: 'nilai_produk_selesai', header: 'HPP Selesai', align: 'right', render: (r) => formatRupiah(r.nilai_produk_selesai), exportFormat: 'rupiah' },
    { key: 'status_produksi', header: 'Status', render: (r) => <StatusText status={r.status_produksi} /> },
    {
      key: '_actions',
      header: 'Pilih',
      align: 'center',
      render: (r) => (
        <button
          type="button"
          onClick={() => setSelectedId(r.id)}
          className={`px-2.5 py-1 rounded text-xs font-medium ${selectedId === r.id ? 'bg-[#0F294A] text-white' : 'text-[#0F294A] hover:bg-slate-100'}`}
        >
          <Eye className="w-3.5 h-3.5 inline mr-1" />
          Buka
        </button>
      ),
    },
  ];

  const header = detail?.header;
  const isFinished = header?.status_produksi === 'selesai' || header?.status_produksi === 'ditutup';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F294A]">{tabTitles[activeTab] || 'Produksi & Process Costing'}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Sistem biaya proses 10 tahapan: Peleburan hingga Pengecekan & Pengemasan dengan perhitungan Unit Ekuivalen dan BDP akhir periode
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {list.length > 0 && (
            <select
              value={selectedId || ''}
              onChange={(e) => setSelectedId(Number(e.target.value))}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
            >
              {list.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nomor_produksi} · {p.daftar_produk} ({p.status_produksi})
                </option>
              ))}
            </select>
          )}
          {canTambah && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a66]"
            >
              <Plus className="w-3.5 h-3.5" />
              Batch Produksi Baru
            </button>
          )}
        </div>
      </div>

      {/* Ringkasan Batch Aktif */}
      {header && activeTab !== 'produksi_data' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <p className="text-[11px] text-slate-500">Batch Aktif</p>
            <p className="text-xs font-mono font-bold text-[#0F294A] mt-1">{header.nomor_produksi}</p>
            <StatusText status={header.status_produksi} />
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <p className="text-[11px] text-slate-500">Biaya Bahan Baku</p>
            <p className="text-sm font-bold text-slate-900 mt-1 font-mono-num">{formatRupiah(header.total_biaya_bahan)}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <p className="text-[11px] text-slate-500">Biaya Tenaga Kerja</p>
            <p className="text-sm font-bold text-slate-900 mt-1 font-mono-num">{formatRupiah(header.total_biaya_tenaga_kerja)}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <p className="text-[11px] text-slate-500">Biaya Overhead (BOP)</p>
            <p className="text-sm font-bold text-slate-900 mt-1 font-mono-num">{formatRupiah(header.total_bop)}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <p className="text-[11px] text-slate-500">Nilai Produk Selesai</p>
            <p className="text-sm font-bold text-emerald-700 mt-1 font-mono-num">{formatRupiah(header.nilai_produk_selesai)}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <p className="text-[11px] text-slate-500">Nilai BDP Akhir</p>
            <p className="text-sm font-bold text-amber-700 mt-1 font-mono-num">{formatRupiah(header.bdp_akhir_nilai)}</p>
          </div>
        </div>
      )}

      {/* Tab: Data Produksi */}
      {(activeTab === 'produksi_data' || activeTab === 'produksi_laporan') && (
        <DataTable
          title={activeTab === 'produksi_laporan' ? 'Laporan Biaya Produksi' : 'Daftar Batch Produksi'}
          data={list}
          columns={prodCols}
          company={company}
          preparerName={user.nama_lengkap}
          exportFilename="laporan_produksi"
        />
      )}

      {/* Tab: Detail Produksi */}
      {activeTab === 'produksi_detail' && detail && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Ringkasan Produk & Process Costing</h2>
            <div className="space-y-3 text-xs">
              {detail.detail_produk.map((dp: any) => (
                <div key={dp.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                  <div className="flex justify-between font-semibold text-slate-900">
                    <span>{dp.kode_barang} - {dp.nama_barang}</span>
                    <span className="font-mono-num text-[#0F294A]">HPP: {formatRupiah(dp.hpp_per_unit)} / {dp.satuan}</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-600 pt-1">
                    <div>Target: <strong>{dp.target_produksi}</strong></div>
                    <div>Selesai: <strong className="text-emerald-700">{dp.realisasi_produksi}</strong></div>
                    <div>Cacat: <strong className="text-red-700">{dp.jumlah_cacat}</strong></div>
                    <div>BDP Akhir: <strong className="text-amber-700">{dp.jumlah_bdp_akhir}</strong></div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Komposisi Unsur Biaya Batch {header.nomor_produksi}</h2>
            <MultiSeriesBarChart
              data={[
                {
                  nama: header.nomor_produksi,
                  bahan: header.total_biaya_bahan,
                  tk: header.total_biaya_tenaga_kerja,
                  bop: header.total_bop,
                },
              ]}
              labelKey="nama"
              series={[
                { key: 'bahan', name: 'Bahan Baku', color: '#0F294A' },
                { key: 'tk', name: 'Tenaga Kerja', color: '#0284C7' },
                { key: 'bop', name: 'BOP', color: '#16A34A' },
              ]}
            />
          </div>
        </div>
      )}

      {/* Tab: 10 Tahapan Produksi */}
      {activeTab === 'produksi_tahapan' && detail && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Progres 10 Tahapan Produksi ({header?.nomor_produksi})</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Urutan</th>
                  <th className="px-4 py-2.5">Nama Tahapan</th>
                  <th className="px-4 py-2.5 text-right">Unit Masuk</th>
                  <th className="px-4 py-2.5 text-right">Unit Selesai</th>
                  <th className="px-4 py-2.5 text-right">Unit Cacat</th>
                  <th className="px-4 py-2.5 text-right">Masih di Tahap</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-center">Aksi Cepat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {detail.tahapan.map((t: any) => {
                  const inProcess = Math.max(0, Number(t.unit_masuk) - Number(t.unit_selesai) - Number(t.unit_cacat));
                  return (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono">{t.urutan_tahapan}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{t.nama_tahapan}</td>
                      <td className="px-4 py-2.5 text-right">
                        <input
                          type="number"
                          disabled={isFinished || !canEdit}
                          defaultValue={t.unit_masuk}
                          onBlur={(e) => {
                            const v = Number(e.target.value);
                            if (v !== t.unit_masuk) handleUpdateTahap(t, { unit_masuk: v });
                          }}
                          className="w-20 px-2 py-1 border border-slate-200 rounded text-right tabular-nums"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <input
                          type="number"
                          disabled={isFinished || !canEdit}
                          defaultValue={t.unit_selesai}
                          onBlur={(e) => {
                            const v = Number(e.target.value);
                            if (v !== t.unit_selesai) handleUpdateTahap(t, { unit_selesai: v });
                          }}
                          className="w-20 px-2 py-1 border border-slate-200 rounded text-right tabular-nums"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <input
                          type="number"
                          disabled={isFinished || !canEdit}
                          defaultValue={t.unit_cacat}
                          onBlur={(e) => {
                            const v = Number(e.target.value);
                            if (v !== t.unit_cacat) handleUpdateTahap(t, { unit_cacat: v });
                          }}
                          className="w-16 px-2 py-1 border border-slate-200 rounded text-right tabular-nums"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-mono-num font-semibold text-amber-700">
                        {formatAngka(inProcess, 0)}
                      </td>
                      <td className="px-4 py-2.5"><StatusText status={t.status_proses} /></td>
                      <td className="px-4 py-2.5 text-center">
                        {!isFinished && canEdit && (
                          <select
                            value={t.status_proses}
                            onChange={(e) => handleUpdateTahap(t, { status_proses: e.target.value, tanggal_selesai: e.target.value === 'selesai' ? todayISO() : null })}
                            className="px-2 py-1 border border-slate-300 rounded bg-white text-[11px]"
                          >
                            <option value="menunggu">Menunggu</option>
                            <option value="berjalan">Berjalan</option>
                            <option value="selesai">Selesai</option>
                          </select>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Pemakaian Bahan Baku */}
      {activeTab === 'produksi_bahan' && detail && (
        <div className="space-y-5">
          {!isFinished && canTambah && (
            <form onSubmit={handleAddBahan} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
              <h2 className="text-sm font-semibold text-slate-900">Catat Pemakaian Bahan Baku (Otomatis Kurangi Stok & Jurnal BDP)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={bahanForm.tanggal_pemakaian}
                    onChange={(e) => setBahanForm({ ...bahanForm, tanggal_pemakaian: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Tahapan</label>
                  <select
                    value={bahanForm.urutan_tahapan}
                    onChange={(e) => setBahanForm({ ...bahanForm, urutan_tahapan: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {TAHAPAN_NAMES.map((t, i) => (
                      <option key={i} value={i + 1}>{t}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-700 mb-1">Bahan Baku</label>
                  <select
                    required
                    value={bahanForm.barang_id}
                    onChange={(e) => setBahanForm({ ...bahanForm, barang_id: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Pilih Bahan Baku --</option>
                    {bahanBakuList.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.kode_barang} - {b.nama_barang} (Stok: {b.stok_saat_ini} {b.satuan})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Jumlah Pakai</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={bahanForm.jumlah_pemakaian}
                    onChange={(e) => setBahanForm({ ...bahanForm, jumlah_pemakaian: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button type="submit" className="px-4 py-2 bg-[#0F294A] text-white font-semibold rounded-lg">
                  Catat Pemakaian Bahan Baku
                </button>
              </div>
            </form>
          )}

          <DataTable
            title={`Pemakaian Bahan Baku - ${header?.nomor_produksi}`}
            data={detail.pemakaian_bahan}
            columns={[
              { key: 'tanggal_pemakaian', header: 'Tanggal', render: (r) => formatTanggal(r.tanggal_pemakaian), exportFormat: 'tanggal' },
              { key: 'urutan_tahapan', header: 'Tahap', render: (r) => TAHAPAN_NAMES[r.urutan_tahapan - 1] || r.urutan_tahapan },
              { key: 'kode_barang', header: 'Kode' },
              { key: 'nama_barang', header: 'Nama Bahan Baku' },
              { key: 'jumlah_pemakaian', header: 'Qty', align: 'right', render: (r) => `${formatAngka(r.jumlah_pemakaian)} ${r.satuan}`, exportFormat: 'angka' },
              { key: 'harga_satuan', header: 'Harga Satuan', align: 'right', render: (r) => formatRupiah(r.harga_satuan), exportFormat: 'rupiah' },
              { key: 'total_biaya', header: 'Total Biaya', align: 'right', render: (r) => formatRupiah(r.total_biaya), exportFormat: 'rupiah' },
              { key: 'nomor_jurnal', header: 'No. Jurnal' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="pemakaian_bahan_baku"
          />
        </div>
      )}

      {/* Tab: Biaya Tenaga Kerja */}
      {activeTab === 'produksi_tk' && detail && (
        <div className="space-y-5">
          {!isFinished && canTambah && (
            <form onSubmit={(e) => handleAddBiaya('tenaga_kerja', e)} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
              <h2 className="text-sm font-semibold text-slate-900">Input Biaya Tenaga Kerja Langsung (Jam Kerja × Tarif)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Tanggal</label>
                  <input type="date" required value={tkForm.tanggal_biaya} onChange={(e) => setTkForm({ ...tkForm, tanggal_biaya: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Tahapan</label>
                  <select value={tkForm.urutan_tahapan} onChange={(e) => setTkForm({ ...tkForm, urutan_tahapan: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    {TAHAPAN_NAMES.map((t, i) => <option key={i} value={i + 1}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Jam Kerja</label>
                  <input type="number" step="0.5" min="0.5" required value={tkForm.jam_kerja} onChange={(e) => setTkForm({ ...tkForm, jam_kerja: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Tarif / Jam (Rp)</label>
                  <input type="number" min="0" required value={tkForm.tarif} onChange={(e) => setTkForm({ ...tkForm, tarif: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div className="flex flex-col justify-end">
                  <div className="text-xs text-slate-500 mb-1">Total: <strong className="text-[#0F294A] font-mono-num">{formatRupiah(tkForm.jam_kerja * tkForm.tarif)}</strong></div>
                  <button type="submit" className="px-4 py-2 bg-[#0F294A] text-white font-semibold rounded-lg">Simpan Biaya TK</button>
                </div>
              </div>
            </form>
          )}

          <DataTable
            title={`Biaya Tenaga Kerja Langsung - ${header?.nomor_produksi}`}
            data={detail.biaya_produksi.filter((b: any) => b.kategori_biaya === 'tenaga_kerja')}
            columns={[
              { key: 'tanggal_biaya', header: 'Tanggal', render: (r) => formatTanggal(r.tanggal_biaya), exportFormat: 'tanggal' },
              { key: 'nama_tahapan', header: 'Tahapan' },
              { key: 'jam_kerja', header: 'Jam Kerja', align: 'right', render: (r) => formatAngka(r.jam_kerja), exportFormat: 'angka' },
              { key: 'tarif', header: 'Tarif/Jam', align: 'right', render: (r) => formatRupiah(r.tarif), exportFormat: 'rupiah' },
              { key: 'total_biaya', header: 'Total Biaya', align: 'right', render: (r) => formatRupiah(r.total_biaya), exportFormat: 'rupiah' },
              { key: 'nomor_jurnal', header: 'No. Jurnal' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="biaya_tenaga_kerja"
          />
        </div>
      )}

      {/* Tab: Biaya Overhead Pabrik (BOP) */}
      {activeTab === 'produksi_bop' && detail && (
        <div className="space-y-5">
          {!isFinished && canTambah && (
            <form onSubmit={(e) => handleAddBiaya('bop', e)} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
              <h2 className="text-sm font-semibold text-slate-900">Input Biaya Overhead Pabrik (Listrik, Penyusutan, Pemeliharaan)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Tanggal</label>
                  <input type="date" required value={bopForm.tanggal_biaya} onChange={(e) => setBopForm({ ...bopForm, tanggal_biaya: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Tahapan</label>
                  <select value={bopForm.urutan_tahapan} onChange={(e) => setBopForm({ ...bopForm, urutan_tahapan: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    {TAHAPAN_NAMES.map((t, i) => <option key={i} value={i + 1}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Jenis Overhead</label>
                  <select value={bopForm.jenis_overhead} onChange={(e) => setBopForm({ ...bopForm, jenis_overhead: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    <option value="Listrik">Listrik Pabrik</option>
                    <option value="Penyusutan Mesin">Penyusutan Mesin</option>
                    <option value="Pemeliharaan Mesin">Pemeliharaan Mesin</option>
                    <option value="BOP Lainnya">Biaya Overhead Lainnya</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Dasar Alokasi</label>
                  <select value={bopForm.dasar_alokasi} onChange={(e) => setBopForm({ ...bopForm, dasar_alokasi: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    <option value="Jam Mesin">Jam Mesin</option>
                    <option value="Jam Tenaga Kerja">Jam Tenaga Kerja</option>
                    <option value="Jumlah Unit">Jumlah Unit</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Nilai Dasar & Tarif</label>
                  <div className="flex gap-1.5">
                    <input type="number" step="0.1" min="0.1" value={bopForm.nilai_dasar_alokasi} onChange={(e) => setBopForm({ ...bopForm, nilai_dasar_alokasi: Number(e.target.value) })} className="w-1/2 px-2 py-2 border border-slate-300 rounded-lg" />
                    <input type="number" min="0" value={bopForm.tarif} onChange={(e) => setBopForm({ ...bopForm, tarif: Number(e.target.value) })} className="w-1/2 px-2 py-2 border border-slate-300 rounded-lg" />
                  </div>
                </div>
                <div className="flex flex-col justify-end">
                  <div className="text-xs text-slate-500 mb-1">Total: <strong className="text-[#0F294A] font-mono-num">{formatRupiah(bopForm.nilai_dasar_alokasi * bopForm.tarif)}</strong></div>
                  <button type="submit" className="px-4 py-2 bg-[#0F294A] text-white font-semibold rounded-lg">Simpan BOP</button>
                </div>
              </div>
            </form>
          )}

          <DataTable
            title={`Biaya Overhead Pabrik (BOP) - ${header?.nomor_produksi}`}
            data={detail.biaya_produksi.filter((b: any) => b.kategori_biaya === 'bop')}
            columns={[
              { key: 'tanggal_biaya', header: 'Tanggal', render: (r) => formatTanggal(r.tanggal_biaya), exportFormat: 'tanggal' },
              { key: 'nama_tahapan', header: 'Tahapan' },
              { key: 'jenis_overhead', header: 'Jenis Overhead' },
              { key: 'dasar_alokasi', header: 'Dasar Alokasi' },
              { key: 'nilai_dasar_alokasi', header: 'Nilai Dasar', align: 'right', render: (r) => formatAngka(r.nilai_dasar_alokasi), exportFormat: 'angka' },
              { key: 'tarif', header: 'Tarif', align: 'right', render: (r) => formatRupiah(r.tarif), exportFormat: 'rupiah' },
              { key: 'total_biaya', header: 'Total BOP', align: 'right', render: (r) => formatRupiah(r.total_biaya), exportFormat: 'rupiah' },
              { key: 'nomor_jurnal', header: 'No. Jurnal' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="biaya_overhead_pabrik"
          />
        </div>
      )}

      {/* Tab: Perhitungan HPP & BDP Akhir */}
      {(activeTab === 'produksi_hpp' || activeTab === 'produksi_bdp') && detail && costingEdit && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form onSubmit={handleSaveCosting} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
              <h2 className="text-sm font-semibold text-slate-900">Input Realisasi & Tingkat Penyelesaian BDP Akhir</h2>
              <p className="text-slate-500">
                Sistem menghitung unit ekuivalen per unsur biaya agar produk yang belum selesai tidak langsung dibebankan 100% ke HPP selesai.
              </p>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Unit Selesai</label>
                  <input type="number" disabled={isFinished || !canEdit} value={costingEdit.realisasi_produksi} onChange={(e) => setCostingEdit({ ...costingEdit, realisasi_produksi: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Unit Cacat</label>
                  <input type="number" disabled={isFinished || !canEdit} value={costingEdit.jumlah_cacat} onChange={(e) => setCostingEdit({ ...costingEdit, jumlah_cacat: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Unit BDP Akhir</label>
                  <input type="number" disabled={isFinished || !canEdit} value={costingEdit.jumlah_bdp_akhir} onChange={(e) => setCostingEdit({ ...costingEdit, jumlah_bdp_akhir: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">% Selesai Bahan</label>
                  <input type="number" min="0" max="100" disabled={isFinished || !canEdit} value={costingEdit.tingkat_selesai_bahan} onChange={(e) => setCostingEdit({ ...costingEdit, tingkat_selesai_bahan: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">% Selesai TK</label>
                  <input type="number" min="0" max="100" disabled={isFinished || !canEdit} value={costingEdit.tingkat_selesai_tk} onChange={(e) => setCostingEdit({ ...costingEdit, tingkat_selesai_tk: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">% Selesai BOP</label>
                  <input type="number" min="0" max="100" disabled={isFinished || !canEdit} value={costingEdit.tingkat_selesai_bop} onChange={(e) => setCostingEdit({ ...costingEdit, tingkat_selesai_bop: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>

              {!isFinished && canEdit && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
                  <button type="submit" className="px-4 py-2 bg-[#0F294A] text-white font-semibold rounded-lg">
                    Hitung Ulang Unit Ekuivalen & HPP
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmFinish(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 text-white font-semibold rounded-lg hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Selesaikan & Masuk Gudang
                  </button>
                </div>
              )}
            </form>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 text-xs space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">Hasil Perhitungan Process Costing</h2>
              {detail.detail_produk.map((dp: any) => (
                <div key={dp.id} className="space-y-3">
                  <div className="flex justify-between items-center pb-2 border-b border-slate-200">
                    <span className="font-semibold text-slate-900">{dp.nama_barang}</span>
                    <span className="font-mono font-bold text-sm text-[#0F294A]">HPP / Unit: {formatRupiah(dp.hpp_per_unit)}</span>
                  </div>
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-y border-slate-200 text-slate-600">
                        <th className="py-2 px-3 text-left">Unsur Biaya</th>
                        <th className="py-2 px-3 text-right">Unit Selesai</th>
                        <th className="py-2 px-3 text-right">BDP Akhir × %</th>
                        <th className="py-2 px-3 text-right">Unit Ekuivalen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="py-2 px-3">Bahan Baku Langsung</td>
                        <td className="py-2 px-3 text-right tabular-nums">{formatAngka(dp.realisasi_produksi)}</td>
                        <td className="py-2 px-3 text-right tabular-nums">{formatAngka(dp.jumlah_bdp_akhir)} × {dp.tingkat_selesai_bahan}%</td>
                        <td className="py-2 px-3 text-right tabular-nums font-semibold">{formatAngka(dp.unit_ekuivalen_bahan)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3">Tenaga Kerja Langsung</td>
                        <td className="py-2 px-3 text-right tabular-nums">{formatAngka(dp.realisasi_produksi)}</td>
                        <td className="py-2 px-3 text-right tabular-nums">{formatAngka(dp.jumlah_bdp_akhir)} × {dp.tingkat_selesai_tk}%</td>
                        <td className="py-2 px-3 text-right tabular-nums font-semibold">{formatAngka(dp.unit_ekuivalen_tk)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3">Biaya Overhead Pabrik (BOP)</td>
                        <td className="py-2 px-3 text-right tabular-nums">{formatAngka(dp.realisasi_produksi)}</td>
                        <td className="py-2 px-3 text-right tabular-nums">{formatAngka(dp.jumlah_bdp_akhir)} × {dp.tingkat_selesai_bop}%</td>
                        <td className="py-2 px-3 text-right tabular-nums font-semibold">{formatAngka(dp.unit_ekuivalen_bop)}</td>
                      </tr>
                    </tbody>
                  </table>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <p className="text-[11px] text-slate-500">BDP Awal</p>
                      <p className="font-bold font-mono-num mt-0.5">{formatRupiah(dp.bdp_awal_nilai)}</p>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <p className="text-[11px] text-slate-500">Total Biaya Periode</p>
                      <p className="font-bold font-mono-num mt-0.5">{formatRupiah(header.total_biaya_produksi)}</p>
                    </div>
                    <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200">
                      <p className="text-[11px] text-emerald-700">Nilai Produk Selesai</p>
                      <p className="font-bold font-mono-num text-emerald-800 mt-0.5">{formatRupiah(dp.total_hpp_selesai)}</p>
                    </div>
                    <div className="p-3 bg-amber-50 rounded-lg border border-amber-200">
                      <p className="text-[11px] text-amber-700">Saldo BDP Akhir</p>
                      <p className="font-bold font-mono-num text-amber-800 mt-0.5">{formatRupiah(dp.nilai_bdp_akhir)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal Buat Produksi Baru */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Buat Batch Produksi Baru (Process Costing 10 Tahapan)">
        <form onSubmit={handleCreateProd} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nomor Produksi</label>
              <input required value={newProd.nomor_produksi} onChange={(e) => setNewProd({ ...newProd, nomor_produksi: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tanggal Mulai</label>
              <input type="date" required value={newProd.tanggal_mulai} onChange={(e) => setNewProd({ ...newProd, tanggal_mulai: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Produk Jadi yang Diproduksi</label>
              <select
                required
                value={newProd.produk_items[0].barang_jadi_id}
                onChange={(e) => {
                  const next = [...newProd.produk_items];
                  next[0].barang_jadi_id = e.target.value;
                  setNewProd({ ...newProd, produk_items: next });
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Pilih Produk Jadi --</option>
                {barangJadiList.map((b) => (
                  <option key={b.id} value={b.id}>{b.kode_barang} - {b.nama_barang}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Target Produksi (Unit)</label>
              <input
                type="number"
                required
                min="1"
                value={newProd.produk_items[0].target_produksi}
                onChange={(e) => {
                  const next = [...newProd.produk_items];
                  next[0].target_produksi = Number(e.target.value);
                  setNewProd({ ...newProd, produk_items: next });
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nilai BDP Awal (Bawaan Bulan Lalu, Rp)</label>
              <input
                type="number"
                min="0"
                value={newProd.produk_items[0].bdp_awal_nilai}
                onChange={(e) => {
                  const next = [...newProd.produk_items];
                  next[0].bdp_awal_nilai = Number(e.target.value);
                  setNewProd({ ...newProd, produk_items: next });
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 border border-slate-300 rounded-lg">Batal</button>
            <button type="submit" className="px-5 py-2 bg-[#0F294A] text-white font-semibold rounded-lg">Buat Batch Produksi</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmFinish}
        danger={false}
        title="Selesaikan Produksi & Transfer ke Barang Jadi?"
        message="Produk selesai akan dimasukkan ke persediaan gudang barang jadi dan jurnal pemindahan BDP ke Persediaan Barang Jadi akan diposting secara otomatis."
        confirmLabel="Ya, Selesaikan Produksi"
        onConfirm={handleFinishProd}
        onCancel={() => setConfirmFinish(false)}
      />
    </div>
  );
}
