import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { formatAngka, formatRupiah, formatTanggal } from '../utils/format';
import {
  CompanyInfo,
  DataTable,
  DonutBreakdownChart,
  MultiSeriesBarChart,
  MultiSeriesLineChart,
  StatusText,
} from '../components/CommonUI';

export function LaporanManajerialPage({
  activeTab,
  company,
  user,
  onToast,
}: {
  activeTab: string;
  company: CompanyInfo;
  user: any;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const [startDate, setStartDate] = useState('2026-10-01');
  const [endDate, setEndDate] = useState('2026-11-30');
  const [data, setData] = useState<any>(null);

  const loadData = async () => {
    try {
      const rep = await api.get(`/api/laporan-manajerial?start=${startDate}&end=${endDate}`);
      setData(rep);
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadData();
  }, [activeTab, startDate, endDate]);

  const titleMap: Record<string, string> = {
    lap_man_penjualan: 'Laporan Penjualan Manajerial',
    lap_man_pembelian: 'Laporan Pembelian & Pemasok',
    lap_man_persediaan: 'Laporan Persediaan & Perputaran Stok',
    lap_man_mutasi: 'Laporan Mutasi Stok Gudang',
    lap_man_piutang: 'Laporan Piutang & Analisis Umur Piutang',
    lap_man_utang: 'Laporan Utang Pemasok & Umur Utang',
    lap_man_produksi: 'Laporan Produksi Manufaktur',
    lap_man_biaya_produksi: 'Laporan Analisis Biaya Produksi & Tahapan',
    lap_man_efisiensi: 'Laporan Efisiensi & Kualitas Produksi',
    lap_man_terlaris: 'Laporan Produk Terlaris',
    lap_man_laba_produk: 'Laporan Laba Kotor & Margin per Produk',
    lap_man_kanal: 'Laporan Penjualan & Profitabilitas per Kanal',
    lap_man_target: 'Laporan Perbandingan Target vs Realisasi Produksi',
  };

  const periodLabel = `${formatTanggal(startDate)} s.d. ${formatTanggal(endDate)}`;

  if (!data) {
    return <div className="p-8 text-center text-xs text-slate-500">Memuat laporan manajerial...</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F294A]">{titleMap[activeTab] || 'Laporan Manajerial'}</h1>
          <p className="text-xs text-slate-500 mt-0.5">Analisis manajerial untuk pengambilan keputusan operasional dan profitabilitas</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg" />
          <span className="text-slate-400">s.d.</span>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg" />
        </div>
      </div>

      {activeTab === 'lap_man_penjualan' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Tren Penjualan & Laba Kotor Harian</h2>
            <MultiSeriesLineChart
              data={data.penjualan_tren_harian || []}
              labelKey="tanggal"
              series={[
                { key: 'total_penjualan', name: 'Total Penjualan', color: '#0F294A' },
                { key: 'laba_kotor', name: 'Laba Kotor', color: '#16A34A' },
              ]}
            />
          </div>
          <DataTable
            title="Laporan Penjualan Periode"
            periodLabel={periodLabel}
            data={data.penjualan_periode}
            columns={[
              { key: 'tanggal_pesanan', header: 'Tanggal', render: (r) => formatTanggal(r.tanggal_pesanan), exportFormat: 'tanggal' },
              { key: 'nomor_penjualan', header: 'No. Penjualan' },
              { key: 'kanal_penjualan', header: 'Kanal' },
              { key: 'nama_pelanggan', header: 'Pelanggan' },
              { key: 'total_penjualan', header: 'Penjualan', align: 'right', render: (r) => formatRupiah(r.total_penjualan), exportFormat: 'rupiah' },
              { key: 'total_hpp', header: 'HPP', align: 'right', render: (r) => formatRupiah(r.total_hpp), exportFormat: 'rupiah' },
              { key: 'laba_kotor', header: 'Laba Kotor', align: 'right', render: (r) => formatRupiah(r.laba_kotor), exportFormat: 'rupiah' },
              { key: 'status_pembayaran', header: 'Status', render: (r) => <StatusText status={r.status_pembayaran} /> },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="laporan_manajerial_penjualan"
          />
          <DataTable
            title="Ringkasan Penjualan per Pelanggan"
            periodLabel={periodLabel}
            data={data.penjualan_pelanggan}
            columns={[
              { key: 'kode_pelanggan', header: 'Kode' },
              { key: 'nama_pelanggan', header: 'Nama Pelanggan' },
              { key: 'kanal_utama', header: 'Kanal' },
              { key: 'jumlah_transaksi', header: 'Jml Order', align: 'right', exportFormat: 'angka' },
              { key: 'total_penjualan', header: 'Total Pembelian', align: 'right', render: (r) => formatRupiah(r.total_penjualan), exportFormat: 'rupiah' },
              { key: 'sisa_piutang', header: 'Sisa Tagihan', align: 'right', render: (r) => formatRupiah(r.sisa_piutang), exportFormat: 'rupiah' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="penjualan_per_pelanggan"
          />
        </div>
      )}

      {activeTab === 'lap_man_pembelian' && (
        <div className="space-y-5">
          <DataTable
            title="Laporan Pembelian per Pemasok (Tunai vs Kredit)"
            periodLabel={periodLabel}
            data={data.pembelian_pemasok}
            columns={[
              { key: 'kode_pemasok', header: 'Kode' },
              { key: 'nama_pemasok', header: 'Pemasok' },
              { key: 'jumlah_faktur', header: 'Faktur', align: 'right', exportFormat: 'angka' },
              { key: 'pembelian_tunai_transfer', header: 'Tunai / Transfer', align: 'right', render: (r) => formatRupiah(r.pembelian_tunai_transfer), exportFormat: 'rupiah' },
              { key: 'pembelian_kredit', header: 'Kredit', align: 'right', render: (r) => formatRupiah(r.pembelian_kredit), exportFormat: 'rupiah' },
              { key: 'total_pembelian', header: 'Total Pembelian', align: 'right', render: (r) => formatRupiah(r.total_pembelian), exportFormat: 'rupiah' },
              { key: 'sisa_utang', header: 'Sisa Utang', align: 'right', render: (r) => formatRupiah(r.sisa_utang), exportFormat: 'rupiah' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="laporan_pembelian_pemasok"
          />
          <DataTable
            title="Pembelian per Barang & Riwayat Harga Beli"
            periodLabel={periodLabel}
            data={data.pembelian_per_barang || []}
            columns={[
              { key: 'kode_barang', header: 'Kode' },
              { key: 'nama_barang', header: 'Nama Barang' },
              { key: 'total_qty', header: 'Total Qty', align: 'right', render: (r) => `${formatAngka(r.total_qty)} ${r.satuan}`, exportFormat: 'angka' },
              { key: 'harga_terendah', header: 'Harga Min.', align: 'right', render: (r) => formatRupiah(r.harga_terendah), exportFormat: 'rupiah' },
              { key: 'harga_rata_rata', header: 'Harga Rata-rata', align: 'right', render: (r) => formatRupiah(r.harga_rata_rata), exportFormat: 'rupiah' },
              { key: 'harga_tertinggi', header: 'Harga Maks.', align: 'right', render: (r) => formatRupiah(r.harga_tertinggi), exportFormat: 'rupiah' },
              { key: 'total_nilai', header: 'Total Nilai Beli', align: 'right', render: (r) => formatRupiah(r.total_nilai), exportFormat: 'rupiah' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="laporan_pembelian_per_barang"
          />
        </div>
      )}

      {activeTab === 'lap_man_persediaan' && (
        <DataTable
          title="Laporan Persediaan & Perputaran Barang"
          periodLabel={periodLabel}
          data={data.persediaan_ringkasan}
          columns={[
            { key: 'kode_barang', header: 'Kode' },
            { key: 'nama_barang', header: 'Nama Barang' },
            { key: 'jenis_barang', header: 'Jenis' },
            { key: 'stok_saat_ini', header: 'Stok Akhir', align: 'right', render: (r) => `${formatAngka(r.stok_saat_ini)} ${r.satuan}`, exportFormat: 'angka' },
            { key: 'total_masuk', header: 'Masuk Periode', align: 'right', render: (r) => formatAngka(r.total_masuk), exportFormat: 'angka' },
            { key: 'total_keluar', header: 'Keluar Periode', align: 'right', render: (r) => formatAngka(r.total_keluar), exportFormat: 'angka' },
            { key: 'nilai_persediaan', header: 'Nilai Persediaan', align: 'right', render: (r) => formatRupiah(r.nilai_persediaan), exportFormat: 'rupiah' },
          ]}
          company={company}
          preparerName={user.nama_lengkap}
          exportFilename="laporan_persediaan_manajerial"
        />
      )}

      {activeTab === 'lap_man_mutasi' && (
        <DataTable
          title="Laporan Mutasi Stok Periode"
          periodLabel={periodLabel}
          data={data.mutasi_stok || []}
          columns={[
            { key: 'tanggal_mutasi', header: 'Tanggal', render: (r) => formatTanggal(r.tanggal_mutasi), exportFormat: 'tanggal' },
            { key: 'kode_barang', header: 'Kode' },
            { key: 'nama_barang', header: 'Barang' },
            { key: 'referensi_dokumen', header: 'Referensi' },
            { key: 'jumlah_masuk', header: 'Masuk', align: 'right', render: (r) => formatAngka(r.jumlah_masuk), exportFormat: 'angka' },
            { key: 'jumlah_keluar', header: 'Keluar', align: 'right', render: (r) => formatAngka(r.jumlah_keluar), exportFormat: 'angka' },
            { key: 'saldo_kuantitas', header: 'Saldo Qty', align: 'right', render: (r) => formatAngka(r.saldo_kuantitas), exportFormat: 'angka' },
            { key: 'saldo_nilai', header: 'Saldo Nilai', align: 'right', render: (r) => formatRupiah(r.saldo_nilai), exportFormat: 'rupiah' },
          ]}
          company={company}
          preparerName={user.nama_lengkap}
          exportFilename="laporan_mutasi_stok"
        />
      )}

      {activeTab === 'lap_man_piutang' && (
        <div className="space-y-5">
          <DataTable
            title="Laporan Piutang & Umur Tagihan Pelanggan"
            periodLabel={`Per ${formatTanggal(endDate)}`}
            data={data.piutang_umur}
            columns={[
              { key: 'nomor_penjualan', header: 'No. Penjualan' },
              { key: 'tanggal_pesanan', header: 'Tgl Pesanan', render: (r) => formatTanggal(r.tanggal_pesanan), exportFormat: 'tanggal' },
              { key: 'nama_pelanggan', header: 'Pelanggan' },
              { key: 'kanal_penjualan', header: 'Kanal' },
              { key: 'umur_hari', header: 'Umur (Hari)', align: 'right', render: (r) => `${r.umur_hari} hari`, exportFormat: 'angka' },
              { key: 'total_penjualan', header: 'Total Tagihan', align: 'right', render: (r) => formatRupiah(r.total_penjualan), exportFormat: 'rupiah' },
              { key: 'sisa_tagihan', header: 'Sisa Piutang', align: 'right', render: (r) => formatRupiah(r.sisa_tagihan), exportFormat: 'rupiah' },
              { key: 'status_pembayaran', header: 'Status', render: (r) => <StatusText status={r.status_pembayaran} /> },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="laporan_piutang"
          />
          <DataTable
            title="Daftar Pembayaran & Pelunasan Piutang Pelanggan"
            periodLabel={periodLabel}
            data={data.pembayaran_piutang || []}
            columns={[
              { key: 'tanggal_bayar', header: 'Tanggal', render: (r) => formatTanggal(r.tanggal_bayar), exportFormat: 'tanggal' },
              { key: 'nomor_pembayaran', header: 'No. Bukti' },
              { key: 'nomor_penjualan', header: 'No. Penjualan' },
              { key: 'nama_pelanggan', header: 'Pelanggan' },
              { key: 'jenis_pembayaran', header: 'Jenis', render: (r) => String(r.jenis_pembayaran || '').toUpperCase() },
              { key: 'nama_akun', header: 'Akun Kas/Bank' },
              { key: 'jumlah_bayar', header: 'Jumlah Diterima', align: 'right', render: (r) => formatRupiah(r.jumlah_bayar), exportFormat: 'rupiah' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="daftar_pembayaran_piutang"
          />
        </div>
      )}

      {activeTab === 'lap_man_utang' && (
        <div className="space-y-5">
          <DataTable
            title="Laporan Utang Pemasok & Umur Utang"
            periodLabel={`Per ${formatTanggal(endDate)}`}
            data={data.utang_umur}
            columns={[
              { key: 'nomor_faktur', header: 'No. Faktur' },
              { key: 'tanggal_pembelian', header: 'Tgl Faktur', render: (r) => formatTanggal(r.tanggal_pembelian), exportFormat: 'tanggal' },
              { key: 'tanggal_jatuh_tempo', header: 'Jatuh Tempo', render: (r) => formatTanggal(r.tanggal_jatuh_tempo), exportFormat: 'tanggal' },
              { key: 'nama_pemasok', header: 'Pemasok' },
              { key: 'umur_hari', header: 'Umur (Hari)', align: 'right', render: (r) => `${r.umur_hari} hari`, exportFormat: 'angka' },
              { key: 'total_pembelian', header: 'Total Faktur', align: 'right', render: (r) => formatRupiah(r.total_pembelian), exportFormat: 'rupiah' },
              { key: 'sisa_utang', header: 'Sisa Utang', align: 'right', render: (r) => formatRupiah(r.sisa_utang), exportFormat: 'rupiah' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="laporan_utang"
          />
          <DataTable
            title="Daftar Pembayaran Utang ke Pemasok"
            periodLabel={periodLabel}
            data={data.pembayaran_utang || []}
            columns={[
              { key: 'tanggal_bayar', header: 'Tanggal', render: (r) => formatTanggal(r.tanggal_bayar), exportFormat: 'tanggal' },
              { key: 'nomor_pembayaran', header: 'No. Bukti' },
              { key: 'nomor_faktur', header: 'No. Faktur' },
              { key: 'nama_pemasok', header: 'Pemasok' },
              { key: 'metode_bayar', header: 'Metode', render: (r) => String(r.metode_bayar || '').toUpperCase() },
              { key: 'nama_akun', header: 'Akun Kas/Bank' },
              { key: 'jumlah_bayar', header: 'Jumlah Dibayar', align: 'right', render: (r) => formatRupiah(r.jumlah_bayar), exportFormat: 'rupiah' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="daftar_pembayaran_utang"
          />
        </div>
      )}

      {(activeTab === 'lap_man_produksi' || activeTab === 'lap_man_efisiensi' || activeTab === 'lap_man_target') && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Perbandingan Target vs Realisasi Produksi (Unit)</h2>
            <MultiSeriesBarChart
              data={data.produksi_ringkasan}
              labelKey="nomor_produksi"
              valueFormatter={(v) => `${Math.round(v)}`}
              tooltipFormatter={(v) => `${formatAngka(v)} unit`}
              series={[
                { key: 'target_produksi', name: 'Target Unit', color: '#64748B' },
                { key: 'realisasi_produksi', name: 'Realisasi Selesai', color: '#16A34A' },
                { key: 'jumlah_bdp_akhir', name: 'BDP Akhir', color: '#D97706' },
              ]}
            />
          </div>

          <DataTable
            title={titleMap[activeTab]}
            periodLabel={periodLabel}
            data={data.produksi_ringkasan}
            columns={[
              { key: 'nomor_produksi', header: 'No. Produksi' },
              { key: 'produk_nama', header: 'Produk' },
              { key: 'target_produksi', header: 'Target', align: 'right', render: (r) => formatAngka(r.target_produksi), exportFormat: 'angka' },
              { key: 'realisasi_produksi', header: 'Realisasi', align: 'right', render: (r) => formatAngka(r.realisasi_produksi), exportFormat: 'angka' },
              { key: 'jumlah_cacat', header: 'Cacat', align: 'right', render: (r) => formatAngka(r.jumlah_cacat), exportFormat: 'angka' },
              { key: 'jumlah_bdp_akhir', header: 'BDP Akhir', align: 'right', render: (r) => formatAngka(r.jumlah_bdp_akhir), exportFormat: 'angka' },
              { key: 'efisiensi_persen', header: 'Efisiensi %', align: 'right', render: (r) => `${r.efisiensi_persen}%`, exportFormat: 'angka' },
              { key: 'durasi_hari', header: 'Durasi', align: 'right', render: (r) => (r.durasi_hari !== null ? `${r.durasi_hari} hari` : 'Berjalan') },
              { key: 'hpp_per_unit', header: 'HPP/Unit', align: 'right', render: (r) => formatRupiah(r.hpp_per_unit), exportFormat: 'rupiah' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename={activeTab}
          />
        </div>
      )}

      {activeTab === 'lap_man_biaya_produksi' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Distribusi Biaya Produksi per 10 Tahapan</h2>
            <MultiSeriesBarChart
              data={data.biaya_per_tahapan}
              labelKey="nama_tahapan"
              series={[
                { key: 'biaya_bahan', name: 'Bahan Baku', color: '#0F294A' },
                { key: 'biaya_tk', name: 'Tenaga Kerja', color: '#0284C7' },
                { key: 'biaya_bop', name: 'BOP', color: '#16A34A' },
              ]}
            />
          </div>

          <DataTable
            title="Analisis Biaya per Tahapan Produksi"
            periodLabel={periodLabel}
            data={data.biaya_per_tahapan}
            columns={[
              { key: 'urutan_tahapan', header: 'Tahap' },
              { key: 'nama_tahapan', header: 'Nama Tahapan' },
              { key: 'biaya_bahan', header: 'Bahan Baku', align: 'right', render: (r) => formatRupiah(r.biaya_bahan), exportFormat: 'rupiah' },
              { key: 'biaya_tk', header: 'Tenaga Kerja', align: 'right', render: (r) => formatRupiah(r.biaya_tk), exportFormat: 'rupiah' },
              { key: 'biaya_bop', header: 'BOP', align: 'right', render: (r) => formatRupiah(r.biaya_bop), exportFormat: 'rupiah' },
              {
                key: 'total',
                header: 'Total Biaya Tahap',
                align: 'right',
                render: (r) => formatRupiah(Number(r.biaya_bahan) + Number(r.biaya_tk) + Number(r.biaya_bop)),
                exportValue: (r) => Number(r.biaya_bahan) + Number(r.biaya_tk) + Number(r.biaya_bop),
                exportFormat: 'rupiah',
              },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="biaya_per_tahapan"
          />

          <DataTable
            title="Rekapitulasi Biaya Produksi & HPP per Produk"
            periodLabel={periodLabel}
            data={data.produksi_per_produk || []}
            columns={[
              { key: 'kode_barang', header: 'Kode' },
              { key: 'nama_barang', header: 'Produk Jadi' },
              { key: 'jumlah_batch', header: 'Batch', align: 'right', exportFormat: 'angka' },
              { key: 'total_realisasi', header: 'Unit Selesai', align: 'right', render: (r) => `${formatAngka(r.total_realisasi)} ${r.satuan}`, exportFormat: 'angka' },
              { key: 'total_hpp_selesai', header: 'Total HPP Selesai', align: 'right', render: (r) => formatRupiah(r.total_hpp_selesai), exportFormat: 'rupiah' },
              { key: 'total_bdp_akhir', header: 'Nilai BDP Akhir', align: 'right', render: (r) => formatRupiah(r.total_bdp_akhir), exportFormat: 'rupiah' },
              { key: 'hpp_rata_unit', header: 'HPP Rata-rata/Unit', align: 'right', render: (r) => formatRupiah(r.hpp_rata_unit), exportFormat: 'rupiah' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="biaya_produksi_per_produk"
          />
        </div>
      )}

      {(activeTab === 'lap_man_terlaris' || activeTab === 'lap_man_laba_produk') && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Perbandingan Penjualan vs HPP per Produk</h2>
            <MultiSeriesBarChart
              data={data.produk_terlaris_margin}
              labelKey="kode_barang"
              series={[
                { key: 'total_penjualan', name: 'Penjualan', color: '#0F294A' },
                { key: 'total_hpp', name: 'HPP', color: '#94A3B8' },
                { key: 'laba_kotor', name: 'Laba Kotor', color: '#16A34A' },
              ]}
            />
          </div>

          <DataTable
            title={titleMap[activeTab]}
            periodLabel={periodLabel}
            data={data.produk_terlaris_margin}
            columns={[
              { key: 'kode_barang', header: 'Kode' },
              { key: 'nama_barang', header: 'Nama Produk' },
              { key: 'qty_terjual', header: 'Qty Terjual', align: 'right', render: (r) => `${formatAngka(r.qty_terjual)} ${r.satuan}`, exportFormat: 'angka' },
              { key: 'total_penjualan', header: 'Total Penjualan', align: 'right', render: (r) => formatRupiah(r.total_penjualan), exportFormat: 'rupiah' },
              { key: 'total_hpp', header: 'Total HPP', align: 'right', render: (r) => formatRupiah(r.total_hpp), exportFormat: 'rupiah' },
              { key: 'laba_kotor', header: 'Laba Kotor', align: 'right', render: (r) => formatRupiah(r.laba_kotor), exportFormat: 'rupiah' },
              { key: 'margin_persen', header: 'Margin %', align: 'right', render: (r) => <strong className="text-emerald-700">{r.margin_persen}%</strong>, exportFormat: 'angka' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename={activeTab}
          />
        </div>
      )}

      {activeTab === 'lap_man_kanal' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Komposisi Penjualan Shopee vs WhatsApp</h2>
            <DonutBreakdownChart
              items={data.penjualan_kanal.map((k: any) => ({
                label: `${k.kanal_penjualan} (${k.jumlah_order} order)`,
                value: Number(k.total_penjualan),
                color: k.kanal_penjualan === 'Shopee' ? '#0F294A' : '#16A34A',
              }))}
            />
          </div>

          <DataTable
            title="Profitabilitas per Kanal Penjualan"
            periodLabel={periodLabel}
            data={data.penjualan_kanal}
            columns={[
              { key: 'kanal_penjualan', header: 'Kanal Penjualan' },
              { key: 'jumlah_order', header: 'Jumlah Order', align: 'right', exportFormat: 'angka' },
              { key: 'total_penjualan', header: 'Total Penjualan', align: 'right', render: (r) => formatRupiah(r.total_penjualan), exportFormat: 'rupiah' },
              { key: 'total_hpp', header: 'Total HPP', align: 'right', render: (r) => formatRupiah(r.total_hpp), exportFormat: 'rupiah' },
              { key: 'laba_kotor', header: 'Laba Kotor', align: 'right', render: (r) => formatRupiah(r.laba_kotor), exportFormat: 'rupiah' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="laporan_penjualan_per_kanal"
          />
        </div>
      )}
    </div>
  );
}
