import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

export function formatRupiah(amount: number | string | null | undefined): string {
  const num = Number(amount || 0);
  const abs = Math.abs(num);
  const formatted = new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(abs));
  return num < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

export function formatAngka(amount: number | string | null | undefined, decimals = 2): string {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  }).format(num);
}

export function formatTanggal(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const clean = String(dateStr).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export interface ExportColumn {
  header: string;
  key: string;
  align?: 'left' | 'right' | 'center';
  format?: 'rupiah' | 'tanggal' | 'angka' | 'text';
}

export interface ExportOptions {
  filename: string;
  title: string;
  periodLabel: string;
  companyName: string;
  companyAddress?: string;
  preparerName: string;
  columns: ExportColumn[];
  rows: Record<string, any>[];
  totalsRow?: Record<string, any>;
}

function formatCellValue(val: any, fmt?: ExportColumn['format']): string {
  if (val === null || val === undefined) return '-';
  if (fmt === 'rupiah') return formatRupiah(val);
  if (fmt === 'tanggal') return formatTanggal(String(val));
  if (fmt === 'angka') return formatAngka(val);
  return String(val);
}

export function exportToPDF(opts: ExportOptions): void {
  const orientation = opts.columns.length > 6 ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header perusahaan
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 41, 74);
  doc.text(opts.companyName || 'PT Sinar Mulya Teknika', 14, 15);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  if (opts.companyAddress) {
    doc.text(opts.companyAddress, 14, 20);
  }

  doc.setDrawColor(203, 213, 225);
  doc.line(14, 23, pageWidth - 14, 23);

  doc.setFontSize(11.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(opts.title, 14, 30);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Periode: ${opts.periodLabel}`, 14, 35);
  doc.text(`Tanggal Cetak: ${formatTanggal(todayISO())}`, pageWidth - 14, 35, { align: 'right' });

  const head = [opts.columns.map((c) => c.header)];
  const body = opts.rows.map((r) => opts.columns.map((c) => formatCellValue(r[c.key], c.format)));
  if (opts.totalsRow) {
    body.push(opts.columns.map((c) => (opts.totalsRow![c.key] !== undefined ? formatCellValue(opts.totalsRow![c.key], c.format) : '')));
  }

  const columnStyles: Record<number, any> = {};
  opts.columns.forEach((c, idx) => {
    columnStyles[idx] = { halign: c.align || (c.format === 'rupiah' || c.format === 'angka' ? 'right' : 'left') };
  });

  autoTable(doc, {
    startY: 39,
    head,
    body,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2.5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 41, 74], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles,
    didParseCell: (data) => {
      if (opts.totalsRow && data.section === 'body' && data.row.index === body.length - 1) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [241, 245, 249];
      }
    },
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 120;
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Dibuat oleh: ${opts.preparerName}`, 14, finalY + 10);
  doc.text(`SIA ${opts.companyName}`, pageWidth - 14, finalY + 10, { align: 'right' });

  doc.save(`${opts.filename}.pdf`);
}

export function exportToExcel(opts: ExportOptions): void {
  const sheetRows: any[][] = [
    [opts.companyName || 'PT Sinar Mulya Teknika'],
    [opts.companyAddress || ''],
    [opts.title],
    [`Periode: ${opts.periodLabel}`, `Tanggal Cetak: ${formatTanggal(todayISO())}`, `Pembuat: ${opts.preparerName}`],
    [],
    opts.columns.map((c) => c.header),
    ...opts.rows.map((r) =>
      opts.columns.map((c) => {
        const v = r[c.key];
        if (c.format === 'rupiah' || c.format === 'angka') return Number(v || 0);
        if (c.format === 'tanggal') return formatTanggal(String(v || ''));
        return v ?? '';
      })
    ),
  ];

  if (opts.totalsRow) {
    sheetRows.push(
      opts.columns.map((c) => {
        const v = opts.totalsRow![c.key];
        if (v === undefined) return '';
        if (c.format === 'rupiah' || c.format === 'angka') return Number(v || 0);
        return v;
      })
    );
  }

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Laporan');
  XLSX.writeFile(wb, `${opts.filename}.xlsx`);
}
