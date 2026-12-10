import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Landmark,
  Search,
  ArrowUpDown,
  Building2,
  Wallet,
  CheckCircle2,
  TrendingUp,
  X,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Layers,
  MapPin,
  FileText,
} from 'lucide-react';
import { EnrichedMatrixRow, OPD, PeriodePelaporan } from '../types/oppkpke';
import { formatNumber, formatRupiah, formatRupiahCompact } from '../utils/formatters';
import { StatusIndicator } from './ui/StatusIndicator';

interface RekapitulasiOpdViewProps {
  rows: EnrichedMatrixRow[];
  allOpds: OPD[];
  activePeriode: PeriodePelaporan;
  selectedSemesterFilter: 'S1' | 'S2' | 'TAHUNAN';
  onChangeSemesterFilter: (val: 'S1' | 'S2' | 'TAHUNAN') => void;
  onOpenOpdMatrix?: (opdId: string) => void;
}

interface OpdRecapItem {
  opd_id: string;
  singkatan: string;
  nama_opd: string;
  kategori: string;
  jumlahSubKegiatan: number;
  target: number;
  realisasi: number;
  persentase: number;
  statusLabel: 'Baik' | 'Cukup' | 'Dalam Proses';
  hasInput: boolean;
}

export const RekapitulasiOpdView: React.FC<RekapitulasiOpdViewProps> = ({
  rows,
  allOpds,
  activePeriode,
  selectedSemesterFilter,
  onChangeSemesterFilter,
  onOpenOpdMatrix,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [kategoriFilter, setKategoriFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<
    | 'default'
    | 'capaian_desc'
    | 'capaian_asc'
    | 'pagu_desc'
    | 'pagu_asc'
    | 'realisasi_desc'
    | 'realisasi_asc'
    | 'nama_asc'
    | 'nama_desc'
  >('default');

  // State Modal Data Matriks per OPD saat Nama OPD diklik
  const [selectedOpdId, setSelectedOpdId] = useState<string | null>(null);
  const [modalSearch, setModalSearch] = useState('');
  const [expandedMatrixId, setExpandedMatrixId] = useState<string | null>(null);

  // Gabungkan SELURUH instansi dari master allOpds (termasuk yang belum mengisi) + agregasi matriksnya
  const allOpdRecapRows = useMemo<OpdRecapItem[]>(() => {
    const aggMap = new Map<
      string,
      {
        target: number;
        realisasi: number;
        jumlahSubKegiatan: number;
        sampleRow: EnrichedMatrixRow;
      }
    >();

    rows.forEach((r) => {
      const paguEfektif =
        selectedSemesterFilter === 'S2' && (Number(r.alokasi_anggaran_perubahan) || 0) > 0
          ? Number(r.alokasi_anggaran_perubahan) || 0
          : Number(r.alokasi_anggaran) || 0;

      const real =
        selectedSemesterFilter === 'S1'
          ? Number(r.sem1.realisasi) || 0
          : selectedSemesterFilter === 'S2'
          ? Number(r.sem2.realisasi) || 0
          : Number(r.total_realisasi_tahunan) || 0;

      const cur = aggMap.get(r.opd_id) || {
        target: 0,
        realisasi: 0,
        jumlahSubKegiatan: 0,
        sampleRow: r,
      };
      cur.target += paguEfektif;
      cur.realisasi += real;
      cur.jumlahSubKegiatan += 1;
      aggMap.set(r.opd_id, cur);
    });

    const items: OpdRecapItem[] = [];
    const seenOpdIds = new Set<string>();

    // 1. Masukkan seluruh instansi non-Admin dari master allOpds (serta Admin jika memiliki baris matriks)
    allOpds.forEach((opd) => {
      const agg = aggMap.get(opd.opd_id);
      if (opd.kategori === 'Admin' && !agg) return;

      seenOpdIds.add(opd.opd_id);
      const target = agg?.target ?? 0;
      const realisasi = agg?.realisasi ?? 0;
      const jumlahSubKegiatan = agg?.jumlahSubKegiatan ?? 0;
      const pct = target > 0 ? (realisasi / target) * 100 : 0;

      items.push({
        opd_id: opd.opd_id,
        singkatan: opd.singkatan || opd.nama_opd,
        nama_opd: opd.nama_opd,
        kategori: opd.kategori || 'OPD/Dinas/Badan',
        jumlahSubKegiatan,
        target,
        realisasi,
        persentase: Number(pct.toFixed(1)),
        statusLabel: pct >= 70 ? 'Baik' : pct >= 45 ? 'Cukup' : 'Dalam Proses',
        hasInput: jumlahSubKegiatan > 0,
      });
    });

    // 2. Pastikan apabila ada baris matriks dengan opd_id di luar daftar master tetap tampil
    aggMap.forEach((agg, opdId) => {
      if (seenOpdIds.has(opdId)) return;
      const pct = agg.target > 0 ? (agg.realisasi / agg.target) * 100 : 0;
      items.push({
        opd_id: opdId,
        singkatan: agg.sampleRow.singkatan_opd || agg.sampleRow.nama_opd || opdId,
        nama_opd: agg.sampleRow.nama_opd || opdId,
        kategori: 'OPD/Dinas/Badan',
        jumlahSubKegiatan: agg.jumlahSubKegiatan,
        target: agg.target,
        realisasi: agg.realisasi,
        persentase: Number(pct.toFixed(1)),
        statusLabel: pct >= 70 ? 'Baik' : pct >= 45 ? 'Cukup' : 'Dalam Proses',
        hasInput: agg.jumlahSubKegiatan > 0,
      });
    });

    // Urutan default: instansi yang sudah mengisi dulu, lalu sisanya berdasarkan nama A-Z
    return items.sort((a, b) => {
      if (a.hasInput !== b.hasInput) return a.hasInput ? -1 : 1;
      return a.singkatan.localeCompare(b.singkatan, 'id');
    });
  }, [rows, allOpds, selectedSemesterFilter]);

  const kategoriOptions = useMemo(() => {
    const set = new Set<string>();
    allOpdRecapRows.forEach((item) => {
      if (item.kategori) set.add(item.kategori);
    });
    return Array.from(set);
  }, [allOpdRecapRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = allOpdRecapRows.filter((item) => {
      if (kategoriFilter !== 'ALL' && item.kategori !== kategoriFilter) return false;
      if (statusFilter === 'SUDAH_INPUT' && !item.hasInput) return false;
      if (statusFilter === 'BELUM_INPUT' && item.hasInput) return false;
      if (
        (statusFilter === 'Baik' ||
          statusFilter === 'Cukup' ||
          statusFilter === 'Dalam Proses') &&
        item.statusLabel !== statusFilter
      ) {
        return false;
      }
      if (q) {
        return (
          item.singkatan.toLowerCase().includes(q) ||
          item.nama_opd.toLowerCase().includes(q) ||
          item.kategori.toLowerCase().includes(q)
        );
      }
      return true;
    });

    if (sortBy === 'default') return filtered;

    return [...filtered].sort((a, b) => {
      const compareName = a.singkatan.localeCompare(b.singkatan, 'id');
      switch (sortBy) {
        case 'capaian_desc':
          return b.persentase - a.persentase || b.realisasi - a.realisasi || compareName;
        case 'capaian_asc':
          return a.persentase - b.persentase || a.realisasi - b.realisasi || compareName;
        case 'pagu_desc':
          return b.target - a.target || compareName;
        case 'pagu_asc':
          return a.target - b.target || compareName;
        case 'realisasi_desc':
          return b.realisasi - a.realisasi || compareName;
        case 'realisasi_asc':
          return a.realisasi - b.realisasi || compareName;
        case 'nama_asc':
          return compareName;
        case 'nama_desc':
          return -compareName;
        default:
          return 0;
      }
    });
  }, [allOpdRecapRows, searchQuery, kategoriFilter, statusFilter, sortBy]);

  const summary = useMemo(() => {
    const totalTarget = filteredRows.reduce((acc, item) => acc + item.target, 0);
    const totalRealisasi = filteredRows.reduce((acc, item) => acc + item.realisasi, 0);
    const totalSubKegiatan = filteredRows.reduce((acc, item) => acc + item.jumlahSubKegiatan, 0);
    const sudahInputCount = filteredRows.filter((item) => item.hasInput).length;
    const capaianPersen = totalTarget > 0 ? (totalRealisasi / totalTarget) * 100 : 0;

    return {
      totalInstansi: filteredRows.length,
      sudahInputCount,
      totalSubKegiatan,
      totalTarget,
      totalRealisasi,
      capaianPersen: Number(capaianPersen.toFixed(1)),
    };
  }, [filteredRows]);

  const selectedOpdSummary = useMemo(() => {
    if (!selectedOpdId) return null;
    return allOpdRecapRows.find((item) => item.opd_id === selectedOpdId) || null;
  }, [selectedOpdId, allOpdRecapRows]);

  const selectedOpdMatrixRows = useMemo(() => {
    if (!selectedOpdId) return [];
    const opdRows = rows.filter((r) => r.opd_id === selectedOpdId);
    const q = modalSearch.trim().toLowerCase();
    if (!q) return opdRows;
    return opdRows.filter(
      (r) =>
        (r.kode || '').toLowerCase().includes(q) ||
        (r.sub_kegiatan || '').toLowerCase().includes(q) ||
        (r.kegiatan || '').toLowerCase().includes(q) ||
        (r.program || '').toLowerCase().includes(q) ||
        (r.strategi || '').toLowerCase().includes(q)
    );
  }, [rows, selectedOpdId, modalSearch]);

  const handleOpenOpdDetail = (opdId: string) => {
    setSelectedOpdId(opdId);
    setModalSearch('');
    setExpandedMatrixId(null);
  };

  const semesterLabel =
    selectedSemesterFilter === 'S1'
      ? 'Semester 1'
      : selectedSemesterFilter === 'S2'
      ? 'Semester 2'
      : 'Tahunan (S1 + S2)';

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24 }}
      className="space-y-5"
    >
      {/* Header & Pemilih Semester */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-slate-200/80">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#059669] mb-1">
            <Landmark className="w-4 h-4 shrink-0" />
            <span>Rekapitulasi Capaian Seluruh Instansi · TA {activePeriode.tahun}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Rekapitulasi per OPD
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Klik pada <strong>Nama OPD</strong> untuk melihat rincian data matriks instansi tersebut secara langsung ({allOpdRecapRows.length} instansi Kabupaten Blora).
          </p>
        </div>

        {/* Toggle Periode Semester */}
        <div className="inline-flex items-center p-1 rounded-xl bg-white border border-slate-200/80 shadow-2xs self-start lg:self-auto">
          {(
            [
              { id: 'TAHUNAN', label: 'Tahunan' },
              { id: 'S1', label: 'Semester 1' },
              { id: 'S2', label: 'Semester 2' },
            ] as const
          ).map((opt) => {
            const active = selectedSemesterFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeSemesterFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#047857] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-emerald-50/70'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4 Kartu Ringkasan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="crm-card rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500">Total Instansi / OPD</span>
            <Building2 className="w-4 h-4 text-[#059669] shrink-0" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold font-mono-tabular text-slate-900">
            {summary.totalInstansi}{' '}
            <span className="text-xs font-semibold text-slate-500">Instansi</span>
          </p>
          <p className="text-[11px] text-emerald-700 font-semibold">
            {summary.sudahInputCount} sudah input · {summary.totalSubKegiatan} subkegiatan
          </p>
        </div>

        <div className="crm-card rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500">Total Target / Pagu</span>
            <Wallet className="w-4 h-4 text-slate-600 shrink-0" />
          </div>
          <p className="text-base sm:text-lg font-extrabold font-mono-tabular text-slate-900 truncate">
            {formatRupiah(summary.totalTarget)}
          </p>
          <p className="text-[11px] text-slate-500">Periode: {semesterLabel}</p>
        </div>

        <div className="crm-card rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500">Total Realisasi</span>
            <CheckCircle2 className="w-4 h-4 text-[#047857] shrink-0" />
          </div>
          <p className="text-base sm:text-lg font-extrabold font-mono-tabular text-[#047857] truncate">
            {formatRupiah(summary.totalRealisasi)}
          </p>
          <p className="text-[11px] text-slate-500">Akumulasi instansi terfilter</p>
        </div>

        <div className="crm-card rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500">Capaian Realisasi</span>
            <TrendingUp className="w-4 h-4 text-[#059669] shrink-0" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold font-mono-tabular text-[#047857]">
            {String(summary.capaianPersen).replace('.', ',')}%
          </p>
          <div className="h-1.5 w-full bg-emerald-100 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#047857] to-[#10B981]"
              style={{ width: `${Math.min(100, Math.max(2, summary.capaianPersen))}%` }}
            />
          </div>
        </div>
      </div>

      {/* Panel Utama: Rekapitulasi per OPD (Format Persis Seperti Dashboard untuk Seluruh Instansi) */}
      <div className="crm-card rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Landmark className="w-4 h-4 text-[#059669] shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              Rekapitulasi per OPD
            </h2>
            <span className="text-[11px] font-semibold text-[#047857] bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-lg whitespace-nowrap">
              {filteredRows.length} Instansi
            </span>
          </div>

          {/* Filter & Pencarian */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama instansi / OPD..."
                className="w-full sm:w-56 pl-8 pr-7 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Hapus pencarian"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={kategoriFilter}
              onChange={(e) => setKategoriFilter(e.target.value)}
              aria-label="Filter Kategori Instansi"
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669] cursor-pointer"
            >
              <option value="ALL">Semua Kategori</option>
              {kategoriOptions.map((kat) => (
                <option key={kat} value={kat}>
                  {kat}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter Status Capaian"
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669] cursor-pointer"
            >
              <option value="ALL">Semua Status</option>
              <option value="SUDAH_INPUT">Sudah Input Data</option>
              <option value="BELUM_INPUT">Belum Input Data</option>
              <option value="Baik">Status: Baik (&ge; 70%)</option>
              <option value="Cukup">Status: Cukup (45% – 69,9%)</option>
              <option value="Dalam Proses">Status: Dalam Proses (&lt; 45%)</option>
            </select>

            <div className="relative">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#059669] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as
                      | 'default'
                      | 'capaian_desc'
                      | 'capaian_asc'
                      | 'pagu_desc'
                      | 'pagu_asc'
                      | 'realisasi_desc'
                      | 'realisasi_asc'
                      | 'nama_asc'
                      | 'nama_desc'
                  )
                }
                aria-label="Urutkan Rekapitulasi per OPD"
                className="pl-8 pr-3 py-2 text-xs font-semibold text-slate-800 bg-[#F4F9F7] border border-emerald-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669] cursor-pointer"
              >
                <option value="default">Sort By: Default (Sudah Input Dulu)</option>
                <option value="capaian_desc">Sort By: Capaian (Tertinggi)</option>
                <option value="capaian_asc">Sort By: Capaian (Terendah)</option>
                <option value="pagu_desc">Sort By: Target / Pagu (Tertinggi)</option>
                <option value="pagu_asc">Sort By: Target / Pagu (Terendah)</option>
                <option value="realisasi_desc">Sort By: Realisasi (Tertinggi)</option>
                <option value="realisasi_asc">Sort By: Realisasi (Terendah)</option>
                <option value="nama_asc">Sort By: Nama OPD (A – Z)</option>
                <option value="nama_desc">Sort By: Nama OPD (Z – A)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Tampilan Kartu Mobile (< md) */}
        <div className="md:hidden space-y-2.5">
          {filteredRows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Tidak ada instansi yang sesuai dengan pencarian atau filter.
            </div>
          ) : (
            filteredRows.map((item, idx) => (
              <div
                key={item.opd_id}
                onClick={() => handleOpenOpdDetail(item.opd_id)}
                className="p-3.5 rounded-2xl bg-[#F4F9F7] hover:bg-emerald-50/80 border border-emerald-950/[0.06] active:scale-[0.99] transition-all space-y-2.5 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-mono-tabular text-slate-400 font-semibold">
                        #{idx + 1}
                      </span>
                      <p className="text-xs font-bold text-[#047857] truncate flex items-center gap-1">
                        <span className="truncate">{item.singkatan}</span>
                        <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-75" />
                      </p>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">{item.nama_opd}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="block text-xs font-bold font-mono-tabular text-[#047857]">
                      {String(item.persentase).replace('.', ',')}%
                    </span>
                    <span
                      className={`text-[10.5px] font-semibold ${
                        item.statusLabel === 'Baik'
                          ? 'text-emerald-700'
                          : item.statusLabel === 'Cukup'
                          ? 'text-amber-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {item.statusLabel}
                    </span>
                  </div>
                </div>

                <div className="h-1.5 w-full bg-white rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#047857] to-[#10B981]"
                    style={{
                      width: `${Math.min(100, Math.max(item.realisasi > 0 ? 4 : 0, item.persentase))}%`,
                    }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular">
                  <span className="text-slate-500">
                    Pagu:{' '}
                    <strong className="text-slate-800">{formatRupiahCompact(item.target)}</strong>
                  </span>
                  <span className="text-slate-500">
                    Realisasi:{' '}
                    <strong className="text-[#047857]">{formatRupiahCompact(item.realisasi)}</strong>
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Tampilan Tabel Desktop (md+) — Gaya & Kolom Sama Persis dengan Dashboard */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F4F9F7] text-slate-500 font-semibold border-b border-emerald-950/[0.06]">
                <th className="py-3 px-3.5 rounded-l-lg w-12">No</th>
                <th className="py-3 px-3.5">Nama OPD</th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">Target / Pagu</th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">Realisasi</th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">Capaian</th>
                <th className="py-3 px-3.5 rounded-r-lg whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-xs text-slate-400">
                    Tidak ada instansi yang sesuai dengan pencarian atau filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((item, idx) => (
                  <tr
                    key={item.opd_id}
                    onClick={() => handleOpenOpdDetail(item.opd_id)}
                    className="hover:bg-emerald-50/55 transition-colors cursor-pointer group"
                    title={`Klik untuk melihat data matriks ${item.nama_opd}`}
                  >
                    <td className="py-3.5 px-3.5 font-mono-tabular text-slate-400">{idx + 1}</td>
                    <td className="py-3.5 px-3.5 max-w-[360px]">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenOpdDetail(item.opd_id);
                        }}
                        className="text-left w-full group/btn cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-800 group-hover:text-[#047857] group-hover/btn:underline transition-colors truncate">
                            {item.singkatan}
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#059669] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                          {item.jumlahSubKegiatan > 0 && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/70 whitespace-nowrap shrink-0">
                              {item.jumlahSubKegiatan} Sub Keg
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 group-hover:text-slate-500 truncate mt-0.5">
                          {item.nama_opd}
                        </p>
                      </button>
                    </td>
                    <td className="py-3.5 px-3.5 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                      {formatRupiah(item.target)}
                    </td>
                    <td className="py-3.5 px-3.5 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                      {formatRupiah(item.realisasi)}
                    </td>
                    <td className="py-3.5 px-3.5 text-right font-mono-tabular font-bold text-[#047857] whitespace-nowrap">
                      {String(item.persentase).replace('.', ',')}%
                    </td>
                    <td className="py-3.5 px-3.5 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-semibold ${
                          item.statusLabel === 'Baik'
                            ? 'text-emerald-700'
                            : item.statusLabel === 'Cukup'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {item.statusLabel}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filteredRows.length > 0 && (
              <tfoot>
                <tr className="bg-[#F4F9F7] border-t-2 border-emerald-950/[0.08] font-bold text-slate-900">
                  <td className="py-3.5 px-3.5 rounded-bl-lg" colSpan={2}>
                    Total Keseluruhan ({filteredRows.length} Instansi)
                  </td>
                  <td className="py-3.5 px-3.5 text-right font-mono-tabular whitespace-nowrap">
                    {formatRupiah(summary.totalTarget)}
                  </td>
                  <td className="py-3.5 px-3.5 text-right font-mono-tabular text-[#047857] whitespace-nowrap">
                    {formatRupiah(summary.totalRealisasi)}
                  </td>
                  <td className="py-3.5 px-3.5 text-right font-mono-tabular text-[#047857] whitespace-nowrap">
                    {String(summary.capaianPersen).replace('.', ',')}%
                  </td>
                  <td className="py-3.5 px-3.5 rounded-br-lg text-[11px] text-slate-500 whitespace-nowrap">
                    {semesterLabel}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* MODAL DATA MATRIKS INSTANSI / OPD */}
      <AnimatePresence>
        {selectedOpdSummary && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedOpdId(null)}
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 14 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full sm:max-w-5xl rounded-t-3xl sm:rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            >
              {/* Header Modal */}
              <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-[#0F3D2E] via-[#047857] to-[#059669] text-white flex items-start justify-between gap-4 shrink-0">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-white/15 border border-white/25 text-[11px] font-bold">
                      {selectedOpdSummary.kategori}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-white/15 text-[11px] font-semibold">
                      TA {activePeriode.tahun} · {semesterLabel}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-emerald-300/20 border border-emerald-200/35 text-[11px] font-bold text-emerald-100">
                      {selectedOpdSummary.jumlahSubKegiatan} Sub Kegiatan
                    </span>
                  </div>
                  <h2 className="text-base sm:text-lg font-extrabold leading-snug">
                    {selectedOpdSummary.singkatan}
                  </h2>
                  <p className="text-xs text-emerald-100 truncate">
                    {selectedOpdSummary.nama_opd}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {onOpenOpdMatrix && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetOpdId = selectedOpdSummary.opd_id;
                        setSelectedOpdId(null);
                        onOpenOpdMatrix(targetOpdId);
                      }}
                      className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white text-[#047857] hover:bg-emerald-50 text-xs font-bold shadow-xs transition-colors cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Buka di Data Matriks</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedOpdId(null)}
                    className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                    aria-label="Tutup Data Matriks OPD"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Strip Ringkasan Anggaran OPD + Pencarian */}
              <div className="px-5 sm:px-6 py-3.5 bg-[#F4F9F7] border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <div>
                    <span className="block text-[10.5px] font-semibold text-slate-500">
                      Target / Pagu
                    </span>
                    <strong className="font-mono-tabular text-slate-900 text-sm">
                      {formatRupiah(selectedOpdSummary.target)}
                    </strong>
                  </div>
                  <div className="pl-4 border-l border-slate-200">
                    <span className="block text-[10.5px] font-semibold text-slate-500">
                      Realisasi ({semesterLabel})
                    </span>
                    <strong className="font-mono-tabular text-[#047857] text-sm">
                      {formatRupiah(selectedOpdSummary.realisasi)}
                    </strong>
                  </div>
                  <div className="pl-4 border-l border-slate-200">
                    <span className="block text-[10.5px] font-semibold text-slate-500">
                      Capaian
                    </span>
                    <strong className="font-mono-tabular text-[#047857] text-sm">
                      {String(selectedOpdSummary.persentase).replace('.', ',')}%
                    </strong>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {selectedOpdSummary.jumlahSubKegiatan > 0 && (
                    <div className="relative flex-1 sm:w-64">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={modalSearch}
                        onChange={(e) => setModalSearch(e.target.value)}
                        placeholder="Cari kode / sub kegiatan..."
                        className="w-full pl-8 pr-7 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669]"
                      />
                      {modalSearch && (
                        <button
                          type="button"
                          onClick={() => setModalSearch('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {onOpenOpdMatrix && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetOpdId = selectedOpdSummary.opd_id;
                        setSelectedOpdId(null);
                        onOpenOpdMatrix(targetOpdId);
                      }}
                      className="sm:hidden inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#047857] text-white text-xs font-bold shrink-0 cursor-pointer"
                    >
                      <span>Data Matriks</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Body Modal: Daftar Data Matriks OPD */}
              <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-3">
                {selectedOpdMatrixRows.length === 0 ? (
                  <div className="py-12 px-4 text-center space-y-2.5">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                      <FileText className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-bold text-slate-800">
                      {selectedOpdSummary.jumlahSubKegiatan === 0
                        ? 'Belum Ada Data Matriks Diinputkan'
                        : 'Tidak Ada Sub Kegiatan yang Cocok'}
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      {selectedOpdSummary.jumlahSubKegiatan === 0
                        ? `${selectedOpdSummary.nama_opd} belum menginputkan data matriks sub kegiatan pada Tahun Anggaran ${activePeriode.tahun}.`
                        : 'Coba ubah kata kunci pencarian untuk melihat sub kegiatan lainnya.'}
                    </p>
                  </div>
                ) : (
                  selectedOpdMatrixRows.map((row, idx) => {
                    const isExpanded = expandedMatrixId === row.matrix_id;
                    const paguMurni = Number(row.alokasi_anggaran) || 0;
                    const paguPerubahan = Number(row.alokasi_anggaran_perubahan) || 0;
                    const paguAcuan =
                      selectedSemesterFilter === 'S2' && paguPerubahan > 0
                        ? paguPerubahan
                        : paguMurni;
                    const realSem1 = Number(row.sem1.realisasi) || 0;
                    const realSem2 = Number(row.sem2.realisasi) || 0;
                    const realAktif =
                      selectedSemesterFilter === 'S1'
                        ? realSem1
                        : selectedSemesterFilter === 'S2'
                        ? realSem2
                        : Number(row.total_realisasi_tahunan) || 0;
                    const pct = paguAcuan > 0 ? (realAktif / paguAcuan) * 100 : 0;

                    return (
                      <div
                        key={row.matrix_id}
                        className="rounded-2xl border border-slate-200/85 bg-white hover:border-emerald-300/80 transition-colors overflow-hidden"
                      >
                        <div
                          onClick={() =>
                            setExpandedMatrixId(isExpanded ? null : row.matrix_id)
                          }
                          className="p-4 cursor-pointer flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] font-mono-tabular font-bold text-slate-400">
                                #{idx + 1}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-[#047857] border border-emerald-200/80 font-mono-tabular text-[11px] font-bold">
                                {row.kode || '-'}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10.5px] font-semibold">
                                {row.strategi || '-'}
                              </span>
                              <span className="text-[10.5px] font-bold text-emerald-700 bg-emerald-50/70 px-2 py-0.5 rounded-md">
                                Kelengkapan {row.completion_percentage ?? 0}%
                              </span>
                            </div>

                            <h3 className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">
                              {row.sub_kegiatan || '-'}
                            </h3>

                            <p className="text-[11px] text-slate-500 line-clamp-1">
                              <strong>Program:</strong> {row.program || '-'} ·{' '}
                              <strong>Kegiatan:</strong> {row.kegiatan || '-'}
                            </p>
                          </div>

                          <div className="flex flex-wrap lg:flex-nowrap items-center gap-4 lg:gap-5 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                            <div className="text-left lg:text-right">
                              <span className="block text-[10px] font-semibold text-slate-400 uppercase">
                                Target / Pagu
                              </span>
                              <span className="text-xs font-mono-tabular font-bold text-slate-800">
                                {formatRupiah(paguAcuan)}
                              </span>
                              {paguPerubahan > 0 && selectedSemesterFilter !== 'S2' && (
                                <span className="block text-[10px] font-mono-tabular text-indigo-600 font-semibold">
                                  Perubahan: {formatRupiahCompact(paguPerubahan)}
                                </span>
                              )}
                            </div>

                            <div className="text-left lg:text-right">
                              <span className="block text-[10px] font-semibold text-slate-400 uppercase">
                                Realisasi ({semesterLabel})
                              </span>
                              <span className="text-xs font-mono-tabular font-extrabold text-[#047857]">
                                {formatRupiah(realAktif)}
                              </span>
                              <span className="block text-[10px] font-mono-tabular font-bold text-emerald-600">
                                {pct.toFixed(1).replace('.', ',')}%
                              </span>
                            </div>

                            <div className="flex flex-col items-start lg:items-end gap-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-semibold text-slate-400">S1:</span>
                                <StatusIndicator status={row.sem1.status_verifikasi} />
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-semibold text-slate-400">S2:</span>
                                <StatusIndicator status={row.sem2.status_verifikasi} />
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedMatrixId(isExpanded ? null : row.matrix_id);
                              }}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-[#047857] transition-colors cursor-pointer ml-auto lg:ml-0"
                              aria-label="Lihat rincian baris matriks"
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Rincian Teknis Expandable */}
                        <AnimatePresence>
                          {isExpanded && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.18 }}
                              className="overflow-hidden border-t border-slate-100 bg-[#F8FBFA]"
                            >
                              <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                                <div className="space-y-2">
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                    Rincian Aktivitas &amp; Karakteristik
                                  </p>
                                  <div className="space-y-1 text-slate-700">
                                    <p>
                                      <strong className="text-slate-800">Aktivitas Langsung:</strong>{' '}
                                      {row.aktivitas_real_langsung || '-'}
                                    </p>
                                    <p>
                                      <strong className="text-slate-800">Aktivitas Tidak Langsung:</strong>{' '}
                                      {row.aktivitas_real_tidak_langsung || '-'}
                                    </p>
                                    <p>
                                      <strong className="text-slate-800">Aktivitas Penunjang:</strong>{' '}
                                      {row.aktivitas_real_penunjang || '-'}
                                    </p>
                                    <p className="flex items-start gap-1">
                                      <MapPin className="w-3.5 h-3.5 text-[#059669] shrink-0 mt-0.5" />
                                      <span>
                                        <strong className="text-slate-800">Lokasi:</strong>{' '}
                                        {row.lokasi || '-'}
                                      </span>
                                    </p>
                                  </div>
                                </div>

                                <div className="space-y-2">
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                    Sasaran, Manfaat &amp; Realisasi
                                  </p>
                                  <div className="space-y-1 text-slate-700">
                                    <p>
                                      <strong className="text-slate-800">Sumber Pembiayaan:</strong>{' '}
                                      {row.sumber_pembiayaan || '-'}
                                    </p>
                                    <p>
                                      <strong className="text-slate-800">Sifat / Jenis Bantuan:</strong>{' '}
                                      {row.sifat_bantuan || '-'} · {row.jenis_bantuan || '-'}
                                    </p>
                                    <p>
                                      <strong className="text-slate-800">Sasaran:</strong>{' '}
                                      {formatNumber(row.jumlah_sasaran || 0)}{' '}
                                      {row.satuan_sasaran || ''}{' '}
                                      {row.keterangan_sasaran ? `(${row.keterangan_sasaran})` : ''}
                                    </p>
                                    <p>
                                      <strong className="text-slate-800">Besaran &amp; Durasi:</strong>{' '}
                                      {row.besaran_manfaat || '-'} ·{' '}
                                      {row.durasi_pemberian_bantuan || '-'}
                                    </p>
                                    <p>
                                      <strong className="text-slate-800">Realisasi Sem 1 / Sem 2:</strong>{' '}
                                      <span className="font-mono-tabular font-semibold text-[#047857]">
                                        {formatRupiah(realSem1)}
                                      </span>{' '}
                                      /{' '}
                                      <span className="font-mono-tabular font-semibold text-indigo-700">
                                        {formatRupiah(realSem2)}
                                      </span>
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
