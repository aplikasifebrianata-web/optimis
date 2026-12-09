import React, { useState, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  FileSpreadsheet,
  Download,
  Building2,
  CalendarRange,
  TrendingUp,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import {
  EnrichedMatrixRow,
  ExportType,
  OPD,
  PeriodePelaporan,
  UserRole,
} from '../types/oppkpke';
import { exportMatrixToExcel } from '../utils/excelService';
import { formatNumber, formatRupiah, formatRupiahCompact } from '../utils/formatters';
import { StatusIndicator } from './ui/StatusIndicator';

interface ReportsExportViewProps {
  rows: EnrichedMatrixRow[];
  allOpds: OPD[];
  activePeriode: PeriodePelaporan;
  userRole: UserRole;
  activeOpd: OPD;
  onShowToast: (type: 'success' | 'error', message: string) => void;
}

export const ReportsExportView: React.FC<ReportsExportViewProps> = ({
  rows,
  allOpds,
  activePeriode,
  userRole,
  activeOpd,
  onShowToast,
}) => {
  const [selectedOpdId, setSelectedOpdId] = useState<string>(
    userRole === 'OPD' ? activeOpd.opd_id : 'ALL'
  );
  const [activePreviewMode, setActivePreviewMode] = useState<ExportType>('all_matrix');

  const selectedOpdObj = useMemo(() => {
    if (selectedOpdId === 'ALL') return null;
    return allOpds.find((o) => o.opd_id === selectedOpdId) || null;
  }, [selectedOpdId, allOpds]);

  const previewRows = useMemo(() => {
    if (selectedOpdId === 'ALL') return rows;
    return rows.filter((r) => r.opd_id === selectedOpdId);
  }, [rows, selectedOpdId]);

  // Rekapitulasi per OPD untuk pratinjau laporan rekap tahunan
  const rekapTahunanOpd = useMemo(() => {
    const map = new Map<
      string,
      {
        nama_opd: string;
        singkatan: string;
        subCount: number;
        sasaran: number;
        alokasi: number;
        sem1: number;
        sem2: number;
        tahunan: number;
      }
    >();

    previewRows.forEach((r) => {
      const cur = map.get(r.opd_id) || {
        nama_opd: r.nama_opd,
        singkatan: r.singkatan_opd,
        subCount: 0,
        sasaran: 0,
        alokasi: 0,
        sem1: 0,
        sem2: 0,
        tahunan: 0,
      };
      cur.subCount += 1;
      cur.sasaran += r.jumlah_sasaran;
      cur.alokasi += r.alokasi_anggaran;
      cur.sem1 += r.sem1.realisasi;
      cur.sem2 += r.sem2.realisasi;
      cur.tahunan += r.total_realisasi_tahunan;
      map.set(r.opd_id, cur);
    });

    return Array.from(map.values());
  }, [previewRows]);

  const handleExport = (type: ExportType) => {
    const fileName = exportMatrixToExcel(
      type,
      previewRows,
      activePeriode.tahun,
      type === 'per_opd' ? selectedOpdObj : null
    );
    onShowToast('success', `Berhasil mengekspor file Excel: ${fileName}`);
  };

  const exportCards: {
    type: ExportType;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    buttonLabel: string;
  }[] = [
    {
      type: 'all_matrix',
      title: '1. Export Seluruh Data Matriks',
      subtitle:
        'Mempertahankan struktur dan urutan 19+ kolom matriks Excel asli beserta kolom Realisasi Semester 1 dan Realisasi Semester 2.',
      icon: <Table2 className="w-5 h-5 text-[#1E3A8A]" />,
      buttonLabel: 'Unduh Matriks Lengkap (.xlsx)',
    },
    {
      type: 'semester_1',
      title: '2. Export Realisasi Semester 1',
      subtitle:
        'Laporan khusus capaian realisasi periode Januari–Juni beserta status dan catatan verifikator Semester 1.',
      icon: <CalendarRange className="w-5 h-5 text-sky-600" />,
      buttonLabel: 'Unduh Laporan Semester 1 (.xlsx)',
    },
    {
      type: 'semester_2',
      title: '3. Export Realisasi Semester 2',
      subtitle:
        'Laporan khusus capaian realisasi periode Juli–Desember beserta pembanding Semester 1 dan status verifikasi Semester 2.',
      icon: <CalendarRange className="w-5 h-5 text-indigo-700" />,
      buttonLabel: 'Unduh Laporan Semester 2 (.xlsx)',
    },
    {
      type: 'rekap_tahunan',
      title: '4. Export Rekapitulasi Tahunan',
      subtitle:
        'Akumulasi realisasi tahunan (Semester 1 + Semester 2), persentase capaian anggaran, dan total sasaran per OPD.',
      icon: <TrendingUp className="w-5 h-5 text-emerald-700" />,
      buttonLabel: 'Unduh Rekapitulasi Tahunan (.xlsx)',
    },
    {
      type: 'status_verifikasi',
      title: '5. Export Status Verifikasi',
      subtitle:
        'Laporan matriks pengawasan status verifikasi independen Semester 1 dan Semester 2 beserta waktu & nama verifikator.',
      icon: <ShieldCheck className="w-5 h-5 text-amber-700" />,
      buttonLabel: 'Unduh Status Verifikasi (.xlsx)',
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-4 sm:space-y-6"
    >
      {/* Header Laporan & Export */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-6 shadow-[0_8px_25px_-8px_rgba(15,23,42,0.05)] flex flex-col lg:flex-row lg:items-end justify-between gap-3.5 sm:gap-4">
        <div className="min-w-0">
          <p className="text-[11px] sm:text-xs font-semibold text-[#059669] mb-0.5 sm:mb-1">
            Pusat Pelaporan & Ekspor Excel · {activePeriode.nama_periode}
          </p>
          <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-slate-900 leading-snug">
            Laporan & Export Excel OPTIMIS
          </h1>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed line-clamp-2 sm:line-clamp-none">
            Seluruh hasil export sesuai dengan data aktual di database, mempertahankan urutan kolom matriks Excel asli dengan penambahan kolom Realisasi Semester 2.
          </p>
        </div>

        {/* Filter Cakupan OPD untuk Export */}
        {userRole === 'ADMIN' && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 shrink-0 w-full lg:w-auto">
            <label className="text-xs font-semibold text-slate-700 whitespace-nowrap">
              Filter OPD:
            </label>
            <select
              value={selectedOpdId}
              onChange={(e) => setSelectedOpdId(e.target.value)}
              className="w-full sm:w-auto h-10 px-3.5 text-xs font-medium text-slate-800 bg-[#F4F9F7] border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669]"
            >
              <option value="ALL">Seluruh OPD Kabupaten Blora ({allOpds.length} OPD)</option>
              {allOpds.map((opd) => (
                <option key={opd.opd_id} value={opd.opd_id}>
                  {opd.singkatan} — {opd.nama_opd}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Kartu Jenis Export Excel */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {exportCards.map((card) => (
          <div
            key={card.type}
            onClick={() => setActivePreviewMode(card.type)}
            className={`bg-white rounded-2xl border p-4 sm:p-5 flex flex-col justify-between transition-all cursor-pointer ${
              activePreviewMode === card.type
                ? 'border-[#059669] ring-1 ring-emerald-500/20 shadow-[0_8px_24px_-8px_rgba(5,150,105,0.18)]'
                : 'border-slate-200/80 hover:border-emerald-300 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.04)]'
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#F4F9F7] border border-emerald-950/[0.06] flex items-center justify-center">
                  {card.icon}
                </div>
                <span className="text-[11px] font-medium text-slate-400">
                  Format .XLSX
                </span>
              </div>
              <h3 className="text-sm font-bold text-slate-900">{card.title}</h3>
              <p className="text-xs text-slate-500 leading-relaxed">{card.subtitle}</p>
            </div>

            <div className="pt-3.5 mt-3.5 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleExport(card.type);
                }}
                className="w-full min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-[#059669] to-[#047857] hover:from-[#047857] hover:to-[#065F46] rounded-xl shadow-[0_6px_16px_-6px_rgba(5,150,105,0.45)] active:scale-[0.98] transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{card.buttonLabel}</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Pratinjau Data Laporan: Kartu Dinamis Mobile + Tabel Penuh Desktop */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_12px_-3px_rgba(15,23,42,0.05)] overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[#F4F9F7]">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Pratinjau Data Laporan ({previewRows.length} Sub Kegiatan)
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
              Urutan kolom mempertahankan format matriks Excel asli (Semester 1 & Semester 2)
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleExport(activePreviewMode)}
            className="w-full sm:w-auto min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#047857] bg-emerald-50 border border-emerald-200 rounded-xl hover:bg-emerald-100 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#059669] shrink-0" />
            <span>Download Excel Pratinjau</span>
          </button>
        </div>

        {activePreviewMode === 'rekap_tahunan' ? (
          <>
            {/* Mobile Card List (Rekap Tahunan) */}
            <div className="md:hidden divide-y divide-slate-100">
              {rekapTahunanOpd.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Belum ada data rekapitulasi.
                </div>
              ) : (
                rekapTahunanOpd.map((item) => {
                  const pct = item.alokasi > 0 ? (item.tahunan / item.alokasi) * 100 : 0;
                  return (
                    <div key={item.singkatan} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {item.singkatan}
                          </p>
                          <p className="text-[11px] text-slate-500 line-clamp-1">
                            {item.nama_opd} · {item.subCount} subkeg
                          </p>
                        </div>
                        <span className="text-xs font-extrabold font-mono-tabular text-[#047857] shrink-0">
                          {pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 p-2.5 rounded-xl bg-[#F4F9F7] text-[10.5px] font-mono-tabular">
                        <div>
                          <span className="text-slate-500 block">Alokasi</span>
                          <strong className="text-slate-900">{formatRupiahCompact(item.alokasi)}</strong>
                        </div>
                        <div className="border-x border-slate-200/70 px-1.5">
                          <span className="text-slate-500 block">Sem 1 / 2</span>
                          <strong className="text-slate-800">{formatRupiahCompact(item.sem1)}</strong>
                        </div>
                        <div className="pl-1">
                          <span className="text-slate-500 block">Tahunan</span>
                          <strong className="text-[#047857]">{formatRupiahCompact(item.tahunan)}</strong>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">No</th>
                  <th className="py-3 px-4">Perangkat Daerah (OPD)</th>
                  <th className="py-3 px-4 text-right">Sub Kegiatan</th>
                  <th className="py-3 px-4 text-right">Total Sasaran</th>
                  <th className="py-3 px-4 text-right">Alokasi Anggaran (Rp)</th>
                  <th className="py-3 px-4 text-right">Realisasi Sem 1 (Jan–Jun)</th>
                  <th className="py-3 px-4 text-right">Realisasi Sem 2 (Jul–Des)</th>
                  <th className="py-3 px-4 text-right">Akumulasi Tahunan (Rp)</th>
                  <th className="py-3 px-4 text-right">% Capaian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {rekapTahunanOpd.map((item, idx) => {
                  const pct = item.alokasi > 0 ? (item.tahunan / item.alokasi) * 100 : 0;
                  return (
                    <tr key={item.singkatan} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono-tabular text-slate-500">{idx + 1}</td>
                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-900">{item.singkatan}</span>
                        <span className="block text-[11px] text-slate-500">{item.nama_opd}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular">{item.subCount}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular">
                        {formatNumber(item.sasaran)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold">
                        {formatRupiah(item.alokasi)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-sky-800">
                        {formatRupiah(item.sem1)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-indigo-800">
                        {formatRupiah(item.sem2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-bold text-emerald-700">
                        {formatRupiah(item.tahunan)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-bold">
                        {pct.toFixed(2)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        ) : (
          <>
            {/* Mobile Card List (Pratinjau Baris Sub Kegiatan) */}
            <div className="md:hidden divide-y divide-slate-100">
              {previewRows.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Belum ada baris sub kegiatan pada filter ini.
                </div>
              ) : (
                previewRows.slice(0, 12).map((r) => (
                  <div key={r.matrix_id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-[#047857] border border-emerald-200/70 font-mono-tabular text-[10.5px] font-bold">
                        {r.kode}
                      </span>
                      <StatusIndicator status={r.sem1.status_verifikasi} />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">
                        {r.sub_kegiatan}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {r.singkatan_opd} · {r.lokasi || '-'}
                      </p>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 p-2.5 rounded-xl bg-[#F4F9F7] text-[10.5px] font-mono-tabular">
                      <div>
                        <span className="text-slate-500 block">Alokasi</span>
                        <strong className="text-slate-900">{formatRupiahCompact(r.alokasi_anggaran)}</strong>
                      </div>
                      <div className="border-x border-slate-200/70 px-1.5">
                        <span className="text-slate-500 block">Sem 1</span>
                        <strong className="text-slate-800">{formatRupiahCompact(r.sem1.realisasi)}</strong>
                      </div>
                      <div className="pl-1">
                        <span className="text-slate-500 block">Total</span>
                        <strong className="text-[#047857]">{formatRupiahCompact(r.total_realisasi_tahunan)}</strong>
                      </div>
                    </div>
                  </div>
                ))
              )}
              {previewRows.length > 12 && (
                <div className="p-3 text-center text-[11px] text-slate-500 bg-[#F4F9F7]">
                  Menampilkan 12 dari {previewRows.length} baris. Unduh Excel untuk melihat seluruh data lengkap.
                </div>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                  <th className="py-3 px-3">No</th>
                  <th className="py-3 px-3">Strategi OPPKPKE</th>
                  <th className="py-3 px-3">Perangkat Daerah</th>
                  <th className="py-3 px-3">Kode</th>
                  <th className="py-3 px-3">Program</th>
                  <th className="py-3 px-3">Kegiatan</th>
                  <th className="py-3 px-3">Sub Kegiatan</th>
                  <th className="py-3 px-3">Aktivitas Real Langsung</th>
                  <th className="py-3 px-3">Aktivitas Real Tidak Langsung</th>
                  <th className="py-3 px-3">Aktivitas Real Penunjang</th>
                  <th className="py-3 px-3 text-right">Alokasi Anggaran (Rp)</th>
                  <th className="py-3 px-3">Sumber Pembiayaan</th>
                  <th className="py-3 px-3">Sifat Bantuan</th>
                  <th className="py-3 px-3">Lokasi</th>
                  <th className="py-3 px-3 text-right">Jumlah Sasaran</th>
                  <th className="py-3 px-3">Besaran Manfaat</th>
                  <th className="py-3 px-3">Jenis Bantuan</th>
                  <th className="py-3 px-3">Durasi Pemberian</th>
                  <th className="py-3 px-3 text-right bg-sky-50/70 text-sky-900">
                    Realisasi Semester 1 (Januari–Juni)
                  </th>
                  <th className="py-3 px-3 text-right bg-indigo-50/70 text-indigo-900">
                    Realisasi Semester 2 (Juli–Desember)
                  </th>
                  <th className="py-3 px-3 text-right bg-emerald-50/70 text-emerald-900">
                    Total Tahunan (Rp)
                  </th>
                  <th className="py-3 px-3">Status Sem 1</th>
                  <th className="py-3 px-3">Status Sem 2</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {previewRows.map((r, i) => (
                  <tr key={r.matrix_id} className="hover:bg-slate-50/80 align-top">
                    <td className="py-3 px-3 font-mono-tabular text-slate-500">{i + 1}</td>
                    <td className="py-3 px-3 min-w-[180px]">{r.strategi}</td>
                    <td className="py-3 px-3 min-w-[180px] font-medium">{r.nama_opd}</td>
                    <td className="py-3 px-3 font-mono-tabular whitespace-nowrap">{r.kode}</td>
                    <td className="py-3 px-3 min-w-[200px]">{r.program}</td>
                    <td className="py-3 px-3 min-w-[200px]">{r.kegiatan}</td>
                    <td className="py-3 px-3 min-w-[220px] font-semibold text-slate-900">
                      {r.sub_kegiatan}
                    </td>
                    <td className="py-3 px-3 min-w-[220px] text-slate-600">
                      {r.aktivitas_real_langsung || '-'}
                    </td>
                    <td className="py-3 px-3 min-w-[200px] text-slate-600">
                      {r.aktivitas_real_tidak_langsung || '-'}
                    </td>
                    <td className="py-3 px-3 min-w-[200px] text-slate-600">
                      {r.aktivitas_real_penunjang || '-'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap font-semibold">
                      {formatRupiah(r.alokasi_anggaran)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">{r.sumber_pembiayaan}</td>
                    <td className="py-3 px-3 whitespace-nowrap">{r.sifat_bantuan || '-'}</td>
                    <td className="py-3 px-3 min-w-[200px]">{r.lokasi || '-'}</td>
                    <td className="py-3 px-3 text-right font-mono-tabular">
                      {formatNumber(r.jumlah_sasaran)}
                    </td>
                    <td className="py-3 px-3 min-w-[180px]">{r.besaran_manfaat || '-'}</td>
                    <td className="py-3 px-3 whitespace-nowrap">{r.jenis_bantuan || '-'}</td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {r.durasi_pemberian_bantuan || '-'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap bg-sky-50/30 font-semibold text-sky-900">
                      {formatRupiah(r.sem1.realisasi)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap bg-indigo-50/30 font-semibold text-indigo-900">
                      {formatRupiah(r.sem2.realisasi)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap bg-emerald-50/30 font-bold text-emerald-800">
                      {formatRupiah(r.total_realisasi_tahunan)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusIndicator status={r.sem1.status_verifikasi} />
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusIndicator status={r.sem2.status_verifikasi} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
    </motion.div>
  );
};
