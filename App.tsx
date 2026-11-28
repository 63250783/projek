import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Factory,
  FileText,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingBag,
  ShoppingCart,
  X,
} from 'lucide-react';
import { api, setAuthToken } from './services/api';
import { CompanyInfo, CompanyLogo } from './components/CommonUI';
import { WelcomePage } from './pages/WelcomePage';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { MasterDataPage } from './pages/MasterDataPage';
import { PembelianPage } from './pages/PembelianPage';
import { PersediaanPage } from './pages/PersediaanPage';
import { ProduksiPage } from './pages/ProduksiPage';
import { PenjualanPage } from './pages/PenjualanPage';
import { AkuntansiPage } from './pages/AkuntansiPage';
import { LaporanKeuanganPage } from './pages/LaporanKeuanganPage';
import { LaporanManajerialPage } from './pages/LaporanManajerialPage';
import { PengaturanPage } from './pages/PengaturanPage';

interface MenuItem {
  id: string;
  label: string;
  moduleKey: string;
  icon: React.ComponentType<{ className?: string }>;
  children?: { id: string; label: string }[];
}

const MENU_TREE: MenuItem[] = [
  { id: 'dashboard', label: 'Dashboard', moduleKey: 'dashboard', icon: LayoutDashboard },
  {
    id: 'master_data',
    label: 'Master Data',
    moduleKey: 'master_data',
    icon: FolderKanban,
    children: [
      { id: 'master_pengguna', label: 'Data Pengguna' },
      { id: 'master_barang', label: 'Data Barang' },
      { id: 'master_pemasok', label: 'Data Pemasok' },
      { id: 'master_pelanggan', label: 'Data Pelanggan' },
      { id: 'master_akun', label: 'Data Akun' },
      { id: 'master_periode', label: 'Periode Akuntansi' },
    ],
  },
  {
    id: 'pembelian',
    label: 'Pembelian',
    moduleKey: 'pembelian',
    icon: ShoppingBag,
    children: [
      { id: 'pembelian_transaksi', label: 'Transaksi Pembelian' },
      { id: 'pembelian_detail', label: 'Detail Pembelian' },
      { id: 'pembelian_pembayaran', label: 'Pembayaran Pembelian' },
      { id: 'pembelian_riwayat', label: 'Riwayat Pembelian' },
    ],
  },
  {
    id: 'persediaan',
    label: 'Persediaan',
    moduleKey: 'persediaan',
    icon: Package,
    children: [
      { id: 'persediaan_stok', label: 'Daftar Stok Barang' },
      { id: 'persediaan_masuk', label: 'Barang Masuk' },
      { id: 'persediaan_keluar', label: 'Barang Keluar' },
      { id: 'persediaan_mutasi', label: 'Mutasi Stok' },
      { id: 'persediaan_kartu', label: 'Kartu Persediaan' },
      { id: 'persediaan_minimum', label: 'Stok Minimum' },
      { id: 'persediaan_penyesuaian', label: 'Penyesuaian Persediaan' },
    ],
  },
  {
    id: 'produksi',
    label: 'Produksi dan HPP',
    moduleKey: 'produksi',
    icon: Factory,
    children: [
      { id: 'produksi_data', label: 'Data Produksi' },
      { id: 'produksi_detail', label: 'Detail Produksi' },
      { id: 'produksi_tahapan', label: 'Tahapan Produksi' },
      { id: 'produksi_bahan', label: 'Pemakaian Bahan Baku' },
      { id: 'produksi_tk', label: 'Biaya Tenaga Kerja' },
      { id: 'produksi_bop', label: 'Biaya Overhead Pabrik' },
      { id: 'produksi_hpp', label: 'Perhitungan HPP' },
      { id: 'produksi_bdp', label: 'Barang Dalam Proses (BDP)' },
      { id: 'produksi_laporan', label: 'Laporan Biaya Produksi' },
    ],
  },
  {
    id: 'penjualan',
    label: 'Penjualan',
    moduleKey: 'penjualan',
    icon: ShoppingCart,
    children: [
      { id: 'penjualan_transaksi', label: 'Transaksi Penjualan' },
      { id: 'penjualan_detail', label: 'Detail Penjualan' },
      { id: 'penjualan_pembayaran', label: 'Pembayaran Penjualan' },
      { id: 'penjualan_shopee', label: 'Penjualan Shopee' },
      { id: 'penjualan_whatsapp', label: 'Penjualan WhatsApp' },
      { id: 'penjualan_piutang', label: 'Piutang Pelanggan' },
      { id: 'penjualan_pengiriman', label: 'Pengiriman Barang' },
      { id: 'penjualan_riwayat', label: 'Riwayat Penjualan' },
    ],
  },
  {
    id: 'akuntansi',
    label: 'Akuntansi',
    moduleKey: 'akuntansi',
    icon: BookOpen,
    children: [
      { id: 'akuntansi_akun', label: 'Daftar Akun' },
      { id: 'akuntansi_jurnal_umum', label: 'Jurnal Umum' },
      { id: 'akuntansi_jurnal_pembelian', label: 'Jurnal Pembelian' },
      { id: 'akuntansi_jurnal_penjualan', label: 'Jurnal Penjualan' },
      { id: 'akuntansi_jurnal_kas_masuk', label: 'Jurnal Penerimaan Kas' },
      { id: 'akuntansi_jurnal_kas_keluar', label: 'Jurnal Pengeluaran Kas' },
      { id: 'akuntansi_buku_besar', label: 'Buku Besar' },
      { id: 'akuntansi_neraca_saldo', label: 'Neraca Saldo' },
      { id: 'akuntansi_penyesuaian', label: 'Jurnal Penyesuaian' },
      { id: 'akuntansi_tutup_buku', label: 'Tutup Buku' },
    ],
  },
  {
    id: 'laporan_keuangan',
    label: 'Laporan Keuangan',
    moduleKey: 'laporan_keuangan',
    icon: FileText,
    children: [
      { id: 'lap_keu_laba_rugi', label: 'Laporan Laba Rugi' },
      { id: 'lap_keu_neraca', label: 'Laporan Posisi Keuangan (Neraca)' },
      { id: 'lap_keu_arus_kas', label: 'Laporan Arus Kas' },
      { id: 'lap_keu_ekuitas', label: 'Laporan Perubahan Ekuitas' },
      { id: 'lap_keu_hpp_produksi', label: 'Laporan Harga Pokok Produksi' },
      { id: 'lap_keu_hpp_penjualan', label: 'Laporan Harga Pokok Penjualan' },
    ],
  },
  {
    id: 'laporan_manajerial',
    label: 'Laporan Manajerial',
    moduleKey: 'laporan_manajerial',
    icon: BarChart3,
    children: [
      { id: 'lap_man_penjualan', label: 'Laporan Penjualan' },
      { id: 'lap_man_pembelian', label: 'Laporan Pembelian' },
      { id: 'lap_man_persediaan', label: 'Laporan Persediaan' },
      { id: 'lap_man_mutasi', label: 'Laporan Mutasi Stok' },
      { id: 'lap_man_piutang', label: 'Laporan Piutang' },
      { id: 'lap_man_utang', label: 'Laporan Utang' },
      { id: 'lap_man_produksi', label: 'Laporan Produksi' },
      { id: 'lap_man_biaya_produksi', label: 'Laporan Biaya Produksi' },
      { id: 'lap_man_efisiensi', label: 'Laporan Efisiensi Produksi' },
      { id: 'lap_man_terlaris', label: 'Laporan Produk Terlaris' },
      { id: 'lap_man_laba_produk', label: 'Laporan Laba Kotor per Produk' },
      { id: 'lap_man_kanal', label: 'Laporan Penjualan per Kanal' },
      { id: 'lap_man_target', label: 'Target dan Realisasi Produksi' },
    ],
  },
  {
    id: 'pengaturan',
    label: 'Pengaturan',
    moduleKey: 'pengaturan',
    icon: Settings,
    children: [
      { id: 'pengaturan_profil', label: 'Profil Perusahaan' },
      { id: 'pengaturan_sistem', label: 'Pengaturan Sistem' },
      { id: 'pengaturan_akses', label: 'Pengaturan Hak Akses' },
      { id: 'pengaturan_backup', label: 'Backup dan Restore Database' },
      { id: 'logout', label: 'Logout' },
    ],
  },
];

