import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  CheckCircle2,
  AlertCircle,
  Save,
  Send,
  ChevronRight,
  ChevronLeft,
  ShieldCheck,
  Lock,
  History,
  MapPin,
  Wallet,
  Layers,
  FileText,
  CalendarRange,
  BookOpen,
  Search,
  ChevronDown,
  Building2,
  Sparkles,
} from 'lucide-react';
import {
  AuditLog,
  EnrichedMatrixRow,
  KodeSipdItem,
  OPD,
  PeriodePelaporan,
  SifatBantuan,
  UserRole,
} from '../types/oppkpke';
import { SipdService } from '../services/sipdService';
import {
  BESARAN_MANFAAT_PRESETS,
  DURASI_BANTUAN_OPTIONS,
  JENIS_BANTUAN_OPTIONS,
  KECAMATAN_BLORA,
  STRATEGI_OPPKPKE_LIST,
  SUMBER_PEMBIAYAAN_OPTIONS,
} from '../data/bloraSeedData';
import {
  formatDateTimeID,
  formatKodeRekening,
  formatNumber,
  formatRupiah,
  parseNumericInput,
} from '../utils/formatters';
import { StatusIndicator } from './ui/StatusIndicator';

interface MatrixInputModalProps {
  isOpen: boolean;
  initialRow: EnrichedMatrixRow | null; // null berarti tambah baris baru
  initialSipdItem?: KodeSipdItem | null;
  allOpds: OPD[];
  activeOpd: OPD;
  activePeriode: PeriodePelaporan;
  selectedSemester?: 1 | 2;
  userRole: UserRole;
  existingRows?: EnrichedMatrixRow[];
  auditLogs: AuditLog[];
  onClose: () => void;
  onSave: (params: {
    matrix_id?: string | null;
    periode_id: string;
    opd_id: string;
    opdUpdates: {
      strategi: string;
      kode: string;
      program: string;
      kegiatan: string;
      sub_kegiatan: string;
      aktivitas_real_langsung: string;
      aktivitas_real_tidak_langsung: string;
      aktivitas_real_penunjang: string;
      aktivitas_real_langsung_sem2?: string;
      aktivitas_real_tidak_langsung_sem2?: string;
      aktivitas_real_penunjang_sem2?: string;
      alokasi_anggaran: number;
      sumber_pembiayaan: string;
      alokasi_anggaran_perubahan?: number;
      sumber_pembiayaan_perubahan?: string;
      sifat_bantuan: SifatBantuan;
      lokasi: string;
      lokasi_kecamatan: string;
      lokasi_desa: string;
      lokasi_spesifik: string;
      jumlah_sasaran: number;
      satuan_sasaran?: string;
      keterangan_sasaran?: string;
      besaran_manfaat: string;
      jenis_bantuan: string;
      durasi_pemberian_bantuan: string;
      keterangan_durasi_bantuan?: string;
      sifat_bantuan_sem2?: SifatBantuan;
      lokasi_sem2?: string;
      jumlah_sasaran_sem2?: number;
      satuan_sasaran_sem2?: string;
      keterangan_sasaran_sem2?: string;
      besaran_manfaat_sem2?: string;
      jenis_bantuan_sem2?: string;
      durasi_pemberian_bantuan_sem2?: string;
      keterangan_durasi_bantuan_sem2?: string;
    };
    sem1Input?: {
      realisasi: number;
      rincian_realisasi?: string;
      action: 'draft' | 'submit';
    };
    sem2Input?: {
      realisasi: number;
      rincian_realisasi?: string;
      action: 'draft' | 'submit';
    };
  }) => boolean | void;
}

const DURASI_SATUAN_LIST = [
  'kali',
  'kegiatan',
  'hari',
  'minggu',
  'bulan',
  'tahun',
] as const;

const DURASI_PRESET_ITEMS: { label: string; angka: number; satuan: string }[] = [
  { label: '1 kali', angka: 1, satuan: 'kali' },
  { label: '1 kegiatan', angka: 1, satuan: 'kegiatan' },
  { label: '3 bulan', angka: 3, satuan: 'bulan' },
  { label: '6 bulan', angka: 6, satuan: 'bulan' },
  { label: '1 tahun', angka: 1, satuan: 'tahun' },
];

function parseDurasiString(raw?: string): { angka: number; satuan: string } {
  if (!raw) return { angka: 1, satuan: 'tahun' };
  const lower = raw.trim().toLowerCase();
  if (lower.includes('satu kali')) return { angka: 1, satuan: 'kali' };
  if (lower.includes('satu kegiatan')) return { angka: 1, satuan: 'kegiatan' };
  if (lower.includes('tiga bulan')) return { angka: 3, satuan: 'bulan' };
  if (lower.includes('enam bulan')) return { angka: 6, satuan: 'bulan' };
  if (lower.includes('dua belas bulan') || lower.includes('setahun')) {
    return { angka: 1, satuan: 'tahun' };
  }
  const match = lower.match(/^(\d+)\s*(kali|kegiatan|hari|minggu|bulan|tahun)/i);
  if (match) {
    return {
      angka: Math.max(1, parseInt(match[1], 10) || 1),
      satuan: match[2].toLowerCase(),
    };
  }
  return { angka: 1, satuan: 'tahun' };
}

function extractNumericSasaranFromDescription(desc: string, fallback = 0): number {
  const cleaned = desc.replace(/\./g, '');
  const match = cleaned.match(/\d+/);
  if (match) {
    const parsed = parseInt(match[0], 10);
    if (!Number.isNaN(parsed) && parsed >= 0) return parsed;
  }
  return fallback;
}

