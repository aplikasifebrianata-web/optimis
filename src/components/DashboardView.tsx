import React, { useState, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  Users,
  Target,
  Coins,
  ClipboardCheck,
  TrendingUp,
  Zap,
  ArrowRight,
  PieChart as PieChartIcon,
  Landmark,
  Plus,
  FileText,
  CheckCircle2,
  AlertCircle,
  Upload,
  Edit3,
  Lock,
  ShieldCheck,
  Gauge,
} from 'lucide-react';
import {
  AuditLog,
  EnrichedMatrixRow,
  NavTab,
  OPD,
  PeriodePelaporan,
  UserRole,
} from '../types/oppkpke';
import { AnimatedCounter } from './ui/AnimatedCounter';
import { HeroGovBuildingArt } from './ui/BloraVisuals';
import {
  formatDateTimeID,
  formatRupiah,
  formatRupiahCompact,
} from '../utils/formatters';

interface DashboardViewProps {
  rows: EnrichedMatrixRow[];
  allRowsForRecap: EnrichedMatrixRow[];
  allOpds: OPD[];
  periodes: PeriodePelaporan[];
  activePeriode: PeriodePelaporan;
  userRole: UserRole;
  activeOpd: OPD;
  userDisplayName?: string;
  auditLogs: AuditLog[];
  selectedSemesterFilter: 'S1' | 'S2' | 'TAHUNAN';
  onChangeSemesterFilter: (sem: 'S1' | 'S2' | 'TAHUNAN') => void;
  onChangePeriode: (periodeId: string) => void;
  onOpenInputModal: (row: EnrichedMatrixRow | null) => void;
  onNavigateTab: (tab: NavTab) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  rows,
  allRowsForRecap,
  activePeriode,
  userRole,
  activeOpd,
  userDisplayName,
  auditLogs,
  selectedSemesterFilter,
  onOpenInputModal,
  onNavigateTab,
}) => {
  const [chartTab, setChartTab] = useState<
    'tren' | 'opd' | 'semester' | 'strategi' | 'verifikasi'
  >('tren');
  const [sidePanelTab, setSidePanelTab] = useState<'distribusi' | 'aktivitas'>('distribusi');

  const timeGreeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 11) return 'Selamat Pagi';
    if (hour < 15) return 'Selamat Siang';
    if (hour < 18) return 'Selamat Sore';
    return 'Selamat Malam';
  }, []);

  // Statistik Utama berdasarkan filter semester aktif
  const stats = useMemo(() => {
    const totalAlokasi = rows.reduce((acc, r) => {
      const pagu =
        (Number(r.alokasi_anggaran_perubahan) || 0) > 0
          ? Number(r.alokasi_anggaran_perubahan) || 0
          : Number(r.alokasi_anggaran) || 0;
      return acc + pagu;
    }, 0);
    const totalSasaran = rows.reduce((acc, r) => acc + (r.jumlah_sasaran || 0), 0);
    const totalSem1 = rows.reduce((acc, r) => acc + (r.sem1.realisasi || 0), 0);
    const totalSem2 = rows.reduce((acc, r) => acc + (r.sem2.realisasi || 0), 0);
    const totalTahunan = totalSem1 + totalSem2;

    const activeRealisasi =
      selectedSemesterFilter === 'S1'
        ? totalSem1
        : selectedSemesterFilter === 'S2'
        ? totalTahunan
        : totalTahunan;

    const persentaseAktif =
      totalAlokasi > 0 ? (activeRealisasi / totalAlokasi) * 100 : 0;

    const sisaPagu = Math.max(0, totalAlokasi - activeRealisasi);

    const verifiedCount = rows.filter((r) => {
      if (selectedSemesterFilter === 'S1') {
        return r.sem1.status_verifikasi === 'Terverifikasi';
      }
      if (selectedSemesterFilter === 'S2') {
        return r.sem2.status_verifikasi === 'Terverifikasi';
      }
      return (
        r.sem1.status_verifikasi === 'Terverifikasi' ||
        r.sem2.status_verifikasi === 'Terverifikasi'
      );
    }).length;

    const verifiedPct =
      rows.length > 0 ? Math.round((verifiedCount / rows.length) * 100) : 0;

    return {
      totalAlokasi,
      totalSasaran,
      totalSem1,
      totalSem2,
      totalTahunan,
      activeRealisasi,
      sisaPagu,
      persentaseAktif,
      verifiedCount,
      verifiedPct,
      totalSubKegiatan: rows.length,
    };
  }, [rows, selectedSemesterFilter]);

  // Data Kurva Tren Overview (Jan - Jun / Jul - Des)
  const trendData = useMemo(() => {
    const pct = Number(Math.max(0, stats.persentaseAktif).toFixed(1));
    const hasData = rows.length > 0 && pct > 0;

    if (selectedSemesterFilter === 'S2') {
      const weights = [0.18, 0.34, 0.5, 0.68, 0.85, 1.0];
      const months = ['Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      return months.map((bulan, idx) => {
        const val = hasData ? Number((pct * weights[idx]).toFixed(1)) : 0;
        return {
          bulan,
          nilai: val,
          label: `${String(val).replace('.', ',')}%`,
        };
      });
    }

    const weights = [0.15, 0.3, 0.46, 0.64, 0.82, 1.0];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun'];
    return months.map((bulan, idx) => {
      const val = hasData ? Number((pct * weights[idx]).toFixed(1)) : 0;
      return {
        bulan,
        nilai: val,
        label: `${String(val).replace('.', ',')}%`,
      };
    });
  }, [rows.length, stats.persentaseAktif, selectedSemesterFilter]);

  // Data Grafik Analitik Tambahan (Per OPD, Strategi, dan Verifikasi)
  const chartPerOpd = useMemo(() => {
    const source = userRole === 'ADMIN' ? allRowsForRecap : rows;
    const map = new Map<
      string,
      {
        singkatan: string;
        alokasiMiliar: number;
        sem1Miliar: number;
        sem2Miliar: number;
        tahunanMiliar: number;
        sasaran: number;
      }
    >();

    source.forEach((r) => {
      const cur = map.get(r.opd_id) || {
        singkatan: r.singkatan_opd,
        alokasiMiliar: 0,
        sem1Miliar: 0,
        sem2Miliar: 0,
        tahunanMiliar: 0,
        sasaran: 0,
      };
      cur.alokasiMiliar = Number(
        (cur.alokasiMiliar + r.alokasi_anggaran / 1_000_000_000).toFixed(2)
      );
      cur.sem1Miliar = Number(
        (cur.sem1Miliar + r.sem1.realisasi / 1_000_000_000).toFixed(2)
      );
      cur.sem2Miliar = Number(
        (cur.sem2Miliar + r.sem2.realisasi / 1_000_000_000).toFixed(2)
      );
      cur.tahunanMiliar = Number(
        (cur.tahunanMiliar + r.total_realisasi_tahunan / 1_000_000_000).toFixed(2)
      );
      cur.sasaran += r.jumlah_sasaran;
      map.set(r.opd_id, cur);
    });

    return Array.from(map.values());
  }, [allRowsForRecap, rows, userRole]);

  const chartStrategi = useMemo(() => {
    const map = new Map<
      string,
      { nama: string; alokasiMiliar: number; sem1Miliar: number; sem2Miliar: number }
    >();
    rows.forEach((r) => {
      const short = r.strategi.startsWith('1.')
        ? 'Strategi 1 (Beban)'
        : r.strategi.startsWith('2.')
        ? 'Strategi 2 (Pendapatan)'
        : 'Strategi 3 (Kantong)';
      const cur = map.get(short) || {
        nama: short,
        alokasiMiliar: 0,
        sem1Miliar: 0,
        sem2Miliar: 0,
      };
      cur.alokasiMiliar = Number(
        (cur.alokasiMiliar + r.alokasi_anggaran / 1_000_000_000).toFixed(2)
      );
      cur.sem1Miliar = Number(
        (cur.sem1Miliar + r.sem1.realisasi / 1_000_000_000).toFixed(2)
      );
      cur.sem2Miliar = Number(
        (cur.sem2Miliar + r.sem2.realisasi / 1_000_000_000).toFixed(2)
      );
      map.set(short, cur);
    });
    return Array.from(map.values());
  }, [rows]);

  const chartVerifikasi = useMemo(() => {
    const statuses = [
      'Terverifikasi',
      'Menunggu Verifikasi',
      'Perlu Perbaikan',
      'Draft',
    ] as const;
    return statuses.map((s) => ({
      status: s,
      'Semester 1': rows.filter((r) => r.sem1.status_verifikasi === s).length,
      'Semester 2': rows.filter((r) => r.sem2.status_verifikasi === s).length,
    }));
  }, [rows]);

  // Data Donut Chart "Distribusi Data" bernuansa Forest Emerald / Teal / Amber
  const distributionData = useMemo(() => {
    const getRowValue = (r: EnrichedMatrixRow) =>
      selectedSemesterFilter === 'S1'
        ? r.sem1.realisasi
        : selectedSemesterFilter === 'S2'
        ? r.sem2.realisasi
        : r.total_realisasi_tahunan;

    let s1 = rows
      .filter((r) => r.strategi.startsWith('1.'))
      .reduce((a, b) => a + getRowValue(b), 0);
    let s2 = rows
      .filter((r) => r.strategi.startsWith('2.'))
      .reduce((a, b) => a + getRowValue(b), 0);
    let s3 = rows
      .filter((r) => r.strategi.startsWith('3.'))
      .reduce((a, b) => a + getRowValue(b), 0);
    let total = s1 + s2 + s3;

    if (total === 0 && rows.length > 0) {
      s1 = rows
        .filter((r) => r.strategi.startsWith('1.'))
        .reduce((a, b) => a + (b.alokasi_anggaran || 0), 0);
      s2 = rows
        .filter((r) => r.strategi.startsWith('2.'))
        .reduce((a, b) => a + (b.alokasi_anggaran || 0), 0);
      s3 = rows
        .filter((r) => r.strategi.startsWith('3.'))
        .reduce((a, b) => a + (b.alokasi_anggaran || 0), 0);
      total = s1 + s2 + s3;
    }

    if (total === 0) {
      return [
        { name: 'Beban Pengeluaran (OPD)', value: 0, color: '#059669' },
        { name: 'Pendapatan Masyarakat', value: 0, color: '#0D9488' },
        { name: 'Kantong Kemiskinan', value: 0, color: '#D97706' },
      ];
    }

    const p1 = Math.round((s1 / total) * 100);
    const p2 = Math.round((s2 / total) * 100);
    const p3 = Math.max(0, 100 - p1 - p2);

    return [
      { name: 'Beban Pengeluaran (OPD)', value: p1, color: '#059669' },
      { name: 'Pendapatan Masyarakat', value: p2, color: '#0D9488' },
      { name: 'Kantong Kemiskinan', value: p3, color: '#D97706' },
    ];
  }, [rows, selectedSemesterFilter]);

  const hasDistributionValues = useMemo(
    () => distributionData.some((d) => d.value > 0),
    [distributionData]
  );

  const pieChartRenderData = useMemo(
    () =>
      hasDistributionValues
        ? distributionData
        : [{ name: 'Belum Ada Data', value: 100, color: '#E2E8F0' }],
    [distributionData, hasDistributionValues]
  );

  // Tabel Rekapitulasi per OPD / Subkegiatan
  const recapTableRows = useMemo(() => {
    if (userRole === 'OPD') {
      return rows.map((r, i) => {
        const real =
          selectedSemesterFilter === 'S1'
            ? r.sem1.realisasi
            : selectedSemesterFilter === 'S2'
            ? r.sem2.realisasi
            : r.total_realisasi_tahunan;
        const pct = r.alokasi_anggaran > 0 ? (real / r.alokasi_anggaran) * 100 : 0;
        const semStatus =
          selectedSemesterFilter === 'S2'
            ? r.sem2.status_verifikasi
            : r.sem1.status_verifikasi;

        return {
          id: r.matrix_id,
          no: i + 1,
          nama: r.sub_kegiatan,
          subLabel: `${r.singkatan_opd} · ${r.kode}`,
          target: r.alokasi_anggaran,
          realisasi: real,
          persentase: Number(pct.toFixed(1)),
          statusLabel:
            semStatus === 'Terverifikasi'
              ? 'Baik'
              : semStatus === 'Menunggu Verifikasi'
              ? 'Cukup'
              : 'Dalam Proses',
          rawRow: r,
        };
      });
    }

    const opdSummaryMap = new Map<
      string,
      {
        opd_id: string;
        nama: string;
        target: number;
        realisasi: number;
        sampleRow: EnrichedMatrixRow;
      }
    >();

    allRowsForRecap.forEach((r) => {
      const real =
        selectedSemesterFilter === 'S1'
          ? r.sem1.realisasi
          : selectedSemesterFilter === 'S2'
          ? r.sem2.realisasi
          : r.total_realisasi_tahunan;

      const cur = opdSummaryMap.get(r.opd_id) || {
        opd_id: r.opd_id,
        nama: r.singkatan_opd,
        target: 0,
        realisasi: 0,
        sampleRow: r,
      };
      cur.target += r.alokasi_anggaran;
      cur.realisasi += real;
      opdSummaryMap.set(r.opd_id, cur);
    });

    return Array.from(opdSummaryMap.values()).map((item, idx) => {
      const pct = item.target > 0 ? (item.realisasi / item.target) * 100 : 0;
      return {
        id: item.opd_id,
        no: idx + 1,
        nama: item.nama,
        subLabel: item.sampleRow.nama_opd,
        target: item.target,
        realisasi: item.realisasi,
        persentase: Number(pct.toFixed(1)),
        statusLabel: pct >= 70 ? 'Baik' : pct >= 45 ? 'Cukup' : 'Dalam Proses',
        rawRow: item.sampleRow,
      };
    });
  }, [rows, allRowsForRecap, userRole, selectedSemesterFilter]);

  const greetingName = userDisplayName || (userRole === 'ADMIN' ? 'Administrator' : activeOpd.singkatan);
  const clampedGaugePct = Math.min(100, Math.max(0, stats.persentaseAktif));
  const gaugeArcLength = 251.33; // Semi-circle circumference for r=80 (pi * 80)
  const gaugeDashOffset = gaugeArcLength * (1 - clampedGaugePct / 100);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* BARIS 1: Executive Greeting Banner (CRM V10 Style) */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="rounded-2xl bg-gradient-to-r from-[#ECF7F2] via-[#E5F4ED] to-[#D4EFE2] border border-emerald-900/[0.08] shadow-[0_8px_28px_-12px_rgba(6,78,59,0.12)] relative overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between min-h-[116px] sm:min-h-[132px]"
      >
        <div className="absolute inset-y-0 right-0 w-full sm:w-3/5 opacity-25 sm:opacity-90 pointer-events-none">
          <HeroGovBuildingArt />
        </div>

        <div className="relative z-10 p-4 sm:p-6 pb-3 sm:pb-6 flex-1 max-w-2xl space-y-1">
          <p className="text-[11px] sm:text-xs font-semibold text-[#047857]">
            OPTIMIS · Pengentasan Kemiskinan Blora
          </p>
          <h2 className="text-lg sm:text-2xl font-bold text-slate-900 tracking-tight leading-snug">
            {timeGreeting}, {greetingName}
          </h2>
          <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed max-w-xl line-clamp-2 sm:line-clamp-none">
            Pantau kinerja real, alokasi anggaran, serta capaian realisasi{' '}
            <strong className="text-slate-900">Semester 1</strong> dan{' '}
            <strong className="text-slate-900">Semester 2</strong> untuk program penanggulangan kemiskinan{' '}
            {userRole === 'ADMIN' ? 'seluruh Perangkat Daerah Kabupaten Blora.' : activeOpd.nama_opd + '.'}
          </p>
        </div>

        <div className="relative z-10 px-4 sm:px-6 pb-4 sm:py-6 flex items-center gap-2.5 shrink-0">
          {userRole === 'OPD' ? (
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => onOpenInputModal(null)}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 justify-center inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-[#0E6B4E] to-[#059669] hover:from-[#0A573F] hover:to-[#047857] rounded-xl shadow-[0_10px_22px_-6px_rgba(5,150,105,0.55)] transition-all whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Input Data Matriks</span>
            </motion.button>
          ) : (
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => onNavigateTab('verifikasi')}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 justify-center inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-[#0E6B4E] to-[#059669] hover:from-[#0A573F] hover:to-[#047857] rounded-xl shadow-[0_10px_22px_-6px_rgba(5,150,105,0.55)] transition-all whitespace-nowrap cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Buka Verifikasi</span>
            </motion.button>
          )}
        </div>
      </motion.div>

      {/* BARIS 2: 4 Kartu KPI — 2x2 Dinamis di Mobile, 4 Kolom di Desktop */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {/* KPI 1: Total Alokasi Anggaran */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -5 }}
          transition={{ type: 'spring', stiffness: 360, damping: 24, delay: 0.03 }}
          className="crm-card rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-3 relative overflow-hidden"
        >
          <div className="flex items-start justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-tight">
              Total Alokasi
            </p>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-emerald-50 text-[#059669] flex items-center justify-center shrink-0">
              <Coins className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </div>
          </div>
          <div
            className="text-base sm:text-2xl font-bold text-slate-900 font-mono-tabular tracking-tight truncate"
            title={formatRupiah(stats.totalAlokasi)}
          >
            <span className="sm:hidden">{formatRupiahCompact(stats.totalAlokasi)}</span>
            <span className="hidden sm:inline">
              <AnimatedCounter value={stats.totalAlokasi} format="rupiah" />
            </span>
          </div>
          <div className="flex items-center justify-between gap-1 text-[10.5px] sm:text-[11px] pt-1 border-t border-slate-100">
            <span className="font-semibold text-[#047857] truncate">
              {stats.totalSubKegiatan} subkeg
            </span>
            <span className="text-slate-400 shrink-0">TA {activePeriode.tahun}</span>
          </div>
        </motion.div>

        {/* KPI 2: Realisasi Aktif */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -5 }}
          transition={{ type: 'spring', stiffness: 360, damping: 24, delay: 0.07 }}
          className="crm-card rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-3 relative overflow-hidden"
        >
          <div className="flex items-start justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-tight">
              {selectedSemesterFilter === 'S1'
                ? 'Realisasi Sem 1'
                : selectedSemesterFilter === 'S2'
                ? 'Realisasi Final'
                : 'Total Realisasi'}
            </p>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </div>
          </div>
          <div
            className="text-base sm:text-2xl font-bold text-slate-900 font-mono-tabular tracking-tight truncate"
            title={formatRupiah(stats.activeRealisasi)}
          >
            <span className="sm:hidden">{formatRupiahCompact(stats.activeRealisasi)}</span>
            <span className="hidden sm:inline">
              <AnimatedCounter value={stats.activeRealisasi} format="rupiah" />
            </span>
          </div>
          <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
            <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(100, stats.persentaseAktif)}%` }}
                transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
                className="h-full bg-gradient-to-r from-[#047857] to-[#10B981] rounded-full"
              />
            </div>
            <span className="text-[10.5px] sm:text-[11px] font-bold font-mono-tabular text-[#047857]">
              {stats.persentaseAktif.toFixed(1).replace('.', ',')}%
            </span>
          </div>
        </motion.div>

        {/* KPI 3: Target Penerima Manfaat */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -5 }}
          transition={{ type: 'spring', stiffness: 360, damping: 24, delay: 0.11 }}
          className="crm-card rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-3 relative overflow-hidden"
        >
          <div className="flex items-start justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-tight">
              Target Sasaran
            </p>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-emerald-50 text-[#047857] flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </div>
          </div>
          <div className="text-base sm:text-2xl font-bold text-slate-900 font-mono-tabular tracking-tight">
            <AnimatedCounter value={stats.totalSasaran} format="number" />
          </div>
          <div className="flex items-center justify-between gap-1 text-[10.5px] sm:text-[11px] pt-1 border-t border-slate-100">
            <span className="font-semibold text-emerald-700 truncate">KPM / Jiwa</span>
            <span className="text-slate-400 shrink-0 hidden sm:inline">
              {stats.totalSubKegiatan} program
            </span>
          </div>
        </motion.div>

        {/* KPI 4: Terverifikasi */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -5 }}
          transition={{ type: 'spring', stiffness: 360, damping: 24, delay: 0.15 }}
          className="crm-card rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-3 relative overflow-hidden"
        >
          <div className="flex items-start justify-between gap-1.5">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-tight">
              {selectedSemesterFilter === 'S2'
                ? 'Terverifikasi S2'
                : 'Terverifikasi S1'}
            </p>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </div>
          </div>
          <div className="flex items-baseline gap-1.5">
            <div className="text-base sm:text-2xl font-bold text-slate-900 font-mono-tabular tracking-tight">
              <AnimatedCounter value={stats.verifiedCount} format="number" />
            </div>
            <span className="text-[11px] sm:text-xs font-medium text-slate-400">
              / {stats.totalSubKegiatan}
            </span>
          </div>
          <div className="flex items-center justify-between gap-1 text-[10.5px] sm:text-[11px] pt-1 border-t border-slate-100">
            <span className="font-semibold text-[#047857]">{stats.verifiedPct}% sah</span>
            <span className="text-slate-400 hidden sm:inline">Terkunci otomatis</span>
          </div>
        </motion.div>
      </div>

      {/* BARIS 3: Realisasi vs Target Area Chart (8/12) + Semi-Circular Forecast Gauge (4/12) — Identik Layout Video CRM V10 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Panel Kiri: Area / Bar Chart Analitik (8/12) */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -3 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          className="lg:col-span-8 crm-card rounded-2xl p-4 sm:p-6 flex flex-col justify-between"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 sm:mb-5">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Realisasi vs Target Anggaran
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                Tren akumulasi realisasi program pengentasan kemiskinan TA {activePeriode.tahun}
              </p>
            </div>

            {/* Pemilih Mode Grafik dengan Animasi Sliding Pill — Scrollable Halus di Mobile */}
            <div className="flex items-center gap-1 bg-[#EDF4F1] p-1 rounded-xl overflow-x-auto no-scrollbar max-w-full">
              {[
                { id: 'tren', label: 'Tren' },
                { id: 'opd', label: 'Per OPD' },
                { id: 'semester', label: 'S1 vs S2' },
                { id: 'strategi', label: 'Strategi' },
                { id: 'verifikasi', label: 'Verifikasi' },
              ].map((t) => {
                const isSelected = chartTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      setChartTab(
                        t.id as 'tren' | 'opd' | 'semester' | 'strategi' | 'verifikasi'
                      )
                    }
                    className={`relative px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer ${
                      isSelected
                        ? 'text-[#065F46]'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="dashboardChartTabPill"
                        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                        className="absolute inset-0 bg-white rounded-lg shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <motion.div
            key={chartTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="h-64 w-full"
          >
            <ResponsiveContainer width="100%" height="100%">
              {chartTab === 'tren' ? (
                <AreaChart
                  data={trendData}
                  margin={{ top: 14, right: 16, left: -16, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="overviewEmeraldGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EEEA" vertical={false} />
                  <XAxis
                    dataKey="bulan"
                    tick={{ fontSize: 12, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 12, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    domain={[0, (dataMax: number) => Math.max(10, Math.ceil((dataMax || 0) * 1.25))]}
                  />
                  <Tooltip
                    formatter={(value: any) => [`${value}% Capaian`, 'Realisasi Aktual']}
                    contentStyle={{
                      backgroundColor: '#0A2E22',
                      borderColor: '#047857',
                      borderRadius: '12px',
                      color: '#FFFFFF',
                      boxShadow: '0 12px 28px -6px rgba(4,28,20,0.35)',
                      fontSize: '12px',
                    }}
                    itemStyle={{ color: '#A7F3D0', fontWeight: 600 }}
                    labelStyle={{ color: '#FFFFFF', fontWeight: 700, marginBottom: '2px' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="nilai"
                    name="Realisasi Aktual"
                    stroke="#059669"
                    strokeWidth={3}
                    fillOpacity={1}
                    fill="url(#overviewEmeraldGrad)"
                    dot={{
                      r: 4.5,
                      fill: '#FFFFFF',
                      stroke: '#059669',
                      strokeWidth: 2.5,
                    }}
                    activeDot={{
                      r: 6,
                      fill: '#059669',
                      stroke: '#FFFFFF',
                      strokeWidth: 2.5,
                    }}
                  />
                </AreaChart>
              ) : chartTab === 'opd' ? (
                <BarChart data={chartPerOpd} margin={{ top: 10, right: 12, left: -10, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EEEA" vertical={false} />
                  <XAxis dataKey="singkatan" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(v: any) => [`Rp ${v} Miliar`, '']}
                    contentStyle={{ borderRadius: '12px', fontSize: '12px', borderColor: '#D1FAE5' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="alokasiMiliar"
                    name="Alokasi (Miliar Rp)"
                    fill="#065F46"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="tahunanMiliar"
                    name="Realisasi Tahunan (Miliar Rp)"
                    fill="#10B981"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              ) : chartTab === 'semester' ? (
                <BarChart data={chartPerOpd} margin={{ top: 10, right: 12, left: -10, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EEEA" vertical={false} />
                  <XAxis dataKey="singkatan" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(v: any) => [`Rp ${v} Miliar`, '']}
                    contentStyle={{ borderRadius: '12px', fontSize: '12px', borderColor: '#D1FAE5' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="sem1Miliar"
                    name="Realisasi Semester 1"
                    fill="#047857"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="sem2Miliar"
                    name="Realisasi Semester 2"
                    fill="#34D399"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              ) : chartTab === 'strategi' ? (
                <BarChart data={chartStrategi} margin={{ top: 10, right: 12, left: -10, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EEEA" vertical={false} />
                  <XAxis dataKey="nama" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(v: any) => [`Rp ${v} Miliar`, '']}
                    contentStyle={{ borderRadius: '12px', fontSize: '12px', borderColor: '#D1FAE5' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="alokasiMiliar" name="Alokasi" fill="#064E3B" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="sem1Miliar" name="Realisasi S1" fill="#059669" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="sem2Miliar" name="Realisasi S2" fill="#34D399" radius={[6, 6, 0, 0]} />
                </BarChart>
              ) : (
                <BarChart data={chartVerifikasi} margin={{ top: 10, right: 12, left: -10, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EEEA" vertical={false} />
                  <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '12px', fontSize: '12px', borderColor: '#D1FAE5' }} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="Semester 1" fill="#059669" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Semester 2" fill="#0D9488" radius={[6, 6, 0, 0]} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </motion.div>
        </motion.div>

        {/* Panel Kanan: Semi-Circular Forecast Gauge Card (Identik "Quarter forecast — 69%" di Video CRM V10) */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -3 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26, delay: 0.06 }}
          className="lg:col-span-4 crm-card rounded-2xl p-6 flex flex-col justify-between"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Capaian Realisasi
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Serapan anggaran TA {activePeriode.tahun}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('laporan-export')}
              className="text-xs font-semibold text-[#059669] hover:text-[#047857] hover:underline flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>Laporan</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Animated Semi-Circular Radial Progress Gauge */}
          <div className="relative flex flex-col items-center justify-center my-2">
            <svg viewBox="0 0 200 120" className="w-full max-w-[230px] overflow-visible">
              <defs>
                <linearGradient id="crmGaugeEmerald" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#047857" />
                  <stop offset="55%" stopColor="#059669" />
                  <stop offset="100%" stopColor="#34D399" />
                </linearGradient>
              </defs>
              {/* Track */}
              <path
                d="M 20 102 A 80 80 0 0 1 180 102"
                fill="none"
                stroke="#E6F0EC"
                strokeWidth="16"
                strokeLinecap="round"
              />
              {/* Animated Progress Arc */}
              <motion.path
                d="M 20 102 A 80 80 0 0 1 180 102"
                fill="none"
                stroke="url(#crmGaugeEmerald)"
                strokeWidth="16"
                strokeLinecap="round"
                strokeDasharray={gaugeArcLength}
                initial={{ strokeDashoffset: gaugeArcLength }}
                animate={{ strokeDashoffset: gaugeDashOffset }}
                transition={{ duration: 1.05, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
              />
            </svg>
            <div className="absolute bottom-2 inset-x-0 flex flex-col items-center">
              <span className="text-3xl font-extrabold font-mono-tabular text-slate-900 tracking-tight leading-none">
                {Math.round(clampedGaugePct)}%
              </span>
              <span className="text-[11px] font-semibold text-[#047857] mt-1">
                dari target pagu
              </span>
            </div>
          </div>

          {/* 3-Column Financial Summary Strip */}
          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-center">
            <div>
              <p className="text-[10.5px] font-medium text-slate-400">Alokasi</p>
              <p
                className="text-xs font-bold font-mono-tabular text-slate-800 mt-0.5 truncate"
                title={formatRupiah(stats.totalAlokasi)}
              >
                {formatRupiahCompact(stats.totalAlokasi)}
              </p>
            </div>
            <div className="border-x border-slate-100 px-1">
              <p className="text-[10.5px] font-medium text-slate-400">Realisasi</p>
              <p
                className="text-xs font-bold font-mono-tabular text-[#047857] mt-0.5 truncate"
                title={formatRupiah(stats.activeRealisasi)}
              >
                {formatRupiahCompact(stats.activeRealisasi)}
              </p>
            </div>
            <div>
              <p className="text-[10.5px] font-medium text-slate-400">Sisa Pagu</p>
              <p
                className="text-xs font-bold font-mono-tabular text-slate-700 mt-0.5 truncate"
                title={formatRupiah(stats.sisaPagu)}
              >
                {formatRupiahCompact(stats.sisaPagu)}
              </p>
            </div>
          </div>
        </motion.div>
      </div>

      {/* BARIS 4: Panel Distribusi/Aktivitas (4/12) + Rekapitulasi per OPD / Subkegiatan (8/12) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Panel Kiri: Tab Switcher Distribusi Strategi & Aktivitas Terbaru (4/12) */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -3 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          className="lg:col-span-4 crm-card rounded-2xl p-6 flex flex-col justify-between gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-[#EDF4F1] p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setSidePanelTab('distribusi')}
                className={`relative px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer ${
                  sidePanelTab === 'distribusi'
                    ? 'text-[#065F46]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {sidePanelTab === 'distribusi' && (
                  <motion.span
                    layoutId="sidePanelTabPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                    className="absolute inset-0 bg-white rounded-lg shadow-xs"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1">
                  <PieChartIcon className="w-3 h-3" />
                  <span>Distribusi</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSidePanelTab('aktivitas')}
                className={`relative px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer ${
                  sidePanelTab === 'aktivitas'
                    ? 'text-[#065F46]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {sidePanelTab === 'aktivitas' && (
                  <motion.span
                    layoutId="sidePanelTabPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                    className="absolute inset-0 bg-white rounded-lg shadow-xs"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1">
                  <Zap className="w-3 h-3" />
                  <span>Aktivitas</span>
                </span>
              </button>
            </div>

            {sidePanelTab === 'aktivitas' && (
              <button
                type="button"
                onClick={() => onNavigateTab('audit-log')}
                className="text-xs font-semibold text-[#059669] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>Semua</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          {sidePanelTab === 'distribusi' ? (
            <motion.div
              key="distribusi"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="flex-1 flex flex-col justify-between gap-4"
            >
              <p className="text-xs text-slate-500">
                Sebaran alokasi & realisasi berdasarkan 3 strategi OPPKPKE
              </p>
              <div className="h-44 relative flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieChartRenderData}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={70}
                      paddingAngle={hasDistributionValues ? 3 : 0}
                      dataKey="value"
                      stroke="none"
                    >
                      {pieChartRenderData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <Gauge className="w-4 h-4 text-[#059669] mb-0.5" />
                  <span className="text-lg font-bold font-mono-tabular text-slate-900">
                    {stats.totalSubKegiatan}
                  </span>
                  <span className="text-[10.5px] text-slate-500">Sub Kegiatan</span>
                </div>
              </div>

              <div className="space-y-2.5 pt-1 border-t border-slate-100">
                {distributionData.map((d) => (
                  <div
                    key={d.name}
                    className="flex items-center justify-between text-xs gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: d.color }}
                      />
                      <span className="text-slate-600 font-medium truncate">
                        {d.name}
                      </span>
                    </div>
                    <span className="font-mono-tabular font-bold text-slate-900">
                      {d.value}%
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="aktivitas"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="flex-1"
            >
              {auditLogs.length === 0 ? (
                <div className="py-10 text-center space-y-1.5">
                  <p className="text-xs font-bold text-slate-600">Belum Ada Aktivitas</p>
                  <p className="text-[11px] text-slate-400">
                    Riwayat pengisian matriks dan verifikasi akan tampil di sini.
                  </p>
                </div>
              ) : (
                <div className="relative pl-3 space-y-3.5 before:content-[''] before:absolute before:left-[15px] before:top-2 before:bottom-2 before:w-px before:bg-emerald-100">
                  {auditLogs.slice(0, 4).map((log, idx) => {
                    const palette = [
                      {
                        dot: 'bg-[#059669]',
                        bg: 'bg-emerald-50 text-[#059669]',
                        icon: <FileText className="w-3.5 h-3.5" />,
                      },
                      {
                        dot: 'bg-teal-500',
                        bg: 'bg-teal-50 text-teal-600',
                        icon: <CheckCircle2 className="w-3.5 h-3.5" />,
                      },
                      {
                        dot: 'bg-amber-500',
                        bg: 'bg-amber-50 text-amber-600',
                        icon: <AlertCircle className="w-3.5 h-3.5" />,
                      },
                      {
                        dot: 'bg-emerald-700',
                        bg: 'bg-emerald-50 text-emerald-700',
                        icon: <Upload className="w-3.5 h-3.5" />,
                      },
                    ][idx % 4];

                    return (
                      <motion.div
                        key={log.log_id}
                        whileHover={{ x: 4 }}
                        transition={{ type: 'spring', stiffness: 380, damping: 24 }}
                        className="relative flex items-start gap-2.5"
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${palette.dot} mt-2.5 -ml-[3px] ring-4 ring-white shrink-0`}
                        />
                        <div
                          className={`w-7 h-7 rounded-lg ${palette.bg} flex items-center justify-center shrink-0`}
                        >
                          {palette.icon}
                        </div>
                        <div className="min-w-0 flex-1 border-b border-slate-100 pb-2.5">
                          <p className="text-xs font-semibold text-slate-900 line-clamp-1">
                            {log.aksi}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {log.user_name} · {formatDateTimeID(log.created_at)}
                          </p>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}
        </motion.div>

        {/* Panel Kanan: Rekapitulasi per OPD / Subkegiatan (8/12) */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -3 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26, delay: 0.05 }}
          className="lg:col-span-8 crm-card rounded-2xl p-4 sm:p-6 flex flex-col justify-between"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Landmark className="w-4 h-4 text-[#059669] shrink-0" />
                <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  {userRole === 'ADMIN'
                    ? 'Rekapitulasi per OPD'
                    : `Rekap Subkegiatan ${activeOpd.singkatan}`}
                </h3>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {userRole === 'OPD' && (
                  <button
                    type="button"
                    onClick={() => onOpenInputModal(null)}
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-[#047857] hover:bg-emerald-100 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Input Data Matriks</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onNavigateTab(userRole === 'ADMIN' ? 'rekapitulasi-opd' : 'matriks')
                  }
                  className="text-xs font-semibold text-[#059669] hover:text-[#047857] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <span>Lihat Semua</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Tampilan Kartu Dinamis Khusus Mobile (< md) */}
            <div className="md:hidden space-y-2.5">
              {recapTableRows.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Belum ada data matriks subkegiatan pada periode ini (0 data).
                </div>
              ) : (
                recapTableRows.slice(0, 6).map((item) => {
                  const isOpdRowLocked =
                    userRole === 'OPD' &&
                    (selectedSemesterFilter === 'S2'
                      ? item.rawRow.sem2.status_verifikasi === 'Terverifikasi'
                      : item.rawRow.sem1.status_verifikasi === 'Terverifikasi');

                  return (
                    <div
                      key={item.id}
                      onClick={() =>
                        userRole === 'OPD' && !isOpdRowLocked
                          ? onOpenInputModal(item.rawRow)
                          : onNavigateTab('matriks')
                      }
                      className="p-3.5 rounded-2xl bg-[#F4F9F7] border border-emerald-950/[0.06] active:scale-[0.99] transition-transform space-y-2.5 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-900 line-clamp-2 leading-snug">
                            {item.nama}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {item.subLabel}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-bold font-mono-tabular shrink-0 ${
                            item.statusLabel === 'Baik'
                              ? 'text-[#047857]'
                              : item.statusLabel === 'Cukup'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {String(item.persentase).replace('.', ',')}%
                        </span>
                      </div>

                      <div className="h-1.5 w-full bg-white rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#047857] to-[#10B981]"
                          style={{ width: `${Math.min(100, Math.max(4, item.persentase))}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-2 font-mono-tabular">
                          <span className="text-slate-500">
                            Pagu: <strong className="text-slate-800">{formatRupiahCompact(item.target)}</strong>
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-slate-500">
                            Real: <strong className="text-[#047857]">{formatRupiahCompact(item.realisasi)}</strong>
                          </span>
                        </div>
                        {userRole === 'OPD' &&
                          (isOpdRowLocked ? (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-700 shrink-0">
                              <Lock className="w-3 h-3" />
                              <span>Terkunci</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#059669] shrink-0">
                              <Edit3 className="w-3 h-3" />
                              <span>Edit</span>
                            </span>
                          ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Tampilan Tabel Desktop (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F4F9F7] text-slate-500 font-semibold border-b border-emerald-950/[0.06]">
                    <th className="py-2.5 px-3 rounded-l-lg">No</th>
                    <th className="py-2.5 px-3">
                      {userRole === 'ADMIN' ? 'Nama OPD' : 'Subkegiatan & Rekening'}
                    </th>
                    <th className="py-2.5 px-3 text-right">Target / Pagu</th>
                    <th className="py-2.5 px-3 text-right">Realisasi</th>
                    <th className="py-2.5 px-3 text-right">Capaian</th>
                    <th className="py-2.5 px-3">Status</th>
                    {userRole === 'OPD' && (
                      <th className="py-2.5 px-3 text-right rounded-r-lg">Aksi</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recapTableRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={userRole === 'OPD' ? 7 : 6}
                        className="py-10 text-center text-xs text-slate-400"
                      >
                        Belum ada data matriks subkegiatan pada periode ini (0 data).
                      </td>
                    </tr>
                  ) : (
                    recapTableRows.slice(0, 6).map((item) => {
                      const isOpdRowLocked =
                        userRole === 'OPD' &&
                        (selectedSemesterFilter === 'S2'
                          ? item.rawRow.sem2.status_verifikasi === 'Terverifikasi'
                          : item.rawRow.sem1.status_verifikasi === 'Terverifikasi');

                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-emerald-50/45 transition-colors"
                        >
                          <td className="py-3 px-3 font-mono-tabular text-slate-400">
                            {item.no}
                          </td>
                          <td className="py-3 px-3 max-w-[230px]">
                            <p className="font-bold text-slate-800 truncate">{item.nama}</p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {item.subLabel}
                            </p>
                          </td>
                          <td className="py-3 px-3 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                            {formatRupiah(item.target)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                            {formatRupiah(item.realisasi)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono-tabular font-bold text-[#047857]">
                            {String(item.persentase).replace('.', ',')}%
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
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
                          {userRole === 'OPD' && (
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              {isOpdRowLocked ? (
                                <span
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 cursor-not-allowed"
                                  title="Telah Terverifikasi & Terkunci"
                                >
                                  <Lock className="w-3 h-3" />
                                  <span>Terkunci</span>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onOpenInputModal(item.rawRow)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[#047857] hover:bg-emerald-50 transition-colors cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
};
