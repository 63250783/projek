import React from 'react';
import { ArrowRight, CheckCircle2, Factory, FileSpreadsheet, Layers, ShieldCheck } from 'lucide-react';
import { CompanyInfo, CompanyLogo } from '../components/CommonUI';

export function WelcomePage({
  company,
  onGoLogin,
}: {
  company: CompanyInfo;
  onGoLogin: () => void;
}) {
  const companyName = company.nama_perusahaan || 'PT Sinar Mulya Teknika';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar Contract: 3 zones */}
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 shrink-0">
            <CompanyLogo logoUrl={company.logo_url} name={companyName} className="w-9 h-9" />
            <span className="text-base font-bold tracking-tight text-[#0F294A] whitespace-nowrap">
              {companyName}
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#alur-sistem" className="hover:text-[#0F294A] transition-colors whitespace-nowrap shrink-0">Alur Terintegrasi</a>
            <a href="#proses-produksi" className="hover:text-[#0F294A] transition-colors whitespace-nowrap shrink-0">Process Costing</a>
            <a href="#laporan" className="hover:text-[#0F294A] transition-colors whitespace-nowrap shrink-0">Laporan Keuangan</a>
          </nav>

          <button
            type="button"
            onClick={onGoLogin}
            className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a66] transition-colors whitespace-nowrap shrink-0"
          >
            Login
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Split Hero */}
      <main className="flex-1">
        <section className="max-w-7xl mx-auto px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <div className="flex items-center gap-2 text-xs text-slate-500 mb-3">
                <span>Sistem Informasi Akuntansi</span>
                <span aria-hidden="true">·</span>
                <span>Manufaktur & Distribusi</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-[2.65rem] font-bold text-[#0F294A] leading-tight tracking-tight text-balance">
                Sistem Informasi Akuntansi {companyName}
              </h1>

              <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-xl">
                Platform akuntansi manufaktur terpadu untuk mengelola pembelian langsung bahan baku, pengendalian persediaan satu gudang, perhitungan harga pokok produksi metode Process Costing 10 tahapan, penjualan kanal Shopee dan WhatsApp, hingga pelaporan keuangan otomatis yang akurat dan dapat ditelusuri.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onGoLogin}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a66] transition-colors"
                >
                  Masuk ke Aplikasi
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#alur-sistem"
                  className="px-5 py-3 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Pelajari Modul Sistem
                </a>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <p className="text-slate-500">Metode HPP</p>
                  <p className="font-semibold text-slate-900 mt-0.5">Process Costing</p>
                </div>
                <div>
                  <p className="text-slate-500">Kanal Penjualan</p>
                  <p className="font-semibold text-slate-900 mt-0.5">Shopee & WhatsApp</p>
                </div>
                <div>
                  <p className="text-slate-500">Tahapan Produksi</p>
                  <p className="font-semibold text-slate-900 mt-0.5">10 Tahap Terpantau</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[320px] rounded-xl overflow-hidden border border-slate-200 bg-slate-900 relative">
                <img
                  src="/src/assets/images/hero_workshop_smt_1795679457587.jpg"
                  alt="Fasilitas produksi logam PT Sinar Mulya Teknika"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0F294A]/85 via-[#0F294A]/20 to-transparent flex items-end p-6">
                  <div className="text-white">
                    <p className="text-xs text-slate-200">Pusat Operasional & Gudang Tunggal</p>
                    <p className="text-sm font-semibold mt-0.5">{company.alamat_perusahaan || 'Kawasan Industri Jababeka II, Cikarang'}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4-column module strip */}
          <div id="alur-sistem" className="mt-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <Layers className="w-5 h-5 text-[#0F294A] mb-3" />
              <h2 className="text-sm font-semibold text-slate-900">Pembelian & Satu Gudang</h2>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Pembelian langsung tanpa PO (tunai, transfer, kredit) terhubung langsung ke kartu persediaan dan utang pemasok.
              </p>
            </div>
            <div id="proses-produksi" className="bg-white border border-slate-200 rounded-xl p-5">
              <Factory className="w-5 h-5 text-emerald-700 mb-3" />
              <h2 className="text-sm font-semibold text-slate-900">Process Costing 10 Tahap</h2>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Mencatat bahan baku, tenaga kerja, BOP, unit ekuivalen, dan saldo Barang Dalam Proses (BDP) akhir periode.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <CheckCircle2 className="w-5 h-5 text-[#0F294A] mb-3" />
              <h2 className="text-sm font-semibold text-slate-900">Shopee & WhatsApp DP 50%</h2>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Memisahkan uang muka pelanggan dan pengakuan pendapatan saat penyerahan barang beserta HPP otomatis.
              </p>
            </div>
            <div id="laporan" className="bg-white border border-slate-200 rounded-xl p-5">
              <FileSpreadsheet className="w-5 h-5 text-emerald-700 mb-3" />
              <h2 className="text-sm font-semibold text-slate-900">Jurnal & Laporan Keuangan</h2>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Neraca saldo, buku besar, laba rugi, neraca, arus kas, dan laporan manajerial siap ekspor PDF & Excel.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200 px-6 py-4 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            <span>{companyName} · Sistem Informasi Akuntansi Terintegrasi</span>
          </div>
          <span>NPWP: {company.npwp_perusahaan || '01.482.991.7-413.000'}</span>
        </div>
      </footer>
    </div>
  );
}