export const MatrixInputModal: React.FC<MatrixInputModalProps> = ({
  isOpen,
  initialRow,
  initialSipdItem = null,
  allOpds,
  activeOpd,
  activePeriode,
  selectedSemester = 1,
  userRole,
  existingRows = [],
  auditLogs,
  onClose,
  onSave,
}) => {
  const [matchedSem1Row, setMatchedSem1Row] = useState<EnrichedMatrixRow | null>(null);
  const effectiveRow = initialRow || matchedSem1Row;
  const isEditMode = Boolean(effectiveRow);
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);

  // Langkah 1: Identitas & Rekening Program (Terisolasi ketat per Instansi berdasarkan Master Kode SIPD)
  const [selectedOpdId, setSelectedOpdId] = useState<string>(activeOpd.opd_id);
  const [strategi, setStrategi] = useState<string>(STRATEGI_OPPKPKE_LIST[0]);
  const [kodeProgram, setKodeProgram] = useState<string>('');
  const [program, setProgram] = useState<string>('');
  const [kodeKegiatan, setKodeKegiatan] = useState<string>('');
  const [kegiatan, setKegiatan] = useState<string>('');
  const [subKegiatan, setSubKegiatan] = useState<string>('');
  const [kodeRekening, setKodeRekening] = useState<string>('');

  // State Dropdown Bertingkat Kode SIPD pada Langkah 1
  const [sipdList, setSipdList] = useState<KodeSipdItem[]>([]);
  const [openSipdDropdown, setOpenSipdDropdown] = useState<
    'program' | 'kegiatan' | 'sub_kegiatan' | null
  >(null);
  const [programSearchQuery, setProgramSearchQuery] = useState<string>('');
  const [kegiatanSearchQuery, setKegiatanSearchQuery] = useState<string>('');
  const [subKegiatanSearchQuery, setSubKegiatanSearchQuery] = useState<string>('');

  // Langkah 2: Aktivitas Real & Anggaran (Sumber Pendanaan bisa dipilih lebih dari 1, termasuk APBDP)
  const [aktivitasLangsung, setAktivitasLangsung] = useState<string>('');
  const [aktivitasTidakLangsung, setAktivitasTidakLangsung] = useState<string>('');
  const [aktivitasPenunjang, setAktivitasPenunjang] = useState<string>('');
  const [aktivitasLangsungSem2, setAktivitasLangsungSem2] = useState<string>('');
  const [aktivitasTidakLangsungSem2, setAktivitasTidakLangsungSem2] = useState<string>('');
  const [aktivitasPenunjangSem2, setAktivitasPenunjangSem2] = useState<string>('');
  const [alokasiAnggaran, setAlokasiAnggaran] = useState<number>(0);
  const [alokasiAnggaranTouched, setAlokasiAnggaranTouched] = useState<boolean>(true);
  const [selectedSumberList, setSelectedSumberList] = useState<string[]>(['APBD Kabupaten']);
  const [customSumberInput, setCustomSumberInput] = useState<string>('');

  // State Alokasi Anggaran Perubahan & Sumber Pendanaan Perubahan (Semester 2, diperbolehkan mengisi "0")
  const [showAnggaranPerubahan, setShowAnggaranPerubahan] = useState<boolean>(false);
  const [alokasiAnggaranPerubahan, setAlokasiAnggaranPerubahan] = useState<number>(0);
  const [alokasiAnggaranPerubahanTouched, setAlokasiAnggaranPerubahanTouched] =
    useState<boolean>(true);
  const [selectedSumberPerubahanList, setSelectedSumberPerubahanList] = useState<string[]>([
    'APBDP Kabupaten',
  ]);
  const [customSumberPerubahanInput, setCustomSumberPerubahanInput] = useState<string>('');

  // Langkah 3: Karakteristik, Lokasi Kegiatan & Sasaran Bantuan (Semester 1)
  const [sifatBantuan, setSifatBantuan] = useState<SifatBantuan>('Berkelanjutan');
  const [lokasiKegiatan, setLokasiKegiatan] = useState<string>('Kabupaten Blora');
  const [deskripsiSasaran, setDeskripsiSasaran] = useState<string>('');
  const [besaranManfaat, setBesaranManfaat] = useState<string>('');
  const [jenisBantuan, setJenisBantuan] = useState<string>('Bantuan sosial');
  const [customJenisBantuan, setCustomJenisBantuan] = useState<string>('');
  const [durasiAngka, setDurasiAngka] = useState<number>(1);
  const [durasiSatuan, setDurasiSatuan] = useState<string>('tahun');
  const [keteranganDurasiBantuan, setKeteranganDurasiBantuan] = useState<string>('');

  const durasiBantuan = `${Math.max(1, durasiAngka || 1)} ${durasiSatuan}`;

  // Langkah 3 (Khusus Semester 2): Isian Karakteristik, Lokasi Kegiatan & Sasaran Bantuan Semester 2
  const [sifatBantuanSem2, setSifatBantuanSem2] = useState<SifatBantuan>('Berkelanjutan');
  const [lokasiKegiatanSem2, setLokasiKegiatanSem2] = useState<string>('');
  const [deskripsiSasaranSem2, setDeskripsiSasaranSem2] = useState<string>('');
  const [besaranManfaatSem2, setBesaranManfaatSem2] = useState<string>('');
  const [jenisBantuanSem2, setJenisBantuanSem2] = useState<string>('Bantuan sosial');
  const [customJenisBantuanSem2, setCustomJenisBantuanSem2] = useState<string>('');
  const [durasiAngkaSem2, setDurasiAngkaSem2] = useState<number>(1);
  const [durasiSatuanSem2, setDurasiSatuanSem2] = useState<string>('tahun');
  const [keteranganDurasiBantuanSem2, setKeteranganDurasiBantuanSem2] = useState<string>('');

  const durasiBantuanSem2 = `${Math.max(1, durasiAngkaSem2 || 1)} ${durasiSatuanSem2}`;

  // Langkah 4: Realisasi & Rincian Realisasi Semester 1 & Semester 2 (diperbolehkan mengisi "0")
  const [realisasiSem1, setRealisasiSem1] = useState<number>(0);
  const [realisasiSem1Touched, setRealisasiSem1Touched] = useState<boolean>(false);
  const [rincianRealisasiSem1, setRincianRealisasiSem1] = useState<string>('');
  const [realisasiSem2, setRealisasiSem2] = useState<number>(0);
  const [realisasiSem2Touched, setRealisasiSem2Touched] = useState<boolean>(false);
  const [rincianRealisasiSem2, setRincianRealisasiSem2] = useState<string>('');

  // Kunci sesi form aktif agar refresh real-time dari akun lain TIDAK PERNAH me-reset step atau input yang sedang diketik
  const initializedSessionKeyRef = useRef<string | null>(null);
  const existingRowsRef = useRef<EnrichedMatrixRow[]>(existingRows);
  useEffect(() => {
    existingRowsRef.current = existingRows;
  }, [existingRows]);

  const activeModalSessionKey = useMemo(() => {
    if (!isOpen) return null;
    if (initialRow) {
      return `edit:${activePeriode.periode_id}:${selectedSemester}:${initialRow.matrix_id}`;
    }
    if (initialSipdItem) {
      return `sipd:${activePeriode.periode_id}:${selectedSemester}:${activeOpd.opd_id}:${initialSipdItem.sipd_id || initialSipdItem.kode_sub_kegiatan}`;
    }
    return `new:${activePeriode.periode_id}:${selectedSemester}:${activeOpd.opd_id}`;
  }, [isOpen, initialRow?.matrix_id, initialSipdItem, activePeriode.periode_id, selectedSemester, activeOpd.opd_id]);

  const draftStorageKey = useMemo(() => {
    if (!activeModalSessionKey) return null;
    return `optimis_matrix_form_draft_v3_${activeModalSessionKey}`;
  }, [activeModalSessionKey]);

  const clearModalDraft = useCallback(() => {
    if (!draftStorageKey) return;
    try {
      sessionStorage.removeItem(draftStorageKey);
    } catch {
      // ignore storage errors
    }
  }, [draftStorageKey]);

  // Sinkronisasi data HANYA sekali saat modal pertama kali dibuka untuk sesi baris terkait
  useEffect(() => {
    if (!isOpen || !activeModalSessionKey) {
      initializedSessionKeyRef.current = null;
      return;
    }

    // Jika modal sudah diinisialisasi untuk sesi baris ini, JANGAN reset form ketika ada snapshot/login akun lain
    if (initializedSessionKeyRef.current === activeModalSessionKey) {
      return;
    }
    initializedSessionKeyRef.current = activeModalSessionKey;

    // Cek apakah ada draft pengisian yang belum disimpan pada sesi tab ini (tanpa gagal karena perubahan updated_at dari akun lain)
    let restoredFromDraft = false;
    if (draftStorageKey) {
      try {
        const rawDraft = sessionStorage.getItem(draftStorageKey);
        if (rawDraft) {
          const parsed = JSON.parse(rawDraft);
          if (parsed && typeof parsed === 'object' && parsed.hasActiveDraft === true) {
            if (parsed.matchedSem1RowId) {
              const foundMatched = existingRowsRef.current.find(
                (r) => r.matrix_id === parsed.matchedSem1RowId
              );
              setMatchedSem1Row(foundMatched || null);
            } else {
              setMatchedSem1Row(null);
            }
            setCurrentStep((parsed.currentStep as 1 | 2 | 3 | 4) || 1);
            setSelectedOpdId(parsed.selectedOpdId || initialRow?.opd_id || activeOpd.opd_id);
            setStrategi(parsed.strategi || STRATEGI_OPPKPKE_LIST[0]);
            setKodeProgram(parsed.kodeProgram ?? '');
            setProgram(parsed.program ?? '');
            setKodeKegiatan(parsed.kodeKegiatan ?? '');
            setKegiatan(parsed.kegiatan ?? '');
            setSubKegiatan(parsed.subKegiatan ?? '');
            setKodeRekening(parsed.kodeRekening ?? '');
            setAktivitasLangsung(parsed.aktivitasLangsung ?? '');
            setAktivitasTidakLangsung(parsed.aktivitasTidakLangsung ?? '');
            setAktivitasPenunjang(parsed.aktivitasPenunjang ?? '');
            setAktivitasLangsungSem2(parsed.aktivitasLangsungSem2 ?? '');
            setAktivitasTidakLangsungSem2(parsed.aktivitasTidakLangsungSem2 ?? '');
            setAktivitasPenunjangSem2(parsed.aktivitasPenunjangSem2 ?? '');
            setAlokasiAnggaran(Number(parsed.alokasiAnggaran) || 0);
            setAlokasiAnggaranTouched(
              parsed.alokasiAnggaranTouched !== undefined
                ? Boolean(parsed.alokasiAnggaranTouched)
                : true
            );
            setSelectedSumberList(
              Array.isArray(parsed.selectedSumberList) && parsed.selectedSumberList.length > 0
                ? parsed.selectedSumberList
                : ['APBD Kabupaten']
            );
            setCustomSumberInput(parsed.customSumberInput ?? '');
            setShowAnggaranPerubahan(Boolean(parsed.showAnggaranPerubahan));
            setAlokasiAnggaranPerubahan(Number(parsed.alokasiAnggaranPerubahan) || 0);
            setAlokasiAnggaranPerubahanTouched(
              parsed.alokasiAnggaranPerubahanTouched !== undefined
                ? Boolean(parsed.alokasiAnggaranPerubahanTouched)
                : true
            );
            setSelectedSumberPerubahanList(
              Array.isArray(parsed.selectedSumberPerubahanList) &&
                parsed.selectedSumberPerubahanList.length > 0
                ? parsed.selectedSumberPerubahanList
                : ['APBDP Kabupaten']
            );
            setCustomSumberPerubahanInput(parsed.customSumberPerubahanInput ?? '');
            setSifatBantuan(parsed.sifatBantuan || 'Berkelanjutan');
            setLokasiKegiatan(parsed.lokasiKegiatan ?? 'Kabupaten Blora');
            setDeskripsiSasaran(parsed.deskripsiSasaran ?? '');
            setBesaranManfaat(parsed.besaranManfaat ?? '');
            setJenisBantuan(parsed.jenisBantuan || 'Bantuan sosial');
            setCustomJenisBantuan(parsed.customJenisBantuan ?? '');
            setDurasiAngka(Number(parsed.durasiAngka) || 1);
            setDurasiSatuan(parsed.durasiSatuan || 'tahun');
            setKeteranganDurasiBantuan(parsed.keteranganDurasiBantuan ?? '');
            setSifatBantuanSem2(parsed.sifatBantuanSem2 || 'Berkelanjutan');
            setLokasiKegiatanSem2(parsed.lokasiKegiatanSem2 ?? '');
            setDeskripsiSasaranSem2(parsed.deskripsiSasaranSem2 ?? '');
            setBesaranManfaatSem2(parsed.besaranManfaatSem2 ?? '');
            setJenisBantuanSem2(parsed.jenisBantuanSem2 || 'Bantuan sosial');
            setCustomJenisBantuanSem2(parsed.customJenisBantuanSem2 ?? '');
            setDurasiAngkaSem2(Number(parsed.durasiAngkaSem2) || 1);
            setDurasiSatuanSem2(parsed.durasiSatuanSem2 || 'tahun');
            setKeteranganDurasiBantuanSem2(parsed.keteranganDurasiBantuanSem2 ?? '');
            setRealisasiSem1(Number(parsed.realisasiSem1) || 0);
            setRealisasiSem1Touched(
              parsed.realisasiSem1Touched !== undefined
                ? Boolean(parsed.realisasiSem1Touched)
                : Number(parsed.realisasiSem1) > 0
            );
            setRincianRealisasiSem1(parsed.rincianRealisasiSem1 ?? '');
            setRealisasiSem2(Number(parsed.realisasiSem2) || 0);
            setRealisasiSem2Touched(
              parsed.realisasiSem2Touched !== undefined
                ? Boolean(parsed.realisasiSem2Touched)
                : Number(parsed.realisasiSem2) > 0
            );
            setRincianRealisasiSem2(parsed.rincianRealisasiSem2 ?? '');
            restoredFromDraft = true;
          }
        }
      } catch {
        // ignore parse errors
      }
    }

    if (!restoredFromDraft) {
      setCurrentStep(1);
      setMatchedSem1Row(null);

      if (initialRow) {
        setSelectedOpdId(initialRow.opd_id);
        setStrategi(initialRow.strategi || STRATEGI_OPPKPKE_LIST[0]);
        setKodeRekening(initialRow.kode || '');
        setKodeProgram('');
        setProgram(initialRow.program || '');
        setKodeKegiatan('');
        setKegiatan(initialRow.kegiatan || '');
        setSubKegiatan(initialRow.sub_kegiatan || '');

        setAktivitasLangsung(initialRow.aktivitas_real_langsung || '');
        setAktivitasTidakLangsung(initialRow.aktivitas_real_tidak_langsung || '');
        setAktivitasPenunjang(initialRow.aktivitas_real_penunjang || '');
        setAktivitasLangsungSem2(initialRow.aktivitas_real_langsung_sem2 || '');
        setAktivitasTidakLangsungSem2(initialRow.aktivitas_real_tidak_langsung_sem2 || '');
        setAktivitasPenunjangSem2(initialRow.aktivitas_real_penunjang_sem2 || '');
        setAlokasiAnggaran(initialRow.alokasi_anggaran || 0);
        setAlokasiAnggaranTouched(true);

        const rawSumber = initialRow.sumber_pembiayaan || 'APBD Kabupaten';
        const parsedSumber = rawSumber
          .split(/[,+]/)
          .map((s) => s.trim())
          .filter(Boolean);
        setSelectedSumberList(parsedSumber.length > 0 ? parsedSumber : ['APBD Kabupaten']);
        setCustomSumberInput('');

        const hasPerubahan =
          (Number(initialRow.alokasi_anggaran_perubahan) || 0) > 0 ||
          Boolean(initialRow.sumber_pembiayaan_perubahan?.trim());
        setShowAnggaranPerubahan(hasPerubahan);
        setAlokasiAnggaranPerubahan(Number(initialRow.alokasi_anggaran_perubahan) || 0);
        setAlokasiAnggaranPerubahanTouched(true);
        const rawSumberPerubahan =
          initialRow.sumber_pembiayaan_perubahan?.trim() || 'APBDP Kabupaten';
        const parsedSumberPerubahan = rawSumberPerubahan
          .split(/[,+]/)
          .map((s) => s.trim())
          .filter(Boolean);
        setSelectedSumberPerubahanList(
          parsedSumberPerubahan.length > 0 ? parsedSumberPerubahan : ['APBDP Kabupaten']
        );
        setCustomSumberPerubahanInput('');

        setSifatBantuan(initialRow.sifat_bantuan || 'Berkelanjutan');
        setLokasiKegiatan(
          initialRow.lokasi ||
            [initialRow.lokasi_kecamatan, initialRow.lokasi_desa, initialRow.lokasi_spesifik]
              .filter(Boolean)
              .join(' · ') ||
            'Kabupaten Blora'
        );

        const initialDeskripsiSasaran =
          initialRow.keterangan_sasaran?.trim() ||
          (initialRow.jumlah_sasaran > 0
            ? `${formatNumber(initialRow.jumlah_sasaran)} ${initialRow.satuan_sasaran || 'KPM'}`
            : '');
        setDeskripsiSasaran(initialDeskripsiSasaran);
        setBesaranManfaat(initialRow.besaran_manfaat || '');

        if (
          JENIS_BANTUAN_OPTIONS.includes(initialRow.jenis_bantuan) ||
          !initialRow.jenis_bantuan
        ) {
          setJenisBantuan(initialRow.jenis_bantuan || 'Bantuan sosial');
          setCustomJenisBantuan('');
        } else {
          setJenisBantuan('Bantuan lainnya');
          setCustomJenisBantuan(initialRow.jenis_bantuan);
        }

        const parsedDurasi = parseDurasiString(initialRow.durasi_pemberian_bantuan);
        setDurasiAngka(parsedDurasi.angka);
        setDurasiSatuan(parsedDurasi.satuan);
        setKeteranganDurasiBantuan(initialRow.keterangan_durasi_bantuan || '');

        setSifatBantuanSem2(initialRow.sifat_bantuan_sem2 || 'Berkelanjutan');
        setLokasiKegiatanSem2(initialRow.lokasi_sem2 || '');
        const initialDeskripsiSasaranSem2 =
          initialRow.keterangan_sasaran_sem2?.trim() ||
          ((initialRow.jumlah_sasaran_sem2 || 0) > 0
            ? `${formatNumber(initialRow.jumlah_sasaran_sem2 || 0)} ${
                initialRow.satuan_sasaran_sem2 || 'KPM'
              }`
            : '');
        setDeskripsiSasaranSem2(initialDeskripsiSasaranSem2);
        setBesaranManfaatSem2(initialRow.besaran_manfaat_sem2 || '');
        if (
          JENIS_BANTUAN_OPTIONS.includes(initialRow.jenis_bantuan_sem2 || '') ||
          !initialRow.jenis_bantuan_sem2
        ) {
          setJenisBantuanSem2(initialRow.jenis_bantuan_sem2 || 'Bantuan sosial');
          setCustomJenisBantuanSem2('');
        } else {
          setJenisBantuanSem2('Bantuan lainnya');
          setCustomJenisBantuanSem2(initialRow.jenis_bantuan_sem2);
        }
        const parsedDurasiSem2 = parseDurasiString(initialRow.durasi_pemberian_bantuan_sem2);
        setDurasiAngkaSem2(parsedDurasiSem2.angka);
        setDurasiSatuanSem2(parsedDurasiSem2.satuan);
        setKeteranganDurasiBantuanSem2(initialRow.keterangan_durasi_bantuan_sem2 || '');

        setRealisasiSem1(initialRow.sem1.realisasi || 0);
        setRealisasiSem1Touched(
          initialRow.sem1.realisasi > 0 || initialRow.sem1.status_verifikasi !== 'Belum Diisi'
        );
        setRincianRealisasiSem1(initialRow.sem1.rincian_realisasi || '');
        setRealisasiSem2(initialRow.sem2.realisasi || 0);
        setRealisasiSem2Touched(
          initialRow.sem2.realisasi > 0 || initialRow.sem2.status_verifikasi !== 'Belum Diisi'
        );
        setRincianRealisasiSem2(initialRow.sem2.rincian_realisasi || '');
      } else {
        // Default untuk Tambah Baris Baru oleh Instansi (OPD) atau Admin
        const matchedOpdId =
          userRole === 'ADMIN' && initialSipdItem
            ? SipdService.findMatchingOpdId(initialSipdItem, allOpds) || activeOpd.opd_id
            : activeOpd.opd_id;
        const targetOpd = allOpds.find((o) => o.opd_id === matchedOpdId) || activeOpd;
        const isSipdValidForOpd =
          initialSipdItem && SipdService.matchesActiveOpd(initialSipdItem, targetOpd);

        setSelectedOpdId(matchedOpdId);
        setStrategi(STRATEGI_OPPKPKE_LIST[0]);
        setKodeProgram(isSipdValidForOpd ? initialSipdItem.kode_program : '');
        setProgram(isSipdValidForOpd ? initialSipdItem.nama_program : '');
        setKodeKegiatan(isSipdValidForOpd ? initialSipdItem.kode_kegiatan : '');
        setKegiatan(isSipdValidForOpd ? initialSipdItem.nama_kegiatan : '');
        setSubKegiatan(isSipdValidForOpd ? initialSipdItem.nama_sub_kegiatan : '');
        setKodeRekening(isSipdValidForOpd ? initialSipdItem.kode_sub_kegiatan : '');
        setAktivitasLangsung('');
        setAktivitasTidakLangsung('');
        setAktivitasPenunjang('');
        setAktivitasLangsungSem2('');
        setAktivitasTidakLangsungSem2('');
        setAktivitasPenunjangSem2('');
        setAlokasiAnggaran(0);
        setAlokasiAnggaranTouched(true);
        setSelectedSumberList(['APBD Kabupaten']);
        setCustomSumberInput('');
        setShowAnggaranPerubahan(false);
        setAlokasiAnggaranPerubahan(0);
        setAlokasiAnggaranPerubahanTouched(true);
        setSelectedSumberPerubahanList(['APBDP Kabupaten']);
        setCustomSumberPerubahanInput('');
        setSifatBantuan('Berkelanjutan');
        setLokasiKegiatan('Kabupaten Blora');
        setDeskripsiSasaran('');
        setBesaranManfaat('');
        setJenisBantuan('Bantuan sosial');
        setCustomJenisBantuan('');
        setDurasiAngka(1);
        setDurasiSatuan('tahun');
        setKeteranganDurasiBantuan('');
        setSifatBantuanSem2('Berkelanjutan');
        setLokasiKegiatanSem2('');
        setDeskripsiSasaranSem2('');
        setBesaranManfaatSem2('');
        setJenisBantuanSem2('Bantuan sosial');
        setCustomJenisBantuanSem2('');
        setDurasiAngkaSem2(1);
        setDurasiSatuanSem2('tahun');
        setKeteranganDurasiBantuanSem2('');
        setRealisasiSem1(0);
        setRealisasiSem1Touched(true);
        setRincianRealisasiSem1('');
        setRealisasiSem2(0);
        setRealisasiSem2Touched(true);
        setRincianRealisasiSem2('');
      }
    }

    setOpenSipdDropdown(null);
    setProgramSearchQuery('');
    setKegiatanSearchQuery('');
    setSubKegiatanSearchQuery('');

    void SipdService.loadSipdDataset().then((res) => {
      setSipdList(res.uniqueRows);
    });
    // Hanya jalankan saat isOpen atau activeModalSessionKey berubah agar re-render dari akun lain tidak pernah memicu efek ini
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeModalSessionKey, draftStorageKey]);

  // Jika matchedSem1Row belum terisi tetapi ada di draft (misal existingRows baru termuat), hubungkan tanpa mereset input
  useEffect(() => {
    if (!isOpen || matchedSem1Row || !draftStorageKey || existingRows.length === 0) return;
    try {
      const rawDraft = sessionStorage.getItem(draftStorageKey);
      if (!rawDraft) return;
      const parsed = JSON.parse(rawDraft);
      if (parsed?.matchedSem1RowId) {
        const found = existingRows.find((r) => r.matrix_id === parsed.matchedSem1RowId);
        if (found) setMatchedSem1Row(found);
      }
    } catch {
      // ignore
    }
  }, [isOpen, matchedSem1Row, draftStorageKey, existingRows]);

  // Simpan progres pengisian sementara secara otomatis ke sessionStorage selama modal terbuka
  useEffect(() => {
    if (!isOpen || !draftStorageKey || initializedSessionKeyRef.current !== activeModalSessionKey) {
      return;
    }
    try {
      sessionStorage.setItem(
        draftStorageKey,
        JSON.stringify({
          hasActiveDraft: true,
          matchedSem1RowId: matchedSem1Row?.matrix_id || null,
          currentStep,
          selectedOpdId,
          strategi,
          kodeProgram,
          program,
          kodeKegiatan,
          kegiatan,
          subKegiatan,
          kodeRekening,
          aktivitasLangsung,
          aktivitasTidakLangsung,
          aktivitasPenunjang,
          aktivitasLangsungSem2,
          aktivitasTidakLangsungSem2,
          aktivitasPenunjangSem2,
          alokasiAnggaran,
          alokasiAnggaranTouched,
          selectedSumberList,
          customSumberInput,
          showAnggaranPerubahan,
          alokasiAnggaranPerubahan,
          alokasiAnggaranPerubahanTouched,
          selectedSumberPerubahanList,
          customSumberPerubahanInput,
          sifatBantuan,
          lokasiKegiatan,
          deskripsiSasaran,
          besaranManfaat,
          jenisBantuan,
          customJenisBantuan,
          durasiAngka,
          durasiSatuan,
          keteranganDurasiBantuan,
          sifatBantuanSem2,
          lokasiKegiatanSem2,
          deskripsiSasaranSem2,
          besaranManfaatSem2,
          jenisBantuanSem2,
          customJenisBantuanSem2,
          durasiAngkaSem2,
          durasiSatuanSem2,
          keteranganDurasiBantuanSem2,
          realisasiSem1,
          realisasiSem1Touched,
          rincianRealisasiSem1,
          realisasiSem2,
          realisasiSem2Touched,
          rincianRealisasiSem2,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [
    isOpen,
    draftStorageKey,
    activeModalSessionKey,
    matchedSem1Row?.matrix_id,
    currentStep,
    selectedOpdId,
    strategi,
    kodeProgram,
    program,
    kodeKegiatan,
    kegiatan,
    subKegiatan,
    kodeRekening,
    aktivitasLangsung,
    aktivitasTidakLangsung,
    aktivitasPenunjang,
    aktivitasLangsungSem2,
    aktivitasTidakLangsungSem2,
    aktivitasPenunjangSem2,
    alokasiAnggaran,
    alokasiAnggaranTouched,
    selectedSumberList,
    customSumberInput,
    showAnggaranPerubahan,
    alokasiAnggaranPerubahan,
    alokasiAnggaranPerubahanTouched,
    selectedSumberPerubahanList,
    customSumberPerubahanInput,
    sifatBantuan,
    lokasiKegiatan,
    deskripsiSasaran,
    besaranManfaat,
    jenisBantuan,
    customJenisBantuan,
    durasiAngka,
    durasiSatuan,
    keteranganDurasiBantuan,
    sifatBantuanSem2,
    lokasiKegiatanSem2,
    deskripsiSasaranSem2,
    besaranManfaatSem2,
    jenisBantuanSem2,
    customJenisBantuanSem2,
    durasiAngkaSem2,
    durasiSatuanSem2,
    keteranganDurasiBantuanSem2,
    realisasiSem1,
    realisasiSem1Touched,
    rincianRealisasiSem1,
    realisasiSem2,
    realisasiSem2Touched,
    rincianRealisasiSem2,
  ]);

  // Instansi target yang aktif untuk isolasi Kode SIPD (100% Anti Salah Kamar)
  const targetOpdForSipd = useMemo(() => {
    if (userRole !== 'ADMIN') return activeOpd;
    return allOpds.find((o) => o.opd_id === selectedOpdId) || activeOpd;
  }, [allOpds, selectedOpdId, activeOpd, userRole]);

  // Hanya memuat baris Kode SIPD milik instansi terkait (tidak pernah bocor ke instansi lain)
  const opdSipdRows = useMemo(() => {
    return SipdService.getSipdRowsForOpd(sipdList, targetOpdForSipd);
  }, [sipdList, targetOpdForSipd]);

  // Saat mode Edit, sinkronkan kodeProgram & kodeKegiatan dari opdSipdRows bila cocok
  useEffect(() => {
    if (!isOpen || opdSipdRows.length === 0) return;
    if (kodeRekening && (!kodeProgram || !kodeKegiatan)) {
      const matchedBySub = opdSipdRows.find(
        (r) =>
          r.kode_sub_kegiatan === kodeRekening ||
          (subKegiatan && r.nama_sub_kegiatan.toLowerCase() === subKegiatan.toLowerCase())
      );
      if (matchedBySub) {
        if (!kodeProgram) setKodeProgram(matchedBySub.kode_program);
        if (!kodeKegiatan) setKodeKegiatan(matchedBySub.kode_kegiatan);
        return;
      }
    }
    if (program && !kodeProgram) {
      const matchedProg = opdSipdRows.find(
        (r) => r.nama_program.toLowerCase() === program.toLowerCase()
      );
      if (matchedProg) setKodeProgram(matchedProg.kode_program);
    }
    if (kegiatan && !kodeKegiatan) {
      const matchedKeg = opdSipdRows.find(
        (r) => r.nama_kegiatan.toLowerCase() === kegiatan.toLowerCase()
      );
      if (matchedKeg) setKodeKegiatan(matchedKeg.kode_kegiatan);
    }
  }, [isOpen, opdSipdRows, kodeRekening, subKegiatan, program, kegiatan, kodeProgram, kodeKegiatan]);

  // LEVEL 1: Daftar Kode Program + Nama Program khusus Instansi ini
  const programOptions = useMemo(() => {
    const map = new Map<
      string,
      { kode_program: string; nama_program: string; kegiatanCount: number; subCount: number }
    >();
    const kegTracker = new Map<string, Set<string>>();

    opdSipdRows.forEach((r) => {
      if (!r.nama_program) return;
      const key = `${r.kode_program}|${r.nama_program}`;
      if (!map.has(key)) {
        map.set(key, {
          kode_program: r.kode_program,
          nama_program: r.nama_program,
          kegiatanCount: 0,
          subCount: 0,
        });
        kegTracker.set(key, new Set());
      }
      const entry = map.get(key)!;
      entry.subCount += 1;
      const kSet = kegTracker.get(key)!;
      kSet.add(`${r.kode_kegiatan}|${r.nama_kegiatan}`);
      entry.kegiatanCount = kSet.size;
    });

    return Array.from(map.values()).sort((a, b) =>
      a.kode_program.localeCompare(b.kode_program)
    );
  }, [opdSipdRows]);

  const filteredProgramOptions = useMemo(() => {
    const q = programSearchQuery.trim().toLowerCase();
    if (!q) return programOptions;
    return programOptions.filter(
      (p) =>
        p.kode_program.toLowerCase().includes(q) ||
        p.nama_program.toLowerCase().includes(q)
    );
  }, [programOptions, programSearchQuery]);

  // LEVEL 2: Daftar Kode Kegiatan + Nama Kegiatan sesuai Program yang dipilih pada Instansi ini
  const kegiatanOptions = useMemo(() => {
    if (!program) return [];
    const map = new Map<
      string,
      { kode_kegiatan: string; nama_kegiatan: string; subCount: number }
    >();

    opdSipdRows.forEach((r) => {
      const matchProg = kodeProgram
        ? r.kode_program === kodeProgram && r.nama_program === program
        : r.nama_program.toLowerCase() === program.toLowerCase();
      if (!matchProg || !r.nama_kegiatan) return;

      const key = `${r.kode_kegiatan}|${r.nama_kegiatan}`;
      if (!map.has(key)) {
        map.set(key, {
          kode_kegiatan: r.kode_kegiatan,
          nama_kegiatan: r.nama_kegiatan,
          subCount: 1,
        });
      } else {
        map.get(key)!.subCount += 1;
      }
    });

    return Array.from(map.values()).sort((a, b) =>
      a.kode_kegiatan.localeCompare(b.kode_kegiatan)
    );
  }, [opdSipdRows, kodeProgram, program]);

  const filteredKegiatanOptions = useMemo(() => {
    const q = kegiatanSearchQuery.trim().toLowerCase();
    if (!q) return kegiatanOptions;
    return kegiatanOptions.filter(
      (k) =>
        k.kode_kegiatan.toLowerCase().includes(q) ||
        k.nama_kegiatan.toLowerCase().includes(q)
    );
  }, [kegiatanOptions, kegiatanSearchQuery]);

  // LEVEL 3: Daftar Kode Sub Kegiatan + Nama Sub Kegiatan sesuai Kegiatan yang dipilih pada Instansi ini
  const subKegiatanOptions = useMemo(() => {
    if (!program || !kegiatan) return [];
    const map = new Map<
      string,
      { kode_sub_kegiatan: string; nama_sub_kegiatan: string; item: KodeSipdItem }
    >();

    opdSipdRows.forEach((r) => {
      const matchProg = kodeProgram
        ? r.kode_program === kodeProgram && r.nama_program === program
        : r.nama_program.toLowerCase() === program.toLowerCase();
      const matchKeg = kodeKegiatan
        ? r.kode_kegiatan === kodeKegiatan && r.nama_kegiatan === kegiatan
        : r.nama_kegiatan.toLowerCase() === kegiatan.toLowerCase();
      if (!matchProg || !matchKeg || !r.nama_sub_kegiatan) return;

      const key = `${r.kode_sub_kegiatan}|${r.nama_sub_kegiatan}`;
      if (!map.has(key)) {
        map.set(key, {
          kode_sub_kegiatan: r.kode_sub_kegiatan,
          nama_sub_kegiatan: r.nama_sub_kegiatan,
          item: r,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) =>
      a.kode_sub_kegiatan.localeCompare(b.kode_sub_kegiatan)
    );
  }, [opdSipdRows, kodeProgram, program, kodeKegiatan, kegiatan]);

  const filteredSubKegiatanOptions = useMemo(() => {
    const q = subKegiatanSearchQuery.trim().toLowerCase();
    if (!q) return subKegiatanOptions;
    return subKegiatanOptions.filter(
      (s) =>
        s.kode_sub_kegiatan.toLowerCase().includes(q) ||
        s.nama_sub_kegiatan.toLowerCase().includes(q)
    );
  }, [subKegiatanOptions, subKegiatanSearchQuery]);

  const finalSumberPembiayaan = useMemo(() => {
    if (selectedSumberList.length === 0) return 'APBD Kabupaten';
    return selectedSumberList.join(', ');
  }, [selectedSumberList]);

  const finalSumberPembiayaanPerubahan = useMemo(() => {
    if (selectedSumberPerubahanList.length === 0) return 'APBDP Kabupaten';
    return selectedSumberPerubahanList.join(', ');
  }, [selectedSumberPerubahanList]);

  const toggleSumberPendanaan = (item: string) => {
    setSelectedSumberList((prev) => {
      if (prev.includes(item)) {
        return prev.length > 1 ? prev.filter((x) => x !== item) : prev;
      }
      return [...prev, item];
    });
  };

  const handleAddCustomSumber = () => {
    const clean = customSumberInput.trim();
    if (!clean) return;
    if (!selectedSumberList.includes(clean)) {
      setSelectedSumberList((prev) => [...prev, clean]);
    }
    setCustomSumberInput('');
  };

  const toggleSumberPendanaanPerubahan = (item: string) => {
    setSelectedSumberPerubahanList((prev) => {
      if (prev.includes(item)) {
        return prev.length > 1 ? prev.filter((x) => x !== item) : prev;
      }
      return [...prev, item];
    });
  };

  const handleAddCustomSumberPerubahan = () => {
    const clean = customSumberPerubahanInput.trim();
    if (!clean) return;
    if (!selectedSumberPerubahanList.includes(clean)) {
      setSelectedSumberPerubahanList((prev) => [...prev, clean]);
    }
    setCustomSumberPerubahanInput('');
  };

  // Daftar baris Semester 1 milik instansi aktif untuk diedit pada Semester 2 sesuai Nama Kegiatan & Sub Kegiatan
  const opdExistingSem1Rows = useMemo(() => {
    const targetOpdId = userRole === 'ADMIN' ? selectedOpdId : activeOpd.opd_id;
    return existingRows.filter(
      (r) => r.periode_id === activePeriode.periode_id && r.opd_id === targetOpdId
    );
  }, [existingRows, activePeriode.periode_id, userRole, selectedOpdId, activeOpd.opd_id]);

  const applyExistingRowToForm = useCallback((row: EnrichedMatrixRow) => {
    setMatchedSem1Row(row);
    setSelectedOpdId(row.opd_id);
    setStrategi(row.strategi || STRATEGI_OPPKPKE_LIST[0]);
    setKodeRekening(row.kode || '');
    setProgram(row.program || '');
    setKegiatan(row.kegiatan || '');
    setSubKegiatan(row.sub_kegiatan || '');

    setAktivitasLangsung(row.aktivitas_real_langsung || '');
    setAktivitasTidakLangsung(row.aktivitas_real_tidak_langsung || '');
    setAktivitasPenunjang(row.aktivitas_real_penunjang || '');
    setAktivitasLangsungSem2(row.aktivitas_real_langsung_sem2 || '');
    setAktivitasTidakLangsungSem2(row.aktivitas_real_tidak_langsung_sem2 || '');
    setAktivitasPenunjangSem2(row.aktivitas_real_penunjang_sem2 || '');
    setAlokasiAnggaran(row.alokasi_anggaran || 0);
    setAlokasiAnggaranTouched(true);

    const rawSumber = row.sumber_pembiayaan || 'APBD Kabupaten';
    const parsedSumber = rawSumber
      .split(/[,+]/)
      .map((s) => s.trim())
      .filter(Boolean);
    setSelectedSumberList(parsedSumber.length > 0 ? parsedSumber : ['APBD Kabupaten']);
    setCustomSumberInput('');

    const hasPerubahan =
      (Number(row.alokasi_anggaran_perubahan) || 0) > 0 ||
      Boolean(row.sumber_pembiayaan_perubahan?.trim());
    setShowAnggaranPerubahan(hasPerubahan);
    setAlokasiAnggaranPerubahan(Number(row.alokasi_anggaran_perubahan) || 0);
    setAlokasiAnggaranPerubahanTouched(true);
    const rawSumberPerubahan =
      row.sumber_pembiayaan_perubahan?.trim() || 'APBDP Kabupaten';
    const parsedSumberPerubahan = rawSumberPerubahan
      .split(/[,+]/)
      .map((s) => s.trim())
      .filter(Boolean);
    setSelectedSumberPerubahanList(
      parsedSumberPerubahan.length > 0 ? parsedSumberPerubahan : ['APBDP Kabupaten']
    );
    setCustomSumberPerubahanInput('');

    setSifatBantuan(row.sifat_bantuan || 'Berkelanjutan');
    setLokasiKegiatan(
      row.lokasi ||
        [row.lokasi_kecamatan, row.lokasi_desa, row.lokasi_spesifik]
          .filter(Boolean)
          .join(' · ') ||
        'Kabupaten Blora'
    );

    const descSasaran =
      row.keterangan_sasaran?.trim() ||
      (row.jumlah_sasaran > 0
        ? `${formatNumber(row.jumlah_sasaran)} ${row.satuan_sasaran || 'KPM'}`
        : '');
    setDeskripsiSasaran(descSasaran);
    setBesaranManfaat(row.besaran_manfaat || '');

    if (JENIS_BANTUAN_OPTIONS.includes(row.jenis_bantuan) || !row.jenis_bantuan) {
      setJenisBantuan(row.jenis_bantuan || 'Bantuan sosial');
      setCustomJenisBantuan('');
    } else {
      setJenisBantuan('Bantuan lainnya');
      setCustomJenisBantuan(row.jenis_bantuan);
    }

    const parsedDurasi = parseDurasiString(row.durasi_pemberian_bantuan);
    setDurasiAngka(parsedDurasi.angka);
    setDurasiSatuan(parsedDurasi.satuan);
    setKeteranganDurasiBantuan(row.keterangan_durasi_bantuan || '');

    setSifatBantuanSem2(row.sifat_bantuan_sem2 || 'Berkelanjutan');
    setLokasiKegiatanSem2(row.lokasi_sem2 || '');
    const descSasaranSem2 =
      row.keterangan_sasaran_sem2?.trim() ||
      ((row.jumlah_sasaran_sem2 || 0) > 0
        ? `${formatNumber(row.jumlah_sasaran_sem2 || 0)} ${
            row.satuan_sasaran_sem2 || 'KPM'
          }`
        : '');
    setDeskripsiSasaranSem2(descSasaranSem2);
    setBesaranManfaatSem2(row.besaran_manfaat_sem2 || '');
    if (
      JENIS_BANTUAN_OPTIONS.includes(row.jenis_bantuan_sem2 || '') ||
      !row.jenis_bantuan_sem2
    ) {
      setJenisBantuanSem2(row.jenis_bantuan_sem2 || 'Bantuan sosial');
      setCustomJenisBantuanSem2('');
    } else {
      setJenisBantuanSem2('Bantuan lainnya');
      setCustomJenisBantuanSem2(row.jenis_bantuan_sem2);
    }
    const parsedDurasiSem2 = parseDurasiString(row.durasi_pemberian_bantuan_sem2);
    setDurasiAngkaSem2(parsedDurasiSem2.angka);
    setDurasiSatuanSem2(parsedDurasiSem2.satuan);
    setKeteranganDurasiBantuanSem2(row.keterangan_durasi_bantuan_sem2 || '');

    setRealisasiSem1(row.sem1.realisasi || 0);
    setRealisasiSem1Touched(
      row.sem1.realisasi > 0 || row.sem1.status_verifikasi !== 'Belum Diisi'
    );
    setRincianRealisasiSem1(row.sem1.rincian_realisasi || '');
    setRealisasiSem2(row.sem2.realisasi || 0);
    setRealisasiSem2Touched(
      row.sem2.realisasi > 0 || row.sem2.status_verifikasi !== 'Belum Diisi'
    );
    setRincianRealisasiSem2(row.sem2.rincian_realisasi || '');
  }, []);

  const handleResetToNewSem2Input = () => {
    setMatchedSem1Row(null);
    setKodeProgram('');
    setProgram('');
    setKodeKegiatan('');
    setKegiatan('');
    setSubKegiatan('');
    setKodeRekening('');
    setAktivitasLangsung('');
    setAktivitasTidakLangsung('');
    setAktivitasPenunjang('');
    setAktivitasLangsungSem2('');
    setAktivitasTidakLangsungSem2('');
    setAktivitasPenunjangSem2('');
    setAlokasiAnggaran(0);
    setAlokasiAnggaranTouched(true);
    setSelectedSumberList(['APBD Kabupaten']);
    setCustomSumberInput('');
    setShowAnggaranPerubahan(false);
    setAlokasiAnggaranPerubahan(0);
    setAlokasiAnggaranPerubahanTouched(true);
    setSelectedSumberPerubahanList(['APBDP Kabupaten']);
    setCustomSumberPerubahanInput('');
    setSifatBantuan('Berkelanjutan');
    setLokasiKegiatan('Kabupaten Blora');
    setDeskripsiSasaran('');
    setBesaranManfaat('');
    setJenisBantuan('Bantuan sosial');
    setCustomJenisBantuan('');
    setDurasiAngka(1);
    setDurasiSatuan('tahun');
    setKeteranganDurasiBantuan('');
    setSifatBantuanSem2('Berkelanjutan');
    setLokasiKegiatanSem2('');
    setDeskripsiSasaranSem2('');
    setBesaranManfaatSem2('');
    setJenisBantuanSem2('Bantuan sosial');
    setCustomJenisBantuanSem2('');
    setDurasiAngkaSem2(1);
    setDurasiSatuanSem2('tahun');
    setKeteranganDurasiBantuanSem2('');
    setRealisasiSem1(0);
    setRealisasiSem1Touched(true);
    setRincianRealisasiSem1('');
    setRealisasiSem2(0);
    setRealisasiSem2Touched(true);
    setRincianRealisasiSem2('');
  };

  const handlePullSem1ActivitiesToSem2 = () => {
    setAktivitasLangsungSem2(aktivitasLangsung);
    setAktivitasTidakLangsungSem2(aktivitasTidakLangsung);
    setAktivitasPenunjangSem2(aktivitasPenunjang);
  };

  const handlePullAlokasiMurniToPerubahan = () => {
    setShowAnggaranPerubahan(true);
    setAlokasiAnggaranPerubahan(alokasiAnggaran);
    setAlokasiAnggaranPerubahanTouched(true);
    if (selectedSumberList.length > 0) {
      setSelectedSumberPerubahanList([...selectedSumberList]);
    }
  };

  const handlePullSem1KarakteristikToSem2 = () => {
    setSifatBantuanSem2(sifatBantuan || 'Berkelanjutan');
    setLokasiKegiatanSem2(lokasiKegiatan);
    setDeskripsiSasaranSem2(deskripsiSasaran);
    setBesaranManfaatSem2(besaranManfaat);
    setJenisBantuanSem2(jenisBantuan);
    setCustomJenisBantuanSem2(customJenisBantuan);
    setDurasiAngkaSem2(durasiAngka);
    setDurasiSatuanSem2(durasiSatuan);
    setKeteranganDurasiBantuanSem2(keteranganDurasiBantuan);
  };

  const finalJenisBantuan =
    jenisBantuan === 'Bantuan lainnya'
      ? customJenisBantuan.trim() || 'Bantuan lainnya'
      : jenisBantuan;

  const finalJenisBantuanSem2 =
    jenisBantuanSem2 === 'Bantuan lainnya'
      ? customJenisBantuanSem2.trim() || 'Bantuan lainnya'
      : jenisBantuanSem2;

  // Jika status Terverifikasi, otomatis OPD tidak bisa mengubah data terverifikasi tersebut (terkunci)
  const isSem1Verified = effectiveRow?.sem1.status_verifikasi === 'Terverifikasi';
  const isSem1Locked = userRole === 'OPD' && isSem1Verified;
  const isSem2Locked =
    userRole === 'OPD' && effectiveRow?.sem2.status_verifikasi === 'Terverifikasi';
  const isActiveSemesterLocked = selectedSemester === 1 ? isSem1Locked : isSem2Locked;

  // Pada pengisian Semester 2:
  // - Jika sedang mengedit baris yang sudah diinput di Semester 1 (effectiveRow !== null), Katalog SIPD dikunci sesuai Semester 1.
  // - Jika menambah baris baru di Semester 2 (effectiveRow === null), OPD diperbolehkan memilih kode program, kegiatan, dan sub kegiatan baru yang belum diisikan di Semester 1.
  const isSipdCatalogLocked = selectedSemester === 2 && Boolean(effectiveRow);

  // Pada pengisian Semester 2, Alokasi Anggaran & Sumber Pendanaan Semester 1 terkunci apabila Semester 1 sudah Terverifikasi Admin
  const isSem1BudgetLocked = selectedSemester === 2 && Boolean(isSem1Verified);

  const isAlokasiMurniFilled =
    alokasiAnggaran >= 0 &&
    (alokasiAnggaranTouched || alokasiAnggaran > 0 || Boolean(effectiveRow));
  const isAlokasiPerubahanFilled =
    selectedSemester === 2 &&
    showAnggaranPerubahan &&
    alokasiAnggaranPerubahan >= 0 &&
    (alokasiAnggaranPerubahanTouched ||
      alokasiAnggaranPerubahan > 0 ||
      Boolean(effectiveRow?.sumber_pembiayaan_perubahan?.trim()));
  const isPaguFilled = isAlokasiMurniFilled || isAlokasiPerubahanFilled;

  const effectiveAlokasiForSem2 =
    showAnggaranPerubahan && isAlokasiPerubahanFilled
      ? alokasiAnggaranPerubahan
      : alokasiAnggaran;

  const activeSemRealisasi = selectedSemester === 1 ? realisasiSem1 : realisasiSem2;
  const isRealisasiSem1Filled =
    realisasiSem1 >= 0 &&
    (realisasiSem1Touched ||
      realisasiSem1 > 0 ||
      (effectiveRow ? effectiveRow.sem1.status_verifikasi !== 'Belum Diisi' : false));
  const isRealisasiSem2Filled =
    realisasiSem2 >= 0 &&
    (realisasiSem2Touched ||
      realisasiSem2 > 0 ||
      (effectiveRow ? effectiveRow.sem2.status_verifikasi !== 'Belum Diisi' : false));

  // Deteksi Duplikat Kode Program / Kegiatan / Sub Kegiatan pada Instansi & Periode yang sama (Semester 1 maupun Semester 2)
  const duplicateRowMatch = useMemo(() => {
    const cleanKode = kodeRekening.trim().toLowerCase();
    const cleanSub = subKegiatan.trim().toLowerCase();
    const cleanKeg = kegiatan.trim().toLowerCase();
    const cleanProg = program.trim().toLowerCase();
    if (!cleanKode && !cleanSub) return null;

    return (
      opdExistingSem1Rows.find((r) => {
        if (effectiveRow && r.matrix_id === effectiveRow.matrix_id) return false;
        const rKode = (r.kode || '').trim().toLowerCase();
        const rSub = (r.sub_kegiatan || '').trim().toLowerCase();
        const rKeg = (r.kegiatan || '').trim().toLowerCase();
        const rProg = (r.program || '').trim().toLowerCase();

        const isSameKode =
          Boolean(cleanKode && rKode) &&
          cleanKode !== '1.00.01.2.01.0001' &&
          cleanKode === rKode;
        const isSameHierarchy =
          Boolean(cleanSub && rSub) &&
          cleanSub === rSub &&
          (!cleanKeg || !rKeg || cleanKeg === rKeg) &&
          (!cleanProg || !rProg || cleanProg === rProg);

        return isSameKode || isSameHierarchy;
      }) || null
    );
  }, [opdExistingSem1Rows, effectiveRow, kodeRekening, subKegiatan, kegiatan, program]);

  // Indikator Kelengkapan Tiap Langkah
  const step1Done = Boolean(
    strategi &&
      kodeRekening.trim() &&
      program.trim() &&
      kegiatan.trim() &&
      subKegiatan.trim() &&
      !duplicateRowMatch
  );
  // Pengisian aktivitas real cukup mengisi salah satu (Langsung, Tidak Langsung, atau Penunjang)
  const hasSem1Aktivitas = Boolean(
    aktivitasLangsung.trim() ||
      aktivitasTidakLangsung.trim() ||
      aktivitasPenunjang.trim()
  );
  const hasSem2Aktivitas = Boolean(
    aktivitasLangsungSem2.trim() ||
      aktivitasTidakLangsungSem2.trim() ||
      aktivitasPenunjangSem2.trim()
  );
  const hasAktivitas = selectedSemester === 2 ? hasSem2Aktivitas || hasSem1Aktivitas : hasSem1Aktivitas;

  const step2Done = Boolean(
    hasAktivitas && isPaguFilled && selectedSumberList.length > 0
  );
  const step3Sem1Done = Boolean(
    sifatBantuan &&
      lokasiKegiatan.trim() &&
      deskripsiSasaran.trim() &&
      besaranManfaat.trim() &&
      finalJenisBantuan.trim() &&
      durasiBantuan.trim()
  );
  const step3Sem2Done = Boolean(
    sifatBantuanSem2 &&
      lokasiKegiatanSem2.trim() &&
      deskripsiSasaranSem2.trim() &&
      besaranManfaatSem2.trim() &&
      finalJenisBantuanSem2.trim() &&
      durasiBantuanSem2.trim()
  );
  const step3Done = selectedSemester === 2 ? step3Sem2Done || step3Sem1Done : step3Sem1Done;
  const step4Done = Boolean(
    selectedSemester === 1 ? isRealisasiSem1Filled : isRealisasiSem1Filled && isRealisasiSem2Filled
  );

  // Progres Bar Kelengkapan Pengisian Matriks (0 - 100%)
  const modalProgressPercent = useMemo(() => {
    let score = 0;
    const maxScore = 8;
    if (kodeRekening.trim() && subKegiatan.trim() && !duplicateRowMatch) score += 1;
    if (program.trim() && kegiatan.trim()) score += 1;
    if (hasAktivitas) score += 1;
    if (isPaguFilled) score += 1;
    if (selectedSumberList.length > 0) score += 1;
    if (
      selectedSemester === 2
        ? (deskripsiSasaranSem2.trim() || deskripsiSasaran.trim()) &&
          (lokasiKegiatanSem2.trim() || lokasiKegiatan.trim())
        : deskripsiSasaran.trim() && lokasiKegiatan.trim()
    ) {
      score += 1;
    }
    if (
      selectedSemester === 2
        ? (besaranManfaatSem2.trim() || besaranManfaat.trim()) &&
          (finalJenisBantuanSem2.trim() || finalJenisBantuan.trim())
        : besaranManfaat.trim() && finalJenisBantuan.trim()
    ) {
      score += 1;
    }
    if (
      selectedSemester === 1
        ? isRealisasiSem1Filled
        : isRealisasiSem2Filled || activeSemRealisasi >= 0
    ) {
      score += 1;
    }
    return Math.round((score / maxScore) * 100);
  }, [
    kodeRekening,
    subKegiatan,
    duplicateRowMatch,
    program,
    kegiatan,
    hasAktivitas,
    isPaguFilled,
    selectedSumberList,
    selectedSemester,
    deskripsiSasaran,
    deskripsiSasaranSem2,
    lokasiKegiatan,
    lokasiKegiatanSem2,
    besaranManfaat,
    besaranManfaatSem2,
    finalJenisBantuan,
    finalJenisBantuanSem2,
    isRealisasiSem1Filled,
    isRealisasiSem2Filled,
    activeSemRealisasi,
  ]);

  if (!isOpen) return null;

  const steps = [
    {
      num: 1 as const,
      title: 'Rekening & Program',
      subtitle: 'Kode rekening s.d. subkegiatan',
      icon: <Layers className="w-4 h-4" />,
      done: step1Done,
    },
    {
      num: 2 as const,
      title: 'Aktivitas & Anggaran',
      subtitle: 'Aktivitas real & pagu Rp',
      icon: <Wallet className="w-4 h-4" />,
      done: step2Done,
    },
    {
      num: 3 as const,
      title: 'Karakteristik & Sasaran',
      subtitle: 'Lokasi, sasaran & durasi',
      icon: <MapPin className="w-4 h-4" />,
      done: step3Done,
    },
    {
      num: 4 as const,
      title:
        selectedSemester === 1
          ? 'Realisasi Semester 1'
          : 'Realisasi Sem 1 & Sem 2',
      subtitle:
        selectedSemester === 1
          ? 'Periode Januari – Juni'
          : 'Sem 1, Sem 2 & Realisasi Final',
      icon: <CalendarRange className="w-4 h-4" />,
      done: step4Done,
    },
  ];

  const sem1Logs = effectiveRow
    ? auditLogs.filter((l) => l.matrix_id === effectiveRow.matrix_id && l.semester === 1)
    : [];
  const sem2Logs = effectiveRow
    ? auditLogs.filter((l) => l.matrix_id === effectiveRow.matrix_id && l.semester === 2)
    : [];

  const triggerSave = (
    sem1Action: 'draft' | 'submit' | 'none',
    sem2Action: 'draft' | 'submit' | 'none',
    closeAfter = true
  ) => {
    const cleanLokasi = lokasiKegiatan.trim() || 'Kabupaten Blora';
    const cleanDeskripsiSasaran = deskripsiSasaran.trim();
    const numericSasaran = extractNumericSasaranFromDescription(
      cleanDeskripsiSasaran,
      effectiveRow?.jumlah_sasaran ?? 0
    );

    const cleanLokasiSem2 = lokasiKegiatanSem2.trim();
    const cleanDeskripsiSasaranSem2 = deskripsiSasaranSem2.trim();
    const numericSasaranSem2 = extractNumericSasaranFromDescription(
      cleanDeskripsiSasaranSem2,
      effectiveRow?.jumlah_sasaran_sem2 ?? 0
    );

    const hasValidPerubahan =
      selectedSemester === 2 && showAnggaranPerubahan && isAlokasiPerubahanFilled;

    // Jika di Semester 2 menambah sub kegiatan baru (effectiveRow === null),
    // salin aktivitas & karakteristik Semester 2 ke baseline utama bila field Semester 1 belum diisi
    const isNewRowInSem2 = selectedSemester === 2 && !effectiveRow;

    const saveResult = onSave({
      matrix_id: effectiveRow ? effectiveRow.matrix_id : null,
      periode_id: activePeriode.periode_id,
      opd_id: userRole === 'ADMIN' ? selectedOpdId : activeOpd.opd_id,
      opdUpdates: {
        strategi,
        kode:
          isSipdCatalogLocked && effectiveRow
            ? effectiveRow.kode
            : kodeRekening.trim() || '1.00.01.2.01.0001',
        program:
          isSipdCatalogLocked && effectiveRow
            ? effectiveRow.program
            : program.trim() || 'Program Penanggulangan Kemiskinan Daerah',
        kegiatan:
          isSipdCatalogLocked && effectiveRow
            ? effectiveRow.kegiatan
            : kegiatan.trim() || 'Kegiatan Intervensi Kemiskinan Ekstrem',
        sub_kegiatan:
          isSipdCatalogLocked && effectiveRow
            ? effectiveRow.sub_kegiatan
            : subKegiatan.trim() || 'Sub Kegiatan Penanganan Kemiskinan',
        aktivitas_real_langsung:
          selectedSemester === 2 && effectiveRow
            ? effectiveRow.aktivitas_real_langsung
            : isNewRowInSem2 && !aktivitasLangsung.trim()
            ? aktivitasLangsungSem2
            : aktivitasLangsung,
        aktivitas_real_tidak_langsung:
          selectedSemester === 2 && effectiveRow
            ? effectiveRow.aktivitas_real_tidak_langsung
            : isNewRowInSem2 && !aktivitasTidakLangsung.trim()
            ? aktivitasTidakLangsungSem2
            : aktivitasTidakLangsung,
        aktivitas_real_penunjang:
          selectedSemester === 2 && effectiveRow
            ? effectiveRow.aktivitas_real_penunjang
            : isNewRowInSem2 && !aktivitasPenunjang.trim()
            ? aktivitasPenunjangSem2
            : aktivitasPenunjang,
        aktivitas_real_langsung_sem2:
          selectedSemester === 2
            ? aktivitasLangsungSem2
            : effectiveRow?.aktivitas_real_langsung_sem2 || '',
        aktivitas_real_tidak_langsung_sem2:
          selectedSemester === 2
            ? aktivitasTidakLangsungSem2
            : effectiveRow?.aktivitas_real_tidak_langsung_sem2 || '',
        aktivitas_real_penunjang_sem2:
          selectedSemester === 2
            ? aktivitasPenunjangSem2
            : effectiveRow?.aktivitas_real_penunjang_sem2 || '',
        alokasi_anggaran:
          isSem1BudgetLocked && effectiveRow
            ? effectiveRow.alokasi_anggaran
            : isNewRowInSem2 && alokasiAnggaran === 0 && hasValidPerubahan
            ? alokasiAnggaranPerubahan
            : alokasiAnggaran,
        sumber_pembiayaan:
          isSem1BudgetLocked && effectiveRow
            ? effectiveRow.sumber_pembiayaan
            : isNewRowInSem2 && hasValidPerubahan
            ? finalSumberPembiayaanPerubahan
            : finalSumberPembiayaan,
        alokasi_anggaran_perubahan:
          selectedSemester === 2
            ? hasValidPerubahan
              ? alokasiAnggaranPerubahan
              : 0
            : effectiveRow?.alokasi_anggaran_perubahan || 0,
        sumber_pembiayaan_perubahan:
          selectedSemester === 2
            ? hasValidPerubahan
              ? finalSumberPembiayaanPerubahan
              : ''
            : effectiveRow?.sumber_pembiayaan_perubahan || '',
        sifat_bantuan:
          selectedSemester === 2 && effectiveRow
            ? effectiveRow.sifat_bantuan
            : isNewRowInSem2
            ? sifatBantuanSem2
            : sifatBantuan,
        lokasi:
          selectedSemester === 2 && effectiveRow
            ? effectiveRow.lokasi
            : isNewRowInSem2 && cleanLokasiSem2
            ? cleanLokasiSem2
            : cleanLokasi,
        lokasi_kecamatan:
          selectedSemester === 2 && effectiveRow
            ? effectiveRow.lokasi_kecamatan || effectiveRow.lokasi
            : isNewRowInSem2 && cleanLokasiSem2
            ? cleanLokasiSem2
            : cleanLokasi,
        lokasi_desa:
          selectedSemester === 2 && effectiveRow
            ? effectiveRow.lokasi_desa || ''
            : '',
        lokasi_spesifik:
          selectedSemester === 2 && effectiveRow
            ? effectiveRow.lokasi_spesifik || effectiveRow.lokasi
            : isNewRowInSem2 && cleanLokasiSem2
            ? cleanLokasiSem2
            : cleanLokasi,
        jumlah_sasaran:
          selectedSemester === 2 && effectiveRow
            ? effectiveRow.jumlah_sasaran
            : isNewRowInSem2 && numericSasaranSem2 > 0
            ? numericSasaranSem2
            : numericSasaran,
        satuan_sasaran: effectiveRow?.satuan_sasaran || 'KPM',
        keterangan_sasaran:
          selectedSemester === 2 && effectiveRow
            ? effectiveRow.keterangan_sasaran || ''
            : isNewRowInSem2 && cleanDeskripsiSasaranSem2
            ? cleanDeskripsiSasaranSem2
            : cleanDeskripsiSasaran,
        besaran_manfaat:
          selectedSemester === 2 && effectiveRow
            ? effectiveRow.besaran_manfaat
            : isNewRowInSem2 && besaranManfaatSem2.trim()
            ? besaranManfaatSem2.trim()
            : besaranManfaat,
        jenis_bantuan:
          selectedSemester === 2 && effectiveRow
            ? effectiveRow.jenis_bantuan
            : isNewRowInSem2 && finalJenisBantuanSem2
            ? finalJenisBantuanSem2
            : finalJenisBantuan,
        durasi_pemberian_bantuan:
          selectedSemester === 2 && effectiveRow
            ? effectiveRow.durasi_pemberian_bantuan
            : isNewRowInSem2 && durasiBantuanSem2
            ? durasiBantuanSem2
            : durasiBantuan,
        keterangan_durasi_bantuan:
          selectedSemester === 2 && effectiveRow
            ? effectiveRow.keterangan_durasi_bantuan || ''
            : isNewRowInSem2 && keteranganDurasiBantuanSem2.trim()
            ? keteranganDurasiBantuanSem2.trim()
            : keteranganDurasiBantuan.trim(),
        sifat_bantuan_sem2:
          selectedSemester === 2
            ? sifatBantuanSem2
            : effectiveRow?.sifat_bantuan_sem2 || '',
        lokasi_sem2:
          selectedSemester === 2
            ? cleanLokasiSem2
            : effectiveRow?.lokasi_sem2 || '',
        jumlah_sasaran_sem2:
          selectedSemester === 2
            ? numericSasaranSem2
            : effectiveRow?.jumlah_sasaran_sem2 || 0,
        satuan_sasaran_sem2: effectiveRow?.satuan_sasaran_sem2 || 'KPM',
        keterangan_sasaran_sem2:
          selectedSemester === 2
            ? cleanDeskripsiSasaranSem2
            : effectiveRow?.keterangan_sasaran_sem2 || '',
        besaran_manfaat_sem2:
          selectedSemester === 2
            ? besaranManfaatSem2.trim()
            : effectiveRow?.besaran_manfaat_sem2 || '',
        jenis_bantuan_sem2:
          selectedSemester === 2
            ? finalJenisBantuanSem2
            : effectiveRow?.jenis_bantuan_sem2 || '',
        durasi_pemberian_bantuan_sem2:
          selectedSemester === 2
            ? durasiBantuanSem2
            : effectiveRow?.durasi_pemberian_bantuan_sem2 || '',
        keterangan_durasi_bantuan_sem2:
          selectedSemester === 2
            ? keteranganDurasiBantuanSem2.trim()
            : effectiveRow?.keterangan_durasi_bantuan_sem2 || '',
      },
      sem1Input:
        !isSem1Locked && sem1Action !== 'none'
          ? {
              realisasi: Math.max(0, Number(realisasiSem1) || 0),
              rincian_realisasi: rincianRealisasiSem1.trim(),
              action: sem1Action,
            }
          : undefined,
      sem2Input:
        !isSem2Locked && sem2Action !== 'none'
          ? {
              realisasi: Math.max(0, Number(realisasiSem2) || 0),
              rincian_realisasi: rincianRealisasiSem2.trim(),
              action: sem2Action,
            }
          : undefined,
    });

    if (saveResult === false) {
      return;
    }

    clearModalDraft();

    if (closeAfter) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 lg:p-6 overflow-hidden sm:overflow-y-auto"
        >
          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="bg-white rounded-t-[28px] sm:rounded-3xl border border-slate-200/90 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.28)] w-full sm:w-[96vw] xl:w-[88vw] max-w-7xl h-[94dvh] sm:h-auto sm:max-h-[94vh] flex flex-col overflow-hidden"
          >
            {/* Mobile Drag Handle Indicator */}
            <div className="sm:hidden pt-2.5 pb-1 flex justify-center bg-[#ECF7F2]">
              <span className="w-10 h-1 rounded-full bg-emerald-900/20" />
            </div>

            {/* Header Popout Modal dengan Gradien Forest Emerald Lembut */}
            <div className="px-4 py-3 sm:px-6 sm:py-4 bg-gradient-to-r from-[#ECF7F2] via-[#F4FAF7] to-white border-b border-slate-200/80 flex items-start justify-between gap-3 sm:gap-4 shrink-0">
              <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-[#059669] text-white flex items-center justify-center shadow-[0_6px_16px_-4px_rgba(5,150,105,0.45)] shrink-0">
                  <FileText className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-semibold text-[#059669]">
                    <span className="truncate">
                      {isEditMode
                        ? 'Edit Matriks OPD'
                        : 'Input Data Matriks Baru'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="px-1.5 sm:px-2 py-0.5 rounded-md bg-emerald-100/80 text-[#047857] shrink-0">
                      TA {activePeriode.tahun} · Sem {selectedSemester}
                    </span>
                  </div>
                  <h2 className="text-sm sm:text-lg font-bold text-slate-900 mt-0.5 line-clamp-1">
                    {subKegiatan.trim()
                      ? subKegiatan
                      : 'Formulir Matriks OPTIMIS Kab. Blora'}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-xl text-slate-500 hover:text-slate-800 bg-white/80 hover:bg-white border border-slate-200/70 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label="Tutup Popout"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Stepper Bar: Kompak 4-Tab Horizontal di Mobile + 4 Card Lengkap di Desktop */}
            <div className="px-4 py-2.5 sm:px-6 sm:pt-3.5 sm:pb-3 bg-[#F4F9F7] border-b border-slate-200/70 space-y-2.5 sm:space-y-3 shrink-0">
              {/* Mobile Compact Stepper (1 Baris Rapi, Hemat Ruang Layar) */}
              <div className="grid grid-cols-4 gap-1.5 sm:hidden">
                {steps.map((s) => {
                  const isActive = currentStep === s.num;
                  const shortLabels: Record<number, string> = {
                    1: 'Rekening',
                    2: 'Anggaran',
                    3: 'Sasaran',
                    4: 'Realisasi',
                  };
                  return (
                    <button
                      key={s.num}
                      type="button"
                      onClick={() => setCurrentStep(s.num)}
                      className={`py-2 px-1.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                        isActive
                          ? 'bg-gradient-to-r from-[#059669] to-[#047857] text-white border-transparent shadow-xs'
                          : s.done
                          ? 'bg-emerald-50/90 text-[#047857] border-emerald-200/80'
                          : 'bg-white text-slate-600 border-slate-200/80'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                          isActive
                            ? 'bg-white/25 text-white'
                            : s.done
                            ? 'bg-emerald-500 text-white'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {s.done && !isActive ? '✓' : s.num}
                      </span>
                      <span className="text-[10px] font-bold leading-none truncate max-w-full">
                        {shortLabels[s.num] || `Step ${s.num}`}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Desktop / Tablet Full 4-Card Stepper */}
              <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {steps.map((s) => {
                  const isActive = currentStep === s.num;
                  return (
                    <button
                      key={s.num}
                      type="button"
                      onClick={() => setCurrentStep(s.num)}
                      className={`p-2.5 rounded-2xl border text-left transition-all flex items-center gap-2.5 cursor-pointer ${
                        isActive
                          ? 'bg-gradient-to-r from-[#059669] to-[#047857] text-white border-transparent shadow-[0_6px_16px_-4px_rgba(5,150,105,0.4)]'
                          : 'bg-white text-slate-700 border-slate-200/80 hover:border-emerald-300'
                      }`}
                    >
                      <div
                        className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : s.done
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {s.done && !isActive ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          s.num
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate">{s.title}</p>
                        <p
                          className={`text-[10px] truncate ${
                            isActive ? 'text-emerald-100' : 'text-slate-400'
                          }`}
                        >
                          {s.subtitle}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Progress Bar Memanjang di Bawah Stepper */}
              <div className="w-full space-y-1 pt-0.5">
                <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs">
                  <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    <span className="font-semibold text-slate-700 truncate">
                      <span className="sm:hidden">Kelengkapan Matriks (Sem {selectedSemester})</span>
                      <span className="hidden sm:inline">
                        Progres Kelengkapan Pengisian Matriks (Rekening s.d. Realisasi Semester {selectedSemester}):
                      </span>
                    </span>
                    <span
                      className={`hidden sm:inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                        modalProgressPercent === 100
                          ? 'bg-emerald-100 text-emerald-800'
                          : modalProgressPercent >= 60
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {modalProgressPercent === 100
                        ? 'Lengkap 100%'
                        : modalProgressPercent >= 60
                        ? 'Hampir Lengkap'
                        : 'Dalam Pengisian'}
                    </span>
                  </div>
                  <span className="font-mono-tabular font-bold text-[#059669] shrink-0">
                    {modalProgressPercent}%
                  </span>
                </div>
                <div className="w-full h-2 sm:h-3 bg-slate-200/80 rounded-full overflow-hidden border border-slate-300/60 shadow-inner">
                  <div
                    className={`h-full transition-all duration-300 rounded-full ${
                      modalProgressPercent === 100
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                        : modalProgressPercent >= 60
                        ? 'bg-gradient-to-r from-[#059669] via-emerald-500 to-teal-600'
                        : 'bg-gradient-to-r from-amber-400 to-amber-500'
                    }`}
                    style={{ width: `${Math.max(4, modalProgressPercent)}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Isi Konten Langkah Aktif */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5 overscroll-contain">
              {isActiveSemesterLocked && (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-3 text-xs text-emerald-900">
                  <Lock className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-bold">
                      Data Semester {selectedSemester} (TA {activePeriode.tahun}) Telah Terverifikasi & Terkunci Otomatis
                    </p>
                    <p className="text-emerald-800 leading-relaxed">
                      Data matriks dan realisasi pada semester ini telah diverifikasi oleh Admin Bapperida sehingga OPD tidak dapat mengubah data yang sudah terverifikasi.
                    </p>
                  </div>
                </div>
              )}
              <fieldset disabled={isActiveSemesterLocked} className="space-y-5 contents">
              <AnimatePresence mode="wait">
                {/* LANGKAH 1: REKENING & PROGRAM (Dropdown Bertingkat Sesuai Kode SIPD Instansi — Anti Salah Kamar) */}
                {currentStep === 1 && (
                  <motion.div
                    key="step-1"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.18 }}
                    className="space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Langkah 1: Rekening & Program (Sesuai Kode SIPD Instansi)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Pilih berurutan: <strong>1. Program</strong> → <strong>2. Kegiatan</strong> → <strong>3. Sub Kegiatan</strong>. Sistem otomatis menampilkan Kode Sub Kegiatan khusus untuk instansi Anda.
                        </p>
                      </div>
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                        <span>
                          Terisolasi Khusus {targetOpdForSipd.singkatan} ({opdSipdRows.length} Sub Kegiatan SIPD)
                        </span>
                      </div>
                    </div>

                    {/* Panduan & Pemilih Cepat Data Semester 1 saat Mode Semester 2 */}
                    {selectedSemester === 2 && !initialRow && opdExistingSem1Rows.length > 0 && (
                      <div className="p-4 rounded-2xl bg-indigo-50/80 border border-indigo-200/90 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <CalendarRange className="w-4 h-4 text-indigo-700 shrink-0" />
                            <span className="text-xs font-extrabold text-indigo-950">
                              Pengisian Semester 2: Input Sub Kegiatan Baru atau Lanjutkan dari Semester 1
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            {matchedSem1Row && (
                              <button
                                type="button"
                                onClick={handleResetToNewSem2Input}
                                className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-300 text-[11px] font-bold transition-colors cursor-pointer"
                              >
                                + Input Sub Kegiatan Baru (Semester 2)
                              </button>
                            )}
                            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                              {opdExistingSem1Rows.length} Sub Kegiatan Sudah Terinput
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-indigo-900/80 leading-relaxed">
                          Anda dapat langsung memilih <strong>Kode Program, Kegiatan, dan Sub Kegiatan baru</strong> di bawah yang belum diisikan pada Semester 1, atau pilih dari daftar Semester 1 berikut untuk mengeditnya:
                        </p>
                        <select
                          value={effectiveRow?.matrix_id || ''}
                          onChange={(e) => {
                            if (!e.target.value) {
                              handleResetToNewSem2Input();
                              return;
                            }
                            const picked = opdExistingSem1Rows.find(
                              (r) => r.matrix_id === e.target.value
                            );
                            if (picked) {
                              applyExistingRowToForm(picked);
                            }
                          }}
                          className="w-full px-3.5 py-2.5 text-xs font-bold text-slate-900 bg-white border border-indigo-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 cursor-pointer"
                        >
                          <option value="">
                            -- Input Kode Program, Kegiatan & Sub Kegiatan Baru di Semester 2 --
                          </option>
                          {opdExistingSem1Rows.map((r) => (
                            <option key={r.matrix_id} value={r.matrix_id}>
                              [Edit Sem 1: {r.kode}] {r.sub_kegiatan} — Kegiatan: {r.kegiatan} (Sem 1:{' '}
                              {r.sem1.status_verifikasi})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Baris Identitas Instansi & Strategi OPPKPKE */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Instansi / Perangkat Daerah Pengampu <span className="text-rose-600">*</span>
                        </label>
                        {userRole === 'ADMIN' ? (
                          <select
                            value={selectedOpdId}
                            onChange={(e) => {
                              setSelectedOpdId(e.target.value);
                              // Reset pilihan Program, Kegiatan, Sub Kegiatan & Kode saat Admin berganti Instansi agar tidak salah kamar
                              setKodeProgram('');
                              setProgram('');
                              setKodeKegiatan('');
                              setKegiatan('');
                              setSubKegiatan('');
                              setKodeRekening('');
                              setOpenSipdDropdown(null);
                              setProgramSearchQuery('');
                              setKegiatanSearchQuery('');
                              setSubKegiatanSearchQuery('');
                            }}
                            className="w-full px-3.5 py-2.5 text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669] focus:bg-white"
                          >
                            {allOpds.map((o) => (
                              <option key={o.opd_id} value={o.opd_id}>
                                {o.singkatan} — {o.nama_opd}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="px-3.5 py-2.5 text-xs font-bold text-[#1E3A8A] bg-emerald-50/70 border border-emerald-200/80 rounded-xl flex items-center justify-between gap-2">
                            <span className="truncate">
                              {activeOpd.singkatan} — {activeOpd.nama_opd}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-[#047857] text-[10px] font-extrabold shrink-0">
                              Terkunci Sesuai Instansi
                            </span>
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Strategi OPPKPKE <span className="text-rose-600">*</span>
                        </label>
                        <select
                          value={strategi}
                          onChange={(e) => setStrategi(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669] focus:bg-white"
                        >
                          {STRATEGI_OPPKPKE_LIST.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* KOTAK UTAMA PEMILIHAN BERTINGKAT KODE SIPD (URUTAN 1 -> 2 -> 3 -> OTOMATIS KODE SUB KEGIATAN) */}
                    <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-b from-[#F4F8FF] to-white border border-emerald-200/80 space-y-4 shadow-2xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-[#059669] shrink-0" />
                          <span className="text-xs font-extrabold text-slate-900">
                            Katalog Nomenklatur SIPD: {targetOpdForSipd.nama_opd}
                          </span>
                          {isSipdCatalogLocked ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-[10.5px] font-extrabold">
                              <Lock className="w-3 h-3 text-amber-700" />
                              Terkunci (Sesuai Semester 1)
                            </span>
                          ) : selectedSemester === 2 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10.5px] font-extrabold">
                              <Sparkles className="w-3 h-3 text-emerald-700" />
                              Input Sub Kegiatan Baru Semester 2
                            </span>
                          ) : null}
                        </div>
                        <span className="text-[11px] font-semibold text-slate-600">
                          Tersedia <strong className="text-[#047857]">{programOptions.length} Program</strong> ·{' '}
                          <strong className="text-[#047857]">{opdSipdRows.length} Sub Kegiatan</strong>
                        </span>
                      </div>

                      {/* TAHAP 1: PILIH KODE PROGRAM + NAMA PROGRAM (Dropdown dengan Pencarian) */}
                      <div className="space-y-1.5 relative">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-bold text-slate-800">
                            1. Pilih Kode Program + Nama Program <span className="text-rose-600">*</span>
                          </label>
                          <span className="text-[10.5px] font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200/60">
                            {isSipdCatalogLocked
                              ? 'Terkunci sesuai Semester 1'
                              : `${programOptions.length} Program pada ${targetOpdForSipd.singkatan}`}
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={isSipdCatalogLocked}
                          onClick={() => {
                            if (isSipdCatalogLocked) return;
                            setOpenSipdDropdown((prev) => (prev === 'program' ? null : 'program'));
                          }}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-3 ${
                            isSipdCatalogLocked
                              ? 'bg-slate-100 border-slate-200 text-slate-600 cursor-not-allowed'
                              : openSipdDropdown === 'program'
                              ? 'bg-white border-[#059669] ring-2 ring-[#059669]/20 cursor-pointer'
                              : program
                              ? 'bg-white border-indigo-300 hover:border-[#059669] cursor-pointer'
                              : 'bg-white border-slate-300 hover:border-[#059669] cursor-pointer'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            {program ? (
                              <div className="flex flex-wrap items-center gap-2">
                                {kodeProgram && (
                                  <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white font-mono text-xs font-bold shrink-0">
                                    {kodeProgram}
                                  </span>
                                )}
                                <span className="text-xs font-bold text-slate-900">
                                  {program}
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400 font-medium">
                                -- Klik untuk memilih Kode Program + Nama Program ({targetOpdForSipd.singkatan}) --
                              </span>
                            )}
                          </div>
                          {isSipdCatalogLocked ? (
                            <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronDown
                              className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                                openSipdDropdown === 'program' ? 'rotate-180 text-[#059669]' : ''
                              }`}
                            />
                          )}
                        </button>

                        {!isSipdCatalogLocked && openSipdDropdown === 'program' && (
                          <div className="mt-1.5 p-2.5 bg-white rounded-2xl border border-emerald-300 shadow-xl space-y-2 z-30">
                            <div className="relative">
                              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                type="text"
                                autoFocus
                                value={programSearchQuery}
                                onChange={(e) => setProgramSearchQuery(e.target.value)}
                                placeholder={`Cari Kode Program atau Nama Program di ${targetOpdForSipd.singkatan}...`}
                                className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669] focus:bg-white"
                              />
                              {programSearchQuery && (
                                <button
                                  type="button"
                                  onClick={() => setProgramSearchQuery('')}
                                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-100">
                              {filteredProgramOptions.length === 0 ? (
                                <p className="p-3 text-xs text-slate-500 text-center">
                                  Tidak ditemukan Program yang cocok untuk {targetOpdForSipd.nama_opd}.
                                </p>
                              ) : (
                                filteredProgramOptions.map((item) => {
                                  const isSelected =
                                    program === item.nama_program &&
                                    (!kodeProgram || kodeProgram === item.kode_program);
                                  return (
                                    <button
                                      key={`${item.kode_program}-${item.nama_program}`}
                                      type="button"
                                      onClick={() => {
                                        setKodeProgram(item.kode_program);
                                        setProgram(item.nama_program);
                                        // Reset Kegiatan, Sub Kegiatan, dan Kode Sub Kegiatan saat Program berubah
                                        setKodeKegiatan('');
                                        setKegiatan('');
                                        setSubKegiatan('');
                                        setKodeRekening('');
                                        setKegiatanSearchQuery('');
                                        setSubKegiatanSearchQuery('');
                                        setOpenSipdDropdown('kegiatan');
                                      }}
                                      className={`w-full p-2.5 text-left transition-colors flex items-start justify-between gap-3 cursor-pointer ${
                                        isSelected
                                          ? 'bg-indigo-50/90 text-indigo-950'
                                          : 'hover:bg-emerald-50/60 text-slate-800'
                                      }`}
                                    >
                                      <div className="flex items-start gap-2 min-w-0">
                                        <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 font-mono text-xs font-bold shrink-0">
                                          {item.kode_program}
                                        </span>
                                        <span className="text-xs font-bold leading-snug">
                                          {item.nama_program}
                                        </span>
                                      </div>
                                      <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md shrink-0">
                                        {item.kegiatanCount} Kegiatan
                                      </span>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* TAHAP 2: PILIH KODE KEGIATAN + NAMA KEGIATAN SESUAI PROGRAM (Dropdown dengan Pencarian) */}
                      <div className="space-y-1.5 relative">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-bold text-slate-800">
                            2. Pilih Kode Kegiatan + Nama Kegiatan <span className="text-rose-600">*</span>
                          </label>
                          <span className="text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200/60">
                            {isSipdCatalogLocked
                              ? 'Terkunci sesuai Semester 1'
                              : program
                              ? `${kegiatanOptions.length} Kegiatan sesuai Program`
                              : 'Pilih Program terlebih dahulu'}
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={isSipdCatalogLocked || !program}
                          onClick={() => {
                            if (isSipdCatalogLocked) return;
                            setOpenSipdDropdown((prev) => (prev === 'kegiatan' ? null : 'kegiatan'));
                          }}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-3 ${
                            isSipdCatalogLocked || !program
                              ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                              : openSipdDropdown === 'kegiatan'
                              ? 'bg-white border-[#059669] ring-2 ring-[#059669]/20 cursor-pointer'
                              : kegiatan
                              ? 'bg-white border-emerald-300 hover:border-[#059669] cursor-pointer'
                              : 'bg-white border-slate-300 hover:border-[#059669] cursor-pointer'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            {kegiatan ? (
                              <div className="flex flex-wrap items-center gap-2">
                                {kodeKegiatan && (
                                  <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white font-mono text-xs font-bold shrink-0">
                                    {kodeKegiatan}
                                  </span>
                                )}
                                <span className="text-xs font-bold text-slate-900">
                                  {kegiatan}
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400 font-medium">
                                {program
                                  ? '-- Klik untuk memilih Kode Kegiatan + Nama Kegiatan --'
                                  : '-- Pilih Kode Program + Nama Program pada langkah 1 terlebih dahulu --'}
                              </span>
                            )}
                          </div>
                          {isSipdCatalogLocked ? (
                            <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronDown
                              className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                                openSipdDropdown === 'kegiatan' ? 'rotate-180 text-[#059669]' : ''
                              }`}
                            />
                          )}
                        </button>

                        {!isSipdCatalogLocked && openSipdDropdown === 'kegiatan' && program && (
                          <div className="mt-1.5 p-2.5 bg-white rounded-2xl border border-emerald-300 shadow-xl space-y-2 z-30">
                            <div className="relative">
                              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                type="text"
                                autoFocus
                                value={kegiatanSearchQuery}
                                onChange={(e) => setKegiatanSearchQuery(e.target.value)}
                                placeholder="Cari Kode Kegiatan atau Nama Kegiatan pada Program ini..."
                                className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669] focus:bg-white"
                              />
                              {kegiatanSearchQuery && (
                                <button
                                  type="button"
                                  onClick={() => setKegiatanSearchQuery('')}
                                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-100">
                              {filteredKegiatanOptions.length === 0 ? (
                                <p className="p-3 text-xs text-slate-500 text-center">
                                  Tidak ditemukan Kegiatan yang cocok pada Program ini.
                                </p>
                              ) : (
                                filteredKegiatanOptions.map((item) => {
                                  const isSelected =
                                    kegiatan === item.nama_kegiatan &&
                                    (!kodeKegiatan || kodeKegiatan === item.kode_kegiatan);
                                  return (
                                    <button
                                      key={`${item.kode_kegiatan}-${item.nama_kegiatan}`}
                                      type="button"
                                      onClick={() => {
                                        setKodeKegiatan(item.kode_kegiatan);
                                        setKegiatan(item.nama_kegiatan);
                                        // Reset Sub Kegiatan dan Kode Sub Kegiatan saat Kegiatan berubah
                                        setSubKegiatan('');
                                        setKodeRekening('');
                                        setSubKegiatanSearchQuery('');
                                        setOpenSipdDropdown('sub_kegiatan');
                                      }}
                                      className={`w-full p-2.5 text-left transition-colors flex items-start justify-between gap-3 cursor-pointer ${
                                        isSelected
                                          ? 'bg-emerald-50/90 text-emerald-950'
                                          : 'hover:bg-emerald-50/60 text-slate-800'
                                      }`}
                                    >
                                      <div className="flex items-start gap-2 min-w-0">
                                        <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-mono text-xs font-bold shrink-0">
                                          {item.kode_kegiatan}
                                        </span>
                                        <span className="text-xs font-bold leading-snug">
                                          {item.nama_kegiatan}
                                        </span>
                                      </div>
                                      <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md shrink-0">
                                        {item.subCount} Sub Kegiatan
                                      </span>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* TAHAP 3: PILIH KODE SUB KEGIATAN + NAMA SUB KEGIATAN SESUAI KEGIATAN (Dropdown dengan Pencarian) */}
                      <div className="space-y-1.5 relative">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-bold text-slate-800">
                            3. Pilih Kode Sub Kegiatan + Nama Sub Kegiatan <span className="text-rose-600">*</span>
                          </label>
                          <span className="text-[10.5px] font-semibold text-[#047857] bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200/60">
                            {isSipdCatalogLocked
                              ? 'Terkunci sesuai Semester 1'
                              : kegiatan
                              ? `${subKegiatanOptions.length} Sub Kegiatan sesuai Kegiatan`
                              : 'Pilih Kegiatan terlebih dahulu'}
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={isSipdCatalogLocked || !program || !kegiatan}
                          onClick={() => {
                            if (isSipdCatalogLocked) return;
                            setOpenSipdDropdown((prev) =>
                              prev === 'sub_kegiatan' ? null : 'sub_kegiatan'
                            );
                          }}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-3 ${
                            isSipdCatalogLocked || !program || !kegiatan
                              ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                              : openSipdDropdown === 'sub_kegiatan'
                              ? 'bg-white border-[#059669] ring-2 ring-[#059669]/20 cursor-pointer'
                              : subKegiatan
                              ? 'bg-white border-emerald-300 hover:border-[#059669] cursor-pointer'
                              : 'bg-white border-slate-300 hover:border-[#059669] cursor-pointer'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            {subKegiatan ? (
                              <div className="flex flex-wrap items-center gap-2">
                                {kodeRekening && (
                                  <span className="px-2 py-0.5 rounded-md bg-[#059669] text-white font-mono text-xs font-bold shrink-0">
                                    {kodeRekening}
                                  </span>
                                )}
                                <span className="text-xs font-bold text-slate-900">
                                  {subKegiatan}
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400 font-medium">
                                {kegiatan
                                  ? '-- Klik untuk memilih Kode Sub Kegiatan + Nama Sub Kegiatan --'
                                  : '-- Pilih Kode Kegiatan + Nama Kegiatan pada langkah 2 terlebih dahulu --'}
                              </span>
                            )}
                          </div>
                          {isSipdCatalogLocked ? (
                            <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronDown
                              className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                                openSipdDropdown === 'sub_kegiatan'
                                  ? 'rotate-180 text-[#059669]'
                                  : ''
                              }`}
                            />
                          )}
                        </button>

                        {!isSipdCatalogLocked && openSipdDropdown === 'sub_kegiatan' && program && kegiatan && (
                          <div className="mt-1.5 p-2.5 bg-white rounded-2xl border border-emerald-300 shadow-xl space-y-2 z-30">
                            <div className="relative">
                              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                type="text"
                                autoFocus
                                value={subKegiatanSearchQuery}
                                onChange={(e) => setSubKegiatanSearchQuery(e.target.value)}
                                placeholder="Cari Kode Sub Kegiatan atau Nama Sub Kegiatan pada Kegiatan ini..."
                                className="w-full pl-9 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669] focus:bg-white"
                              />
                              {subKegiatanSearchQuery && (
                                <button
                                  type="button"
                                  onClick={() => setSubKegiatanSearchQuery('')}
                                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-100">
                              {filteredSubKegiatanOptions.length === 0 ? (
                                <p className="p-3 text-xs text-slate-500 text-center">
                                  Tidak ditemukan Sub Kegiatan yang cocok pada Kegiatan ini.
                                </p>
                              ) : (
                                filteredSubKegiatanOptions.map((item) => {
                                  const isSelected =
                                    subKegiatan === item.nama_sub_kegiatan &&
                                    kodeRekening === item.kode_sub_kegiatan;
                                  const alreadyInputtedRow = opdExistingSem1Rows.find(
                                    (r) =>
                                      (!effectiveRow || r.matrix_id !== effectiveRow.matrix_id) &&
                                      ((r.kode || '').trim().toLowerCase() ===
                                        item.kode_sub_kegiatan.trim().toLowerCase() ||
                                        (r.sub_kegiatan || '').trim().toLowerCase() ===
                                          item.nama_sub_kegiatan.trim().toLowerCase())
                                  );
                                  return (
                                    <button
                                      key={`${item.kode_sub_kegiatan}-${item.nama_sub_kegiatan}`}
                                      type="button"
                                      disabled={Boolean(alreadyInputtedRow)}
                                      onClick={() => {
                                        if (alreadyInputtedRow) return;
                                        setSubKegiatan(item.nama_sub_kegiatan);
                                        // Sistem otomatis menampilkan Kode Sub Kegiatan yang dipilih
                                        setKodeRekening(item.kode_sub_kegiatan);
                                        setOpenSipdDropdown(null);
                                      }}
                                      className={`w-full p-2.5 text-left transition-colors flex items-start justify-between gap-3 ${
                                        alreadyInputtedRow
                                          ? 'bg-slate-100/90 text-slate-400 cursor-not-allowed'
                                          : isSelected
                                          ? 'bg-emerald-50 text-[#1E3A8A] cursor-pointer'
                                          : 'hover:bg-emerald-50/60 text-slate-800 cursor-pointer'
                                      }`}
                                    >
                                      <div className="flex items-start gap-2 min-w-0">
                                        <span
                                          className={`px-2 py-0.5 rounded-md font-mono text-xs font-extrabold shrink-0 ${
                                            alreadyInputtedRow
                                              ? 'bg-slate-200 text-slate-500'
                                              : 'bg-emerald-100 text-[#047857]'
                                          }`}
                                        >
                                          {item.kode_sub_kegiatan}
                                        </span>
                                        <span className="text-xs font-bold leading-snug">
                                          {item.nama_sub_kegiatan}
                                        </span>
                                      </div>
                                      {alreadyInputtedRow ? (
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
                                          Sudah Diinput (Tidak Boleh Duplikat)
                                        </span>
                                      ) : isSelected ? (
                                        <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                                      ) : null}
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* PERINGATAN ANTI-DUPLIKAT JIKA SUB KEGIATAN SUDAH PERNAH DIINPUT */}
                      {duplicateRowMatch && (
                        <div className="p-3.5 rounded-2xl bg-rose-50 border-2 border-rose-300 flex items-start gap-3 text-xs text-rose-900">
                          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                          <div className="space-y-1 flex-1">
                            <p className="font-extrabold text-rose-950">
                              Duplikat Terdeteksi — Sub Kegiatan Ini Sudah Pernah Diinputkan!
                            </p>
                            <p className="text-rose-800 leading-relaxed">
                              Kode Rekening <strong>[{duplicateRowMatch.kode}]</strong> — Sub Kegiatan{' '}
                              <strong>"{duplicateRowMatch.sub_kegiatan}"</strong> pada Kegiatan{' '}
                              <strong>"{duplicateRowMatch.kegiatan}"</strong> sudah terdaftar pada matriks instansi ini. Pada pengisian Semester 1 maupun Semester 2 tidak diperbolehkan mengisi duplikat kode program, kegiatan, dan sub kegiatan yang sama.
                            </p>
                            {selectedSemester === 2 && (
                              <button
                                type="button"
                                onClick={() => applyExistingRowToForm(duplicateRowMatch)}
                                className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-bold transition-colors cursor-pointer"
                              >
                                <span>Buka & Edit Data Sub Kegiatan Ini untuk Semester 2</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* TAHAP 4: SISTEM OTOMATIS MENAMPILKAN KODE SUB KEGIATAN YANG SUDAH DIPILIH */}
                      <div className="pt-2 border-t border-emerald-200/60">
                        <div className="p-3.5 rounded-2xl bg-white border-2 border-emerald-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                          <div className="space-y-0.5">
                            <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#059669] flex items-center gap-1.5">
                              <BookOpen className="w-3.5 h-3.5" />
                              4. Kode Sub Kegiatan SIPD (Tampil Otomatis)
                            </span>
                            <p className="text-xs text-slate-600">
                              {kodeRekening
                                ? `Terhubung otomatis dengan Sub Kegiatan: "${subKegiatan}"`
                                : 'Kode Sub Kegiatan akan tampil otomatis setelah Anda memilih Sub Kegiatan di atas.'}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {kodeRekening ? (
                              <div className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#1E3A8A] to-[#059669] text-white font-mono-tabular text-sm font-extrabold tracking-wide shadow-sm flex items-center gap-2">
                                <span>{formatKodeRekening(kodeRekening)}</span>
                                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                              </div>
                            ) : (
                              <div className="px-4 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-400 font-mono text-xs font-semibold">
                                Belum dipilih (_.__.__._.__.____)
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* LANGKAH 2: AKTIVITAS REAL & ANGGARAN (Bisa Mengisi Salah Satu Aktivitas) */}
                {currentStep === 2 && (
                  <motion.div
                    key="step-2"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.18 }}
                    className="space-y-5"
                  >
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Langkah 2: Aktivitas Real & Alokasi Anggaran
                        </h3>
                        <p className="text-xs text-slate-500">
                          OPD cukup mengisi minimal salah satu aktivitas real (Langsung, Tidak Langsung, atau Penunjang) sesuai karakteristik kegiatan.
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                          hasAktivitas
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {hasAktivitas ? '✓ Aktivitas Terisi' : 'Wajib isi min. 1 aktivitas'}
                      </span>
                    </div>

                    <div className="p-3 bg-emerald-50/70 border border-emerald-200/70 rounded-xl text-xs text-[#047857] flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
                      <p className="leading-relaxed">
                        <strong>Ketentuan Fleksibilitas Aktivitas:</strong> Anda tidak harus mengisi ketiga kolom. Silakan isi salah satu kolom yang relevan (misal hanya Langsung, atau hanya Penunjang) serta lengkapi nilai Alokasi Anggaran.
                      </p>
                    </div>

                    {selectedSemester === 1 ? (
                      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-xs font-semibold text-slate-700">
                              1. Aktivitas Real Langsung
                            </label>
                            <span className="text-[10px] text-slate-400">Pilihan A</span>
                          </div>
                          <textarea
                            rows={4}
                            value={aktivitasLangsung}
                            onChange={(e) => setAktivitasLangsung(e.target.value)}
                            placeholder="Uraikan aktivitas intervensi langsung kepada penerima manfaat..."
                            className="w-full px-3.5 py-2.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669] leading-relaxed"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-xs font-semibold text-slate-700">
                              2. Aktivitas Real Tidak Langsung
                            </label>
                            <span className="text-[10px] text-slate-400">Pilihan B</span>
                          </div>
                          <textarea
                            rows={4}
                            value={aktivitasTidakLangsung}
                            onChange={(e) => setAktivitasTidakLangsung(e.target.value)}
                            placeholder="Uraikan verifikasi lapangan, pendampingan, atau penyuluhan..."
                            className="w-full px-3.5 py-2.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669] leading-relaxed"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-xs font-semibold text-slate-700">
                              3. Aktivitas Real Penunjang
                            </label>
                            <span className="text-[10px] text-slate-400">Pilihan C</span>
                          </div>
                          <textarea
                            rows={4}
                            value={aktivitasPenunjang}
                            onChange={(e) => setAktivitasPenunjang(e.target.value)}
                            placeholder="Uraikan rapat koordinasi, SK penetapan, dan monitoring evaluasi..."
                            className="w-full px-3.5 py-2.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669] leading-relaxed"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {/* REKAP HASIL INPUTAN AKTIVITAS REAL SEMESTER 1 (TEXT REKAPAN) */}
                        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                            <div className="flex items-center gap-2">
                              <FileText className="w-4 h-4 text-[#059669] shrink-0" />
                              <span className="text-xs font-extrabold text-slate-800">
                                Rekap Hasil Inputan Aktivitas Real Semester 1
                              </span>
                            </div>
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-600 bg-slate-200/70 px-2.5 py-0.5 rounded-md">
                              <Lock className="w-3 h-3 text-slate-500" />
                              Rekapan Semester 1
                            </span>
                          </div>

                          {(() => {
                            const filledSem1List = [
                              {
                                key: 'langsung',
                                label: '1. Aktivitas Real Langsung (Semester 1)',
                                badge: 'Pilihan A',
                                value: aktivitasLangsung,
                              },
                              {
                                key: 'tidak_langsung',
                                label: '2. Aktivitas Real Tidak Langsung (Semester 1)',
                                badge: 'Pilihan B',
                                value: aktivitasTidakLangsung,
                              },
                              {
                                key: 'penunjang',
                                label: '3. Aktivitas Real Penunjang (Semester 1)',
                                badge: 'Pilihan C',
                                value: aktivitasPenunjang,
                              },
                            ].filter((item) => item.value.trim().length > 0);

                            if (filledSem1List.length === 0) {
                              return (
                                <p className="text-xs text-slate-500 italic">
                                  Belum ada aktivitas yang diisikan pada Semester 1.
                                </p>
                              );
                            }

                            return (
                              <div
                                className={`grid grid-cols-1 ${
                                  filledSem1List.length === 1
                                    ? 'lg:grid-cols-1'
                                    : filledSem1List.length === 2
                                    ? 'lg:grid-cols-2'
                                    : 'lg:grid-cols-3'
                                } gap-3`}
                              >
                                {filledSem1List.map((item) => (
                                  <div
                                    key={item.key}
                                    className="p-3.5 rounded-xl bg-white border border-slate-200/90 space-y-1.5 shadow-2xs"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[11px] font-extrabold text-slate-700">
                                        {item.label}
                                      </span>
                                      <span className="text-[10px] font-semibold text-[#059669] bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">
                                        {item.badge}
                                      </span>
                                    </div>
                                    <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                                      {item.value}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            );
                          })()}
                        </div>

                        {/* ISIAN AKTIVITAS REAL SEMESTER 2 + TOMBOL TARIK SEMESTER 1 */}
                        <div className="p-4 rounded-2xl bg-indigo-50/40 border-2 border-indigo-200/80 space-y-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h4 className="text-xs font-extrabold text-indigo-950">
                                Isian Aktivitas Real Semester 2
                              </h4>
                              <p className="text-[11px] text-indigo-900/75">
                                Silakan isi aktivitas Semester 2 secara manual atau klik tombol <strong>Tarik Semester 1</strong> untuk menyalin aktivitas dari Semester 1.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={handlePullSem1ActivitiesToSem2}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer shrink-0"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Tarik Semester 1</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-xs font-semibold text-slate-800">
                                  1. Aktivitas Real Langsung (Semester 2)
                                </label>
                                <span className="text-[10px] text-indigo-700 font-semibold">
                                  Pilihan A
                                </span>
                              </div>
                              <textarea
                                rows={4}
                                value={aktivitasLangsungSem2}
                                onChange={(e) => setAktivitasLangsungSem2(e.target.value)}
                                placeholder="Uraikan aktivitas intervensi langsung Semester 2 (atau klik Tarik Semester 1)..."
                                className="w-full px-3.5 py-2.5 text-xs text-slate-900 bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 leading-relaxed"
                              />
                            </div>

                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-xs font-semibold text-slate-800">
                                  2. Aktivitas Real Tidak Langsung (Semester 2)
                                </label>
                                <span className="text-[10px] text-indigo-700 font-semibold">
                                  Pilihan B
                                </span>
                              </div>
                              <textarea
                                rows={4}
                                value={aktivitasTidakLangsungSem2}
                                onChange={(e) => setAktivitasTidakLangsungSem2(e.target.value)}
                                placeholder="Uraikan aktivitas tidak langsung Semester 2 (atau klik Tarik Semester 1)..."
                                className="w-full px-3.5 py-2.5 text-xs text-slate-900 bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 leading-relaxed"
                              />
                            </div>

                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-xs font-semibold text-slate-800">
                                  3. Aktivitas Real Penunjang (Semester 2)
                                </label>
                                <span className="text-[10px] text-indigo-700 font-semibold">
                                  Pilihan C
                                </span>
                              </div>
                              <textarea
                                rows={4}
                                value={aktivitasPenunjangSem2}
                                onChange={(e) => setAktivitasPenunjangSem2(e.target.value)}
                                placeholder="Uraikan aktivitas penunjang Semester 2 (atau klik Tarik Semester 1)..."
                                className="w-full px-3.5 py-2.5 text-xs text-slate-900 bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 leading-relaxed"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {isSem1BudgetLocked && (
                      <div className="p-3.5 rounded-2xl bg-emerald-50/90 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
                        <Lock className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                          <p className="font-bold">
                            Alokasi Anggaran & Sumber Pendanaan Semester 1 Terkunci (Telah Terverifikasi Admin)
                          </p>
                          <p className="text-emerald-800 leading-relaxed">
                            Karena ini adalah pengisian <strong>Semester 2</strong> dan data Semester 1 telah diverifikasi oleh Admin, maka <strong>Alokasi Anggaran</strong> serta <strong>Sumber Pendanaan / Pembiayaan</strong> awal dari Semester 1 terkunci otomatis. Jika terdapat perubahan anggaran pada Semester 2, klik tombol <strong>&ldquo;Alokasi Anggaran Perubahan&rdquo;</strong> di bawah.
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-3 border-t border-slate-100">
                      <div className="lg:col-span-5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                          <label className="block text-xs font-semibold text-slate-700">
                            Alokasi Anggaran (Rp) <span className="text-rose-600">*</span>
                          </label>
                          {isSem1BudgetLocked ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              <Lock className="w-3 h-3" /> Terkunci (Sem 1 Terverifikasi)
                            </span>
                          ) : (
                            <span className="text-[10.5px] font-medium text-emerald-700">
                              Diperbolehkan mengisi &quot;0&quot;
                            </span>
                          )}
                        </div>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                            Rp
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            disabled={isSem1BudgetLocked}
                            value={
                              alokasiAnggaranTouched || alokasiAnggaran > 0
                                ? formatNumber(alokasiAnggaran)
                                : ''
                            }
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              setAlokasiAnggaranTouched(raw !== '');
                              setAlokasiAnggaran(parseNumericInput(raw));
                            }}
                            placeholder="0"
                            className={`w-full pl-10 pr-4 py-2.5 text-sm font-mono-tabular font-bold rounded-xl border ${
                              isSem1BudgetLocked
                                ? 'bg-slate-100 text-slate-600 border-slate-200 cursor-not-allowed'
                                : 'bg-white text-slate-900 border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#059669]'
                            }`}
                          />
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1.5">
                          Tersimpan numerik: <strong className="text-slate-700">{formatRupiah(alokasiAnggaran)}</strong>
                        </p>
                      </div>

                      <div className="lg:col-span-7 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="block text-xs font-semibold text-slate-700">
                            Sumber Pendanaan / Pembiayaan <span className="text-rose-600">*</span>
                            <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                              {selectedSemester === 2 || isSem1BudgetLocked
                                ? '(Hanya menampilkan sumber pendanaan Semester 1 yang dipilih)'
                                : '(Bisa pilih / isi lebih dari 1)'}
                            </span>
                          </label>
                          <div className="flex items-center gap-1.5">
                            {(selectedSemester === 2 || isSem1BudgetLocked) && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                <Lock className="w-3 h-3" /> Terkunci
                              </span>
                            )}
                            <span className="text-[11px] font-semibold text-[#059669] bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200/70">
                              {selectedSumberList.length} Sumber Dipilih
                            </span>
                          </div>
                        </div>

                        {selectedSemester === 2 || isSem1BudgetLocked ? (
                          /* Pada Semester 2 atau saat Terkunci: Hanya tampilkan sumber yang sudah dipilih saja */
                          <div className="flex flex-wrap gap-2 pt-0.5">
                            {selectedSumberList.map((item) => (
                              <div
                                key={item}
                                className="px-3.5 py-2 rounded-xl bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold inline-flex items-center gap-2"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>{item}</span>
                                <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                              </div>
                            ))}
                          </div>
                        ) : (
                          <>
                            {/* Pilihan Multi-Select Sumber Pendanaan (Mode Semester 1 & Belum Terkunci) */}
                            <div className="flex flex-wrap gap-2">
                              {SUMBER_PEMBIAYAAN_OPTIONS.filter(
                                (opt) => opt !== 'Sumber Pembiayaan Lainnya'
                              ).map((opt) => {
                                const isChecked = selectedSumberList.includes(opt);
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => toggleSumberPendanaan(opt)}
                                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                                      isChecked
                                        ? 'bg-[#059669] text-white border-[#059669] shadow-xs'
                                        : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40'
                                    }`}
                                  >
                                    <CheckCircle2
                                      className={`w-3.5 h-3.5 ${
                                        isChecked ? 'text-white' : 'text-slate-300'
                                      }`}
                                    />
                                    <span>{opt}</span>
                                  </button>
                                );
                              })}
                            </div>

                            {/* Tambah Sumber Pendanaan Lainnya (Kustom) */}
                            <div className="flex items-center gap-2 pt-0.5">
                              <input
                                type="text"
                                value={customSumberInput}
                                onChange={(e) => setCustomSumberInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddCustomSumber();
                                  }
                                }}
                                placeholder="Tambah sumber pendanaan lainnya (misal: BAZNAS, DAK, DBHCHT)..."
                                className="flex-1 px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669]"
                              />
                              <button
                                type="button"
                                onClick={handleAddCustomSumber}
                                className="px-3.5 py-2 rounded-xl bg-emerald-50 text-[#059669] hover:bg-emerald-100 border border-emerald-200 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                              >
                                + Tambah Sumber
                              </button>
                            </div>

                            {/* Ringkasan Sumber Pendanaan yang Aktif */}
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <span className="text-[11px] text-slate-400 mr-1">Terpilih:</span>
                              {selectedSumberList.map((item) => (
                                <span
                                  key={item}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50/90 border border-emerald-200 text-[11px] font-semibold text-[#047857]"
                                >
                                  <span>{item}</span>
                                  {selectedSumberList.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => toggleSumberPendanaan(item)}
                                      className="text-blue-400 hover:text-rose-600 cursor-pointer"
                                      title="Hapus sumber pendanaan ini"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  )}
                                </span>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    {/* TOMBOL & PANEL ALOKASI ANGGARAN PERUBAHAN (HANYA MUNCUL PADA SEMESTER 2) */}
                    {selectedSemester === 2 && (
                      <div className="pt-4 border-t border-slate-200/80 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <p className="text-xs font-bold text-slate-800">
                              Alokasi Anggaran Perubahan & Sumber Pendanaan Perubahan
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Klik tombol <strong>Alokasi Anggaran Perubahan</strong> apabila terdapat perubahan pagu alokasi anggaran atau sumber pendanaan pada Semester 2.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowAnggaranPerubahan((prev) => !prev)}
                            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs ${
                              showAnggaranPerubahan
                                ? 'bg-indigo-600 text-white border border-indigo-600 hover:bg-indigo-700'
                                : 'bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100'
                            }`}
                          >
                            <Wallet className="w-4 h-4" />
                            <span>
                              {showAnggaranPerubahan
                                ? 'Tutup Alokasi Anggaran Perubahan'
                                : '+ Alokasi Anggaran Perubahan'}
                            </span>
                          </button>
                        </div>

                        {showAnggaranPerubahan && (
                          <div className="p-4 sm:p-5 rounded-2xl bg-indigo-50/50 border-2 border-indigo-200/90 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-indigo-200/70">
                              <div>
                                <h4 className="text-xs font-extrabold text-indigo-950">
                                  Isian Alokasi Anggaran Perubahan (Semester 2)
                                </h4>
                                <p className="text-[11px] text-indigo-900/75">
                                  Ketik nominal perubahan anggaran atau klik <strong>Tarik dari Alokasi Anggaran Murni</strong> jika nominal anggaran sama dengan pagu murni.
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={handlePullAlokasiMurniToPerubahan}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer shrink-0"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>Tarik dari Alokasi Anggaran Murni</span>
                              </button>
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                              <div className="lg:col-span-5">
                                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                                  <label className="block text-xs font-bold text-indigo-950">
                                    Alokasi Anggaran Perubahan (Rp) <span className="text-rose-600">*</span>
                                  </label>
                                  <span className="text-[10.5px] font-medium text-indigo-700">
                                    Diperbolehkan mengisi &quot;0&quot;
                                  </span>
                                </div>
                                <div className="relative">
                                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-indigo-400">
                                    Rp
                                  </span>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={
                                      alokasiAnggaranPerubahanTouched || alokasiAnggaranPerubahan > 0
                                        ? formatNumber(alokasiAnggaranPerubahan)
                                        : ''
                                    }
                                    onChange={(e) => {
                                      const raw = e.target.value.trim();
                                      setAlokasiAnggaranPerubahanTouched(raw !== '');
                                      setAlokasiAnggaranPerubahan(parseNumericInput(raw));
                                    }}
                                    placeholder="0"
                                    className="w-full pl-10 pr-4 py-2.5 text-sm font-mono-tabular font-bold text-slate-900 bg-white border border-indigo-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                                  />
                                </div>
                                <p className="text-[11px] text-indigo-900/70 mt-1.5">
                                  Tersimpan numerik:{' '}
                                  <strong className="text-indigo-950">
                                    {formatRupiah(alokasiAnggaranPerubahan)}
                                  </strong>
                                </p>
                              </div>

                            <div className="lg:col-span-7 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="block text-xs font-bold text-indigo-950">
                                  Sumber Pendanaan / Pembiayaan (Perubahan){' '}
                                  <span className="text-rose-600">*</span>
                                  <span className="ml-1.5 text-[11px] font-normal text-indigo-700">
                                    (Bisa pilih / isi lebih dari 1)
                                  </span>
                                </label>
                                <span className="text-[11px] font-semibold text-indigo-700 bg-white px-2 py-0.5 rounded-md border border-indigo-200">
                                  {selectedSumberPerubahanList.length} Sumber Dipilih
                                </span>
                              </div>

                              <div className="flex flex-wrap gap-2">
                                {SUMBER_PEMBIAYAAN_OPTIONS.filter(
                                  (opt) => opt !== 'Sumber Pembiayaan Lainnya'
                                ).map((opt) => {
                                  const isChecked = selectedSumberPerubahanList.includes(opt);
                                  return (
                                    <button
                                      key={opt}
                                      type="button"
                                      onClick={() => toggleSumberPendanaanPerubahan(opt)}
                                      className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                                        isChecked
                                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                          : 'bg-white text-slate-700 border-indigo-200 hover:border-indigo-400 hover:bg-indigo-50/40'
                                      }`}
                                    >
                                      <CheckCircle2
                                        className={`w-3.5 h-3.5 ${
                                          isChecked ? 'text-white' : 'text-slate-300'
                                        }`}
                                      />
                                      <span>{opt}</span>
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="flex items-center gap-2 pt-0.5">
                                <input
                                  type="text"
                                  value={customSumberPerubahanInput}
                                  onChange={(e) => setCustomSumberPerubahanInput(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleAddCustomSumberPerubahan();
                                    }
                                  }}
                                  placeholder="Tambah sumber pendanaan perubahan lainnya (misal: APBDP, DID, BAZNAS)..."
                                  className="flex-1 px-3.5 py-2 text-xs bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                                />
                                <button
                                  type="button"
                                  onClick={handleAddCustomSumberPerubahan}
                                  className="px-3.5 py-2 rounded-xl bg-white text-indigo-700 hover:bg-indigo-100 border border-indigo-300 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                                >
                                  + Tambah Sumber
                                </button>
                              </div>

                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                  <span className="text-[11px] text-indigo-900/70 mr-1">
                                    Terpilih (Perubahan):
                                  </span>
                                  {selectedSumberPerubahanList.map((item) => (
                                    <span
                                      key={item}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-[11px] font-semibold text-indigo-800"
                                    >
                                      <span>{item}</span>
                                      {selectedSumberPerubahanList.length > 1 && (
                                        <button
                                          type="button"
                                          onClick={() => toggleSumberPendanaanPerubahan(item)}
                                          className="text-indigo-400 hover:text-rose-600 cursor-pointer"
                                          title="Hapus sumber pendanaan perubahan ini"
                                        >
                                          <X className="w-3 h-3" />
                                        </button>
                                      )}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </motion.div>
                )}

                {/* LANGKAH 3: KARAKTERISTIK & SASARAN BANTUAN (Termasuk Lokasi Kegiatan, Deskripsi Sasaran, dan Keterangan Durasi) */}
                {currentStep === 3 && (
                  <motion.div
                    key="step-3"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.18 }}
                    className="space-y-5"
                  >
                    {selectedSemester === 1 ? (
                      <>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                              Sifat Bantuan <span className="text-rose-600">*</span>
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {(['Berkelanjutan', 'Tidak Berkelanjutan'] as const).map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => setSifatBantuan(opt)}
                                  className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                                    sifatBantuan === opt
                                      ? 'bg-[#059669] text-white border-[#059669] shadow-xs'
                                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  <span>{opt}</span>
                                  {sifatBantuan === opt && <CheckCircle2 className="w-4 h-4" />}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Lokasi Kegiatan */}
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                              Lokasi Kegiatan <span className="text-rose-600">*</span>
                            </label>
                            <div className="relative">
                              <MapPin className="w-4 h-4 text-[#059669] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                value={lokasiKegiatan}
                                onChange={(e) => setLokasiKegiatan(e.target.value)}
                                placeholder="Contoh: Kabupaten Blora / Kec. Blora, Desa Tempelan..."
                                className="w-full pl-9 pr-3.5 py-2.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669]"
                              />
                            </div>
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {[
                                'Kabupaten Blora',
                                '16 Kecamatan se-Kabupaten Blora',
                                ...KECAMATAN_BLORA.slice(0, 4).map((k) => `Kec. ${k}`),
                              ].map((presetLok) => (
                                <button
                                  key={presetLok}
                                  type="button"
                                  onClick={() => setLokasiKegiatan(presetLok)}
                                  className={`text-[10px] px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                                    lokasiKegiatan === presetLok
                                      ? 'bg-[#059669] text-white font-semibold'
                                      : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-[#059669]'
                                  }`}
                                >
                                  + {presetLok}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* Panel Target & Rincian Sasaran Penerima Manfaat (Kolom Ketikan Deskripsi Saja) */}
                        <div className="p-4 rounded-2xl bg-[#F4F9F7] border border-emerald-100 space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-slate-800">
                              Target & Rincian Sasaran Penerima Manfaat <span className="text-rose-600">*</span>
                            </label>
                            <span className="text-[11px] font-medium text-slate-500">
                              Kolom Deskripsi Sasaran
                            </span>
                          </div>

                          <textarea
                            rows={3}
                            value={deskripsiSasaran}
                            onChange={(e) => setDeskripsiSasaran(e.target.value)}
                            placeholder="Ketik deskripsi target dan rincian sasaran penerima manfaat (contoh: 250 KPM keluarga miskin ekstrem Desil 1–2 P3KE / DTKS di wilayah lokus kemiskinan)..."
                            className="w-full px-3.5 py-2.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669] leading-relaxed"
                          />
                          <p className="text-[11px] text-slate-500">
                            Tuliskan secara deskriptif jumlah/target serta kriteria kelompok sasaran penerima manfaat kegiatan.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Besaran Manfaat <span className="text-rose-600">*</span>
                            </label>
                            <input
                              type="text"
                              value={besaranManfaat}
                              onChange={(e) => setBesaranManfaat(e.target.value)}
                              placeholder="Rp300.000/orang atau 1 paket"
                              className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669]"
                            />
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {BESARAN_MANFAAT_PRESETS.slice(0, 3).map((p) => (
                                <button
                                  key={p}
                                  type="button"
                                  onClick={() => setBesaranManfaat(p)}
                                  className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-[#059669] cursor-pointer"
                                >
                                  + {p}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Jenis Bantuan <span className="text-rose-600">*</span>
                            </label>
                            <select
                              value={jenisBantuan}
                              onChange={(e) => setJenisBantuan(e.target.value)}
                              className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669]"
                            >
                              {JENIS_BANTUAN_OPTIONS.map((j) => (
                                <option key={j} value={j}>
                                  {j}
                                </option>
                              ))}
                            </select>
                            {jenisBantuan === 'Bantuan lainnya' && (
                              <input
                                type="text"
                                value={customJenisBantuan}
                                onChange={(e) => setCustomJenisBantuan(e.target.value)}
                                placeholder="Ketik jenis bantuan..."
                                className="w-full mt-1.5 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669]"
                              />
                            )}
                          </div>

                          <div className="space-y-2.5">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Durasi Pemberian Bantuan <span className="text-rose-600">*</span>
                              </label>
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min={1}
                                  step={1}
                                  value={durasiAngka}
                                  onChange={(e) =>
                                    setDurasiAngka(
                                      e.target.value === ''
                                        ? 1
                                        : Math.max(1, parseInt(e.target.value, 10) || 1)
                                    )
                                  }
                                  placeholder="1"
                                  className="w-20 px-3 py-2 text-xs font-mono-tabular font-bold text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669]"
                                />
                                <select
                                  value={durasiSatuan}
                                  onChange={(e) => setDurasiSatuan(e.target.value)}
                                  className="flex-1 px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669] cursor-pointer"
                                >
                                  {DURASI_SATUAN_LIST.map((sat) => (
                                    <option key={sat} value={sat}>
                                      {sat}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="flex flex-wrap gap-1 mt-1.5">
                                {DURASI_PRESET_ITEMS.map((item) => {
                                  const isSelected =
                                    durasiAngka === item.angka && durasiSatuan === item.satuan;
                                  return (
                                    <button
                                      key={item.label}
                                      type="button"
                                      onClick={() => {
                                        setDurasiAngka(item.angka);
                                        setDurasiSatuan(item.satuan);
                                      }}
                                      className={`text-[10px] px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                                        isSelected
                                          ? 'bg-[#059669] text-white font-semibold'
                                          : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-[#059669]'
                                      }`}
                                    >
                                      {item.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Kolom Isian Tambahan Keterangan Durasi Bantuan */}
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                Keterangan Durasi Bantuan
                              </label>
                              <input
                                type="text"
                                value={keteranganDurasiBantuan}
                                onChange={(e) => setKeteranganDurasiBantuan(e.target.value)}
                                placeholder="Ketik keterangan tambahan durasi bantuan..."
                                className="w-full px-3.5 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#059669]"
                              />
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="space-y-5">
                        {/* REKAP HASIL INPUTAN KARAKTERISTIK & SASARAN SEMESTER 1 */}
                        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                            <div className="flex items-center gap-2">
                              <FileText className="w-4 h-4 text-[#059669] shrink-0" />
                              <span className="text-xs font-extrabold text-slate-800">
                                Rekap Hasil Inputan Karakteristik & Sasaran Semester 1
                              </span>
                            </div>
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-600 bg-slate-200/70 px-2.5 py-0.5 rounded-md">
                              <Lock className="w-3 h-3 text-slate-500" />
                              Data Semester 1
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            <div className="p-3 rounded-xl bg-white border border-slate-200/80">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Sifat Bantuan (Sem 1)
                              </span>
                              <p className="text-xs font-bold text-slate-800 mt-0.5">
                                {sifatBantuan || '-'}
                              </p>
                            </div>

                            <div className="p-3 rounded-xl bg-white border border-slate-200/80">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Lokasi Kegiatan (Sem 1)
                              </span>
                              <p className="text-xs font-bold text-slate-800 mt-0.5">
                                {lokasiKegiatan || '-'}
                              </p>
                            </div>

                            <div className="p-3 rounded-xl bg-white border border-slate-200/80">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Besaran Manfaat (Sem 1)
                              </span>
                              <p className="text-xs font-bold text-slate-800 mt-0.5">
                                {besaranManfaat || '-'}
                              </p>
                            </div>

                            <div className="p-3 rounded-xl bg-white border border-slate-200/80">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Jenis Bantuan (Sem 1)
                              </span>
                              <p className="text-xs font-bold text-slate-800 mt-0.5">
                                {finalJenisBantuan || '-'}
                              </p>
                            </div>

                            <div className="p-3 rounded-xl bg-white border border-slate-200/80 sm:col-span-2">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Durasi Pemberian Bantuan (Sem 1)
                              </span>
                              <p className="text-xs font-bold text-slate-800 mt-0.5">
                                {durasiBantuan || '-'}
                                {keteranganDurasiBantuan.trim()
                                  ? ` — ${keteranganDurasiBantuan.trim()}`
                                  : ''}
                              </p>
                            </div>

                            <div className="p-3 rounded-xl bg-white border border-slate-200/80 sm:col-span-2 lg:col-span-3">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Target & Rincian Sasaran Penerima Manfaat (Sem 1)
                              </span>
                              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line mt-1">
                                {deskripsiSasaran.trim() || '-'}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* ISIAN KARAKTERISTIK & SASARAN SEMESTER 2 + TOMBOL TARIK SEMESTER 1 */}
                        <div className="p-4 sm:p-5 rounded-2xl bg-indigo-50/40 border-2 border-indigo-200/80 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-indigo-200/60">
                            <div>
                              <h4 className="text-xs font-extrabold text-indigo-950">
                                Isian Karakteristik & Sasaran Semester 2
                              </h4>
                              <p className="text-[11px] text-indigo-900/75">
                                Silakan lengkapi karakteristik & sasaran penerima manfaat Semester 2 atau klik <strong>Tarik Semester 1</strong> untuk menyalin dari Semester 1.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={handlePullSem1KarakteristikToSem2}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer shrink-0"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Tarik Semester 1</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                                Sifat Bantuan (Semester 2) <span className="text-rose-600">*</span>
                              </label>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {(['Berkelanjutan', 'Tidak Berkelanjutan'] as const).map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => setSifatBantuanSem2(opt)}
                                    className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                                      sifatBantuanSem2 === opt
                                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                        : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-50'
                                    }`}
                                  >
                                    <span>{opt}</span>
                                    {sifatBantuanSem2 === opt && <CheckCircle2 className="w-4 h-4" />}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Lokasi Kegiatan Semester 2 */}
                            <div>
                              <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                                Lokasi Kegiatan (Semester 2) <span className="text-rose-600">*</span>
                              </label>
                              <div className="relative">
                                <MapPin className="w-4 h-4 text-indigo-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                  type="text"
                                  value={lokasiKegiatanSem2}
                                  onChange={(e) => setLokasiKegiatanSem2(e.target.value)}
                                  placeholder="Contoh: Kabupaten Blora / Kec. Blora, Desa Tempelan..."
                                  className="w-full pl-9 pr-3.5 py-2.5 text-xs font-medium text-slate-900 bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                                />
                              </div>
                              <div className="flex flex-wrap gap-1 mt-1.5">
                                {[
                                  'Kabupaten Blora',
                                  '16 Kecamatan se-Kabupaten Blora',
                                  ...KECAMATAN_BLORA.slice(0, 4).map((k) => `Kec. ${k}`),
                                ].map((presetLok) => (
                                  <button
                                    key={presetLok}
                                    type="button"
                                    onClick={() => setLokasiKegiatanSem2(presetLok)}
                                    className={`text-[10px] px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                                      lokasiKegiatanSem2 === presetLok
                                        ? 'bg-indigo-600 text-white font-semibold'
                                        : 'bg-white text-slate-600 border border-indigo-100 hover:bg-indigo-50 hover:text-indigo-700'
                                    }`}
                                  >
                                    + {presetLok}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Target & Rincian Sasaran Penerima Manfaat Semester 2 */}
                          <div className="p-4 rounded-2xl bg-white border border-indigo-200/80 space-y-2">
                            <div className="flex items-center justify-between">
                              <label className="text-xs font-bold text-slate-800">
                                Target & Rincian Sasaran Penerima Manfaat (Semester 2){' '}
                                <span className="text-rose-600">*</span>
                              </label>
                              <span className="text-[11px] font-medium text-indigo-700">
                                Kolom Deskripsi Sasaran Semester 2
                              </span>
                            </div>

                            <textarea
                              rows={3}
                              value={deskripsiSasaranSem2}
                              onChange={(e) => setDeskripsiSasaranSem2(e.target.value)}
                              placeholder="Ketik deskripsi target dan rincian sasaran penerima manfaat Semester 2 (atau klik Tarik Semester 1)..."
                              className="w-full px-3.5 py-2.5 text-xs text-slate-900 bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 leading-relaxed"
                            />
                            <p className="text-[11px] text-slate-500">
                              Tuliskan secara deskriptif jumlah/target serta kriteria kelompok sasaran penerima manfaat kegiatan Semester 2.
                            </p>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                            <div>
                              <label className="block text-xs font-semibold text-slate-800 mb-1">
                                Besaran Manfaat (Semester 2) <span className="text-rose-600">*</span>
                              </label>
                              <input
                                type="text"
                                value={besaranManfaatSem2}
                                onChange={(e) => setBesaranManfaatSem2(e.target.value)}
                                placeholder="Rp300.000/orang atau 1 paket"
                                className="w-full px-3.5 py-2 text-xs bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                              />
                              <div className="flex flex-wrap gap-1 mt-1.5">
                                {BESARAN_MANFAAT_PRESETS.slice(0, 3).map((p) => (
                                  <button
                                    key={p}
                                    type="button"
                                    onClick={() => setBesaranManfaatSem2(p)}
                                    className="text-[10px] px-2 py-0.5 rounded-md bg-white border border-indigo-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
                                  >
                                    + {p}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-slate-800 mb-1">
                                Jenis Bantuan (Semester 2) <span className="text-rose-600">*</span>
                              </label>
                              <select
                                value={jenisBantuanSem2}
                                onChange={(e) => setJenisBantuanSem2(e.target.value)}
                                className="w-full px-3.5 py-2 text-xs bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                              >
                                {JENIS_BANTUAN_OPTIONS.map((j) => (
                                  <option key={j} value={j}>
                                    {j}
                                  </option>
                                ))}
                              </select>
                              {jenisBantuanSem2 === 'Bantuan lainnya' && (
                                <input
                                  type="text"
                                  value={customJenisBantuanSem2}
                                  onChange={(e) => setCustomJenisBantuanSem2(e.target.value)}
                                  placeholder="Ketik jenis bantuan Semester 2..."
                                  className="w-full mt-1.5 px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                                />
                              )}
                            </div>

                            <div className="space-y-2.5">
                              <div>
                                <label className="block text-xs font-semibold text-slate-800 mb-1">
                                  Durasi Pemberian Bantuan (Semester 2){' '}
                                  <span className="text-rose-600">*</span>
                                </label>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="number"
                                    min={1}
                                    step={1}
                                    value={durasiAngkaSem2}
                                    onChange={(e) =>
                                      setDurasiAngkaSem2(
                                        e.target.value === ''
                                          ? 1
                                          : Math.max(1, parseInt(e.target.value, 10) || 1)
                                      )
                                    }
                                    placeholder="1"
                                    className="w-20 px-3 py-2 text-xs font-mono-tabular font-bold text-slate-900 bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                                  />
                                  <select
                                    value={durasiSatuanSem2}
                                    onChange={(e) => setDurasiSatuanSem2(e.target.value)}
                                    className="flex-1 px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600 cursor-pointer"
                                  >
                                    {DURASI_SATUAN_LIST.map((sat) => (
                                      <option key={sat} value={sat}>
                                        {sat}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {DURASI_PRESET_ITEMS.map((item) => {
                                    const isSelected =
                                      durasiAngkaSem2 === item.angka &&
                                      durasiSatuanSem2 === item.satuan;
                                    return (
                                      <button
                                        key={item.label}
                                        type="button"
                                        onClick={() => {
                                          setDurasiAngkaSem2(item.angka);
                                          setDurasiSatuanSem2(item.satuan);
                                        }}
                                        className={`text-[10px] px-2.5 py-0.5 rounded-md transition-colors cursor-pointer ${
                                          isSelected
                                            ? 'bg-indigo-600 text-white font-semibold'
                                            : 'bg-white border border-indigo-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'
                                        }`}
                                      >
                                        {item.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Kolom Isian Tambahan Keterangan Durasi Bantuan Semester 2 */}
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                                  Keterangan Durasi Bantuan (Semester 2)
                                </label>
                                <input
                                  type="text"
                                  value={keteranganDurasiBantuanSem2}
                                  onChange={(e) => setKeteranganDurasiBantuanSem2(e.target.value)}
                                  placeholder="Ketik keterangan tambahan durasi bantuan Semester 2..."
                                  className="w-full px-3.5 py-2 text-xs text-slate-900 bg-white border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-600"
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}

                {/* LANGKAH 4: REALISASI SESUAI PILIHAN SEMESTER DI AWAL (Semester 1 = Sem 1 saja, Semester 2 = Sem 1 & Sem 2) */}
                {currentStep === 4 && (
                  <motion.div
                    key="step-4"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.18 }}
                    className="space-y-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          {selectedSemester === 1
                            ? `Langkah 4: Realisasi Anggaran Semester 1 (TA ${activePeriode.tahun})`
                            : `Langkah 4: Realisasi Anggaran Semester 1, Semester 2 & Realisasi Final (TA ${activePeriode.tahun})`}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {selectedSemester === 1 ? (
                            <>
                              Menampilkan <strong>Realisasi Semester 1 (Januari – Juni)</strong> beserta rincian realisasi (diperbolehkan mengisi <strong>&quot;0&quot;</strong>).
                            </>
                          ) : (
                            <>
                              Menampilkan <strong>Realisasi Semester 1 (Januari – Juni)</strong>, pengisian <strong>Realisasi Semester 2 (Juli – Desember)</strong>, serta <strong>Realisasi Final (Penjumlahan Semester 1 + Semester 2)</strong>.
                            </>
                          )}
                        </p>
                      </div>
                      <span className="text-xs font-semibold px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {selectedSemester === 1 ? 'Mode Semester 1' : 'Mode Semester 1 & Semester 2'}
                      </span>
                    </div>

                    {/* Ringkasan Pagu Alokasi Anggaran Sub Kegiatan */}
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <span className="block text-xs font-medium text-slate-500">
                          Pagu Alokasi Anggaran Murni (Semester 1)
                        </span>
                        <p className="text-lg font-mono-tabular font-bold text-slate-900 mt-0.5">
                          {formatRupiah(alokasiAnggaran)}
                        </p>
                        <span className="text-[11px] font-semibold text-[#047857]">
                          Sumber: {finalSumberPembiayaan || '-'}
                        </span>
                      </div>

                      {showAnggaranPerubahan && isAlokasiPerubahanFilled && (
                        <div className="pl-4 border-l border-indigo-200">
                          <span className="block text-xs font-semibold text-indigo-700">
                            Alokasi Anggaran Perubahan (Semester 2)
                          </span>
                          <p className="text-lg font-mono-tabular font-bold text-indigo-950 mt-0.5">
                            {formatRupiah(alokasiAnggaranPerubahan)}
                          </p>
                          <span className="text-[11px] font-semibold text-indigo-700">
                            Sumber Perubahan: {finalSumberPembiayaanPerubahan || '-'}
                          </span>
                        </div>
                      )}
                    </div>

                    <div
                      className={`grid grid-cols-1 ${
                        selectedSemester === 2 ? 'lg:grid-cols-2' : ''
                      } gap-5`}
                    >
                      {/* PANEL REALISASI SEMESTER 1 (Selalu muncul baik saat pilih Semester 1 maupun Semester 2) */}
                      <div className="p-5 rounded-2xl bg-[#F4F9F7] border border-emerald-200/80 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                              <span>Realisasi Semester 1 — TA {activePeriode.tahun}</span>
                              {isSem1Locked && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                                  <Lock className="w-3 h-3" /> Terkunci
                                </span>
                              )}
                            </h4>
                            <p className="text-xs text-slate-500">
                              Periode Pelaporan: Januari – Juni {activePeriode.tahun}
                            </p>
                          </div>
                          <StatusIndicator
                            status={effectiveRow?.sem1.status_verifikasi || 'Belum Diisi'}
                          />
                        </div>

                        {effectiveRow?.sem1.catatan_verifikator && (
                          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                            <strong>Catatan Verifikator Semester 1:</strong>{' '}
                            {effectiveRow.sem1.catatan_verifikator}
                          </div>
                        )}

                        <div className="space-y-3.5 pt-1">
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <label className="block text-xs font-semibold text-slate-700">
                                Nominal Realisasi Semester 1 (Rp) <span className="text-rose-600">*</span>
                              </label>
                              <span className="text-[10.5px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                                Diperbolehkan mengisi &quot;0&quot;
                              </span>
                            </div>
                            <div className="relative">
                              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                                Rp
                              </span>
                              <input
                                type="text"
                                inputMode="numeric"
                                disabled={isSem1Locked}
                                value={
                                  realisasiSem1Touched || realisasiSem1 > 0
                                    ? formatNumber(realisasiSem1)
                                    : ''
                                }
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  setRealisasiSem1Touched(raw !== '');
                                  setRealisasiSem1(parseNumericInput(raw));
                                }}
                                placeholder="0"
                                className={`w-full pl-10 pr-4 py-2.5 text-base font-mono-tabular font-bold rounded-xl border ${
                                  isSem1Locked
                                    ? 'bg-slate-100 text-slate-600 border-slate-200 cursor-not-allowed'
                                    : 'bg-white text-slate-900 border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#059669]'
                                }`}
                              />
                            </div>
                            <div className="flex justify-between text-xs text-slate-500 mt-1.5">
                              <span>
                                Terbilang:{' '}
                                <strong className="text-slate-800">
                                  {formatRupiah(realisasiSem1)}
                                </strong>
                              </span>
                              <span className="font-mono-tabular font-bold text-[#059669]">
                                Capaian S1:{' '}
                                {alokasiAnggaran > 0
                                  ? `${((realisasiSem1 / alokasiAnggaran) * 100).toFixed(1)}%`
                                  : '0%'}
                              </span>
                            </div>
                          </div>

                          {/* Kolom Rincian Realisasi Semester 1 */}
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Rincian Realisasi Semester 1
                            </label>
                            <textarea
                              rows={3}
                              disabled={isSem1Locked}
                              value={rincianRealisasiSem1}
                              onChange={(e) => setRincianRealisasiSem1(e.target.value)}
                              placeholder="Ketik rincian realisasi Semester 1 (misal: Terealisasi penyaluran untuk 125 KPM pada tahap I di 8 kecamatan, atau belum ada realisasi)..."
                              className={`w-full px-3.5 py-2 text-xs rounded-xl border leading-relaxed ${
                                isSem1Locked
                                  ? 'bg-slate-100 text-slate-600 border-slate-200 cursor-not-allowed'
                                  : 'bg-white text-slate-900 border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#059669]'
                              }`}
                            />
                          </div>
                        </div>

                        {sem1Logs.length > 0 && (
                          <div className="pt-3 border-t border-slate-200/60">
                            <p className="text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5">
                              <History className="w-3.5 h-3.5" /> Histori Perubahan Semester 1
                            </p>
                            <div className="space-y-1.5 max-h-24 overflow-y-auto text-[11px] text-slate-600">
                              {sem1Logs.slice(0, 3).map((l) => (
                                <div
                                  key={l.log_id}
                                  className="bg-white p-2 rounded-lg border border-slate-100"
                                >
                                  <strong>{l.aksi}</strong> · {formatDateTimeID(l.created_at)}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* PANEL REALISASI SEMESTER 2 (Hanya muncul jika dipilih Semester 2) */}
                      {selectedSemester === 2 && (
                        <div className="p-5 rounded-2xl bg-[#F4F9F7] border border-indigo-200/80 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h4 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                                <span>Realisasi Semester 2 — TA {activePeriode.tahun}</span>
                                {isSem2Locked && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                                    <Lock className="w-3 h-3" /> Terkunci
                                  </span>
                                )}
                              </h4>
                              <p className="text-xs text-slate-500">
                                Periode Pelaporan: Juli – Desember {activePeriode.tahun}
                              </p>
                            </div>
                            <StatusIndicator
                              status={effectiveRow?.sem2.status_verifikasi || 'Belum Diisi'}
                            />
                          </div>

                          {effectiveRow?.sem2.catatan_verifikator && (
                            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                              <strong>Catatan Verifikator Realisasi Semester 2:</strong>{' '}
                              {effectiveRow.sem2.catatan_verifikator}
                            </div>
                          )}

                          <div className="space-y-3.5 pt-1">
                            <div>
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <label className="block text-xs font-semibold text-slate-700">
                                  Nominal Realisasi Semester 2 (Rp) <span className="text-rose-600">*</span>
                                </label>
                                <span className="text-[10.5px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                                  Diperbolehkan mengisi &quot;0&quot;
                                </span>
                              </div>
                              <div className="relative">
                                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                                  Rp
                                </span>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  disabled={isSem2Locked}
                                  value={
                                    realisasiSem2Touched || realisasiSem2 > 0
                                      ? formatNumber(realisasiSem2)
                                      : ''
                                  }
                                  onChange={(e) => {
                                    const raw = e.target.value.trim();
                                    setRealisasiSem2Touched(raw !== '');
                                    setRealisasiSem2(parseNumericInput(raw));
                                  }}
                                  placeholder="0"
                                  className={`w-full pl-10 pr-4 py-2.5 text-base font-mono-tabular font-bold rounded-xl border ${
                                    isSem2Locked
                                      ? 'bg-slate-100 text-slate-600 border-slate-200 cursor-not-allowed'
                                      : 'bg-white text-slate-900 border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600'
                                  }`}
                                />
                              </div>
                              <div className="flex justify-between text-xs text-slate-500 mt-1.5">
                                <span>
                                  Terbilang:{' '}
                                  <strong className="text-slate-800">
                                    {formatRupiah(realisasiSem2)}
                                  </strong>
                                </span>
                                <span className="font-mono-tabular font-bold text-indigo-700">
                                  Capaian S2:{' '}
                                  {effectiveAlokasiForSem2 > 0
                                    ? `${((realisasiSem2 / effectiveAlokasiForSem2) * 100).toFixed(1)}%`
                                    : '0%'}
                                </span>
                              </div>
                            </div>

                            {/* Kolom Rincian Realisasi Semester 2 */}
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Rincian Realisasi Semester 2
                              </label>
                              <textarea
                                rows={3}
                                disabled={isSem2Locked}
                                value={rincianRealisasiSem2}
                                onChange={(e) => setRincianRealisasiSem2(e.target.value)}
                                placeholder="Ketik rincian realisasi Semester 2 (misal: Penyaluran tahap II pada Juli-Desember untuk 125 KPM telah selesai dilaksanakan)..."
                                className={`w-full px-3.5 py-2 text-xs rounded-xl border leading-relaxed ${
                                  isSem2Locked
                                    ? 'bg-slate-100 text-slate-600 border-slate-200 cursor-not-allowed'
                                    : 'bg-white text-slate-900 border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-600'
                                }`}
                              />
                            </div>
                          </div>

                          {sem2Logs.length > 0 && (
                            <div className="pt-3 border-t border-slate-200/60">
                              <p className="text-xs font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5">
                                <History className="w-3.5 h-3.5" /> Histori Perubahan Realisasi Semester 2
                              </p>
                              <div className="space-y-1.5 max-h-24 overflow-y-auto text-[11px] text-slate-600">
                                {sem2Logs.slice(0, 3).map((l) => (
                                  <div
                                    key={l.log_id}
                                    className="bg-white p-2 rounded-lg border border-slate-100"
                                  >
                                    <strong>{l.aksi}</strong> · {formatDateTimeID(l.created_at)}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* REALISASI FINAL (PENJUMLAHAN SEMESTER 1 DAN SEMESTER 2) & PERHITUNGAN SISA PAGU ANGGARAN */}
                    {selectedSemester === 2 && (() => {
                      const paguPerubahanAcuan =
                        showAnggaranPerubahan && isAlokasiPerubahanFilled
                          ? alokasiAnggaranPerubahan
                          : alokasiAnggaran;
                      const realisasiFinal = realisasiSem1 + realisasiSem2;
                      const capaianFinalPersen =
                        paguPerubahanAcuan > 0
                          ? ((realisasiFinal / paguPerubahanAcuan) * 100).toFixed(1)
                          : '0.0';
                      const sisaPagu = paguPerubahanAcuan - realisasiFinal;
                      const isNegative = sisaPagu < 0;

                      return (
                        <div className="space-y-4">
                          {/* KOTAK REALISASI FINAL (PENJUMLAHAN SEMESTER 1 + SEMESTER 2) */}
                          <div className="p-5 rounded-2xl bg-indigo-50/70 border-2 border-indigo-200/90 space-y-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-indigo-200/70">
                              <div className="flex items-center gap-2">
                                <Sparkles className="w-4 h-4 text-indigo-600" />
                                <div>
                                  <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                                    Realisasi Final — TA {activePeriode.tahun} (Penjumlahan Semester 1 + Semester 2)
                                  </h4>
                                  <p className="text-[11px] text-slate-600">
                                    Rumus Otomatis:{' '}
                                    <strong>
                                      Realisasi Semester 1 + Realisasi Semester 2
                                    </strong>
                                  </p>
                                </div>
                              </div>
                              <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg border bg-indigo-100 text-indigo-800 border-indigo-200">
                                Capaian Realisasi Final: {capaianFinalPersen}%
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div className="p-3.5 rounded-xl bg-white border border-indigo-100">
                                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  Realisasi Semester 1 (Jan – Jun)
                                </span>
                                <p className="text-sm font-mono-tabular font-bold text-[#059669] mt-1">
                                  {formatRupiah(realisasiSem1)}
                                </p>
                              </div>

                              <div className="p-3.5 rounded-xl bg-white border border-indigo-100">
                                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  Realisasi Semester 2 (Jul – Des)
                                </span>
                                <p className="text-sm font-mono-tabular font-bold text-indigo-700 mt-1">
                                  + {formatRupiah(realisasiSem2)}
                                </p>
                              </div>

                              <div className="p-3.5 rounded-xl bg-indigo-600 text-white border border-indigo-700 shadow-2xs">
                                <span className="block text-[10px] font-extrabold uppercase tracking-wider text-indigo-100">
                                  Total Realisasi Final (S1 + S2)
                                </span>
                                <p className="text-base font-mono-tabular font-extrabold mt-0.5">
                                  {formatRupiah(realisasiFinal)}
                                </p>
                                <span className="block text-[10px] text-indigo-100 mt-0.5">
                                  Penjumlahan Semester 1 & Semester 2
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* PERHITUNGAN SISA PAGU ANGGARAN */}
                          <div
                            className={`p-5 rounded-2xl border-2 space-y-3.5 ${
                              isNegative
                                ? 'bg-rose-50/70 border-rose-200'
                                : 'bg-emerald-50/60 border-emerald-200/90'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                              <div className="flex items-center gap-2">
                                <Wallet
                                  className={`w-4 h-4 ${
                                    isNegative ? 'text-rose-600' : 'text-emerald-600'
                                  }`}
                                />
                                <div>
                                  <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                                    Perhitungan Sisa Pagu Anggaran
                                  </h4>
                                  <p className="text-[11px] text-slate-600">
                                    Rumus:{' '}
                                    <strong>
                                      Alokasi Pagu Anggaran Perubahan − Realisasi Final (Semester 1 + Semester 2)
                                    </strong>
                                  </p>
                                </div>
                              </div>
                              <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg border bg-indigo-100/80 text-indigo-800 border-indigo-200">
                                Acuan Pagu: Alokasi Pagu Anggaran Perubahan
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div className="p-3.5 rounded-xl bg-white border border-slate-200/80">
                                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  1. Alokasi Pagu Anggaran Perubahan
                                </span>
                                <p className="text-sm font-mono-tabular font-extrabold text-slate-900 mt-1">
                                  {formatRupiah(paguPerubahanAcuan)}
                                </p>
                                {!(showAnggaranPerubahan && isAlokasiPerubahanFilled) && (
                                  <span className="block text-[10px] text-slate-500 mt-0.5">
                                    (Menggunakan Pagu Murni karena Perubahan belum dibuka)
                                  </span>
                                )}
                              </div>

                              <div className="p-3.5 rounded-xl bg-white border border-slate-200/80">
                                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  2. Pengurang Realisasi Final (S1 + S2)
                                </span>
                                <p className="text-sm font-mono-tabular font-bold text-indigo-700 mt-1">
                                  − {formatRupiah(realisasiFinal)}
                                </p>
                                <span className="block text-[10px] text-slate-500 mt-0.5">
                                  Sem 1 ({formatRupiah(realisasiSem1)}) + Sem 2 ({formatRupiah(realisasiSem2)})
                                </span>
                              </div>

                              <div
                                className={`p-3.5 rounded-xl border ${
                                  isNegative
                                    ? 'bg-rose-100/80 border-rose-300'
                                    : 'bg-emerald-100/70 border-emerald-300'
                                }`}
                              >
                                <span
                                  className={`block text-[10px] font-extrabold uppercase tracking-wider ${
                                    isNegative ? 'text-rose-800' : 'text-emerald-800'
                                  }`}
                                >
                                  Sisa Pagu Anggaran
                                </span>
                                <p
                                  className={`text-base font-mono-tabular font-extrabold mt-0.5 ${
                                    isNegative ? 'text-rose-700' : 'text-emerald-900'
                                  }`}
                                >
                                  {sisaPagu < 0
                                    ? `- ${formatRupiah(Math.abs(sisaPagu))}`
                                    : formatRupiah(sisaPagu)}
                                </p>
                                <span className="block text-[10px] font-semibold text-slate-600 mt-0.5">
                                  Alokasi Pagu Anggaran Perubahan − Realisasi Final
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </motion.div>
                )}
              </AnimatePresence>
              </fieldset>
            </div>

            {/* Footer Popout Modal (Ergonomis & Thumb-Friendly di Mobile) */}
            <div className="px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] sm:px-6 sm:py-4 bg-[#F4F9F7] border-t border-slate-200/80 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 shrink-0">
              <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                {currentStep > 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentStep((prev) => (prev - 1) as 1 | 2 | 3 | 4)}
                    className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Sebelumnya</span>
                  </button>
                ) : (
                  <div className="sm:hidden" />
                )}
                {currentStep < 4 && (
                  <button
                    type="button"
                    onClick={() => setCurrentStep((prev) => (prev + 1) as 1 | 2 | 3 | 4)}
                    disabled={Boolean(duplicateRowMatch)}
                    className={`min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl transition-colors ${
                      currentStep === 1 ? 'col-span-2 sm:col-span-1' : ''
                    } ${
                      duplicateRowMatch
                        ? 'text-slate-400 bg-slate-100 border border-slate-200 cursor-not-allowed'
                        : 'text-[#059669] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 cursor-pointer'
                    }`}
                  >
                    <span>Langkah Selanjutnya</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
                {duplicateRowMatch && (
                  <span className="w-full sm:w-auto text-center text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-xl">
                    Duplikat Sub Kegiatan — Pilih Sub Kegiatan Lain
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    clearModalDraft();
                    onClose();
                  }}
                  className="hidden sm:inline-block px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  {isActiveSemesterLocked ? 'Tutup' : 'Batal'}
                </button>
                {isActiveSemesterLocked ? (
                  <div className="w-full sm:w-auto justify-center inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl">
                    <Lock className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Terkunci — Terverifikasi (Sem {selectedSemester})</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      disabled={Boolean(duplicateRowMatch)}
                      onClick={() =>
                        triggerSave(
                          selectedSemester === 1
                            ? 'draft'
                            : !isSem1Locked
                            ? 'draft'
                            : 'none',
                          selectedSemester === 2 ? 'draft' : 'none',
                          true
                        )
                      }
                      className={`min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 text-xs font-semibold rounded-xl transition-colors ${
                        duplicateRowMatch
                          ? 'text-slate-400 bg-slate-100 border border-slate-200 cursor-not-allowed'
                          : 'text-[#047857] bg-white border border-emerald-200 hover:bg-emerald-50 cursor-pointer'
                      }`}
                    >
                      <Save className="w-4 h-4 shrink-0" />
                      <span className="sm:hidden">Simpan Draft</span>
                      <span className="hidden sm:inline">
                        {selectedSemester === 1
                          ? 'Simpan Draft (Semester 1)'
                          : 'Simpan Draft (Semester 1 & 2)'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(duplicateRowMatch)}
                      onClick={() =>
                        triggerSave(
                          selectedSemester === 1
                            ? 'submit'
                            : !isSem1Locked
                            ? effectiveRow?.sem1.status_verifikasi === 'Menunggu Verifikasi'
                              ? 'submit'
                              : 'draft'
                            : 'none',
                          selectedSemester === 2 ? 'submit' : 'none',
                          true
                        )
                      }
                      className={`min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 sm:px-5 py-2.5 text-xs font-semibold rounded-xl transition-all ${
                        duplicateRowMatch
                          ? 'text-slate-400 bg-slate-200 cursor-not-allowed'
                          : 'text-white bg-gradient-to-r from-[#059669] to-[#047857] hover:from-[#047857] hover:to-[#065F46] shadow-[0_6px_16px_-4px_rgba(5,150,105,0.45)] cursor-pointer'
                      }`}
                    >
                      <Send className="w-4 h-4 shrink-0" />
                      <span className="sm:hidden">Kirim Sem {selectedSemester}</span>
                      <span className="hidden sm:inline">
                        Simpan & Kirim Verifikasi Semester {selectedSemester}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
