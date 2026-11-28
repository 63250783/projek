import React, { useEffect, useState } from 'react';
import { Lock, Plus, RotateCcw } from 'lucide-react';
import { api } from '../services/api';
import { formatRupiah, formatTanggal, todayISO } from '../utils/format';
import {
  ColumnDef,
  CompanyInfo,
  ConfirmDialog,
  DataTable,
  Modal,
  StatusText,
} from '../components/CommonUI';

export function AkuntansiPage({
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
  const perm = permissions.find((p) => p.modul === 'akuntansi');
  const canTambah = user?.peran === 'Admin' || perm?.dapat_tambah === 1;
  const canEdit = user?.peran === 'Admin' || perm?.dapat_edit === 1;

  const [akunList, setAkunList] = useState<any[]>([]);
  const [jurnalList, setJurnalList] = useState<any[]>([]);
  const [periodeList, setPeriodeList] = useState<any[]>([]);
  const [bukuBesar, setBukuBesar] = useState<any>(null);
  const [neracaSaldo, setNeracaSaldo] = useState<any>(null);

  const [selectedAkunId, setSelectedAkunId] = useState<string>('');
  const [startDate, setStartDate] = useState('2026-10-01');
  const [endDate, setEndDate] = useState('2026-11-30');

  const [manualOpen, setManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    tanggal_jurnal: todayISO(),
    jenis_jurnal: activeTab === 'akuntansi_penyesuaian' ? 'penyesuaian' : 'umum',
    keterangan: '',
    lines: [
      { akun_id: '', keterangan: '', debit: 0, kredit: 0 },
      { akun_id: '', keterangan: '', debit: 0, kredit: 0 },
    ],
  });

  const [reverseTarget, setReverseTarget] = useState<any>(null);
  const [closeTarget, setCloseTarget] = useState<any>(null);

  const jenisMap: Record<string, string> = {
    akuntansi_jurnal_umum: 'semua',
    akuntansi_jurnal_pembelian: 'pembelian',
    akuntansi_jurnal_penjualan: 'penjualan',
    akuntansi_jurnal_kas_masuk: 'penerimaan_kas',
    akuntansi_jurnal_kas_keluar: 'pengeluaran_kas',
    akuntansi_penyesuaian: 'penyesuaian',
  };

  const loadData = async () => {
    try {
      const [ak, per] = await Promise.all([api.get('/api/akun'), api.get('/api/periode')]);
      setAkunList(ak);
      setPeriodeList(per);
      if (ak.length > 0 && !selectedAkunId) setSelectedAkunId(String(ak[0].id));

      if (jenisMap[activeTab]) {
        const jrn = await api.get(
          `/api/akuntansi/jurnal?jenis=${jenisMap[activeTab]}&start=${startDate}&end=${endDate}`
        );
        setJurnalList(jrn);
      } else if (activeTab === 'akuntansi_neraca_saldo') {
        const ns = await api.get(`/api/akuntansi/neraca-saldo?end=${endDate}`);
        setNeracaSaldo(ns);
      }
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadData();
  }, [activeTab, startDate, endDate]);

  useEffect(() => {
    if (activeTab === 'akuntansi_buku_besar' && selectedAkunId) {
      api
        .get(`/api/akuntansi/buku-besar?akun_id=${selectedAkunId}&start=${startDate}&end=${endDate}`)
        .then(setBukuBesar)
        .catch(() => {});
    }
  }, [activeTab, selectedAkunId, startDate, endDate]);

  const totalDebitForm = manualForm.lines.reduce((s, l) => s + Number(l.debit || 0), 0);
  const totalKreditForm = manualForm.lines.reduce((s, l) => s + Number(l.kredit || 0), 0);
  const isBalanced = Math.abs(totalDebitForm - totalKreditForm) < 0.01 && totalDebitForm > 0;

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isBalanced) {
      onToast('Jurnal tidak seimbang. Total Debit wajib sama dengan Total Kredit.', 'error');
      return;
    }
    try {
      await api.post('/api/akuntansi/jurnal', {
        ...manualForm,
        jenis_jurnal: activeTab === 'akuntansi_penyesuaian' ? 'penyesuaian' : manualForm.jenis_jurnal,
      });
      onToast('Jurnal berhasil diposting ke Buku Besar.');
      setManualOpen(false);
      loadData();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleReverse = async () => {
    if (!reverseTarget) return;
    try {
      await api.post(`/api/akuntansi/jurnal/${reverseTarget.id}/balik`, {
        tanggal_pembalik: todayISO(),
        alasan: 'Koreksi jurnal oleh Akuntansi',
      });
      onToast('Jurnal pembalik berhasil dibuat.');
      setReverseTarget(null);
      loadData();
    } catch (err: any) {
      onToast(err.message, 'error');
      setReverseTarget(null);
    }
  };

  const handleClosePeriod = async () => {
    if (!closeTarget) return;
    try {
      const res = await api.post('/api/akuntansi/tutup-buku', { periode_id: closeTarget.id });
      onToast(`Tutup buku ${res.periode} selesai. Periode dikunci dan laba/rugi dipindahkan ke Laba Ditahan.`);
      setCloseTarget(null);
      loadData();
    } catch (err: any) {
      onToast(err.message, 'error');
      setCloseTarget(null);
    }
  };

  const tabTitles: Record<string, string> = {
    akuntansi_akun: 'Daftar Akun & Saldo Berjalan',
    akuntansi_jurnal_umum: 'Jurnal Umum & Otomatis',
    akuntansi_jurnal_pembelian: 'Jurnal Pembelian',
    akuntansi_jurnal_penjualan: 'Jurnal Penjualan',
    akuntansi_jurnal_kas_masuk: 'Jurnal Penerimaan Kas',
    akuntansi_jurnal_kas_keluar: 'Jurnal Pengeluaran Kas',
    akuntansi_buku_besar: 'Buku Besar (General Ledger)',
    akuntansi_neraca_saldo: 'Neraca Saldo (Trial Balance)',
    akuntansi_penyesuaian: 'Jurnal Penyesuaian',
    akuntansi_tutup_buku: 'Tutup Buku & Penguncian Periode',
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F294A]">{tabTitles[activeTab] || 'Modul Akuntansi'}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pencatatan akuntansi berpasangan (double-entry) terhubung otomatis dengan seluruh transaksi operasional
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg" />
          <span className="text-slate-400">s.d.</span>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg" />
        </div>
      </div>

      {activeTab === 'akuntansi_akun' && (
        <DataTable
          title="Daftar Akun & Mutasi Saldo"
          data={akunList}
          columns={[
            { key: 'kode_akun', header: 'Kode' },
            { key: 'nama_akun', header: 'Nama Akun' },
            { key: 'kategori_akun', header: 'Kategori' },
            { key: 'saldo_normal', header: 'Saldo Normal' },
            { key: 'total_debit', header: 'Total Debit', align: 'right', render: (r) => formatRupiah(r.total_debit), exportFormat: 'rupiah' },
            { key: 'total_kredit', header: 'Total Kredit', align: 'right', render: (r) => formatRupiah(r.total_kredit), exportFormat: 'rupiah' },
            {
              key: 'saldo_akhir',
              header: 'Saldo Akhir',
              align: 'right',
              render: (r) => {
                const bal = r.saldo_normal === 'Debit' ? Number(r.total_debit) - Number(r.total_kredit) : Number(r.total_kredit) - Number(r.total_debit);
                return <span className="font-semibold">{formatRupiah(bal)}</span>;
              },
              exportValue: (r) => (r.saldo_normal === 'Debit' ? Number(r.total_debit) - Number(r.total_kredit) : Number(r.total_kredit) - Number(r.total_debit)),
              exportFormat: 'rupiah',
            },
          ]}
          company={company}
          preparerName={user.nama_lengkap}
          exportFilename="daftar_akun"
          pageSize={20}
        />
      )}

      {jenisMap[activeTab] && (
        <DataTable
          title={tabTitles[activeTab]}
          data={jurnalList}
          periodLabel={`${formatTanggal(startDate)} s.d. ${formatTanggal(endDate)}`}
          columns={[
            { key: 'tanggal_jurnal', header: 'Tanggal', render: (r) => formatTanggal(r.tanggal_jurnal), exportFormat: 'tanggal' },
            { key: 'nomor_jurnal', header: 'No. Jurnal' },
            { key: 'jenis_jurnal', header: 'Jenis', render: (r) => r.jenis_jurnal.replace('_', ' ').toUpperCase() },
            { key: 'referensi_nomor', header: 'Referensi' },
            {
              key: 'keterangan',
              header: 'Uraian & Detail Akun',
              render: (r) => (
                <div>
                  <p className="font-medium text-slate-900">{r.keterangan}</p>
                  <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
                    {(r.lines || []).map((l: any) => (
                      <div key={l.id} className="flex justify-between gap-4 border-b border-slate-100/80 pb-0.5 last:border-0">
                        <span className={l.kredit > 0 ? 'pl-4 text-slate-500' : ''}>{l.kode_akun} {l.nama_akun}</span>
                        <span className="font-mono-num shrink-0">
                          {l.debit > 0 ? `D ${formatRupiah(l.debit)}` : `K ${formatRupiah(l.kredit)}`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ),
            },
            { key: 'total_debit', header: 'Debit', align: 'right', render: (r) => formatRupiah(r.total_debit), exportFormat: 'rupiah' },
            { key: 'total_kredit', header: 'Kredit', align: 'right', render: (r) => formatRupiah(r.total_kredit), exportFormat: 'rupiah' },
            { key: 'status', header: 'Status', render: (r) => <StatusText status={r.status} /> },
            {
              key: '_actions',
              header: 'Koreksi',
              align: 'center',
              render: (r) =>
                r.status === 'posted' && canEdit ? (
                  <button
                    type="button"
                    onClick={() => setReverseTarget(r)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-amber-700 hover:bg-amber-50 rounded"
                    title="Buat Jurnal Pembalik"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Balik
                  </button>
                ) : null,
            },
          ]}
          company={company}
          preparerName={user.nama_lengkap}
          exportFilename={activeTab}
          actions={
            canTambah ? (
              <button
                type="button"
                onClick={() => {
                  setManualForm({
                    tanggal_jurnal: todayISO(),
                    jenis_jurnal: activeTab === 'akuntansi_penyesuaian' ? 'penyesuaian' : 'umum',
                    keterangan: '',
                    lines: [
                      { akun_id: String(akunList[0]?.id || ''), keterangan: '', debit: 0, kredit: 0 },
                      { akun_id: String(akunList[1]?.id || ''), keterangan: '', debit: 0, kredit: 0 },
                    ],
                  });
                  setManualOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a66] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {activeTab === 'akuntansi_penyesuaian' ? 'Input Jurnal Penyesuaian' : 'Input Jurnal Manual'}
              </button>
            ) : undefined
          }
        />
      )}

      {activeTab === 'akuntansi_buku_besar' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold text-slate-700">Akun Buku Besar:</label>
              <select
                value={selectedAkunId}
                onChange={(e) => setSelectedAkunId(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white min-w-[280px]"
              >
                {akunList.map((a) => (
                  <option key={a.id} value={a.id}>{a.kode_akun} - {a.nama_akun}</option>
                ))}
              </select>
            </div>
            {bukuBesar && (
              <div className="flex flex-wrap gap-5 text-xs">
                <span>Saldo Awal: <strong className="font-mono-num">{formatRupiah(bukuBesar.saldo_awal)}</strong></span>
                <span>Saldo Akhir: <strong className="font-mono-num text-[#0F294A]">{formatRupiah(bukuBesar.saldo_akhir)}</strong></span>
              </div>
            )}
          </div>

          <DataTable
            title={`Buku Besar: ${bukuBesar?.akun?.kode_akun || ''} - ${bukuBesar?.akun?.nama_akun || ''}`}
            periodLabel={`${formatTanggal(startDate)} s.d. ${formatTanggal(endDate)}`}
            data={bukuBesar?.rows || []}
            columns={[
              { key: 'tanggal_jurnal', header: 'Tanggal', render: (r) => formatTanggal(r.tanggal_jurnal), exportFormat: 'tanggal' },
              { key: 'nomor_jurnal', header: 'No. Jurnal' },
              { key: 'referensi_nomor', header: 'Referensi' },
              { key: 'keterangan', header: 'Keterangan' },
              { key: 'debit', header: 'Debit', align: 'right', render: (r) => (r.debit > 0 ? formatRupiah(r.debit) : '-'), exportFormat: 'rupiah' },
              { key: 'kredit', header: 'Kredit', align: 'right', render: (r) => (r.kredit > 0 ? formatRupiah(r.kredit) : '-'), exportFormat: 'rupiah' },
              { key: 'saldo_berjalan', header: 'Saldo Berjalan', align: 'right', render: (r) => <strong className="font-mono-num">{formatRupiah(r.saldo_berjalan)}</strong>, exportFormat: 'rupiah' },
            ]}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename={`buku_besar_${bukuBesar?.akun?.kode_akun || 'akun'}`}
            pageSize={25}
          />
        </div>
      )}

      {activeTab === 'akuntansi_neraca_saldo' && neracaSaldo && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-4">
              <span>Total Debit: <strong className="font-mono-num text-[#0F294A]">{formatRupiah(neracaSaldo.total_debit)}</strong></span>
              <span>Total Kredit: <strong className="font-mono-num text-[#0F294A]">{formatRupiah(neracaSaldo.total_kredit)}</strong></span>
            </div>
            <span className={`font-semibold ${neracaSaldo.seimbang ? 'text-emerald-700' : 'text-red-700'}`}>
              {neracaSaldo.seimbang ? 'Status: SEIMBANG (Debit = Kredit)' : 'Status: TIDAK SEIMBANG'}
            </span>
          </div>

          <DataTable
            title="Neraca Saldo (Trial Balance)"
            periodLabel={`Per Tanggal ${formatTanggal(endDate)}`}
            data={neracaSaldo.rows}
            columns={[
              { key: 'kode_akun', header: 'Kode Akun' },
              { key: 'nama_akun', header: 'Nama Akun' },
              { key: 'kategori_akun', header: 'Kategori' },
              { key: 'saldo_debit', header: 'Saldo Debit', align: 'right', render: (r) => (r.saldo_debit > 0 ? formatRupiah(r.saldo_debit) : '-'), exportFormat: 'rupiah' },
              { key: 'saldo_kredit', header: 'Saldo Kredit', align: 'right', render: (r) => (r.saldo_kredit > 0 ? formatRupiah(r.saldo_kredit) : '-'), exportFormat: 'rupiah' },
            ]}
            totalsRow={{
              kode_akun: 'TOTAL',
              nama_akun: neracaSaldo.seimbang ? 'SEIMBANG' : 'SELISIH',
              saldo_debit: neracaSaldo.total_debit,
              saldo_kredit: neracaSaldo.total_kredit,
            }}
            company={company}
            preparerName={user.nama_lengkap}
            exportFilename="neraca_saldo"
            pageSize={40}
          />
        </div>
      )}

      {activeTab === 'akuntansi_tutup_buku' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Tutup Buku Bulanan & Penguncian Periode</h2>
            <p className="text-xs text-slate-600 mt-1">
              Proses tutup buku akan membuat Jurnal Penutup untuk memindahkan seluruh saldo Pendapatan, HPP, dan Beban ke akun Laba Ditahan (3-2000), lalu mengunci periode agar tidak ada transaksi baru yang masuk ke periode tertutup.
            </p>
          </div>
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
            {periodeList.map((p) => (
              <div key={p.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-xs bg-white">
                <div>
                  <p className="font-semibold text-slate-900">{p.nama_periode} ({p.kode_periode})</p>
                  <p className="text-slate-500">{formatTanggal(p.tanggal_mulai)} s.d. {formatTanggal(p.tanggal_selesai)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusText status={p.status} />
                  {p.status === 'terbuka' ? (
                    canEdit ? (
                      <button
                        type="button"
                        onClick={() => setCloseTarget(p)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0F294A] text-white font-semibold rounded-lg hover:bg-[#173a66]"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Tutup Buku Periode Ini
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500">Menunggu otorisasi tutup buku</span>
                    )
                  ) : (
                    <span className="text-[11px] text-slate-500">Ditutup oleh {p.nama_penutup || 'Akuntan'}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal Input Jurnal Manual / Penyesuaian */}
      <Modal open={manualOpen} onClose={() => setManualOpen(false)} title="Input Jurnal Umum / Penyesuaian" maxWidth="max-w-3xl">
        <form onSubmit={handleManualSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Tanggal Jurnal</label>
              <input type="date" required value={manualForm.tanggal_jurnal} onChange={(e) => setManualForm({ ...manualForm, tanggal_jurnal: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Keterangan Transaksi</label>
              <input required value={manualForm.keterangan} onChange={(e) => setManualForm({ ...manualForm, keterangan: e.target.value })} placeholder="Contoh: Penyesuaian penyusutan peralatan kantor" className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <span className="font-semibold text-slate-800">Baris Jurnal (Debit = Kredit)</span>
              <button type="button" onClick={() => setManualForm({ ...manualForm, lines: [...manualForm.lines, { akun_id: String(akunList[0]?.id || ''), keterangan: '', debit: 0, kredit: 0 }] })} className="text-[#0F294A] font-medium hover:underline">
                + Tambah Baris
              </button>
            </div>
            {manualForm.lines.map((ln, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-lg border border-slate-200">
                <div className="col-span-5">
                  <select required value={ln.akun_id} onChange={(e) => {
                    const next = [...manualForm.lines]; next[idx].akun_id = e.target.value; setManualForm({ ...manualForm, lines: next });
                  }} className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white">
                    {akunList.map((a) => <option key={a.id} value={a.id}>{a.kode_akun} - {a.nama_akun}</option>)}
                  </select>
                </div>
                <div className="col-span-3">
                  <input type="number" min="0" value={ln.debit} onChange={(e) => {
                    const next = [...manualForm.lines]; next[idx].debit = Number(e.target.value); setManualForm({ ...manualForm, lines: next });
                  }} placeholder="Debit" className="w-full px-2 py-1.5 border border-slate-300 rounded text-right" />
                </div>
                <div className="col-span-3">
                  <input type="number" min="0" value={ln.kredit} onChange={(e) => {
                    const next = [...manualForm.lines]; next[idx].kredit = Number(e.target.value); setManualForm({ ...manualForm, lines: next });
                  }} placeholder="Kredit" className="w-full px-2 py-1.5 border border-slate-300 rounded text-right" />
                </div>
                <div className="col-span-1 text-right">
                  {manualForm.lines.length > 2 && (
                    <button type="button" onClick={() => setManualForm({ ...manualForm, lines: manualForm.lines.filter((_, i) => i !== idx) })} className="text-red-600">×</button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex justify-between items-center">
            <div className="space-x-4 font-mono-num">
              <span>Total Debit: <strong>{formatRupiah(totalDebitForm)}</strong></span>
              <span>Total Kredit: <strong>{formatRupiah(totalKreditForm)}</strong></span>
            </div>
            <span className={`font-semibold ${isBalanced ? 'text-emerald-700' : 'text-red-700'}`}>
              {isBalanced ? 'Seimbang' : 'Belum Seimbang'}
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setManualOpen(false)} className="px-4 py-2 border border-slate-300 rounded-lg">Batal</button>
            <button type="submit" disabled={!isBalanced} className="px-5 py-2 bg-[#0F294A] text-white font-semibold rounded-lg disabled:opacity-50">
              Posting Jurnal
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(reverseTarget)}
        title="Buat Jurnal Pembalik?"
        message={`Jurnal ${reverseTarget?.nomor_jurnal} akan dibalik secara otomatis dengan membuat jurnal koreksi berlawanan (status jurnal asli menjadi Reversed).`}
        confirmLabel="Ya, Balik Jurnal"
        onConfirm={handleReverse}
        onCancel={() => setReverseTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(closeTarget)}
        danger={false}
        title={`Tutup Buku Periode ${closeTarget?.nama_periode}?`}
        message="Setelah ditutup, seluruh transaksi baru dan pengeditan pada periode ini akan dikunci dan saldo akun nominal dipindahkan ke Laba Ditahan."
        confirmLabel="Ya, Tutup Buku & Kunci"
        onConfirm={handleClosePeriod}
        onCancel={() => setCloseTarget(null)}
      />
    </div>
  );
}
