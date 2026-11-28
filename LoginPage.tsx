import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, User } from 'lucide-react';
import { api, setAuthToken } from '../services/api';
import { CompanyInfo, CompanyLogo } from '../components/CommonUI';

const DEMO_ACCOUNTS = [
  { username: 'admin', role: 'Admin', desc: 'Master data, pembelian, penjualan, pembayaran, jurnal & laporan' },
  { username: 'mandor', role: 'Bagian Mandor', desc: 'Persediaan gudang tunggal, barang masuk & barang keluar' },
  { username: 'produksi', role: 'Bagian Produksi', desc: 'Tahapan produksi, pemakaian bahan, biaya produksi & BDP' },
  { username: 'pemilik', role: 'Bagian Pemilik', desc: 'Dashboard eksekutif, laporan keuangan & laporan manajerial' },
];

export function LoginPage({
  company,
  onBack,
  onSuccess,
}: {
  company: CompanyInfo;
  onBack: () => void;
  onSuccess: (payload: { user: any; permissions: any[] }) => void;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Username dan password wajib diisi.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post<{ token: string; user: any; permissions: any[] }>('/api/auth/login', {
        username: username.trim(),
        password,
        rememberMe,
      });
      setAuthToken(res.token);
      onSuccess({ user: res.user, permissions: res.permissions });
    } catch (err: any) {
      setError(err.message || 'Login gagal. Periksa username dan password Anda.');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (uname: string) => {
    setUsername(uname);
    setPassword('SinarMulya2026!');
    setError('');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4">
      <div className="max-w-4xl w-full mx-auto">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0F294A] mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Kembali ke Halaman Pembuka
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          {/* Form Login */}
          <div className="lg:col-span-7 p-6 sm:p-8">
            <div className="flex items-center gap-3 mb-6">
              <CompanyLogo logoUrl={company.logo_url} name={company.nama_perusahaan} className="w-11 h-11" />
              <div>
                <h1 className="text-lg font-bold text-[#0F294A]">Login SIA {company.nama_perusahaan || 'PT Sinar Mulya Teknika'}</h1>
                <p className="text-xs text-slate-500">Masukkan kredensial pengguna untuk mengakses sistem</p>
              </div>
            </div>

            {error && (
              <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Username</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Contoh: admin"
                    autoComplete="username"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/20 focus:border-[#0F294A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password"
                    autoComplete="current-password"
                    className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/20 focus:border-[#0F294A]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label={showPass ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-slate-300 text-[#0F294A] focus:ring-[#0F294A]"
                  />
                  <span>Ingat sesi login (7 hari)</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a66] disabled:opacity-60 transition-colors"
              >
                {loading ? 'Memverifikasi...' : 'Login'}
              </button>
            </form>
          </div>

          {/* Panel Akun Data Pengujian */}
          <div className="lg:col-span-5 bg-slate-50 border-t lg:border-t-0 lg:border-l border-slate-200 p-6 sm:p-8">
            <h2 className="text-xs font-semibold text-[#0F294A]">Akun Data Pengujian (4 Peran)</h2>
            <p className="text-xs text-slate-500 mt-1">
              Klik salah satu peran di bawah untuk mengisi kredensial pengujian secara cepat (password default: <code className="font-mono text-slate-700">SinarMulya2026!</code>).
            </p>

            <div className="mt-4 space-y-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.username}
                  type="button"
                  onClick={() => fillDemo(acc.username)}
                  className="w-full text-left px-3 py-2.5 bg-white border border-slate-200 rounded-lg hover:border-[#0F294A] hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">{acc.role}</span>
                    <span className="font-mono text-[11px] text-[#0F294A]">{acc.username}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">{acc.desc}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
