import React, { useEffect, useState } from 'react';
import { Download, KeyRound, Save, Upload } from 'lucide-react';
import { api } from '../services/api';
import { CompanyInfo, CompanyLogo, ConfirmDialog } from '../components/CommonUI';

const MODULE_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  master_data: 'Master Data',
  pembelian: 'Pembelian',
  persediaan: 'Persediaan',
  produksi: 'Produksi & HPP',
  penjualan: 'Penjualan',
  akuntansi: 'Akuntansi',
  laporan_keuangan: 'Laporan Keuangan',
  laporan_manajerial: 'Laporan Manajerial',
  pengaturan: 'Pengaturan',
};

export function PengaturanPage({
  activeTab,
  company,
  user,
  permissions = [],
  onCompanyUpdated,
  onToast,
}: {
  activeTab: string;
  company: CompanyInfo;
  user: any;
  permissions?: any[];
  onCompanyUpdated: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}) {
  const perm = permissions.find((p) => p.modul === 'pengaturan');
  const canEdit = user?.peran === 'Admin' || perm?.dapat_edit === 1;
  const [form, setForm] = useState<CompanyInfo>({ ...company });
  const [matrix, setMatrix] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [passForm, setPassForm] = useState({ old_password: '', new_password: '' });
  const [restoreData, setRestoreData] = useState<any>(null);

  useEffect(() => {
    setForm({ ...company });
  }, [company]);

  useEffect(() => {
    if (activeTab === 'pengaturan_akses') {
      api.get('/api/hak-akses').then(setMatrix).catch(() => {});
    }
    if (activeTab === 'pengaturan_sistem') {
      api.get('/api/audit-log?limit=40').then(setAuditLogs).catch(() => {});
    }
  }, [activeTab]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/api/pengaturan', form);
      onToast('Pengaturan berhasil disimpan.');
      onCompanyUpdated();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      onToast('Ukuran gambar maksimal 1,5 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm({ ...form, logo_url: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveMatrix = async () => {
    try {
      await api.put('/api/hak-akses', { items: matrix });
      onToast('Matriks hak akses peran berhasil diperbarui.');
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/auth/change-password', passForm);
      onToast('Password akun Anda berhasil diubah.');
      setPassForm({ old_password: '', new_password: '' });
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleDownloadBackup = async () => {
    try {
      const dump = await api.get('/api/backup');
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup_sia_smt_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onToast('Backup database berhasil diunduh.');
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const handleFileRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed.tables) throw new Error('Struktur file backup tidak valid.');
        setRestoreData(parsed);
      } catch (err: any) {
        onToast(err.message || 'Gagal membaca file backup.', 'error');
      }
    };
    reader.readAsText(file);
  };

  const confirmRestore = async () => {
    if (!restoreData) return;
    try {
      await api.post('/api/restore', { tables: restoreData.tables });
      onToast('Restore database berhasil. Memuat ulang pengaturan...');
      setRestoreData(null);
      onCompanyUpdated();
    } catch (err: any) {
      onToast(err.message, 'error');
      setRestoreData(null);
    }
  };

  const roles = Array.from(new Set(matrix.map((m) => m.peran)));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#0F294A]">Pengaturan Sistem & Keamanan</h1>
        <p className="text-xs text-slate-500 mt-0.5">Konfigurasi identitas perusahaan, kebijakan akuntansi, hak akses peran, dan backup database</p>
      </div>

      {activeTab === 'pengaturan_profil' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleSaveSettings} className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
            <h2 className="text-sm font-semibold text-slate-900">Profil & Logo Perusahaan</h2>

            <div className="flex flex-wrap items-center gap-4 p-4 bg-slate-50 border border-slate-200 rounded-lg">
              <CompanyLogo logoUrl={form.logo_url} name={form.nama_perusahaan} className="w-16 h-16" />
              <div className="flex-1 min-w-[200px] space-y-2">
                <label className="block font-medium text-slate-700">Unggah Logo Baru (PNG/JPG, maks 1,5 MB)</label>
                <input type="file" accept="image/*" onChange={handleLogoFile} className="text-xs text-slate-600" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Perusahaan</label>
                <input value={form.nama_perusahaan || ''} onChange={(e) => setForm({ ...form, nama_perusahaan: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">NPWP Perusahaan</label>
                <input value={form.npwp_perusahaan || ''} onChange={(e) => setForm({ ...form, npwp_perusahaan: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nomor Telepon</label>
                <input value={form.telepon_perusahaan || ''} onChange={(e) => setForm({ ...form, telepon_perusahaan: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Email Akuntansi</label>
                <input value={form.email_perusahaan || ''} onChange={(e) => setForm({ ...form, email_perusahaan: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Alamat Perusahaan & Gudang</label>
                <textarea rows={2} value={form.alamat_perusahaan || ''} onChange={(e) => setForm({ ...form, alamat_perusahaan: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
            </div>

            {canEdit && (
              <div className="flex justify-end pt-2">
                <button type="submit" className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#0F294A] text-white font-semibold rounded-lg">
                  <Save className="w-3.5 h-3.5" />
                  Simpan Profil Perusahaan
                </button>
              </div>
            )}
          </form>

          <form onSubmit={handleChangePassword} className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs h-fit">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0F294A]" />
              <h2 className="text-sm font-semibold text-slate-900">Ubah Password ({user.username})</h2>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Password Saat Ini</label>
              <input type="password" required value={passForm.old_password} onChange={(e) => setPassForm({ ...passForm, old_password: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Password Baru (min. 6 karakter)</label>
              <input type="password" required minLength={6} value={passForm.new_password} onChange={(e) => setPassForm({ ...passForm, new_password: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
            </div>
            <button type="submit" className="w-full py-2 bg-[#0F294A] text-white font-semibold rounded-lg">
              Perbarui Password
            </button>
          </form>
        </div>
      )}

      {activeTab === 'pengaturan_sistem' && (
        <div className="space-y-5">
          <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-xs">
            <h2 className="text-sm font-semibold text-slate-900">Kebijakan Akuntansi & Persediaan</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Metode Penilaian Persediaan</label>
                <select
                  value={form.metode_penilaian_persediaan || 'moving_average'}
                  onChange={(e) => setForm({ ...form, metode_penilaian_persediaan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="moving_average">Rata-Rata Tertimbang Bergerak (Moving Average)</option>
                  <option value="standard_cost">Harga Standar (Standard Cost)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Kebijakan Pengakuan Pendapatan</label>
                <select
                  value={form.kebijakan_pengakuan_pendapatan || 'saat_penyerahan'}
                  onChange={(e) => setForm({ ...form, kebijakan_pengakuan_pendapatan: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="saat_penyerahan">Saat Barang Dikirim / Diserahkan (Akrual)</option>
                </select>
              </div>
            </div>
            {canEdit && (
              <div className="flex justify-end">
                <button type="submit" className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#0F294A] text-white font-semibold rounded-lg">
                  <Save className="w-3.5 h-3.5" />
                  Simpan Pengaturan Sistem
                </button>
              </div>
            )}
          </form>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Riwayat Aktivitas Pengguna (Audit Trail)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2">Waktu (UTC)</th>
                    <th className="px-4 py-2">Pengguna</th>
                    <th className="px-4 py-2">Aksi</th>
                    <th className="px-4 py-2">Modul</th>
                    <th className="px-4 py-2">Referensi</th>
                    <th className="px-4 py-2">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-4 py-2 font-mono text-[11px] text-slate-500">{l.created_at}</td>
                      <td className="px-4 py-2 font-medium">{l.username}</td>
                      <td className="px-4 py-2 font-mono text-[11px]">{l.aksi}</td>
                      <td className="px-4 py-2">{l.modul}</td>
                      <td className="px-4 py-2 font-mono text-[11px]">{l.referensi}</td>
                      <td className="px-4 py-2 text-slate-600">{l.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'pengaturan_akses' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Matriks Hak Akses Berdasarkan Peran (4 Peran)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Admin selalu memiliki akses penuh. Atur izin Lihat (L), Tambah (T), Edit (E), dan Hapus (H) untuk Bagian Mandor, Bagian Produksi, dan Bagian Pemilik.
              </p>
            </div>
            {canEdit && (
              <button type="button" onClick={handleSaveMatrix} className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F294A] text-white text-xs font-semibold rounded-lg">
                <Save className="w-3.5 h-3.5" />
                Simpan Hak Akses
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-y border-slate-200 text-slate-700">
                  <th className="py-2.5 px-3 text-left">Modul</th>
                  {roles.map((r) => (
                    <th key={r} className="py-2.5 px-3 text-center">
                      <div>{r}</div>
                      {r !== 'Admin' && (
                        <div className="text-[10px] font-normal text-slate-500 mt-0.5">Lihat · Tambah · Edit · Hapus</div>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {Object.entries(MODULE_LABELS).map(([modKey, modLabel]) => (
                  <tr key={modKey} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-medium text-slate-900">{modLabel}</td>
                    {roles.map((r) => {
                      const entry = matrix.find((m) => m.peran === r && m.modul === modKey);
                      if (r === 'Admin') {
                        return (
                          <td key={r} className="py-2.5 px-3 text-center text-[11px] font-medium text-emerald-700">
                            Akses Penuh
                          </td>
                        );
                      }
                      const toggleField = (field: 'dapat_lihat' | 'dapat_tambah' | 'dapat_edit' | 'dapat_hapus', checked: boolean) => {
                        const val = checked ? 1 : 0;
                        setMatrix((prev) =>
                          prev.map((m) => {
                            if (m.peran !== r || m.modul !== modKey) return m;
                            const next = { ...m, [field]: val };
                            if (field !== 'dapat_lihat' && val === 1) {
                              next.dapat_lihat = 1;
                            }
                            if (field === 'dapat_lihat' && val === 0) {
                              next.dapat_tambah = 0;
                              next.dapat_edit = 0;
                              next.dapat_hapus = 0;
                            }
                            return next;
                          })
                        );
                      };
                      return (
                        <td key={r} className="py-2.5 px-3 text-center">
                          <div className="inline-flex items-center gap-2.5">
                            {(
                              [
                                ['dapat_lihat', 'L'],
                                ['dapat_tambah', 'T'],
                                ['dapat_edit', 'E'],
                                ['dapat_hapus', 'H'],
                              ] as const
                            ).map(([field, short]) => (
                              <label key={field} className="inline-flex items-center gap-1 cursor-pointer select-none" title={field.replace('dapat_', '').toUpperCase()}>
                                <input
                                  type="checkbox"
                                  disabled={!canEdit}
                                  checked={entry?.[field] === 1}
                                  onChange={(e) => toggleField(field, e.target.checked)}
                                  className="rounded border-slate-300 text-[#0F294A]"
                                />
                                <span className="text-[10px] text-slate-500">{short}</span>
                              </label>
                            ))}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'pengaturan_backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Backup Database</h2>
            <p className="text-xs text-slate-600">
              Unduh salinan lengkap seluruh 20 tabel utama transaksi, master data, jurnal akuntansi, dan pengaturan sistem dalam format JSON.
            </p>
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F294A] text-white text-xs font-semibold rounded-lg"
            >
              <Download className="w-4 h-4" />
              Unduh Backup Database (.json)
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Restore Database</h2>
            <p className="text-xs text-slate-600">
              Pulihkan database dari file backup JSON sebelumnya. Proses ini akan menggantikan data saat ini dengan data dari file backup.
            </p>
            {canEdit ? (
              <label className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer hover:bg-slate-50">
                <Upload className="w-4 h-4" />
                Pilih File Backup (.json)
                <input type="file" accept=".json,application/json" onChange={handleFileRestore} className="hidden" />
              </label>
            ) : (
              <p className="text-xs text-amber-700">Anda hanya memiliki izin baca pada pengaturan.</p>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(restoreData)}
        title="Konfirmasi Restore Database?"
        message={`Data saat ini akan digantikan dengan backup tanggal ${restoreData?.exportedAt || ''}. Pastikan Anda sudah mengunduh backup terbaru sebelum melanjutkan.`}
        confirmLabel="Ya, Restore Sekarang"
        onConfirm={confirmRestore}
        onCancel={() => setRestoreData(null)}
      />
    </div>
  );
}
