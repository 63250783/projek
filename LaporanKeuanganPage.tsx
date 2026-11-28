import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { api } from '../services/api';
import { exportToExcel, exportToPDF, formatRupiah, formatTanggal } from '../utils/format';
import { CompanyInfo, PrintReportHeader } from '../components/CommonUI';

export function LaporanKeuanganPage({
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
  const [loading, setLoading] = useState(false);

  const endpointMap: Record<string, string> = {
    lap_keu_laba_rugi: '/api/laporan-keuangan/laba-rugi',
    lap_keu_neraca: '/api/laporan-keuangan/neraca',
    lap_keu_arus_kas: '/api/laporan-keuangan/arus-kas',
    lap_keu_ekuitas: '/api/laporan-keuangan/perubahan-ekuitas',
    lap_keu_hpp_produksi: '/api/laporan-keuangan/hpp-produksi',
    lap_keu_hpp_penjualan: '/api/laporan-keuangan/hpp-penjualan',
  };

  const titleMap: Record<string, string> = {
    lap_keu_laba_rugi: 'Laporan Laba Rugi',
    lap_keu_neraca: 'Laporan Posisi Keuangan (Neraca)',
    lap_keu_arus_kas: 'Laporan Arus Kas',
    lap_keu_ekuitas: 'Laporan Perubahan Ekuitas',
    lap_keu_hpp_produksi: 'Laporan Harga Pokok Produksi',
    lap_keu_hpp_penjualan: 'Laporan Harga Pokok Penjualan',
  };

  const loadReport = async () => {
    setLoading(true);
    try {
      const ep = endpointMap[activeTab];
      const res = await api.get(`${ep}?start=${startDate}&end=${endDate}`);
      setData(res);
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [activeTab, startDate, endDate]);

  const periodLabel =
    activeTab === 'lap_keu_neraca'
      ? `Per Tanggal ${formatTanggal(endDate)}`
      : `${formatTanggal(startDate)} s.d. ${formatTanggal(endDate)}`;

  const buildFlatRows = (): { uraian: string; nilai: number | string }[] => {
    if (!data) return [];
    if (activeTab === 'lap_keu_laba_rugi') {
      return [
        { uraian: 'PENDAPATAN PENJUALAN', nilai: '' },
        ...data.pendapatan.map((x: any) => ({ uraian: `  ${x.kode_akun} ${x.nama_akun}`, nilai: x.nilai })),
        { uraian: 'Penjualan Bersih', nilai: data.ringkasan.penjualan_bersih },
        { uraian: 'HARGA POKOK PENJUALAN (HPP)', nilai: '' },
        ...data.hpp.map((x: any) => ({ uraian: `  ${x.kode_akun} ${x.nama_akun}`, nilai: x.nilai })),
        { uraian: 'Total Harga Pokok Penjualan', nilai: data.ringkasan.hpp },
        { uraian: 'LABA KOTOR', nilai: data.ringkasan.laba_kotor },
        { uraian: 'BEBAN OPERASIONAL & ADMINISTRASI', nilai: '' },
        ...[...data.beban_operasional, ...data.beban_administrasi].map((x: any) => ({ uraian: `  ${x.kode_akun} ${x.nama_akun}`, nilai: x.nilai })),
        { uraian: 'Pendapatan Lain-lain', nilai: data.ringkasan.pendapatan_lain },
        { uraian: 'Beban Lain-lain', nilai: data.ringkasan.beban_lain },
        { uraian: 'LABA BERSIH PERIODE BERJALAN', nilai: data.ringkasan.laba_bersih },
      ];
    }
    if (activeTab === 'lap_keu_neraca') {
      return [
        { uraian: 'ASET LANCAR', nilai: '' },
        ...data.aset_lancar.map((x: any) => ({ uraian: `  ${x.kode_akun} ${x.nama_akun}`, nilai: x.nilai })),
        { uraian: 'Total Aset Lancar', nilai: data.ringkasan.total_aset_lancar },
        { uraian: 'ASET TIDAK LANCAR', nilai: '' },
        ...data.aset_tidak_lancar.map((x: any) => ({ uraian: `  ${x.kode_akun} ${x.nama_akun}`, nilai: x.nilai })),
        { uraian: 'TOTAL ASET', nilai: data.ringkasan.total_aset },
        { uraian: 'LIABILITAS JANGKA PENDEK', nilai: '' },
        ...data.liabilitas_pendek.map((x: any) => ({ uraian: `  ${x.kode_akun} ${x.nama_akun}`, nilai: x.nilai })),
        { uraian: 'LIABILITAS JANGKA PANJANG', nilai: '' },
        ...data.liabilitas_panjang.map((x: any) => ({ uraian: `  ${x.kode_akun} ${x.nama_akun}`, nilai: x.nilai })),
        { uraian: 'Total Liabilitas', nilai: data.ringkasan.total_liabilitas },
        { uraian: 'EKUITAS', nilai: '' },
        ...data.ekuitas.map((x: any) => ({ uraian: `  ${x.kode_akun} ${x.nama_akun}`, nilai: x.nilai })),
        { uraian: 'TOTAL LIABILITAS DAN EKUITAS', nilai: data.ringkasan.total_liabilitas_ekuitas },
      ];
    }
    if (activeTab === 'lap_keu_arus_kas') {
      return [
        { uraian: 'ARUS KAS DARI AKTIVITAS OPERASI', nilai: '' },
        ...data.operasi.map((x: any) => ({ uraian: `  ${formatTanggal(x.tanggal)} · ${x.keterangan}`, nilai: x.jumlah })),
        { uraian: 'Arus Kas Bersih Aktivitas Operasi', nilai: data.ringkasan.arus_operasi },
        { uraian: 'ARUS KAS DARI AKTIVITAS INVESTASI', nilai: '' },
        ...data.investasi.map((x: any) => ({ uraian: `  ${formatTanggal(x.tanggal)} · ${x.keterangan}`, nilai: x.jumlah })),
        { uraian: 'Arus Kas Bersih Aktivitas Investasi', nilai: data.ringkasan.arus_investasi },
        { uraian: 'ARUS KAS DARI AKTIVITAS PENDANAAN', nilai: '' },
        ...data.pendanaan.map((x: any) => ({ uraian: `  ${formatTanggal(x.tanggal)} · ${x.keterangan}`, nilai: x.jumlah })),
        { uraian: 'Kenaikan / (Penurunan) Bersih Kas', nilai: data.ringkasan.kenaikan_kas },
        { uraian: 'Saldo Kas & Bank Awal Periode', nilai: data.ringkasan.saldo_kas_awal },
        { uraian: 'SALDO KAS & BANK AKHIR PERIODE', nilai: data.ringkasan.saldo_kas_akhir },
      ];
    }
    if (activeTab === 'lap_keu_ekuitas') {
      return [
        { uraian: 'Modal Awal Periode', nilai: data.modal_awal },
        { uraian: 'Tambahan Modal Disetor', nilai: data.tambahan_modal },
        { uraian: 'Laba / (Rugi) Periode Berjalan', nilai: data.laba_rugi_berjalan },
        { uraian: 'Prive / Dividen', nilai: -Math.abs(data.prive_dividen) },
        { uraian: 'MODAL AKHIR PERIODE', nilai: data.modal_akhir },
      ];
    }
    if (activeTab === 'lap_keu_hpp_produksi') {
      return [
        { uraian: 'Persediaan Bahan Baku Awal', nilai: data.persediaan_bahan_baku_awal },
        { uraian: 'Pembelian Bahan Baku', nilai: data.pembelian_bahan_baku },
        { uraian: 'Bahan Baku Tersedia untuk Dipakai', nilai: data.bahan_baku_tersedia },
        { uraian: 'Persediaan Bahan Baku Akhir', nilai: data.persediaan_bahan_baku_akhir },
        { uraian: 'Pemakaian Bahan Baku Langsung', nilai: data.pemakaian_bahan_baku },
        { uraian: 'Biaya Tenaga Kerja Langsung', nilai: data.biaya_tenaga_kerja_langsung },
        { uraian: 'Biaya Overhead Pabrik (BOP)', nilai: data.biaya_overhead_pabrik },
        { uraian: 'Total Biaya Produksi Periode Ini', nilai: data.total_biaya_produksi },
        { uraian: 'Persediaan Barang Dalam Proses (BDP) Awal', nilai: data.bdp_awal },
        { uraian: 'Persediaan Barang Dalam Proses (BDP) Akhir', nilai: data.bdp_akhir },
        { uraian: 'HARGA POKOK PRODUKSI (COGM)', nilai: data.harga_pokok_produksi },
      ];
    }
    return [
      { uraian: 'Persediaan Barang Jadi Awal', nilai: data.persediaan_barang_jadi_awal },
      { uraian: 'Harga Pokok Produksi (Barang Selesai Masuk)', nilai: data.harga_pokok_produksi },
      { uraian: 'Barang Tersedia untuk Dijual', nilai: data.barang_tersedia_untuk_dijual },
      { uraian: 'Persediaan Barang Jadi Akhir', nilai: data.persediaan_barang_jadi_akhir },
      { uraian: 'HARGA POKOK PENJUALAN (HPP)', nilai: data.harga_pokok_penjualan },
    ];
  };

  const handleExport = (type: 'pdf' | 'excel') => {
    const rows = buildFlatRows().map((r) => ({
      uraian: r.uraian,
      nilai: r.nilai === '' ? '' : r.nilai,
    }));
    const opts = {
      filename: activeTab,
      title: titleMap[activeTab],
      periodLabel,
      companyName: company.nama_perusahaan || 'PT Sinar Mulya Teknika',
      companyAddress: company.alamat_perusahaan || '',
      preparerName: user.nama_lengkap,
      columns: [
        { header: 'Uraian Akun / Komponen', key: 'uraian', align: 'left' as const },
        { header: 'Jumlah (Rp)', key: 'nilai', align: 'right' as const, format: 'rupiah' as const },
      ],
      rows: rows.map((r) => ({
        uraian: r.uraian,
        nilai: r.nilai === '' ? null : Number(r.nilai),
      })),
    };
    if (type === 'pdf') exportToPDF(opts);
    else exportToExcel(opts);
  };

  const renderRow = (label: string, val: number, bold = false, accent = '') => (
    <div className={`flex items-center justify-between py-2 px-4 border-b border-slate-100 text-xs ${bold ? 'font-bold bg-slate-50 text-slate-900' : 'text-slate-700'}`}>
      <span>{label}</span>
      <span className={`font-mono-num tabular-nums ${accent}`}>{formatRupiah(val)}</span>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-bold text-[#0F294A]">{titleMap[activeTab]}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Bersumber langsung dari jurnal yang telah diposting dan buku besar akuntansi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {activeTab !== 'lap_keu_neraca' && (
            <>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg" />
              <span className="text-slate-400">s.d.</span>
            </>
          )}
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg" />
          <button
            type="button"
            onClick={() => handleExport('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 font-medium"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            onClick={() => handleExport('excel')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-emerald-300 text-emerald-700 rounded-lg hover:bg-emerald-50 font-medium"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0F294A] text-white rounded-lg hover:bg-[#173a66] font-medium"
          >
            <Printer className="w-3.5 h-3.5" /> Cetak
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden print-container">
        <div className="p-5 border-b border-slate-200">
          <PrintReportHeader company={company} title={titleMap[activeTab]} periodLabel={periodLabel} preparerName={user.nama_lengkap} />
          <div className="print:hidden flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#0F294A]">{company.nama_perusahaan || 'PT Sinar Mulya Teknika'}</h2>
              <p className="text-xs text-slate-600">{titleMap[activeTab]} · Periode {periodLabel}</p>
            </div>
            {activeTab === 'lap_keu_neraca' && data?.ringkasan && (
              <span className={`text-xs font-semibold ${data.ringkasan.seimbang ? 'text-emerald-700' : 'text-red-700'}`}>
                {data.ringkasan.seimbang ? 'Neraca Seimbang (Aset = Liabilitas + Ekuitas)' : 'Selisih Neraca'}
              </span>
            )}
          </div>
        </div>

        {loading || !data ? (
          <div className="p-10 text-center text-xs text-slate-500">Menghitung laporan dari buku besar...</div>
        ) : (
          <div>
            {activeTab === 'lap_keu_laba_rugi' && (
              <div>
                <div className="px-4 py-2 bg-slate-100 text-xs font-semibold text-[#0F294A]">PENDAPATAN</div>
                {data.pendapatan.map((x: any) => (
                  <React.Fragment key={x.id}>{renderRow(`${x.kode_akun} - ${x.nama_akun}`, x.nilai)}</React.Fragment>
                ))}
                {renderRow('Penjualan Bersih', data.ringkasan.penjualan_bersih, true)}

                <div className="px-4 py-2 bg-slate-100 text-xs font-semibold text-[#0F294A]">HARGA POKOK PENJUALAN</div>
                {data.hpp.map((x: any) => (
                  <React.Fragment key={x.id}>{renderRow(`${x.kode_akun} - ${x.nama_akun}`, x.nilai)}</React.Fragment>
                ))}
                {renderRow('Total Harga Pokok Penjualan (HPP)', data.ringkasan.hpp, true)}
                {renderRow('LABA KOTOR', data.ringkasan.laba_kotor, true, data.ringkasan.laba_kotor >= 0 ? 'text-emerald-700' : 'text-red-700')}

                <div className="px-4 py-2 bg-slate-100 text-xs font-semibold text-[#0F294A]">BEBAN OPERASIONAL & ADMINISTRASI</div>
                {[...data.beban_operasional, ...data.beban_administrasi].map((x: any) => (
                  <React.Fragment key={x.id}>{renderRow(`${x.kode_akun} - ${x.nama_akun}`, x.nilai)}</React.Fragment>
                ))}
                {renderRow('Total Beban Operasional & Administrasi', data.ringkasan.total_beban_operasional + data.ringkasan.total_beban_administrasi, true)}

                {data.pendapatan_lain.length > 0 && data.pendapatan_lain.map((x: any) => (
                  <React.Fragment key={x.id}>{renderRow(`Pendapatan Lain: ${x.nama_akun}`, x.nilai)}</React.Fragment>
                ))}
                {data.beban_lain.length > 0 && data.beban_lain.map((x: any) => (
                  <React.Fragment key={x.id}>{renderRow(`Beban Lain: ${x.nama_akun}`, x.nilai)}</React.Fragment>
                ))}

                {renderRow('LABA SEBELUM PAJAK', data.ringkasan.laba_sebelum_pajak, true)}
                {renderRow('LABA BERSIH PERIODE BERJALAN', data.ringkasan.laba_bersih, true, data.ringkasan.laba_bersih >= 0 ? 'text-emerald-700 text-sm' : 'text-red-700 text-sm')}
              </div>
            )}

            {activeTab === 'lap_keu_neraca' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
                <div>
                  <div className="px-4 py-2 bg-slate-100 text-xs font-semibold text-[#0F294A]">ASET LANCAR</div>
                  {data.aset_lancar.map((x: any) => <React.Fragment key={x.id}>{renderRow(`${x.kode_akun} - ${x.nama_akun}`, x.nilai)}</React.Fragment>)}
                  {renderRow('Total Aset Lancar', data.ringkasan.total_aset_lancar, true)}

                  <div className="px-4 py-2 bg-slate-100 text-xs font-semibold text-[#0F294A]">ASET TIDAK LANCAR</div>
                  {data.aset_tidak_lancar.map((x: any) => <React.Fragment key={x.id}>{renderRow(`${x.kode_akun} - ${x.nama_akun}`, x.nilai)}</React.Fragment>)}
                  {renderRow('Total Aset Tidak Lancar', data.ringkasan.total_aset_tidak_lancar, true)}
                  {renderRow('TOTAL ASET', data.ringkasan.total_aset, true, 'text-[#0F294A] text-sm')}
                </div>

                <div>
                  <div className="px-4 py-2 bg-slate-100 text-xs font-semibold text-[#0F294A]">LIABILITAS JANGKA PENDEK</div>
                  {data.liabilitas_pendek.map((x: any) => <React.Fragment key={x.id}>{renderRow(`${x.kode_akun} - ${x.nama_akun}`, x.nilai)}</React.Fragment>)}
                  {renderRow('Total Liabilitas Jangka Pendek', data.ringkasan.total_liabilitas_pendek, true)}

                  <div className="px-4 py-2 bg-slate-100 text-xs font-semibold text-[#0F294A]">LIABILITAS JANGKA PANJANG</div>
                  {data.liabilitas_panjang.map((x: any) => <React.Fragment key={x.id}>{renderRow(`${x.kode_akun} - ${x.nama_akun}`, x.nilai)}</React.Fragment>)}
                  {renderRow('Total Liabilitas', data.ringkasan.total_liabilitas, true)}

                  <div className="px-4 py-2 bg-slate-100 text-xs font-semibold text-[#0F294A]">EKUITAS</div>
                  {data.ekuitas.map((x: any, i: number) => <React.Fragment key={i}>{renderRow(`${x.kode_akun} - ${x.nama_akun}`, x.nilai)}</React.Fragment>)}
                  {renderRow('Total Ekuitas', data.ringkasan.total_ekuitas, true)}
                  {renderRow('TOTAL LIABILITAS & EKUITAS', data.ringkasan.total_liabilitas_ekuitas, true, 'text-[#0F294A] text-sm')}
                </div>
              </div>
            )}

            {activeTab === 'lap_keu_arus_kas' && (
              <div>
                <div className="px-4 py-2 bg-slate-100 text-xs font-semibold text-[#0F294A]">ARUS KAS AKTIVITAS OPERASI</div>
                {data.operasi.map((x: any) => (
                  <React.Fragment key={x.id}>{renderRow(`${formatTanggal(x.tanggal)} · ${x.nomor_jurnal} · ${x.keterangan}`, x.jumlah)}</React.Fragment>
                ))}
                {renderRow('Arus Kas Bersih Aktivitas Operasi', data.ringkasan.arus_operasi, true)}

                <div className="px-4 py-2 bg-slate-100 text-xs font-semibold text-[#0F294A]">ARUS KAS AKTIVITAS INVESTASI</div>
                {data.investasi.length === 0 ? <p className="px-4 py-2 text-xs text-slate-400">Tidak ada transaksi investasi pada periode ini</p> : data.investasi.map((x: any) => (
                  <React.Fragment key={x.id}>{renderRow(`${formatTanggal(x.tanggal)} · ${x.keterangan}`, x.jumlah)}</React.Fragment>
                ))}
                {renderRow('Arus Kas Bersih Aktivitas Investasi', data.ringkasan.arus_investasi, true)}

                <div className="px-4 py-2 bg-slate-100 text-xs font-semibold text-[#0F294A]">ARUS KAS AKTIVITAS PENDANAAN</div>
                {data.pendanaan.length === 0 ? <p className="px-4 py-2 text-xs text-slate-400">Tidak ada transaksi pendanaan pada periode ini</p> : data.pendanaan.map((x: any) => (
                  <React.Fragment key={x.id}>{renderRow(`${formatTanggal(x.tanggal)} · ${x.keterangan}`, x.jumlah)}</React.Fragment>
                ))}
                {renderRow('Arus Kas Bersih Aktivitas Pendanaan', data.ringkasan.arus_pendanaan, true)}

                {renderRow('Kenaikan / (Penurunan) Kas', data.ringkasan.kenaikan_kas, true)}
                {renderRow('Saldo Kas & Bank Awal Periode', data.ringkasan.saldo_kas_awal)}
                {renderRow('SALDO KAS & BANK AKHIR PERIODE', data.ringkasan.saldo_kas_akhir, true, 'text-emerald-700 text-sm')}
              </div>
            )}

            {activeTab === 'lap_keu_ekuitas' && (
              <div>
                {renderRow('Modal Awal Periode', data.modal_awal)}
                {renderRow('Tambahan Modal Disetor', data.tambahan_modal)}
                {renderRow('Laba / (Rugi) Periode Berjalan', data.laba_rugi_berjalan, false, data.laba_rugi_berjalan >= 0 ? 'text-emerald-700' : 'text-red-700')}
                {renderRow('Prive / Dividen', -Math.abs(data.prive_dividen))}
                {renderRow('MODAL AKHIR PERIODE', data.modal_akhir, true, 'text-[#0F294A] text-sm')}
              </div>
            )}

            {activeTab === 'lap_keu_hpp_produksi' && (
              <div>
                {renderRow('Persediaan Bahan Baku Awal', data.persediaan_bahan_baku_awal)}
                {renderRow('(+) Pembelian Bahan Baku', data.pembelian_bahan_baku)}
                {renderRow('Bahan Baku Tersedia untuk Dipakai', data.bahan_baku_tersedia, true)}
                {renderRow('(-) Persediaan Bahan Baku Akhir', data.persediaan_bahan_baku_akhir)}
                {renderRow('Pemakaian Bahan Baku Langsung', data.pemakaian_bahan_baku, true)}
                {renderRow('(+) Biaya Tenaga Kerja Langsung', data.biaya_tenaga_kerja_langsung)}
                {renderRow('(+) Biaya Overhead Pabrik (BOP)', data.biaya_overhead_pabrik)}
                {renderRow('Total Biaya Produksi Periode Berjalan', data.total_biaya_produksi, true)}
                {renderRow('(+) Persediaan Barang Dalam Proses (BDP) Awal', data.bdp_awal)}
                {renderRow('(-) Persediaan Barang Dalam Proses (BDP) Akhir', data.bdp_akhir)}
                {renderRow('HARGA POKOK PRODUKSI', data.harga_pokok_produksi, true, 'text-[#0F294A] text-sm')}
              </div>
            )}

            {activeTab === 'lap_keu_hpp_penjualan' && (
              <div>
                {renderRow('Persediaan Barang Jadi Awal', data.persediaan_barang_jadi_awal)}
                {renderRow('(+) Harga Pokok Produksi (Barang Selesai Masuk)', data.harga_pokok_produksi)}
                {renderRow('Barang Tersedia untuk Dijual', data.barang_tersedia_untuk_dijual, true)}
                {renderRow('(-) Persediaan Barang Jadi Akhir', data.persediaan_barang_jadi_akhir)}
                {renderRow('HARGA POKOK PENJUALAN (HPP)', data.harga_pokok_penjualan, true, 'text-[#0F294A] text-sm')}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
