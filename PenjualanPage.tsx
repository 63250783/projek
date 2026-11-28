import React, { useEffect, useState } from 'react';
import { CreditCard, Eye, Plus, Printer, Trash2, Truck } from 'lucide-react';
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

export function PenjualanPage({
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
  const perm = permissions.find((p) => p.modul === 'penjualan');
  const canTambah = user?.peran === 'Admin' || perm?.dapat_tambah === 1;
  const canEdit = user?.peran === 'Admin' || perm?.dapat_edit === 1;
  const canHapus = user?.peran === 'Admin' || perm?.dapat_hapus === 1;

  const [rows, setRows] = useState<any[]>([]);
  const [pelangganList, setPelangganList] = useState<any[]>([]);
  const [barangJadiList, setBarangJadiList] = useState<any[]>([]);
  const [akunKasList, setAkunKasList] = useState<any[]>([]);
  const [selectedDetail, setSelectedDetail] = useState<any>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<any>(null);
  const [shipTarget, setShipTarget] = useState<any>(null);
  const [confirmDel, setConfirmDel] = useState<any>(null);
  const [filterStatus, setFilterStatus] = useState('semua');

  const [form, setForm] = useState({
    nomor_penjualan: `PJ-${todayISO().slice(2, 7).replace('-', '')}-${Date.now().toString().slice(-3)}`,
    tanggal_pesanan: todayISO(),
    tanggal_jatuh_tempo: '',
    pelanggan_id: '',
    kanal_penjualan: activeTab === 'penjualan_shopee' ? 'Shopee' : 'WhatsApp',
    tipe_pesanan: 'grosir',
    skema_pembayaran: 'dp_50',
    bayar_sekarang: 0,
    metode_bayar_awal: 'transfer',
    keterangan: '',
    items: [{ barang_id: '', jumlah: 1, harga_jual: 0 }],
  });

  const [payForm, setPayForm] = useState({
    tanggal_bayar: todayISO(),
    jenis_pembayaran: 'pelunasan',
    metode_bayar: 'transfer',
    jumlah_bayar: 0,
    akun_kas_id: '',
    keterangan: '',
  });

  const [shipForm, setShipForm] = useState({
    tanggal_pengiriman: todayISO(),
    tanggal_penyerahan: todayISO(),
    nomor_resi: '',
    jasa_pengiriman: 'JNE Trucking',
    status_pengiriman: 'dikirim',
  });

  const loadAll = async () => {
    try {
      const [pj, plg, brg, ak] = await Promise.all([
        api.get('/api/penjualan'),
        api.get('/api/pelanggan'),
        api.get('/api/barang'),
        api.get('/api/akun'),
      ]);
      setRows(pj);
      setPelangganList(plg.filter((p: any) => p.status_aktif));
      setBarangJadiList(brg.filter((b: any) => b.jenis_barang === 'barang_jadi' && b.status_aktif));
      setAkunKasList(ak.filter((a: any) => a.kode_akun === '1-1100' || a.kode_akun === '1-1200'));
      if (pj.length > 0 && activeTab === 'penjualan_detail' && !selectedDetail) {
        const det = await api.get(`/api/penjualan/${pj[0].id}`);
        setSelectedDetail(det);
      }
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const makeFreshSaleForm = (tab = activeTab) => {
    const isShopee = tab === 'penjualan_shopee';
    return {
      nomor_penjualan: `PJ-${isShopee ? 'SHP' : 'WA'}-${todayISO().slice(2, 7).replace('-', '')}-${Date.now().toString().slice(-3)}`,
      tanggal_pesanan: todayISO(),
      tanggal_jatuh_tempo: '',
      pelanggan_id: '',
      kanal_penjualan: isShopee ? 'Shopee' : 'WhatsApp',
      tipe_pesanan: isShopee ? 'satuan' : 'grosir',
      skema_pembayaran: isShopee ? 'penuh' : 'dp_50',
      bayar_sekarang: 0,
      metode_bayar_awal: 'transfer',
      keterangan: '',
      items: [{ barang_id: '', jumlah: 1, harga_jual: 0 }],
    };
  };

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      kanal_penjualan: activeTab === 'penjualan_shopee' ? 'Shopee' : activeTab === 'penjualan_whatsapp' ? 'WhatsApp' : prev.kanal_penjualan,
      tipe_pesanan: activeTab === 'penjualan_shopee' ? 'satuan' : activeTab === 'penjualan_whatsapp' ? 'grosir' : prev.tipe_pesanan,
      skema_pembayaran: activeTab === 'penjualan_shopee' ? 'penuh' : activeTab === 'penjualan_whatsapp' ? 'dp_50' : prev.skema_pembayaran,
    }));
    loadAll();
  }, [activeTab]);

  const openDetail = async (id: number) => {
    try {
      const det = await api.get(`/api/penjualan/${id}`);
      setSelectedDetail(det);
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const totalOrder = form.items.reduce((s, it) => s + Number(it.jumlah || 0) * Number(it.harga_jual || 0), 0);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payNow =
        form.skema_pembayaran === 'dp_50'
          ? Math.round(totalOrder * 0.5)
          : form.skema_pembayaran === 'penuh'
            ? totalOrder
            : Number(form.bayar_sekarang || 0);

      const res = await api.post('/api/penjualan', {
        ...form,
        pelanggan_id: Number(form.pelanggan_id),
        bayar_sekarang: payNow,
        items: form.items.map((it) => ({
          barang_id: Number(it.barang_id),
          jumlah: Number(it.jumlah),
          harga_jual: Number(it.harga_jual),
        })),
      });
      onToast('Pesanan penjualan disimpan. Pembayaran awal dicatat ke Uang Muka Pelanggan hingga barang dikirim.');
      setCreateOpen(false);
      setForm(makeFreshSaleForm(activeTab));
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
      await api.post(`/api/penjualan/${payTarget.id}/bayar`, payForm);
      onToast('Pembayaran penjualan tercatat dan jurnal kas terbentuk.');
      setPayTarget(null);
      await loadAll();
      if (selectedDetail?.header?.id === payTarget.id) openDetail(payTarget.id);
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleShipSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shipTarget) return;
    try {
      await api.post(`/api/penjualan/${shipTarget.id}/kirim`, shipForm);
      onToast('Pengiriman tercatat! Stok barang jadi berkurang dan pendapatan + HPP telah diakui dalam jurnal.');
      setShipTarget(null);
      await loadAll();
      if (selectedDetail?.header?.id === shipTarget.id) openDetail(shipTarget.id);
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleDelete = async () => {
    if (!confirmDel) return;
    try {
      await api.delete(`/api/penjualan/${confirmDel.id}`);
      onToast('Draft penjualan dihapus.');
      setConfirmDel(null);
      loadAll();
    } catch (err: any) {
      onToast(err.message, 'error');
      setConfirmDel(null);
    }
  };

  const displayRows = rows.filter((r) => {
    if (activeTab === 'penjualan_shopee' && r.kanal_penjualan !== 'Shopee') return false;
    if (activeTab === 'penjualan_whatsapp' && r.kanal_penjualan !== 'WhatsApp') return false;
    if (activeTab === 'penjualan_piutang' && (r.pendapatan_diakui !== 1 || Number(r.sisa_tagihan) <= 0)) return false;
    if (activeTab === 'penjualan_pembayaran' && Number(r.sisa_tagihan) <= 0) return false;
    if (activeTab === 'penjualan_pengiriman' && r.status_pengiriman === 'diterima' && filterStatus === 'semua') return true;
    if (filterStatus !== 'semua' && r.status_pembayaran !== filterStatus) return false;
    return true;
  });

  const tabTitles: Record<string, string> = {
    penjualan_transaksi: 'Transaksi Penjualan (Shopee & WhatsApp)',
    penjualan_detail: 'Detail & Nota Penjualan',
    penjualan_pembayaran: 'Pembayaran & Pelunasan Penjualan',
    penjualan_shopee: 'Penjualan Kanal Shopee',
    penjualan_whatsapp: 'Penjualan Kanal WhatsApp (Satuan & Grosir DP 50%)',
    penjualan_piutang: 'Daftar Piutang Pelanggan',
    penjualan_pengiriman: 'Pengiriman & Pengakuan Pendapatan',
    penjualan_riwayat: 'Riwayat Penjualan',
  };

  const columns: ColumnDef[] = [
    { key: 'tanggal_pesanan', header: 'Tanggal', render: (r) => formatTanggal(r.tanggal_pesanan), exportFormat: 'tanggal' },
    { key: 'nomor_penjualan', header: 'No. Penjualan' },
    { key: 'kanal_penjualan', header: 'Kanal' },
    { key: 'nama_pelanggan', header: 'Pelanggan' },
    { key: 'skema_pembayaran', header: 'Skema', render: (r) => r.skema_pembayaran.replace('_', ' ').toUpperCase() },
    { key: 'total_penjualan', header: 'Total', align: 'right', render: (r) => formatRupiah(r.total_penjualan), exportFormat: 'rupiah' },
    { key: 'total_dibayar', header: 'Dibayar', align: 'right', render: (r) => formatRupiah(r.total_dibayar), exportFormat: 'rupiah' },
    { key: 'sisa_tagihan', header: 'Sisa', align: 'right', render: (r) => formatRupiah(r.sisa_tagihan), exportFormat: 'rupiah' },
    { key: 'status_pembayaran', header: 'Bayar', render: (r) => <StatusText status={r.status_pembayaran} /> },
    {
      key: 'status_pengiriman',
      header: 'Kirim & Akui',
      render: (r) => (
        <div className="space-y-0.5">
          <StatusText status={r.status_pengiriman} />
          <p className="text-[10px] text-slate-500">{r.pendapatan_diakui ? 'Pendapatan Diakui' : 'Uang Muka'}</p>
        </div>
      ),
    },
    {
      key: '_actions',
      header: 'Aksi',
      align: 'center',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <button type="button" onClick={() => openDetail(r.id)} className="p-1.5 rounded text-slate-600 hover:bg-slate-100" title="Detail">
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canEdit && r.pendapatan_diakui === 0 && (
            <button
              type="button"
              onClick={() => {
                setShipTarget(r);
                setShipForm({
                  tanggal_pengiriman: todayISO(),
                  tanggal_penyerahan: todayISO(),
                  nomor_resi: '',
                  jasa_pengiriman: r.kanal_penjualan === 'Shopee' ? 'SPX Express' : 'JNE Trucking',
                  status_pengiriman: 'dikirim',
                });
              }}
              className="p-1.5 rounded text-[#0F294A] hover:bg-slate-100"
              title="Kirim Barang & Akui Pendapatan"
            >
              <Truck className="w-3.5 h-3.5" />
            </button>
          )}
          {canEdit && Number(r.sisa_tagihan) > 0 && (
            <button
              type="button"
              onClick={() => {
                setPayTarget(r);
                setPayForm({
                  tanggal_bayar: todayISO(),
                  jenis_pembayaran: r.pendapatan_diakui ? 'pelunasan' : 'dp',
                  metode_bayar: 'transfer',
                  jumlah_bayar: Number(r.sisa_tagihan),
                  akun_kas_id: akunKasList[1]?.id || akunKasList[0]?.id || '',
                  keterangan: `Pembayaran ${r.nomor_penjualan}`,
                });
              }}
              className="p-1.5 rounded text-emerald-700 hover:bg-emerald-50"
              title="Terima Pembayaran"
            >
              <CreditCard className="w-3.5 h-3.5" />
            </button>
          )}
          {canHapus && r.pendapatan_diakui === 0 && Number(r.total_dibayar) === 0 && (
            <button type="button" onClick={() => setConfirmDel(r)} className="p-1.5 rounded text-slate-400 hover:text-red-700" title="Hapus Draft">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#0F294A]">{tabTitles[activeTab] || 'Modul Penjualan'}</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Penjualan kanal Shopee & WhatsApp (satuan/grosir DP 50%) dengan pemisahan Uang Muka Pelanggan dan Pengakuan Pendapatan + HPP saat penyerahan
        </p>
      </div>

      {activeTab === 'penjualan_detail' && selectedDetail && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 print-container">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div className="flex items-center gap-3">
              <CompanyLogo logoUrl={company.logo_url} name={company.nama_perusahaan} className="w-12 h-12" />
              <div>
                <h2 className="text-base font-bold text-[#0F294A]">INVOICE / NOTA PENJUALAN</h2>
                <p className="text-xs text-slate-600">{company.nama_perusahaan}</p>
              </div>
            </div>
            <div className="text-right text-xs space-y-0.5">
              <p className="font-mono font-bold text-sm">{selectedDetail.header.nomor_penjualan}</p>
              <p>Tanggal Pesanan: {formatTanggal(selectedDetail.header.tanggal_pesanan)}</p>
              <p>Kanal: <strong>{selectedDetail.header.kanal_penjualan}</strong> ({selectedDetail.header.tipe_pesanan})</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 text-xs border-b border-slate-100">
            <div>
              <p className="text-slate-500">Pelanggan</p>
              <p className="font-semibold text-slate-900">{selectedDetail.header.nama_pelanggan}</p>
              <p className="text-slate-600">{selectedDetail.header.alamat_pelanggan} · {selectedDetail.header.telp_pelanggan}</p>
            </div>
            <div className="sm:text-right">
              <p className="text-slate-500">Pengiriman & Pengakuan Pendapatan</p>
              <p className="font-semibold text-slate-900">
                {selectedDetail.header.jasa_pengiriman || 'Belum dikirim'} {selectedDetail.header.nomor_resi ? `(${selectedDetail.header.nomor_resi})` : ''}
              </p>
              <p className="text-slate-600">
                {selectedDetail.header.pendapatan_diakui ? `Diakui tgl ${formatTanggal(selectedDetail.header.tanggal_penyerahan)}` : 'Belum diakui (Uang Muka)'}
              </p>
            </div>
          </div>

          <table className="w-full text-xs my-4 border-collapse">
            <thead>
              <tr className="bg-slate-50 border-y border-slate-200 text-slate-600">
                <th className="py-2 px-3 text-left">Produk</th>
                <th className="py-2 px-3 text-right">Qty</th>
                <th className="py-2 px-3 text-right">Harga Jual</th>
                <th className="py-2 px-3 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {selectedDetail.items.map((it: any) => (
                <tr key={it.id}>
                  <td className="py-2 px-3">{it.kode_barang} - {it.nama_barang}</td>
                  <td className="py-2 px-3 text-right tabular-nums">{formatAngka(it.jumlah)} {it.satuan}</td>
                  <td className="py-2 px-3 text-right tabular-nums font-mono-num">{formatRupiah(it.harga_jual)}</td>
                  <td className="py-2 px-3 text-right tabular-nums font-mono-num font-semibold">{formatRupiah(it.subtotal)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-slate-200 font-semibold">
              <tr>
                <td colSpan={3} className="py-2 px-3 text-right">Total Tagihan</td>
                <td className="py-2 px-3 text-right font-mono-num">{formatRupiah(selectedDetail.header.total_penjualan)}</td>
              </tr>
              <tr>
                <td colSpan={3} className="py-1 px-3 text-right font-normal text-slate-600">Total Dibayar</td>
                <td className="py-1 px-3 text-right font-mono-num text-emerald-700">{formatRupiah(selectedDetail.header.total_dibayar)}</td>
              </tr>
              <tr>
                <td colSpan={3} className="py-1 px-3 text-right font-normal text-slate-600">Sisa Tagihan</td>
                <td className="py-1 px-3 text-right font-mono-num text-amber-700">{formatRupiah(selectedDetail.header.sisa_tagihan)}</td>
              </tr>
            </tfoot>
          </table>

          <div className="flex justify-end no-print">
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F294A] text-white text-xs font-medium rounded-lg">
              <Printer className="w-3.5 h-3.5" />
              Cetak Invoice
            </button>
          </div>
        </div>
      )}

      <DataTable
        title={tabTitles[activeTab] || 'Daftar Penjualan'}
        data={displayRows}
        columns={columns}
        company={company}
        preparerName={user.nama_lengkap}
        exportFilename="laporan_penjualan"
        filters={
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="semua">Semua Status Bayar</option>
            <option value="lunas">Lunas</option>
            <option value="dp_diterima">DP 50% Diterima</option>
            <option value="sebagian">Sebagian</option>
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
              Input Penjualan
            </button>
          ) : undefined
        }
      />

      {/* Modal Detail Cepat */}
      <Modal
        open={Boolean(selectedDetail) && activeTab !== 'penjualan_detail'}
        onClose={() => setSelectedDetail(null)}
        title={`Detail Penjualan ${selectedDetail?.header?.nomor_penjualan || ''}`}
        maxWidth="max-w-3xl"
      >
        {selectedDetail && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
              <div><p className="text-slate-500">Pelanggan</p><p className="font-semibold">{selectedDetail.header.nama_pelanggan}</p></div>
              <div><p className="text-slate-500">Kanal / Tipe</p><p className="font-semibold">{selectedDetail.header.kanal_penjualan} ({selectedDetail.header.tipe_pesanan})</p></div>
              <div><p className="text-slate-500">Status Akui</p><p className="font-semibold">{selectedDetail.header.pendapatan_diakui ? 'Pendapatan Diakui' : 'Belum Diakui'}</p></div>
              <div><p className="text-slate-500">HPP Total</p><p className="font-mono-num font-semibold">{formatRupiah(selectedDetail.header.total_hpp)}</p></div>
            </div>
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-slate-50 border-y border-slate-200">
                  <th className="py-2 px-3 text-left">Produk</th>
                  <th className="py-2 px-3 text-right">Qty</th>
                  <th className="py-2 px-3 text-right">Harga</th>
                  <th className="py-2 px-3 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedDetail.items.map((it: any) => (
                  <tr key={it.id}>
                    <td className="py-2 px-3">{it.nama_barang}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{formatAngka(it.jumlah)} {it.satuan}</td>
                    <td className="py-2 px-3 text-right font-mono-num">{formatRupiah(it.harga_jual)}</td>
                    <td className="py-2 px-3 text-right font-mono-num font-semibold">{formatRupiah(it.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {selectedDetail.payments.length > 0 && (
              <div>
                <p className="font-semibold mb-1">Riwayat Pembayaran:</p>
                {selectedDetail.payments.map((p: any) => (
                  <div key={p.id} className="flex justify-between py-1 border-b border-slate-100">
                    <span>{formatTanggal(p.tanggal_bayar)} · {p.jenis_pembayaran.toUpperCase()} ({p.nama_akun})</span>
                    <span className="font-mono-num font-semibold text-emerald-700">{formatRupiah(p.jumlah_bayar)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal Input Penjualan */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Input Transaksi Penjualan (Shopee & WhatsApp)" maxWidth="max-w-3xl">
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nomor Penjualan</label>
              <input required value={form.nomor_penjualan} onChange={(e) => setForm({ ...form, nomor_penjualan: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tanggal Pesanan</label>
              <input type="date" required value={form.tanggal_pesanan} onChange={(e) => setForm({ ...form, tanggal_pesanan: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Pelanggan</label>
              <select required value={form.pelanggan_id} onChange={(e) => setForm({ ...form, pelanggan_id: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="">-- Pilih Pelanggan --</option>
                {pelangganList.map((p) => (
                  <option key={p.id} value={p.id}>{p.nama_pelanggan} ({p.kanal_utama})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kanal Penjualan</label>
              <select
                value={form.kanal_penjualan}
                onChange={(e) =>
                  setForm({
                    ...form,
                    kanal_penjualan: e.target.value,
                    tipe_pesanan: e.target.value === 'Shopee' ? 'satuan' : form.tipe_pesanan,
                    skema_pembayaran: e.target.value === 'Shopee' ? 'penuh' : form.skema_pembayaran,
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Shopee">Shopee</option>
                <option value="WhatsApp">WhatsApp</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tipe Pesanan</label>
              <select value={form.tipe_pesanan} onChange={(e) => setForm({ ...form, tipe_pesanan: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="satuan">Satuan / Ritel</option>
                <option value="grosir">Grosir</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Skema Pembayaran</label>
              <select value={form.skema_pembayaran} onChange={(e) => setForm({ ...form, skema_pembayaran: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="penuh">Pembayaran Penuh (Transfer)</option>
                <option value="dp_50">Uang Muka DP 50% (Grosir WA)</option>
                <option value="cod">COD (Bayar Saat Terima)</option>
                <option value="bertahap">Pembayaran Bertahap</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="font-semibold text-slate-800">Detail Produk Jadi</label>
              <button type="button" onClick={() => setForm({ ...form, items: [...form.items, { barang_id: '', jumlah: 1, harga_jual: 0 }] })} className="text-[#0F294A] font-medium hover:underline">
                + Tambah Baris Produk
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
                        const brg = barangJadiList.find((b) => String(b.id) === e.target.value);
                        const next = [...form.items];
                        next[idx] = { ...next[idx], barang_id: e.target.value, harga_jual: brg ? Math.round(Number(brg.harga_standar) * 1.45) : 0 };
                        setForm({ ...form, items: next });
                      }}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="">-- Pilih Produk Jadi --</option>
                      {barangJadiList.map((b) => (
                        <option key={b.id} value={b.id}>{b.kode_barang} - {b.nama_barang} (Stok: {b.stok_saat_ini})</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2">
                    <input type="number" min="1" required value={it.jumlah} onChange={(e) => {
                      const next = [...form.items]; next[idx].jumlah = Number(e.target.value); setForm({ ...form, items: next });
                    }} className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-right" />
                  </div>
                  <div className="col-span-2">
                    <input type="number" min="0" required value={it.harga_jual} onChange={(e) => {
                      const next = [...form.items]; next[idx].harga_jual = Number(e.target.value); setForm({ ...form, items: next });
                    }} className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-right" />
                  </div>
                  <div className="col-span-2 text-right font-mono-num font-semibold">
                    {formatRupiah(Number(it.jumlah || 0) * Number(it.harga_jual || 0))}
                  </div>
                  <div className="col-span-1 text-right">
                    {form.items.length > 1 && (
                      <button type="button" onClick={() => setForm({ ...form, items: form.items.filter((_, i) => i !== idx) })} className="text-red-600">Hapus</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-slate-600">Total Penjualan:</span>{' '}
              <strong className="text-sm text-[#0F294A] font-mono-num">{formatRupiah(totalOrder)}</strong>
            </div>
            <div>
              {form.skema_pembayaran === 'dp_50' && (
                <span className="text-emerald-700 font-semibold">DP 50% (Uang Muka Pelanggan): {formatRupiah(Math.round(totalOrder * 0.5))}</span>
              )}
              {form.skema_pembayaran === 'penuh' && (
                <span className="text-emerald-700 font-semibold">Dibayar Penuh (Uang Muka s.d. Kirim): {formatRupiah(totalOrder)}</span>
              )}
              {form.skema_pembayaran === 'cod' && <span className="text-amber-700 font-semibold">COD: Ditagih saat barang diterima</span>}
              {form.skema_pembayaran === 'bertahap' && (
                <div className="flex items-center gap-2">
                  <span>Bayar Awal:</span>
                  <input type="number" min="0" max={totalOrder} value={form.bayar_sekarang} onChange={(e) => setForm({ ...form, bayar_sekarang: Number(e.target.value) })} className="w-32 px-2 py-1 border border-slate-300 rounded bg-white" />
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 border border-slate-300 rounded-lg">Batal</button>
            <button type="submit" className="px-5 py-2 bg-[#0F294A] text-white font-semibold rounded-lg">Simpan Pesanan Penjualan</button>
          </div>
        </form>
      </Modal>

      {/* Modal Pengiriman & Pengakuan Pendapatan */}
      <Modal open={Boolean(shipTarget)} onClose={() => setShipTarget(null)} title={`Pengiriman & Pengakuan Pendapatan (${shipTarget?.nomor_penjualan || ''})`}>
        <form onSubmit={handleShipSubmit} className="space-y-4 text-xs">
          <p className="text-slate-600">
            Saat barang dikirim/diserahkan, stok barang jadi otomatis berkurang dan sistem membuat jurnal pengakuan Pendapatan Penjualan serta Harga Pokok Penjualan (HPP).
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tanggal Pengiriman</label>
              <input type="date" required value={shipForm.tanggal_pengiriman} onChange={(e) => setShipForm({ ...shipForm, tanggal_pengiriman: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tanggal Pengakuan / Penyerahan</label>
              <input type="date" required value={shipForm.tanggal_penyerahan} onChange={(e) => setShipForm({ ...shipForm, tanggal_penyerahan: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Jasa Pengiriman</label>
              <input required value={shipForm.jasa_pengiriman} onChange={(e) => setShipForm({ ...shipForm, jasa_pengiriman: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nomor Resi</label>
              <input required value={shipForm.nomor_resi} onChange={(e) => setShipForm({ ...shipForm, nomor_resi: e.target.value })} placeholder="SPX / JNE / Dakota..." className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setShipTarget(null)} className="px-4 py-2 border border-slate-300 rounded-lg">Batal</button>
            <button type="submit" className="px-5 py-2 bg-[#0F294A] text-white font-semibold rounded-lg">Kirim & Akui Pendapatan</button>
          </div>
        </form>
      </Modal>

      {/* Modal Bayar / Pelunasan Penjualan */}
      <Modal open={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={`Terima Pembayaran (${payTarget?.nomor_penjualan || ''})`}>
        <form onSubmit={handlePaySubmit} className="space-y-4 text-xs">
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex justify-between">
            <span>Sisa Tagihan ({payTarget?.pendapatan_diakui ? 'Piutang Usaha' : 'Uang Muka'})</span>
            <strong className="font-mono-num text-[#0F294A]">{formatRupiah(payTarget?.sisa_tagihan)}</strong>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tanggal Bayar</label>
              <input type="date" required value={payForm.tanggal_bayar} onChange={(e) => setPayForm({ ...payForm, tanggal_bayar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Jumlah Bayar (Rp)</label>
              <input type="number" required min="1" max={Number(payTarget?.sisa_tagihan || 0)} value={payForm.jumlah_bayar} onChange={(e) => setPayForm({ ...payForm, jumlah_bayar: Number(e.target.value) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Metode</label>
              <select value={payForm.metode_bayar} onChange={(e) => setPayForm({ ...payForm, metode_bayar: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="transfer">Transfer Bank</option>
                <option value="tunai">Tunai</option>
                <option value="cod">COD</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Akun Kas / Bank</label>
              <select value={payForm.akun_kas_id} onChange={(e) => setPayForm({ ...payForm, akun_kas_id: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                {akunKasList.map((a) => <option key={a.id} value={a.id}>{a.kode_akun} - {a.nama_akun}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setPayTarget(null)} className="px-4 py-2 border border-slate-300 rounded-lg">Batal</button>
            <button type="submit" className="px-5 py-2 bg-emerald-700 text-white font-semibold rounded-lg">Simpan Pembayaran</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDel)}
        title="Hapus Draft Penjualan?"
        message={`Draft pesanan ${confirmDel?.nomor_penjualan} akan dihapus.`}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  );
}