export default function App() {
  const [screen, setScreen] = useState<'welcome' | 'login' | 'app'>('welcome');
  const [checkingSession, setCheckingSession] = useState(true);
  const [company, setCompany] = useState<CompanyInfo>({});
  const [user, setUser] = useState<any>(null);
  const [permissions, setPermissions] = useState<any[]>([]);

  const [activeSubMenu, setActiveSubMenu] = useState('dashboard');
  const [expandedGroup, setExpandedGroup] = useState<string>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4200);
  };

  const loadCompany = async () => {
    try {
      const c = await api.get<CompanyInfo>('/api/public/company');
      setCompany(c);
    } catch {
      // ignore
    }
  };

  const canViewModule = (modKey: string, perms = permissions, u = user) => {
    if (!u) return false;
    if (u.peran === 'Admin') return true;
    const p = perms.find((x) => x.modul === modKey);
    return p?.dapat_lihat === 1;
  };

  const getDefaultMenu = (perms = permissions, u = user): { subId: string; groupId: string } => {
    if (canViewModule('dashboard', perms, u)) {
      return { subId: 'dashboard', groupId: 'dashboard' };
    }
    const first = MENU_TREE.find((m) => canViewModule(m.moduleKey, perms, u));
    if (!first) return { subId: 'dashboard', groupId: 'dashboard' };
    return {
      subId: first.children?.[0]?.id || first.id,
      groupId: first.id,
    };
  };

  const loadNotifications = async (perms = permissions, u = user) => {
    if (!canViewModule('dashboard', perms, u)) {
      setNotifications([]);
      return;
    }
    try {
      const dash = await api.get('/api/dashboard?periode=all');
      setNotifications(dash.notifikasi || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadCompany();
    api
      .get<{ user: any; permissions: any[] }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        setPermissions(res.permissions);
        const def = getDefaultMenu(res.permissions, res.user);
        setActiveSubMenu(def.subId);
        setExpandedGroup(def.groupId);
        setScreen('app');
        loadNotifications(res.permissions, res.user);
      })
      .catch(() => {
        setScreen('welcome');
      })
      .finally(() => setCheckingSession(false));
  }, []);

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    setPermissions([]);
    setNotifications([]);
    setScreen('login');
  };

  const navigateTo = (subId: string) => {
    if (subId === 'logout') {
      handleLogout();
      return;
    }
    const parent = MENU_TREE.find((m) => m.id === subId || m.children?.some((c) => c.id === subId));
    if (parent && !canViewModule(parent.moduleKey)) {
      showToast('Anda tidak memiliki akses ke modul tersebut.', 'error');
      return;
    }
    setActiveSubMenu(subId);
    if (parent) setExpandedGroup(parent.id);
    setSidebarOpen(false);
    setNotifOpen(false);
  };

  const getBreadcrumb = (): { group: string; item: string } => {
    for (const m of MENU_TREE) {
      if (m.id === activeSubMenu) return { group: 'Utama', item: m.label };
      const child = m.children?.find((c) => c.id === activeSubMenu);
      if (child) return { group: m.label, item: child.label };
    }
    return { group: 'Utama', item: 'Dashboard' };
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-xs text-slate-500">
        Memuat SIA PT Sinar Mulya Teknika...
      </div>
    );
  }

  if (screen === 'welcome') {
    return <WelcomePage company={company} onGoLogin={() => setScreen('login')} />;
  }

  if (screen === 'login') {
    return (
      <LoginPage
        company={company}
        onBack={() => setScreen('welcome')}
        onSuccess={({ user: u, permissions: p }) => {
          setUser(u);
          setPermissions(p);
          const def = getDefaultMenu(p, u);
          setActiveSubMenu(def.subId);
          setExpandedGroup(def.groupId);
          setScreen('app');
          loadNotifications(p, u);
        }}
      />
    );
  }

  const bc = getBreadcrumb();
  const visibleMenus = MENU_TREE.filter((m) => canViewModule(m.moduleKey));

  const renderMainContent = () => {
    if (activeSubMenu === 'dashboard') {
      return <DashboardPage onNavigate={navigateTo} user={user} permissions={permissions} />;
    }
    if (activeSubMenu.startsWith('master_')) {
      return <MasterDataPage activeTab={activeSubMenu} company={company} user={user} permissions={permissions} onToast={showToast} />;
    }
    if (activeSubMenu.startsWith('pembelian_')) {
      return <PembelianPage activeTab={activeSubMenu} company={company} user={user} permissions={permissions} onToast={showToast} />;
    }
    if (activeSubMenu.startsWith('persediaan_')) {
      return <PersediaanPage activeTab={activeSubMenu} company={company} user={user} permissions={permissions} onToast={showToast} />;
    }
    if (activeSubMenu.startsWith('produksi_')) {
      return <ProduksiPage activeTab={activeSubMenu} company={company} user={user} permissions={permissions} onToast={showToast} />;
    }
    if (activeSubMenu.startsWith('penjualan_')) {
      return <PenjualanPage activeTab={activeSubMenu} company={company} user={user} permissions={permissions} onToast={showToast} />;
    }
    if (activeSubMenu.startsWith('akuntansi_')) {
      return <AkuntansiPage activeTab={activeSubMenu} company={company} user={user} permissions={permissions} onToast={showToast} />;
    }
    if (activeSubMenu.startsWith('lap_keu_')) {
      return <LaporanKeuanganPage activeTab={activeSubMenu} company={company} user={user} onToast={showToast} />;
    }
    if (activeSubMenu.startsWith('lap_man_')) {
      return <LaporanManajerialPage activeTab={activeSubMenu} company={company} user={user} onToast={showToast} />;
    }
    if (activeSubMenu.startsWith('pengaturan_')) {
      return (
        <PengaturanPage
          activeTab={activeSubMenu}
          company={company}
          user={user}
          permissions={permissions}
          onCompanyUpdated={loadCompany}
          onToast={showToast}
        />
      );
    }
    return <DashboardPage onNavigate={navigateTo} user={user} permissions={permissions} />;
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden no-print"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[264px] bg-[#0F294A] text-slate-100 flex flex-col shrink-0 transition-transform duration-200 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <CompanyLogo logoUrl={company.logo_url} name={company.nama_perusahaan} className="w-8 h-8" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">{company.nama_perusahaan || 'PT Sinar Mulya Teknika'}</p>
              <p className="text-[10px] text-slate-300 truncate">Sistem Informasi Akuntansi</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-slate-300 hover:text-white"
            aria-label="Tutup menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1 text-xs">
          {visibleMenus.map((menu) => {
            const Icon = menu.icon;
            const isExpanded = expandedGroup === menu.id;
            const hasChildren = Boolean(menu.children && menu.children.length > 0);
            const isActiveGroup = activeSubMenu === menu.id || menu.children?.some((c) => c.id === activeSubMenu);

            return (
              <div key={menu.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (!hasChildren) {
                      navigateTo(menu.id);
                    } else {
                      setExpandedGroup(isExpanded ? '' : menu.id);
                    }
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg transition-colors ${
                    isActiveGroup
                      ? 'bg-white/15 text-white font-semibold'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{menu.label}</span>
                  </span>
                  {hasChildren &&
                    (isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-70" />
                    ))}
                </button>

                {hasChildren && isExpanded && (
                  <div className="mt-1 ml-4 pl-3 border-l border-white/15 space-y-0.5">
                    {menu.children!.map((sub) => {
                      const active = activeSubMenu === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => navigateTo(sub.id)}
                          className={`w-full text-left px-2.5 py-1.5 rounded-md transition-colors truncate ${
                            active
                              ? 'bg-emerald-600 text-white font-medium'
                              : 'text-slate-300 hover:text-white hover:bg-white/10'
                          }`}
                        >
                          {sub.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="px-4 py-3 border-t border-white/10 text-[11px] text-slate-300">
          <p className="font-medium text-white truncate">{user?.nama_lengkap}</p>
          <p className="text-slate-400 truncate">{user?.peran}</p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 no-print">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                aria-label="Buka navigasi"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0 truncate">
                <button
                  type="button"
                  onClick={() => navigateTo('dashboard')}
                  className="font-semibold text-[#0F294A] hover:underline whitespace-nowrap shrink-0"
                >
                  {company.nama_perusahaan || 'PT Sinar Mulya Teknika'}
                </button>
                <span aria-hidden="true">/</span>
                <span className="truncate">{bc.group}</span>
                <span aria-hidden="true">/</span>
                <span className="font-medium text-slate-900 truncate">{bc.item}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {/* Real Notifications Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((v) => !v);
                    loadNotifications();
                  }}
                  className="relative p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                  aria-label="Notifikasi"
                >
                  <Bell className="w-4 h-4" />
                  {notifications.length > 0 && (
                    <span className="absolute -top-1 -right-1 px-1.5 py-0.5 leading-none text-[10px] font-bold bg-red-600 text-white rounded-full">
                      {notifications.length}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-900">
                      <span>Notifikasi Operasional ({notifications.length})</span>
                      <button type="button" onClick={() => setNotifOpen(false)} className="text-slate-400 hover:text-slate-700">
                        Tutup
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <p className="p-4 text-xs text-slate-500 text-center">Semua transaksi telah diproses.</p>
                      ) : (
                        notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() =>
                              navigateTo(
                                n.modul === 'persediaan'
                                  ? 'persediaan_minimum'
                                  : n.modul === 'penjualan'
                                    ? 'penjualan_pengiriman'
                                    : 'pembelian_pembayaran'
                              )
                            }
                            className="w-full text-left px-4 py-2.5 hover:bg-slate-50 text-xs"
                          >
                            <p className="font-semibold text-slate-900">{n.judul}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">{n.detail}</p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="hidden sm:block text-right text-xs">
                <p className="font-semibold text-slate-900 leading-tight">{user?.nama_lengkap}</p>
                <p className="text-[11px] text-slate-500">{user?.peran}</p>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Logout
              </button>
            </div>
          </div>
        </header>

        {/* Toast */}
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 no-print">
            <div
              className={`px-4 py-3 rounded-xl shadow-lg border text-xs font-medium text-white ${
                toast.type === 'error' ? 'bg-red-700 border-red-800' : 'bg-[#0F294A] border-[#173a66]'
              }`}
            >
              {toast.msg}
            </div>
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {renderMainContent()}
        </main>
      </div>
    </div>
  );
}
