import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { formatAngka, formatRupiah, formatTanggal } from '../utils/format';
import { DonutBreakdownChart, MultiSeriesBarChart, StatusText } from '../components/CommonUI';

export function DashboardPage({
  onNavigate,
  user,
  permissions = [],
}: {
  onNavigate: (subMenu: string) => void;
  user?: any;
  permissions?: any[];
}) {
  const [periode, setPeriode] = useState('2026-11');
  const [periodList, setPeriodList] = useState<any[]>([]);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const canView = (modul: string) => {
    if (!user) return true;
    if (user.peran === 'Admin') return true;
    return permissions.find((p) => p.modul === modul)?.dapat_lihat === 1;
  };

  const loadData = async (p: string) => {
    setLoading(true);
    try {
      const [dash, periods] = await Promise.all([
        api.get(`/api/dashboard?periode=${encodeURIComponent(p)}`),
        api.get('/api/periode'),
      ]);
      setData(dash);
      setPeriodList(periods);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(periode);
  }, [periode]);

  const kpi = data?.kpi || {};
  const kpiCards = [
    { label: 'Total Penjualan', val: formatRupiah(kpi.total_penjualan), accent: 'text-[#0F294A]', sub: 'Pesanan periode terpilih' },
    { label: 'Total Pembelian', val: formatRupiah(kpi.total_pembelian), accent: 'text-slate-900', sub: 'Bahan baku & barang' },
    { label: 'Total Persediaan', val: `${formatAngka(kpi.total_persediaan_qty, 0)} Unit/Item`, accent: 'text-slate-900', sub: 'Saldo gudang saat ini' },
    { label: 'Nilai Persediaan', val: formatRupiah(kpi.nilai_persediaan), accent: 'text-[#0F294A]', sub: 'Valuasi rata-rata bergerak' },
    { label: 'Total Biaya Produksi', val: formatRupiah(kpi.total_biaya_produksi), accent: 'text-slate-900', sub: 'Bahan + TK + BOP' },
    { label: 'Harga Pokok Produksi', val: formatRupiah(kpi.harga_pokok_produksi), accent: 'text-slate-900', sub: 'Nilai produk selesai' },
    { label: 'Laba Kotor', val: formatRupiah(kpi.laba_kotor), accent: kpi.laba_kotor >= 0 ? 'text-emerald-700' : 'text-red-700', sub: 'Penjualan bersih - HPP' },
    { label: 'Laba Bersih', val: formatRupiah(kpi.laba_bersih), accent: kpi.laba_bersih >= 0 ? 'text-emerald-700' : 'text-red-700', sub: 'Sesuai buku besar' },
    { label: 'Piutang Pelanggan', val: formatRupiah(kpi.piutang_pelanggan), accent: 'text-amber-700', sub: 'Tagihan belum lunas' },
    { label: 'Utang Pemasok', val: formatRupiah(kpi.utang_pemasok), accent: 'text-red-700', sub: 'Kewajiban pembelian kredit' },
  ];

  const chartBulanan = data?.chart_bulanan || [];
  const kanalItems = (data?.kanal_breakdown || []).map((k: any) => ({
    label: k.kanal === 'Shopee' ? `Shopee (${k.jumlah_transaksi} order)` : `WhatsApp (${k.jumlah_transaksi} order)`,
    value: Number(k.total || 0),
    color: k.kanal === 'Shopee' ? '#0F294A' : '#16A34A',
  }));

  return (
    <div className="space-y-6">
      {/* Header & Filter Periode */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#0F294A]">Dashboard Ringkasan Eksekutif</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Data aktual terintegrasi dari modul pembelian, persediaan, produksi Process Costing, penjualan, dan buku besar
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <select
            value={periode}
            onChange={(e) => setPeriode(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/20"
          >
            {periodList.map((p) => (
              <option key={p.kode_periode} value={p.kode_periode}>
                Periode: {p.nama_periode}
              </option>
            ))}
            <option value="all">Semua Periode (2026)</option>
          </select>
          <button
            type="button"
            onClick={() => loadData(periode)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
        </div>
      </div>

      {/* 10 Kartu Ringkasan */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {kpiCards.map((c, idx) => (
          <div key={idx} className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">{c.label}</p>
            <p className={`text-lg font-bold mt-1 tabular-nums font-mono-num ${c.accent}`}>
              {loading && !data ? '...' : c.val}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">{c.sub}</p>
          </div>
        ))}
      </div>

      {/* 6 Grafik & Visualisasi Data */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">1. Grafik Penjualan Bulanan</h2>
          <MultiSeriesBarChart
            data={chartBulanan}
            labelKey="bulan"
            series={[
              { key: 'penjualan', name: 'Total Penjualan', color: '#0F294A' },
            ]}
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">2. Grafik Pembelian Bulanan</h2>
          <MultiSeriesBarChart
            data={chartBulanan}
            labelKey="bulan"
            series={[
              { key: 'pembelian', name: 'Total Pembelian', color: '#64748B' },
            ]}
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">3. Perbandingan Penjualan & Pembelian Bulanan</h2>
          <MultiSeriesBarChart
            data={chartBulanan}
            labelKey="bulan"
            series={[
              { key: 'penjualan', name: 'Penjualan', color: '#0F294A' },
              { key: 'pembelian', name: 'Pembelian', color: '#64748B' },
            ]}
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">4. Grafik Laba Rugi Bulanan</h2>
          <MultiSeriesBarChart
            data={chartBulanan}
            labelKey="bulan"
            series={[
              { key: 'pendapatan', name: 'Pendapatan Diakui', color: '#0F294A' },
              { key: 'hpp_beban', name: 'HPP & Beban', color: '#94A3B8' },
              { key: 'laba_bersih', name: 'Laba Bersih', color: '#16A34A' },
            ]}
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">5. Grafik Biaya Produksi Bulanan (Bahan, TK, BOP)</h2>
          <MultiSeriesBarChart
            data={data?.komposisi_biaya_produksi || []}
            labelKey="bulan"
            series={[
              { key: 'bahan', name: 'Bahan Baku', color: '#0F294A' },
              { key: 'tenaga_kerja', name: 'Tenaga Kerja', color: '#0284C7' },
              { key: 'bop', name: 'Overhead (BOP)', color: '#16A34A' },
            ]}
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">6. Grafik Penjualan Kanal Shopee & WhatsApp</h2>
          <DonutBreakdownChart items={kanalItems} />
          <div className="mt-4 pt-3 border-t border-slate-100">
            <MultiSeriesBarChart
              data={chartBulanan}
              labelKey="bulan"
              height={150}
              series={[
                { key: 'shopee', name: 'Shopee', color: '#0F294A' },
                { key: 'whatsapp', name: 'WhatsApp', color: '#16A34A' },
              ]}
            />
          </div>
        </div>
      </div>

      {/* Informasi Tambahan */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Transaksi Terbaru */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Daftar Transaksi Terbaru</h2>
            {canView('penjualan') && (
              <button
                type="button"
                onClick={() => onNavigate('penjualan_transaksi')}
                className="text-xs font-medium text-[#0F294A] hover:underline"
              >
                Lihat Penjualan
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2">Tanggal</th>
                  <th className="px-4 py-2">Nomor</th>
                  <th className="px-4 py-2">Jenis</th>
                  <th className="px-4 py-2 text-right">Nilai</th>
                  <th className="px-4 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.transaksi_terbaru || []).map((t: any, i: number) => (
                  <tr key={i} className="hover:bg-slate-50">
                    <td className="px-4 py-2 tabular-nums">{formatTanggal(t.tanggal)}</td>
                    <td className="px-4 py-2 font-mono text-[11px] font-medium">{t.nomor}</td>
                    <td className="px-4 py-2 text-slate-600">{t.tipe} · {t.detail}</td>
                    <td className="px-4 py-2 text-right tabular-nums font-mono-num">{formatRupiah(t.nilai)}</td>
                    <td className="px-4 py-2"><StatusText status={t.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Stok Hampir Habis & Notifikasi */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Stok Hampir Habis & Notifikasi Operasional</h2>
            {canView('persediaan') && (
              <button
                type="button"
                onClick={() => onNavigate('persediaan_minimum')}
                className="text-xs font-medium text-[#0F294A] hover:underline"
              >
                Cek Gudang
              </button>
            )}
          </div>
          <div className="p-4 space-y-3">
            {(data?.stok_menipis || []).length === 0 ? (
              <p className="text-xs text-slate-500">Seluruh stok barang berada di atas batas minimum.</p>
            ) : (
              (data?.stok_menipis || []).map((s: any) => (
                <div key={s.id} className="flex items-center justify-between text-xs pb-2.5 border-b border-slate-100 last:border-0 last:pb-0">
                  <div>
                    <p className="font-medium text-slate-900">{s.nama_barang}</p>
                    <p className="text-[11px] text-slate-500">{s.kode_barang} · Minimum: {formatAngka(s.stok_minimum)} {s.satuan}</p>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="font-semibold text-red-700">{formatAngka(s.stok_saat_ini)} {s.satuan}</span>
                  </div>
                </div>
              ))
            )}

            {(data?.notifikasi || []).filter((n: any) => n.kategori !== 'Persediaan').slice(0, 4).map((n: any) => {
              const targetMod = n.modul === 'penjualan' ? 'penjualan' : n.modul === 'persediaan' ? 'persediaan' : 'pembelian';
              return (
                <div key={n.id} className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                  <div>
                    <p className="font-medium text-slate-800">{n.judul}</p>
                    <p className="text-[11px] text-slate-500">{n.detail}</p>
                  </div>
                  {canView(targetMod) && (
                    <button
                      type="button"
                      onClick={() => onNavigate(n.modul === 'penjualan' ? 'penjualan_pengiriman' : 'pembelian_pembayaran')}
                      className="text-[11px] font-medium text-[#0F294A] hover:underline shrink-0 ml-2"
                    >
                      Proses
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Piutang & Utang Belum Lunas */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Piutang Pelanggan & Utang Pemasok Terbuka</h2>
            {canView('penjualan') && (
              <button
                type="button"
                onClick={() => onNavigate('penjualan_piutang')}
                className="text-xs font-medium text-[#0F294A] hover:underline"
              >
                Kelola Tagihan
              </button>
            )}
          </div>
          <div className="p-4 space-y-3 text-xs">
            <div>
              <p className="font-semibold text-slate-700 mb-1.5">Piutang / Tagihan Penjualan</p>
              {(data?.piutang_belum_lunas || []).length === 0 ? (
                <p className="text-slate-400">Tidak ada piutang terbuka.</p>
              ) : (
                (data?.piutang_belum_lunas || []).map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between py-1.5 border-b border-slate-100 last:border-0">
                    <div>
                      <span className="font-mono text-[11px] font-medium text-slate-900">{p.nomor_penjualan}</span>
                      <span className="text-slate-500 ml-2">{p.nama_pelanggan}</span>
                    </div>
                    <span className="font-semibold text-amber-700 tabular-nums font-mono-num">{formatRupiah(p.sisa_tagihan)}</span>
                  </div>
                ))
              )}
            </div>
            <div className="pt-2">
              <p className="font-semibold text-slate-700 mb-1.5">Utang Usaha Pemasok</p>
              {(data?.utang_belum_lunas || []).length === 0 ? (
                <p className="text-slate-400">Tidak ada utang usaha terbuka.</p>
              ) : (
                (data?.utang_belum_lunas || []).map((u: any) => (
                  <div key={u.id} className="flex items-center justify-between py-1.5 border-b border-slate-100 last:border-0">
                    <div>
                      <span className="font-mono text-[11px] font-medium text-slate-900">{u.nomor_faktur}</span>
                      <span className="text-slate-500 ml-2">{u.nama_pemasok}</span>
                    </div>
                    <span className="font-semibold text-red-700 tabular-nums font-mono-num">{formatRupiah(u.sisa_utang)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Status Produksi Berjalan */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Status Produksi Berjalan</h2>
            {canView('produksi') && (
              <button
                type="button"
                onClick={() => onNavigate('produksi_data')}
                className="text-xs font-medium text-[#0F294A] hover:underline"
              >
                Buka Produksi
              </button>
            )}
          </div>
          <div className="p-4 space-y-3 text-xs">
            {(data?.produksi_berjalan || []).length === 0 ? (
              <p className="text-slate-500">Tidak ada batch produksi yang sedang berjalan saat ini.</p>
            ) : (
              (data?.produksi_berjalan || []).map((pr: any) => (
                <div key={pr.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-[#0F294A]">{pr.nomor_produksi}</span>
                    <StatusText status={pr.status_produksi} />
                  </div>
                  <p className="text-slate-700 font-medium mt-1">{pr.produk}</p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                    <span>Progres Tahapan: {pr.tahap_selesai} / 10 Tahap</span>
                    <span className="tabular-nums font-mono-num">Biaya: {formatRupiah(pr.total_biaya_produksi)}</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-200 rounded-full mt-1.5 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full"
                      style={{ width: `${(Number(pr.tahap_selesai || 0) / 10) * 100}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
