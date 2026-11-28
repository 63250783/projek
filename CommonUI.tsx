import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Printer,
  Search,
  X,
} from 'lucide-react';
import { ExportColumn, exportToExcel, exportToPDF, formatAngka, formatRupiah, formatTanggal, todayISO } from '../utils/format';

export interface CompanyInfo {
  nama_perusahaan?: string;
  alamat_perusahaan?: string;
  telepon_perusahaan?: string;
  email_perusahaan?: string;
  npwp_perusahaan?: string;
  logo_url?: string;
  metode_penilaian_persediaan?: string;
  kebijakan_pengakuan_pendapatan?: string;
  mode_pengujian_dummy?: string;
}

export function CompanyLogo({
  logoUrl,
  name = 'PT Sinar Mulya Teknika',
  className = 'w-10 h-10',
}: {
  logoUrl?: string;
  name?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!logoUrl || failed) {
    return (
      <div className={`${className} rounded-lg bg-[#0F294A] text-white flex items-center justify-center shrink-0 border border-slate-200`}>
        <Building2 className="w-5 h-5" />
      </div>
    );
  }
  return (
    <img
      src={logoUrl}
      alt={`Logo ${name}`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} rounded-lg object-contain bg-white border border-slate-200 shrink-0`}
    />
  );
}

export function PrintReportHeader({
  company,
  title,
  periodLabel,
  preparerName,
}: {
  company: CompanyInfo;
  title: string;
  periodLabel: string;
  preparerName: string;
}) {
  return (
    <div className="hidden print:block mb-6 pb-4 border-b-2 border-slate-800">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <CompanyLogo logoUrl={company.logo_url} name={company.nama_perusahaan} className="w-14 h-14" />
          <div>
            <h1 className="text-lg font-bold text-slate-900">{company.nama_perusahaan || 'PT Sinar Mulya Teknika'}</h1>
            <p className="text-xs text-slate-600">{company.alamat_perusahaan}</p>
            <p className="text-xs text-slate-600">Telp: {company.telepon_perusahaan} · Email: {company.email_perusahaan}</p>
          </div>
        </div>
        <div className="text-right text-xs text-slate-600">
          <p className="font-semibold text-slate-900 text-sm">{title}</p>
          <p>Periode: {periodLabel}</p>
          <p>Tanggal Cetak: {formatTanggal(todayISO())}</p>
          <p>Pembuat: {preparerName}</p>
        </div>
      </div>
    </div>
  );
}

export function StatusText({ status, label }: { status: string; label?: string }) {
  const s = (status || '').toLowerCase();
  let cls = 'text-slate-600';
  if (['lunas', 'selesai', 'diterima', 'posted', 'terbuka', 'aktif', '1', 'true'].includes(s)) {
    cls = 'text-emerald-700 font-medium';
  } else if (['sebagian', 'dp_diterima', 'berjalan', 'dikirim', 'menunggu'].includes(s)) {
    cls = 'text-amber-700 font-medium';
  } else if (['belum_bayar', 'reversed', 'ditutup', 'nonaktif', '0', 'false'].includes(s)) {
    cls = 'text-red-700 font-medium';
  }
  const text =
    label ||
    status
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  return <span className={`text-xs whitespace-nowrap ${cls}`}>{text}</span>;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-2xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto no-print">
      <div className={`bg-white border border-slate-200 rounded-xl w-full ${maxWidth} max-h-[92vh] flex flex-col shadow-xl`}>
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-semibold text-slate-900">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
            aria-label="Tutup modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Ya, Lanjutkan',
  danger = true,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 no-print">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        <p className="text-sm text-slate-600 mt-2">{message}</p>
        <div className="flex items-center justify-end gap-3 mt-6">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 text-xs font-medium text-white rounded-lg ${
              danger ? 'bg-red-600 hover:bg-red-700' : 'bg-[#0F294A] hover:bg-[#173a66]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export interface ColumnDef<T = any> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  render?: (row: T) => React.ReactNode;
  exportFormat?: ExportColumn['format'];
  exportValue?: (row: T) => any;
}

export function DataTable<T extends Record<string, any>>({
  data,
  columns,
  searchPlaceholder = 'Cari data...',
  searchKeys,
  title,
  periodLabel = 'Semua Periode',
  company,
  preparerName = 'Administrator',
  exportFilename,
  totalsRow,
  filters,
  actions,
  pageSize = 10,
  emptyMessage = 'Belum ada data untuk ditampilkan.',
}: {
  data: T[];
  columns: ColumnDef<T>[];
  searchPlaceholder?: string;
  searchKeys?: string[];
  title: string;
  periodLabel?: string;
  company?: CompanyInfo;
  preparerName?: string;
  exportFilename?: string;
  totalsRow?: Record<string, any>;
  filters?: React.ReactNode;
  actions?: React.ReactNode;
  pageSize?: number;
  emptyMessage?: string;
}) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = data;
    if (q) {
      list = data.filter((row) => {
        const keys = searchKeys || Object.keys(row);
        return keys.some((k) => String(row[k] ?? '').toLowerCase().includes(q));
      });
    }
    if (sortKey) {
      list = [...list].sort((a, b) => {
        const av = a[sortKey];
        const bv = b[sortKey];
        if (typeof av === 'number' && typeof bv === 'number') {
          return sortDir === 'asc' ? av - bv : bv - av;
        }
        return sortDir === 'asc'
          ? String(av ?? '').localeCompare(String(bv ?? ''), 'id')
          : String(bv ?? '').localeCompare(String(av ?? ''), 'id');
      });
    }
    return list;
  }, [data, query, searchKeys, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const buildExportPayload = () => {
    const exportCols: ExportColumn[] = columns
      .filter((c) => c.key !== '_actions')
      .map((c) => ({
        header: c.header,
        key: c.key,
        align: c.align,
        format: c.exportFormat || 'text',
      }));
    const exportRows = filtered.map((row) => {
      const obj: Record<string, any> = {};
      for (const c of columns) {
        if (c.key === '_actions') continue;
        obj[c.key] = c.exportValue ? c.exportValue(row) : row[c.key];
      }
      return obj;
    });
    return {
      filename: exportFilename || title.toLowerCase().replace(/\s+/g, '_'),
      title,
      periodLabel,
      companyName: company?.nama_perusahaan || 'PT Sinar Mulya Teknika',
      companyAddress: company?.alamat_perusahaan || '',
      preparerName,
      columns: exportCols,
      rows: exportRows,
      totalsRow,
    };
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden print-container">
      {company && <PrintReportHeader company={company} title={title} periodLabel={periodLabel} preparerName={preparerName} />}

      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[220px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={searchPlaceholder}
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]/20 focus:border-[#0F294A]"
            />
          </div>
          {filters}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {exportFilename && (
            <>
              <button
                type="button"
                onClick={() => exportToPDF(buildExportPayload())}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                title="Ekspor PDF"
              >
                <Download className="w-3.5 h-3.5" />
                PDF
              </button>
              <button
                type="button"
                onClick={() => exportToExcel(buildExportPayload())}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50 whitespace-nowrap"
                title="Ekspor Excel"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                title="Cetak Langsung"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak
              </button>
            </>
          )}
          {actions}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-2.5 whitespace-nowrap ${col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'} ${col.key === '_actions' ? 'no-print' : ''}`}
                >
                  {col.sortable !== false && col.key !== '_actions' ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>{col.header}</span>
                      {sortKey === col.key ? (
                        sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-40" />
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs text-slate-800">
            {paged.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center text-slate-500">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              paged.map((row, idx) => (
                <tr key={row.id ?? idx} className="hover:bg-slate-50/80 transition-colors">
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-2.5 ${col.align === 'right' ? 'text-right tabular-nums font-mono-num' : col.align === 'center' ? 'text-center' : 'text-left'} ${col.key === '_actions' ? 'no-print' : ''}`}
                    >
                      {col.render ? col.render(row) : row[col.key] ?? '-'}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
          {totalsRow && filtered.length > 0 && (
            <tfoot className="bg-slate-50 border-t-2 border-slate-200 text-xs font-semibold text-slate-900">
              <tr>
                {columns.map((col) => {
                  const val = totalsRow[col.key];
                  let display: React.ReactNode = '';
                  if (val !== undefined && val !== null) {
                    if (col.exportFormat === 'rupiah') display = formatRupiah(val);
                    else if (col.exportFormat === 'angka') display = formatAngka(val);
                    else display = val;
                  }
                  return (
                    <td
                      key={col.key}
                      className={`px-4 py-2.5 ${col.align === 'right' ? 'text-right tabular-nums font-mono-num' : col.align === 'center' ? 'text-center' : 'text-left'} ${col.key === '_actions' ? 'no-print' : ''}`}
                    >
                      {display}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div className="px-4 py-2.5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 no-print">
        <span>
          Menampilkan {filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} dari {filtered.length} data
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
            aria-label="Halaman sebelumnya"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="px-2 tabular-nums">
            Hal {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="p-1.5 rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
            aria-label="Halaman berikutnya"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ======================== INTERACTIVE SVG CHARTS ========================
export function MultiSeriesBarChart({
  data,
  labelKey,
  series,
  height = 220,
  valueFormatter = (v: number) => `${v < 0 ? '-' : ''}Rp ${Math.round(Math.abs(v) / 1_000_000)} Jt`,
  tooltipFormatter = (v: number) => formatRupiah(v),
}: {
  data: Record<string, any>[];
  labelKey: string;
  series: { key: string; name: string; color: string }[];
  height?: number;
  valueFormatter?: (val: number) => string;
  tooltipFormatter?: (val: number) => string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (!data || data.length === 0) {
    return <div className="h-44 flex items-center justify-center text-xs text-slate-400">Belum ada data grafik</div>;
  }

  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => series.map((s) => Number(d[s.key] || 0)))
  );

  const w = 520;
  const padL = 58;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = height - padT - padB;
  const groupW = plotW / data.length;
  const barW = Math.min(28, (groupW * 0.72) / series.length);

  return (
    <div className="relative w-full">
      <div className="flex flex-wrap items-center gap-4 mb-2 text-xs text-slate-600">
        {series.map((s) => (
          <div key={s.key} className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: s.color }} />
            <span>{s.name}</span>
          </div>
        ))}
      </div>
      <svg viewBox={`0 0 ${w} ${height}`} className="w-full h-auto overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padT + plotH * (1 - t);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#e2e8f0" strokeWidth="1" />
              <text x={padL - 6} y={y + 3} textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
                {valueFormatter(maxVal * t)}
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const gx = padL + idx * groupW + (groupW - barW * series.length) / 2;
          return (
            <g
              key={idx}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              {series.map((s, sIdx) => {
                const val = Math.max(0, Number(d[s.key] || 0));
                const bh = (val / maxVal) * plotH;
                const bx = gx + sIdx * barW;
                const by = padT + plotH - bh;
                return (
                  <rect
                    key={s.key}
                    x={bx}
                    y={by}
                    width={Math.max(4, barW - 2)}
                    height={Math.max(1, bh)}
                    rx={2}
                    fill={s.color}
                    opacity={hoverIdx === null || hoverIdx === idx ? 1 : 0.65}
                  />
                );
              })}
              <text
                x={padL + idx * groupW + groupW / 2}
                y={height - 8}
                textAnchor="middle"
                className="fill-slate-600 text-[10px]"
              >
                {d[labelKey]}
              </text>
            </g>
          );
        })}
      </svg>

      {hoverIdx !== null && data[hoverIdx] && (
        <div className="mt-1 px-3 py-1.5 bg-slate-900 text-white rounded-lg text-[11px] flex flex-wrap items-center gap-3">
          <span className="font-semibold">{data[hoverIdx][labelKey]}</span>
          {series.map((s) => (
            <span key={s.key} className="tabular-nums">
              {s.name}: {tooltipFormatter(Number(data[hoverIdx][s.key] || 0))}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function DonutBreakdownChart({
  items,
}: {
  items: { label: string; value: number; color: string }[];
}) {
  const total = items.reduce((s, i) => s + Math.max(0, i.value), 0);
  if (total <= 0) {
    return <div className="h-40 flex items-center justify-center text-xs text-slate-400">Belum ada data komposisi</div>;
  }

  let cumulative = 0;
  const radius = 52;
  const cx = 70;
  const cy = 70;
  const circ = 2 * Math.PI * radius;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <svg width="140" height="140" viewBox="0 0 140 140" className="shrink-0">
        {items.map((item, idx) => {
          const pct = Math.max(0, item.value) / total;
          const dash = pct * circ;
          const offset = -cumulative * circ;
          cumulative += pct;
          return (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r={radius}
              fill="transparent"
              stroke={item.color}
              strokeWidth="22"
              strokeDasharray={`${dash} ${circ - dash}`}
              strokeDashoffset={offset}
              transform={`rotate(-90 ${cx} ${cy})`}
            />
          );
        })}
        <text x={cx} y={cy - 2} textAnchor="middle" className="fill-slate-500 text-[9px]">
          Total
        </text>
        <text x={cx} y={cy + 12} textAnchor="middle" className="fill-slate-900 text-[11px] font-bold font-mono">
          {Math.round(total / 1_000_000)} Jt
        </text>
      </svg>
      <div className="flex-1 space-y-2 w-full">
        {items.map((item, idx) => {
          const pct = ((item.value / total) * 100).toFixed(1);
          return (
            <div key={idx} className="flex items-center justify-between text-xs gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: item.color }} />
                <span className="text-slate-700 truncate">{item.label}</span>
              </div>
              <div className="text-right tabular-nums shrink-0">
                <span className="font-semibold text-slate-900">Rp {Math.round(item.value).toLocaleString('id-ID')}</span>
                <span className="text-slate-400 ml-1.5">({pct}%)</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MultiSeriesLineChart({
  data,
  labelKey,
  series,
  height = 200,
  valueFormatter = (v: number) => `Rp ${Math.round(v / 1_000_000)} Jt`,
  tooltipFormatter = (v: number) => formatRupiah(v),
}: {
  data: Record<string, any>[];
  labelKey: string;
  series: { key: string; name: string; color: string }[];
  height?: number;
  valueFormatter?: (val: number) => string;
  tooltipFormatter?: (val: number) => string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (!data || data.length === 0) {
    return <div className="h-44 flex items-center justify-center text-xs text-slate-400">Belum ada data tren grafik</div>;
  }

  const maxVal = Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key] || 0))));
  const w = 520;
  const padL = 58;
  const padR = 20;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = height - padT - padB;
  const stepX = data.length > 1 ? plotW / (data.length - 1) : 0;
  const getX = (idx: number) => (data.length === 1 ? padL + plotW / 2 : padL + idx * stepX);
  const getY = (val: number) => padT + plotH - (Math.max(0, val) / maxVal) * plotH;

  return (
    <div className="relative w-full">
      <div className="flex flex-wrap items-center gap-4 mb-2 text-xs text-slate-600">
        {series.map((s) => (
          <div key={s.key} className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 inline-block rounded" style={{ backgroundColor: s.color }} />
            <span>{s.name}</span>
          </div>
        ))}
      </div>
      <svg viewBox={`0 0 ${w} ${height}`} className="w-full h-auto overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padT + plotH * (1 - t);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#e2e8f0" strokeWidth="1" />
              <text x={padL - 6} y={y + 3} textAnchor="end" className="fill-slate-400 text-[9px] font-mono">
                {valueFormatter(maxVal * t)}
              </text>
            </g>
          );
        })}

        {series.map((s) => {
          const pts = data.map((d, idx) => `${getX(idx)},${getY(Number(d[s.key] || 0))}`).join(' ');
          return (
            <g key={s.key}>
              {data.length > 1 && (
                <polyline fill="none" stroke={s.color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" points={pts} />
              )}
              {data.map((d, idx) => (
                <circle
                  key={idx}
                  cx={getX(idx)}
                  cy={getY(Number(d[s.key] || 0))}
                  r={hoverIdx === idx ? 5 : 3.5}
                  fill={s.color}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  className="cursor-pointer"
                />
              ))}
            </g>
          );
        })}

        {data.map((d, idx) => (
          <text key={idx} x={getX(idx)} y={height - 8} textAnchor="middle" className="fill-slate-600 text-[9px]">
            {String(d[labelKey] || '').slice(5)}
          </text>
        ))}
      </svg>

      {hoverIdx !== null && data[hoverIdx] && (
        <div className="mt-1 px-3 py-1.5 bg-slate-900 text-white rounded-lg text-[11px] flex flex-wrap items-center gap-3">
          <span className="font-semibold">{formatTanggal(String(data[hoverIdx][labelKey]))}</span>
          {series.map((s) => (
            <span key={s.key} className="tabular-nums">
              {s.name}: {tooltipFormatter(Number(data[hoverIdx][s.key] || 0))}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
