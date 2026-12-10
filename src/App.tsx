/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  LayoutGrid,
  Layers,
  ShieldCheck,
  FileSpreadsheet,
  CalendarCog,
  History,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  Bell,
  ChevronDown,
  LogOut,
  Users,
  Calendar,
  BookOpen,
  Info,
  Landmark,
} from 'lucide-react';
import {
  AuditLog,
  AuthUser,
  EnrichedMatrixRow,
  KodeSipdItem,
  NavTab,
  OPD,
  PeriodePelaporan,
  SemesterNumber,
  SifatBantuan,
} from './types/oppkpke';
import { DatabaseService } from './services/databaseService';
import { DashboardView } from './components/DashboardView';
import { MatriksTableView } from './components/MatriksTableView';
import { VerificationView } from './components/VerificationView';
import { RekapitulasiOpdView } from './components/RekapitulasiOpdView';
import { ReportsExportView } from './components/ReportsExportView';
import { SystemGovernanceView } from './components/SystemGovernanceView';
import { UserManagementView } from './components/UserManagementView';
import { KodeSipdView } from './components/KodeSipdView';
import { InformationView } from './components/InformationView';
import { LoginView } from './components/LoginView';
import { MatrixInputModal } from './components/MatrixInputModal';
import { LiveChatWidget } from './components/LiveChatWidget';
import { LiveChatService } from './services/liveChatService';
import { DashboardSkeleton } from './components/ui/SkeletonLoader';
import {
  BloraShieldLogo,
  DefaultProfileAvatar,
  SidebarMonumentSilhouette,
} from './components/ui/BloraVisuals';
import { ParsedExcelBaseRow } from './utils/excelService';
import { formatDateTimeID, formatRupiahCompact } from './utils/formatters';
import { auth, onAuthStateChanged, User } from './firebase';

interface ToastMessage {
  id: string;
  type: 'success' | 'error';
  text: string;
}

const FALLBACK_EMPTY_OPD: OPD = {
  opd_id: 'opd-none',
  kode_opd: '-',
  nama_opd: 'Belum Ada Instansi / OPD',
  singkatan: 'BELUM ADA OPD',
  kategori: 'OPD/Dinas/Badan',
  kepala_opd: '-',
};

const FALLBACK_DEFAULT_PERIODE: PeriodePelaporan = {
  periode_id: 'per-2026',
  tahun: 2026,
  nama_periode: 'Tahun Anggaran 2026',
  semester_1_buka: true,
  semester_2_buka: true,
  batas_semester_1: '2026-07-15',
  batas_semester_2: '2027-01-15',
  is_active: true,
  updated_at: '2026-01-01T00:00:00.000Z',
};

export default function App() {
  const [refreshTick, setRefreshTick] = useState(0);
  const allUsers = useMemo(() => DatabaseService.getUsersList(), [refreshTick]);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() =>
    DatabaseService.getCurrentSessionUser()
  );
  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);

  // State Database Utama
  const [periodes, setPeriodes] = useState<PeriodePelaporan[]>(() =>
    DatabaseService.getPeriodeList()
  );
  const allOpds: OPD[] = useMemo(() => DatabaseService.getOpdList(), [refreshTick]);
  const [activePeriodeId, setActivePeriodeId] = useState<string>(() => {
    const list = DatabaseService.getPeriodeList();
    const active = list.find((p) => p.is_active) || list[0] || FALLBACK_DEFAULT_PERIODE;
    return active.periode_id;
  });
  const [selectedSemesterFilter, setSelectedSemesterFilter] = useState<
    'S1' | 'S2' | 'TAHUNAN'
  >('S1');

  // Navigasi & State Popout Modal Input Matriks
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [isInputModalOpen, setIsInputModalOpen] = useState(false);
  const [editingMatrixRow, setEditingMatrixRow] = useState<EnrichedMatrixRow | null>(null);
  const [prefillSipdItem, setPrefillSipdItem] = useState<KodeSipdItem | null>(null);
  const [matriksInitialOpdFilter, setMatriksInitialOpdFilter] = useState<string | null>(null);

  // State UI (Sidebar Show/Hide, Dropdown Profil, Dropdown Notifikasi, Skeleton, Toast)
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [hoveredNavId, setHoveredNavId] = useState<NavTab | null>(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [clearedNotifIds, setClearedNotifIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('e_oppkpke_blora_cleared_notifs_v2');
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const notifContainerRef = useRef<HTMLDivElement | null>(null);
  const notifMobileButtonRef = useRef<HTMLButtonElement | null>(null);
  const [isLoadingView, setIsLoadingView] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Listener autentikasi Firebase & langganan real-time Firestore (onSnapshot) lintas sesi/perangkat
  useEffect(() => {
    const handleRealtimeRefresh = () => {
      setPeriodes(DatabaseService.getPeriodeList());
      setRefreshTick((t) => t + 1);
      setCurrentUser((prev) => {
        if (!prev) return null;
        const latestUsers = DatabaseService.getUsersList();
        const updatedSelf = latestUsers.find(
          (u) =>
            u.user_id === prev.user_id ||
            u.username.toLowerCase() === prev.username.toLowerCase()
        );
        if (updatedSelf) {
          const hasChanged =
            updatedSelf.display_name !== prev.display_name ||
            updatedSelf.instansi_label !== prev.instansi_label ||
            updatedSelf.instansi_lengkap !== prev.instansi_lengkap ||
            updatedSelf.opd_id !== prev.opd_id ||
            updatedSelf.role !== prev.role ||
            updatedSelf.email !== prev.email;
          if (hasChanged) {
            DatabaseService.setSessionUser(updatedSelf);
            return updatedSelf;
          }
          return prev;
        }
        return prev;
      });
    };

    let activeUid: string | null = auth.currentUser?.uid || null;
    let unsubFirestore = DatabaseService.subscribeToFirestore(handleRealtimeRefresh);

    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      const nextUid = fbUser?.uid || null;
      if (nextUid && nextUid !== activeUid) {
        activeUid = nextUid;
        unsubFirestore();
        unsubFirestore = DatabaseService.subscribeToFirestore(handleRealtimeRefresh);
      } else {
        activeUid = nextUid;
      }
    });

    return () => {
      unsubAuth();
      unsubFirestore();
    };
  }, []);

  const activeSemesterNum: 1 | 2 = selectedSemesterFilter === 'S2' ? 2 : 1;

  const showToast = (type: 'success' | 'error', text: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  };

  const activePeriode = useMemo(() => {
    return (
      periodes.find((p) => p.periode_id === activePeriodeId) ||
      periodes[0] ||
      FALLBACK_DEFAULT_PERIODE
    );
  }, [periodes, activePeriodeId]);

  const userRole = currentUser?.role || 'OPD';

  const activeOpd = useMemo(() => {
    if (currentUser?.opd_id) {
      const matched = allOpds.find((o) => o.opd_id === currentUser.opd_id);
      if (matched) return matched;
      return {
        opd_id: currentUser.opd_id,
        kode_opd: '1.00.01',
        nama_opd: currentUser.instansi_lengkap || currentUser.display_name,
        singkatan: currentUser.instansi_label || currentUser.username.toUpperCase(),
        kategori: currentUser.kategori || 'OPD/Dinas/Badan',
        kepala_opd: `Kepala ${currentUser.instansi_lengkap || currentUser.display_name}`,
      };
    }
    return allOpds[0] || FALLBACK_EMPTY_OPD;
  }, [allOpds, currentUser]);

  // Seluruh baris untuk keperluan rekapitulasi lintas OPD pada Dashboard
  const allRowsForRecap: EnrichedMatrixRow[] = useMemo(() => {
    return DatabaseService.getEnrichedMatrixRows(activePeriode.periode_id);
  }, [activePeriode.periode_id, refreshTick]);

  // Baris matriks sesuai hak akses pengguna yang sedang login
  const enrichedRows: EnrichedMatrixRow[] = useMemo(() => {
    const opdFilter = userRole === 'OPD' ? activeOpd.opd_id : undefined;
    return DatabaseService.getEnrichedMatrixRows(activePeriode.periode_id, opdFilter);
  }, [activePeriode.periode_id, userRole, activeOpd.opd_id, refreshTick]);

  // Pastikan baris yang sedang diedit selalu merujuk ke versi terbaru dari database
  const latestEditingMatrixRow: EnrichedMatrixRow | null = useMemo(() => {
    if (!editingMatrixRow) return null;
    return (
      enrichedRows.find((r) => r.matrix_id === editingMatrixRow.matrix_id) ||
      allRowsForRecap.find((r) => r.matrix_id === editingMatrixRow.matrix_id) ||
      editingMatrixRow
    );
  }, [editingMatrixRow, enrichedRows, allRowsForRecap]);

  const auditLogs: AuditLog[] = useMemo(() => {
    const logs = DatabaseService.getAuditLogs();
    if (userRole === 'OPD') {
      return logs.filter((l) => l.opd_id === activeOpd.opd_id || l.opd_id === 'ALL');
    }
    return logs;
  }, [userRole, activeOpd.opd_id, refreshTick]);

  const visibleNotifLogs = useMemo(() => {
    const clearedSet = new Set(clearedNotifIds);
    return auditLogs.filter((l) => !clearedSet.has(l.log_id));
  }, [auditLogs, clearedNotifIds]);

  const unreadNotifCount = visibleNotifLogs.length;

  const markVisibleNotificationsCleared = useCallback(() => {
    if (auditLogs.length === 0) return;
    const allIds = auditLogs.map((l) => l.log_id);
    setClearedNotifIds((prev) => {
      const merged = Array.from(new Set([...prev, ...allIds]));
      try {
        localStorage.setItem('e_oppkpke_blora_cleared_notifs_v2', JSON.stringify(merged));
      } catch {
        // ignore storage error
      }
      return merged;
    });
  }, [auditLogs]);

  const handleCloseAndClearNotifMenu = useCallback(() => {
    setNotifMenuOpen(false);
    markVisibleNotificationsCleared();
  }, [markVisibleNotificationsCleared]);

  const handleToggleNotifMenu = () => {
    setProfileMenuOpen(false);
    if (notifMenuOpen) {
      handleCloseAndClearNotifMenu();
    } else {
      setNotifMenuOpen(true);
    }
  };

  // Ketika popup notifikasi terbuka dan user klik di luar popup, otomatis tutup popup serta hapus log & bubble
  useEffect(() => {
    if (!notifMenuOpen) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (notifContainerRef.current && notifContainerRef.current.contains(target)) {
        return;
      }
      if (notifMobileButtonRef.current && notifMobileButtonRef.current.contains(target)) {
        return;
      }
      handleCloseAndClearNotifMenu();
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [notifMenuOpen, handleCloseAndClearNotifMenu]);

  const triggerSmoothReload = (callback: () => void) => {
    setIsLoadingView(true);
    callback();
    setTimeout(() => {
      setIsLoadingView(false);
    }, 240);
  };

  const handleSelectTab = (nextTab: NavTab) => {
    if (nextTab === activeTab) return;
    setProfileMenuOpen(false);
    if (notifMenuOpen) {
      handleCloseAndClearNotifMenu();
    }
    setIsLoadingView(true);
    setActiveTab(nextTab);
    setTimeout(() => {
      setIsLoadingView(false);
    }, 240);
  };

  // Handlers Autentikasi Login & Logout
  const handleLoginCredentials = (username: string, password: string) => {
    const res = DatabaseService.authenticateUser(username, password);
    if (res.success && res.user) {
      setCurrentUser(res.user);
      setActiveTab('dashboard');
      showToast('success', res.message);
    }
    return { success: res.success, message: res.message };
  };

  const handleQuickDemoLogin = (user: AuthUser) => {
    const res = DatabaseService.authenticateUser(user.username, user.password_hint);
    const activeUser = res.user || user;
    DatabaseService.setSessionUser(activeUser);
    triggerSmoothReload(() => {
      setCurrentUser(activeUser);
      setActiveTab('dashboard');
    });
    showToast('success', `Masuk sebagai ${activeUser.display_name} (${activeUser.instansi_label}).`);
  };

  const handleLogout = () => {
    if (currentUser) {
      void LiveChatService.upsertPresence(currentUser, activeOpd, false);
    }
    DatabaseService.setSessionUser(null);
    setProfileMenuOpen(false);
    setNotifMenuOpen(false);
    setCurrentUser(null);
    showToast('success', 'Anda telah keluar dari sistem OPTIMIS.');
  };

  // Handler Buka Popout Modal Input / Edit Data Matriks
  const handleOpenInputModal = (row: EnrichedMatrixRow | null) => {
    setEditingMatrixRow(row);
    setPrefillSipdItem(null);
    setIsInputModalOpen(true);
  };

  const handleUseSipdInMatrix = (sipdItem: KodeSipdItem) => {
    setEditingMatrixRow(null);
    setPrefillSipdItem(sipdItem);
    setIsInputModalOpen(true);
    showToast(
      'success',
      `Kode SIPD "${sipdItem.kode_sub_kegiatan}" dimuat ke Formulir Input Matriks.`
    );
  };

  const handleSaveMatrixModal = (params: {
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
  }): boolean => {
    const actorName = currentUser?.display_name || `Operator ${activeOpd.singkatan}`;
    const res = DatabaseService.saveOpdMatrixAndRealisasi({
      ...params,
      userRole,
      userName: actorName,
      isAutosave: false,
    });
    setRefreshTick((t) => t + 1);
    showToast(res.success ? 'success' : 'error', res.message);
    return res.success;
  };

  const handleVerifySemester = (params: {
    matrix_id: string;
    semester: SemesterNumber;
    decision: 'Terverifikasi' | 'Perlu Perbaikan' | 'Menunggu Verifikasi';
    catatan_verifikator: string;
  }) => {
    const res = DatabaseService.verifySemester({
      ...params,
      verifierName: currentUser?.display_name || 'Tim Verifikasi Bapperida Blora',
    });
    setRefreshTick((t) => t + 1);
    showToast(res.success ? 'success' : 'error', res.message);
  };

  const handleImportExcelRows = (parsedRows: ParsedExcelBaseRow[]) => {
    const { importedCount } = DatabaseService.importBaseMatrixFromExcel(
      activePeriode.periode_id,
      parsedRows,
      currentUser?.display_name || 'Operator Sistem',
      userRole === 'OPD' ? activeOpd.opd_id : undefined
    );
    setRefreshTick((t) => t + 1);
    showToast(
      'success',
      `Berhasil mengimpor ${importedCount} baris program/kegiatan dari Excel.`
    );
  };

  const handleUpdatePeriodeSettings = (
    periodeId: string,
    updates: Partial<
      Pick<
        PeriodePelaporan,
        'semester_1_buka' | 'semester_2_buka' | 'batas_semester_1' | 'batas_semester_2'
      >
    >
  ) => {
    const updatedList = DatabaseService.updatePeriodeSettings(
      periodeId,
      updates,
      currentUser?.display_name || 'Admin Bapperida Blora'
    );
    setPeriodes(updatedList);
    setRefreshTick((t) => t + 1);
    showToast('success', 'Pengaturan periode pelaporan semester berhasil diperbarui.');
  };

  const handleCreateNewYear = (tahunBaru: number, copyFromPeriodeId: string | null) => {
    const res = DatabaseService.createNewYearPeriode(
      tahunBaru,
      copyFromPeriodeId,
      currentUser?.display_name || 'Admin Bapperida Blora'
    );
    if (res.success && res.periode) {
      setPeriodes(DatabaseService.getPeriodeList());
      setActivePeriodeId(res.periode.periode_id);
      setRefreshTick((t) => t + 1);
      showToast('success', res.message);
    } else {
      showToast('error', res.message);
    }
  };

  const handleResetDatabase = () => {
    DatabaseService.resetToSeedData();
    setPeriodes(DatabaseService.getPeriodeList());
    setActivePeriodeId('per-2026');
    setRefreshTick((t) => t + 1);
    showToast('success', 'Database berhasil dikembalikan ke data awal Kabupaten Blora.');
  };

  const todayFormatted = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(new Date());
    } catch {
      return `TA ${activePeriode.tahun}`;
    }
  }, [activePeriode.tahun]);

  const sidebarQuotaStats = useMemo(() => {
    const totalPagu = enrichedRows.reduce((acc, r) => {
      const pagu =
        (Number(r.alokasi_anggaran_perubahan) || 0) > 0
          ? Number(r.alokasi_anggaran_perubahan) || 0
          : Number(r.alokasi_anggaran) || 0;
      return acc + pagu;
    }, 0);
    const totalRealisasi = enrichedRows.reduce((acc, r) => {
      if (activeSemesterNum === 1) return acc + (Number(r.sem1.realisasi) || 0);
      return acc + (Number(r.sem1.realisasi) || 0) + (Number(r.sem2.realisasi) || 0);
    }, 0);
    const pct = totalPagu > 0 ? Math.min(100, Math.round((totalRealisasi / totalPagu) * 100)) : 0;
    return { totalPagu, totalRealisasi, pct };
  }, [enrichedRows, activeSemesterNum]);

  // Apabila belum login, tampilkan halaman LoginView
  if (!currentUser) {
    return (
      <>
        <LoginView
          users={allUsers}
          onLoginCredentials={handleLoginCredentials}
          onQuickDemoLogin={handleQuickDemoLogin}
        />
        {/* Toast pada layar login */}
        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
          <AnimatePresence>
            {toasts.map((t) => (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                className="pointer-events-auto flex items-start gap-2.5 p-4 rounded-2xl bg-white border border-slate-200 shadow-lg text-xs font-medium text-slate-900"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{t.text}</span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </>
    );
  }

  // Urutan Menu Sesuai Instruksi:
  // 1. Dashboard, 2. Data Matriks, 3. Verifikasi, 4. Laporan, 5. Pengaturan Periode, 6. Riwayat & Audit Log, 7. Kode SIPD (di atas Manajemen User), 8. Manajemen User
  const sidebarNavItems: {
    id: NavTab;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      shortLabel: 'Dashboard',
      icon: <LayoutGrid className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'matriks',
      label: 'Data Matriks',
      shortLabel: 'Matriks',
      icon: <Layers className="w-5 h-5 shrink-0" />,
    },
    ...(userRole === 'ADMIN'
      ? [
          {
            id: 'verifikasi' as NavTab,
            label: 'Verifikasi',
            shortLabel: 'Verifikasi',
            icon: <ShieldCheck className="w-5 h-5 shrink-0" />,
          },
          {
            id: 'rekapitulasi-opd' as NavTab,
            label: 'Rekapitulasi per OPD',
            shortLabel: 'Rekap OPD',
            icon: <Landmark className="w-5 h-5 shrink-0" />,
          },
        ]
      : []),
    {
      id: 'laporan-export',
      label: 'Laporan',
      shortLabel: 'Laporan',
      icon: <FileSpreadsheet className="w-5 h-5 shrink-0" />,
    },
    ...(userRole === 'ADMIN'
      ? [
          {
            id: 'pengaturan-periode' as NavTab,
            label: 'Pengaturan Periode',
            shortLabel: 'Periode',
            icon: <CalendarCog className="w-5 h-5 shrink-0" />,
          },
        ]
      : []),
    {
      id: 'audit-log',
      label: 'Riwayat',
      shortLabel: 'Riwayat',
      icon: <History className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'kode-sipd',
      label: 'Kode SIPD',
      shortLabel: 'Kode SIPD',
      icon: <BookOpen className="w-5 h-5 shrink-0" />,
    },
    ...(userRole === 'ADMIN'
      ? [
          {
            id: 'manajemen-user' as NavTab,
            label: 'Manajemen User',
            shortLabel: 'User',
            icon: <Users className="w-5 h-5 shrink-0" />,
          },
        ]
      : []),
    {
      id: 'informasi',
      label: 'Informasi',
      shortLabel: 'Informasi',
      icon: <Info className="w-5 h-5 shrink-0" />,
    },
  ];

  const pageHeadingTitle = (() => {
    const menuLabel = (() => {
      if (activeTab === 'dashboard') return 'Dashboard';
      if (activeTab === 'matriks') return 'Data Matriks';
      if (activeTab === 'verifikasi') return 'Verifikasi';
      if (activeTab === 'rekapitulasi-opd') return 'Rekapitulasi per OPD';
      if (activeTab === 'laporan-export') return 'Laporan';
      if (activeTab === 'pengaturan-periode') return 'Pengaturan Periode';
      if (activeTab === 'audit-log') return 'Riwayat';
      if (activeTab === 'kode-sipd') return 'Kode SIPD';
      if (activeTab === 'manajemen-user') return 'Manajemen User';
      if (activeTab === 'informasi') return 'Informasi';
      return 'Dashboard';
    })();

    if (userRole === 'OPD') {
      return `${menuLabel} — ${activeOpd.nama_opd}`;
    }
    return menuLabel;
  })();

  const handleToggleSidebar = () => {
    setSidebarExpanded((prev) => !prev);
  };

  return (
    <div className="relative min-h-screen w-full bg-[#F7FAF9] md:bg-transparent text-slate-900 flex selection:bg-emerald-200 selection:text-emerald-950">
      {/* Continuous Deep Forest Emerald Frame Backdrop (Menyatu tanpa garis sambungan di belakang sidebar & bezel panel utama) */}
      <div
        aria-hidden="true"
        className="hidden md:block fixed inset-0 crm-sidebar-surface pointer-events-none z-0"
      />

      {/* LEFT SIDEBAR (Transparent over Deep Forest Backdrop dengan Seamless Concave-Cutout Active Selection) */}
      <aside
        className={`hidden md:flex fixed top-0 bottom-0 left-0 z-30 h-screen flex-col justify-between transition-all duration-200 ease-out overflow-visible shrink-0 ${
          sidebarExpanded ? 'w-64' : 'w-20'
        }`}
      >
        {/* Siluet Halus Tugu Blora bernuansa Emerald di latar belakang bawah sidebar */}
        {sidebarExpanded && (
          <div className="absolute bottom-36 inset-x-0 pointer-events-none overflow-hidden">
            <SidebarMonumentSilhouette />
          </div>
        )}

        {/* Bagian Atas Sidebar: Brand Lockup + Toggle Circle + Menu Navigasi */}
        <div
          className={`relative z-10 flex flex-col flex-1 min-h-0 ${
            sidebarExpanded ? 'pt-5 w-64' : 'pt-5 w-20'
          }`}
        >
          {/* Identitas Logo Pemkab Blora & OPTIMIS + Tombol Collapse Bulat (Identik Screenshot) */}
          <div
            className={`flex items-center shrink-0 mb-2 ${
              sidebarExpanded ? 'justify-between gap-2 px-5' : 'flex-col gap-3 px-2.5'
            }`}
            title="OPTIMIS (Optimalisasi Pengentasan Kemiskinan)"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-white/95 p-1 flex items-center justify-center shadow-[0_6px_16px_-4px_rgba(0,0,0,0.35)] shrink-0">
                <BloraShieldLogo className="w-full h-full" />
              </div>
              {sidebarExpanded && (
                <div className="min-w-0">
                  <p className="text-[15px] font-extrabold tracking-tight text-white leading-tight truncate">
                    OPTIMIS
                  </p>
                  <p
                    className="text-[10.5px] font-medium text-emerald-200/75 leading-snug line-clamp-1"
                    title="Optimalisasi Pengentasan Kemiskinan"
                  >
                    Kabupaten Blora
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleToggleSidebar}
              title={sidebarExpanded ? 'Sembunyikan Sidebar' : 'Tampilkan Sidebar'}
              aria-label="Toggle Sidebar"
              className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-emerald-100 hover:text-white flex items-center justify-center transition-all cursor-pointer shrink-0"
            >
              {sidebarExpanded ? (
                <ChevronLeft className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {/* Daftar Menu Navigasi — Active Selection menyatu dengan panel utama + kurva cekung atas & bawah */}
          <nav
            className={`flex-1 overflow-y-auto no-scrollbar py-6 space-y-2 ${
              sidebarExpanded ? 'pl-4 pr-0' : 'pl-2.5 pr-0'
            }`}
          >
            {sidebarNavItems.map((item) => {
              const isActive = activeTab === item.id;
              const isHovered = hoveredNavId === item.id;
              return (
                <div
                  key={item.id}
                  className={`relative ${isActive ? 'z-20' : 'z-10'}`}
                  onMouseEnter={() => setHoveredNavId(item.id)}
                  onMouseLeave={() => setHoveredNavId(null)}
                >
                  <motion.button
                    type="button"
                    title={sidebarExpanded ? item.label : undefined}
                    onClick={() => handleSelectTab(item.id)}
                    whileHover={{ x: !isActive && sidebarExpanded ? 3 : 0 }}
                    whileTap={{ scale: isActive ? 1 : 0.98 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                    className={`relative flex items-center transition-colors duration-150 cursor-pointer ${
                      sidebarExpanded
                        ? isActive
                          ? 'w-full gap-3 pl-4 pr-5 py-2.5 rounded-l-full text-[13px] font-bold text-[#0A3426]'
                          : 'w-[calc(100%-1rem)] mr-4 gap-3 px-4 py-2.5 rounded-full text-[13px] font-medium text-emerald-50/85 hover:bg-white/[0.10] hover:text-white'
                        : isActive
                        ? 'w-full h-11 justify-center pr-1.5 rounded-l-full text-[#0A3426]'
                        : 'w-11 h-11 mx-auto mr-3 justify-center rounded-full text-emerald-100/80 hover:bg-white/[0.12] hover:text-white'
                    }`}
                  >
                    {/* Seamless Liquid Concave Cutout Selection Surface (Identik Screenshot) */}
                    {isActive && (
                      <motion.div
                        layoutId="sidebarActiveCutout"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-l-full bg-[#F7FAF9] pointer-events-none"
                      >
                        {/* Kurva Cekung Kanan-Atas */}
                        <svg
                          width="20"
                          height="20"
                          viewBox="0 0 20 20"
                          fill="none"
                          aria-hidden="true"
                          className="absolute -top-[20px] right-0 w-[20px] h-[20px] pointer-events-none"
                        >
                          <path d="M20 0 L20 20 L0 20 A20 20 0 0 0 20 0 Z" fill="#F7FAF9" />
                        </svg>
                        {/* Kurva Cekung Kanan-Bawah */}
                        <svg
                          width="20"
                          height="20"
                          viewBox="0 0 20 20"
                          fill="none"
                          aria-hidden="true"
                          className="absolute -bottom-[20px] right-0 w-[20px] h-[20px] pointer-events-none"
                        >
                          <path d="M20 20 L20 0 L0 0 A20 20 0 0 1 20 20 Z" fill="#F7FAF9" />
                        </svg>
                      </motion.div>
                    )}

                    <span
                      className={`relative z-10 flex items-center justify-center shrink-0 transition-colors ${
                        isActive ? 'text-[#0A573F]' : 'text-emerald-200/80'
                      }`}
                    >
                      {item.icon}
                    </span>
                    {sidebarExpanded && (
                      <span className="relative z-10 truncate">{item.label}</span>
                    )}
                  </motion.button>

                  {/* Floating Dark Emerald Tooltip saat Sidebar Di-minimize */}
                  <AnimatePresence>
                    {!sidebarExpanded && isHovered && (
                      <motion.div
                        initial={{ opacity: 0, x: -8, scale: 0.94 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        exit={{ opacity: 0, x: -6, scale: 0.94 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 26 }}
                        className="fixed left-[78px] z-50 px-3 py-1.5 rounded-xl bg-[#07261C] border border-emerald-400/25 text-white text-xs font-semibold shadow-xl whitespace-nowrap pointer-events-none"
                      >
                        {item.label}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Bagian Bawah Sidebar: Mini Ring Capaian + Identitas Akun & Logout (Identik Screenshot) */}
        <div
          className={`relative z-10 shrink-0 ${
            sidebarExpanded ? 'px-4 pb-4 pt-2 space-y-3 w-64' : 'px-2.5 pb-4 pt-2 flex flex-col items-center gap-2.5 w-20'
          }`}
        >
          {/* Mini Ring Capaian Realisasi (Mirip Widget "Q4 quota" di Sidebar Screenshot) */}
          {sidebarExpanded && (
            <button
              type="button"
              onClick={() => handleSelectTab('laporan-export')}
              className="w-full p-3 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.09] flex items-center gap-3 text-left transition-colors cursor-pointer"
              title="Lihat rincian laporan realisasi"
            >
              <div className="relative w-10 h-10 shrink-0 flex items-center justify-center">
                <svg viewBox="0 0 40 40" className="w-10 h-10 -rotate-90">
                  <circle
                    cx="20"
                    cy="20"
                    r="16"
                    fill="none"
                    stroke="rgba(255,255,255,0.14)"
                    strokeWidth="3.5"
                  />
                  <circle
                    cx="20"
                    cy="20"
                    r="16"
                    fill="none"
                    stroke="#34D399"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={100.53}
                    strokeDashoffset={100.53 * (1 - sidebarQuotaStats.pct / 100)}
                  />
                </svg>
                <span className="absolute text-[10px] font-bold font-mono-tabular text-white">
                  {sidebarQuotaStats.pct}%
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white leading-tight truncate">
                  Capaian Sem {activeSemesterNum}
                </p>
                <p className="text-[10.5px] text-emerald-200/80 font-mono-tabular truncate mt-0.5">
                  {formatRupiahCompact(sidebarQuotaStats.totalRealisasi)} /{' '}
                  {formatRupiahCompact(sidebarQuotaStats.totalPagu)}
                </p>
              </div>
            </button>
          )}

          {/* Footer Profil Pengguna + Ikon Logout */}
          <div
            className={`pt-2.5 border-t border-white/10 flex items-center ${
              sidebarExpanded ? 'justify-between gap-2' : 'flex-col gap-2'
            }`}
          >
            <button
              type="button"
              onClick={() => setProfileMenuOpen((prev) => !prev)}
              className={`flex items-center gap-2.5 min-w-0 text-left rounded-xl p-1 -m-1 hover:bg-white/10 transition-colors cursor-pointer ${
                sidebarExpanded ? 'flex-1' : ''
              }`}
              title={`${currentUser.display_name} — ${currentUser.instansi_label}`}
            >
              <DefaultProfileAvatar variant="dark" className="w-8 h-8 rounded-full" />
              {sidebarExpanded && (
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white leading-tight truncate">
                    {currentUser.display_name}
                  </p>
                  <p className="text-[10.5px] text-emerald-200/75 leading-tight truncate">
                    {currentUser.instansi_label}
                  </p>
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Keluar Sistem (Logout)"
              aria-label="Keluar Sistem"
              className="w-8 h-8 rounded-lg text-emerald-200/75 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT VIEWPORT (Panel Terang Berbingkai Melengkung Menyatu dengan Tab Aktif Sidebar) */}
      <div
        className={`relative z-20 flex-1 min-w-0 w-full flex flex-col transition-all duration-200 ease-out md:py-2.5 md:pr-2.5 ${
          sidebarExpanded ? 'md:pl-[255px]' : 'md:pl-[79px]'
        }`}
      >
        <div className="flex-1 flex flex-col bg-[#F7FAF9] md:rounded-[28px] md:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.45)] min-h-screen md:min-h-[calc(100vh-1.25rem)] overflow-x-clip">
        {/* Top Context Header (Compact Mobile App Bar + Clean Alabaster Desktop Bar) */}
        <header className="w-full px-3.5 sm:px-6 lg:px-8 pt-2.5 sm:pt-5 pb-2.5 sm:pb-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-4 border-b border-emerald-950/[0.06] bg-[#F7FAF9]/92 md:rounded-t-[28px] backdrop-blur-md sticky top-0 z-30">
          {/* Baris Identitas & Kontrol Cepat Khusus Layar HP (< md) — Ringkas & Ergonomis */}
          <div className="flex md:hidden items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BloraShieldLogo className="w-8 h-8 shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="text-[15px] font-extrabold tracking-tight text-slate-900 leading-none truncate">
                    OPTIMIS
                  </p>
                  <span className="text-[10px] font-bold text-[#047857] bg-emerald-50 border border-emerald-200/70 px-1.5 py-0.5 rounded-md leading-none shrink-0">
                    {activePeriode.tahun} · S{activeSemesterNum}
                  </span>
                </div>
                <p className="text-[11px] font-medium text-slate-500 leading-tight truncate mt-0.5">
                  {pageHeadingTitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                ref={notifMobileButtonRef}
                type="button"
                onClick={handleToggleNotifMenu}
                className="w-9 h-9 rounded-xl bg-white border border-slate-200/90 shadow-xs flex items-center justify-center text-slate-700 active:scale-95 transition-all cursor-pointer relative"
                aria-label="Notifikasi Aktivitas"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9.5px] font-bold flex items-center justify-center ring-2 ring-[#F7FAF9]">
                    {Math.min(9, unreadNotifCount)}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(!profileMenuOpen);
                  if (notifMenuOpen) {
                    handleCloseAndClearNotifMenu();
                  }
                }}
                className="p-0.5 pr-1.5 rounded-xl bg-white border border-slate-200/90 shadow-xs flex items-center gap-1 active:scale-95 transition-all cursor-pointer"
                aria-label="Menu Akun Pengguna"
              >
                <DefaultProfileAvatar className="w-7.5 h-7.5" />
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>
            </div>
          </div>

          {/* Kiri Atas (Desktop): Tanggal & Judul Menu */}
          <div className="hidden md:block min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-medium">
              <span>{todayFormatted}</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="text-[#047857] font-semibold">
                TA {activePeriode.tahun}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>
                Semester {activeSemesterNum} ({activeSemesterNum === 1 ? 'Jan–Jun' : 'Jul–Des'})
              </span>
            </div>
            <h1
              className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 leading-snug mt-0.5 truncate"
              title={pageHeadingTitle}
            >
              {pageHeadingTitle}
            </h1>
          </div>

          {/* Kanan Atas: Pilihan Tahun/Semester + Lonceng Notifikasi + Akun Pengguna */}
          <div className="flex flex-wrap items-center justify-between md:justify-end gap-2 sm:gap-2.5 shrink-0 w-full lg:w-auto self-end lg:self-center relative">
            <div className="grid grid-cols-2 sm:flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
              <div className="flex items-center justify-between sm:justify-start gap-1.5 bg-white border border-slate-200/90 hover:border-emerald-300 rounded-xl px-2.5 sm:px-3 py-1.5 sm:py-2 shadow-[0_1px_2px_rgba(6,78,59,0.04)] transition-colors">
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                  <span className="text-xs font-medium text-slate-500">Tahun</span>
                </div>
                <select
                  value={activePeriode.periode_id}
                  onChange={(e) =>
                    triggerSmoothReload(() => {
                      setActivePeriodeId(e.target.value);
                    })
                  }
                  className="text-xs font-bold text-slate-900 bg-transparent focus:outline-none cursor-pointer"
                >
                  {periodes.map((p) => (
                    <option key={p.periode_id} value={p.periode_id}>
                      {p.tahun}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between sm:justify-start gap-1.5 bg-white border border-slate-200/90 hover:border-emerald-300 rounded-xl px-2.5 sm:px-3 py-1.5 sm:py-2 shadow-[0_1px_2px_rgba(6,78,59,0.04)] transition-colors">
                <span className="text-xs font-medium text-slate-500">Sem</span>
                <select
                  value={selectedSemesterFilter === 'S2' ? 'S2' : 'S1'}
                  onChange={(e) =>
                    setSelectedSemesterFilter(e.target.value as 'S1' | 'S2')
                  }
                  className="text-xs font-bold text-[#047857] bg-transparent focus:outline-none cursor-pointer truncate"
                >
                  <option value="S1">Semester 1</option>
                  <option value="S2">Semester 2</option>
                </select>
              </div>
            </div>

            <div className="h-6 w-px bg-slate-200/90 hidden md:block mx-0.5" />

            {/* Lonceng Notifikasi */}
            <div ref={notifContainerRef} className="relative">
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.95 }}
                onClick={handleToggleNotifMenu}
                className="hidden md:flex w-10 h-10 rounded-xl bg-white border border-slate-200/90 hover:border-emerald-300 shadow-[0_1px_2px_rgba(6,78,59,0.04)] items-center justify-center text-slate-600 hover:text-[#047857] transition-colors cursor-pointer relative"
                aria-label="Notifikasi Aktivitas"
              >
                <Bell className="w-4.5 h-4.5" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4.5 h-4.5 rounded-full bg-[#059669] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-[#F3F6F5]">
                    {Math.min(9, unreadNotifCount)}
                  </span>
                )}
              </motion.button>

              <AnimatePresence>
                {notifMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.96 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                    className="fixed inset-x-3 top-16 md:absolute md:inset-x-auto md:right-0 md:top-auto md:mt-2 md:w-80 bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-4 z-50 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <span className="text-xs font-bold text-slate-900">
                        Notifikasi Sistem Terbaru
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          handleCloseAndClearNotifMenu();
                          setActiveTab('audit-log');
                        }}
                        className="text-xs font-semibold text-[#059669] hover:underline cursor-pointer"
                      >
                        Lihat Semua
                      </button>
                    </div>
                    <div className="space-y-2.5 max-h-64 overflow-y-auto">
                      {visibleNotifLogs.length === 0 ? (
                        <div className="py-6 px-3 text-center space-y-1.5">
                          <div className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                            <CheckCircle2 className="w-4.5 h-4.5" />
                          </div>
                          <p className="text-xs font-bold text-slate-700">
                            Tidak Ada Notifikasi Baru
                          </p>
                          <p className="text-[11px] text-slate-400 leading-relaxed">
                            Seluruh log notifikasi telah dilihat.
                          </p>
                        </div>
                      ) : (
                        visibleNotifLogs.slice(0, 4).map((log) => (
                          <div
                            key={log.log_id}
                            className="p-3 rounded-xl bg-[#F4F9F7] border border-emerald-950/[0.06] text-xs space-y-1"
                          >
                            <p className="font-semibold text-slate-800 line-clamp-1">
                              {log.aksi}
                            </p>
                            <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                              {log.detail_perubahan}
                            </p>
                            <p className="text-[11px] text-slate-400 pt-0.5">
                              {formatDateTimeID(log.created_at)}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Kartu Profil Pengguna */}
            <div className="relative">
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  setProfileMenuOpen(!profileMenuOpen);
                  if (notifMenuOpen) {
                    handleCloseAndClearNotifMenu();
                  }
                }}
                title={`${currentUser.display_name} (${currentUser.instansi_label})`}
                className="hidden md:flex pl-1.5 pr-3 py-1.5 rounded-xl bg-white border border-slate-200/90 hover:border-emerald-300 shadow-[0_1px_2px_rgba(6,78,59,0.04)] items-center gap-2.5 transition-colors cursor-pointer max-w-[220px] xl:max-w-[250px] 2xl:max-w-[300px]"
              >
                <DefaultProfileAvatar className="w-8 h-8 shrink-0" />
                <div className="text-left hidden sm:block min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-900 leading-tight truncate">
                    {currentUser.display_name}
                  </p>
                  <p className="text-[11px] text-slate-500 leading-tight truncate">
                    {currentUser.instansi_label}
                  </p>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </motion.button>

              <AnimatePresence>
                {profileMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.96 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                    className="fixed inset-x-3 top-16 md:absolute md:inset-x-auto md:right-0 md:top-auto md:mt-2 md:w-76 bg-white rounded-2xl border border-slate-200/90 shadow-2xl p-4 z-50 space-y-3"
                  >
                    <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                      <DefaultProfileAvatar className="w-10 h-10 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {currentUser.display_name}
                        </p>
                        <p className="text-xs text-slate-500 line-clamp-2 leading-snug">
                          {currentUser.instansi_lengkap}
                        </p>
                        <p className="mt-1 text-[11px] font-semibold text-[#047857]">
                          {currentUser.role === 'ADMIN' ? 'Administrator Bapperida' : 'Operator OPD Terverifikasi'}
                        </p>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-[#F4F9F7] border border-emerald-950/[0.06] text-xs space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">Username</span>
                        <span className="font-mono text-slate-800 font-semibold">{currentUser.username}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="text-slate-500 shrink-0">Email</span>
                        <span className="font-mono text-[#047857] font-semibold truncate">
                          {currentUser.email || `${currentUser.username}@oppkpke.com`}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">Hak Akses</span>
                        <span className="font-semibold text-emerald-700">Aktif ({currentUser.role})</span>
                      </div>
                    </div>

                    {/* Akses Cepat Menu Lainnya Khusus Mobile (Verifikasi, Kode SIPD, Riwayat, dll.) */}
                    <div className="md:hidden pt-1 border-t border-slate-100 space-y-1.5">
                      <p className="text-[10.5px] font-semibold text-slate-400 px-1">
                        Menu Lainnya
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {sidebarNavItems
                          .filter(
                            (m) =>
                              !['dashboard', 'matriks', 'laporan-export', 'informasi'].includes(
                                m.id
                              )
                          )
                          .map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                handleSelectTab(m.id);
                                setProfileMenuOpen(false);
                              }}
                              className={`flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                                activeTab === m.id
                                  ? 'bg-emerald-50 text-[#047857] border border-emerald-200'
                                  : 'bg-slate-50 text-slate-700 hover:bg-emerald-50/70'
                              }`}
                            >
                              <span className="text-[#059669] scale-85 shrink-0">{m.icon}</span>
                              <span className="truncate">{m.shortLabel}</span>
                            </button>
                          ))}
                      </div>
                    </div>

                    <div className="pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full px-3 py-2.5 rounded-xl text-xs font-bold text-rose-600 bg-rose-50/70 hover:bg-rose-100 flex items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Keluar Sistem (Logout)</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Main Content Body */}
        <main className="flex-1 px-3.5 sm:px-6 lg:px-8 pb-28 md:pb-10 pt-3.5 sm:pt-5 w-full max-w-none">
          <AnimatePresence mode="wait">
            {isLoadingView ? (
              <DashboardSkeleton key="skeleton" activeTab={activeTab} />
            ) : (
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeTab === 'dashboard' && (
                  <DashboardView
                    rows={enrichedRows}
                    allRowsForRecap={allRowsForRecap}
                    allOpds={allOpds}
                    periodes={periodes}
                    activePeriode={activePeriode}
                    userRole={userRole}
                    activeOpd={activeOpd}
                    userDisplayName={currentUser?.display_name || activeOpd.singkatan}
                    auditLogs={auditLogs}
                    selectedSemesterFilter={selectedSemesterFilter}
                    onChangeSemesterFilter={setSelectedSemesterFilter}
                    onChangePeriode={(id) =>
                      triggerSmoothReload(() => {
                        setActivePeriodeId(id);
                      })
                    }
                    onOpenInputModal={handleOpenInputModal}
                    onNavigateTab={(t) => handleSelectTab(t)}
                  />
                )}

              {activeTab === 'matriks' && (
                <MatriksTableView
                  rows={enrichedRows}
                  allOpds={allOpds}
                  activePeriode={activePeriode}
                  userRole={userRole}
                  activeOpd={activeOpd}
                  selectedSemester={activeSemesterNum}
                  onOpenInputModal={handleOpenInputModal}
                  onDeleteMatrixRow={(matrixId) => {
                    const actorName =
                      currentUser?.display_name || `Operator ${activeOpd.singkatan}`;
                    const res = DatabaseService.deleteMatrixRow({
                      matrix_id: matrixId,
                      userRole,
                      userName: actorName,
                    });
                    setRefreshTick((t) => t + 1);
                    showToast(res.success ? 'success' : 'error', res.message);
                  }}
                  onImportExcelRows={handleImportExcelRows}
                  onShowToast={showToast}
                  initialOpdFilter={matriksInitialOpdFilter}
                  onConsumeInitialOpdFilter={() => setMatriksInitialOpdFilter(null)}
                />
              )}

              {activeTab === 'verifikasi' && (
                <VerificationView
                  rows={enrichedRows}
                  allOpds={allOpds}
                  activePeriode={activePeriode}
                  selectedSemester={activeSemesterNum}
                  userRole={userRole}
                  onVerifySemester={handleVerifySemester}
                />
              )}

              {activeTab === 'rekapitulasi-opd' && userRole === 'ADMIN' && (
                <RekapitulasiOpdView
                  rows={allRowsForRecap}
                  allOpds={allOpds}
                  activePeriode={activePeriode}
                  selectedSemesterFilter={selectedSemesterFilter}
                  onChangeSemesterFilter={setSelectedSemesterFilter}
                  onOpenOpdMatrix={(opdId) => {
                    setMatriksInitialOpdFilter(opdId);
                    handleSelectTab('matriks');
                  }}
                />
              )}

              {activeTab === 'laporan-export' && (
                <ReportsExportView
                  rows={enrichedRows}
                  allOpds={allOpds}
                  activePeriode={activePeriode}
                  userRole={userRole}
                  activeOpd={activeOpd}
                  onShowToast={showToast}
                />
              )}

              {activeTab === 'kode-sipd' && (
                <KodeSipdView
                  allOpds={allOpds}
                  activeOpd={activeOpd}
                  userRole={userRole}
                  onUseSipdInMatrix={handleUseSipdInMatrix}
                  onShowToast={showToast}
                />
              )}

              {activeTab === 'manajemen-user' && userRole === 'ADMIN' && (
                <UserManagementView
                  users={allUsers}
                  onSaveUser={(params) => {
                    const res = DatabaseService.saveUserAccount({
                      ...params,
                      adminName: currentUser?.display_name || 'Admin Bapperida Blora',
                    });
                    setRefreshTick((t) => t + 1);
                    showToast(res.success ? 'success' : 'error', res.message);
                  }}
                  onDeleteUser={(userId) => {
                    const res = DatabaseService.deleteUserAccount(
                      userId,
                      currentUser?.display_name || 'Admin Bapperida Blora'
                    );
                    setRefreshTick((t) => t + 1);
                    showToast(res.success ? 'success' : 'error', res.message);
                  }}
                  onResetAndReplaceAllUsers={(params) => {
                    const res = DatabaseService.resetAndReplaceAllUsers({
                      ...params,
                      adminName: currentUser?.display_name || 'Admin Bapperida Blora',
                    });
                    setRefreshTick((t) => t + 1);
                    showToast(res.success ? 'success' : 'error', res.message);
                  }}
                  onShowToast={showToast}
                />
              )}

              {(activeTab === 'pengaturan-periode' ||
                activeTab === 'audit-log') && (
                <SystemGovernanceView
                  mode={activeTab}
                  periodes={periodes}
                  activePeriode={activePeriode}
                  allOpds={allOpds}
                  auditLogs={auditLogs}
                  rows={enrichedRows}
                  userRole={userRole}
                  onSelectPeriode={(id) =>
                    triggerSmoothReload(() => {
                      setActivePeriodeId(id);
                    })
                  }
                  onUpdatePeriode={handleUpdatePeriodeSettings}
                  onCreateNewYear={handleCreateNewYear}
                  onResetDatabase={handleResetDatabase}
                />
              )}

              {activeTab === 'informasi' && (
                <InformationView
                  userRole={userRole}
                  activeOpd={activeOpd}
                  activePeriode={activePeriode}
                  userDisplayName={currentUser?.display_name || activeOpd.nama_opd}
                  onShowToast={showToast}
                />
              )}
              </motion.div>
            )}
          </AnimatePresence>
        </main>
        </div>
      </div>

      {/* FLOATING MOBILE BOTTOM NAVIGATION BAR (Gaya Pilihan Paling Atas Video: Dark Floating Pill + Top Neon Glow & Spotlight) */}
      <div
        className="md:hidden fixed bottom-0 inset-x-0 z-40 px-4 pointer-events-none"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.85rem)' }}
      >
        <nav
          aria-label="Navigasi Utama Mobile"
          className="pointer-events-auto relative mx-auto max-w-[390px] w-full rounded-[24px] bg-[#0B1E17]/95 backdrop-blur-xl border border-emerald-200/15 shadow-[0_18px_38px_-6px_rgba(3,18,12,0.68),0_4px_12px_-2px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.09)] px-2 overflow-hidden"
        >
          <div className="grid grid-cols-4 items-stretch">
            {(
              [
                {
                  id: 'dashboard' as NavTab,
                  label: 'Dashboard',
                  icon: <LayoutGrid className="w-[20px] h-[20px] shrink-0" />,
                },
                {
                  id: 'matriks' as NavTab,
                  label: 'Matriks',
                  icon: <Layers className="w-[20px] h-[20px] shrink-0" />,
                },
                {
                  id: 'laporan-export' as NavTab,
                  label: 'Laporan',
                  icon: <FileSpreadsheet className="w-[20px] h-[20px] shrink-0" />,
                },
                {
                  id: 'informasi' as NavTab,
                  label: 'Informasi',
                  icon: <Info className="w-[20px] h-[20px] shrink-0" />,
                },
              ]
            ).map((item) => {
              const isActive = activeTab === item.id;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={() => handleSelectTab(item.id)}
                  className="relative flex flex-col items-center justify-center gap-1 min-h-[62px] py-2.5 px-1 cursor-pointer select-none focus:outline-none"
                  aria-current={isActive ? 'page' : undefined}
                >
                  {/* Signature Top Glow Bar + Soft Downward Spotlight (Identik Pilihan Atas Video) */}
                  {isActive && (
                    <motion.div
                      layoutId="mobileFloatingSpotlight"
                      transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                      className="absolute inset-0 pointer-events-none flex flex-col items-center"
                    >
                      {/* Garis Lampu Atas Menyala */}
                      <span className="w-8 h-[3px] rounded-b-full bg-gradient-to-r from-emerald-300 via-[#34D399] to-emerald-300 shadow-[0_0_12px_2px_rgba(52,211,153,0.95)]" />
                      {/* Sorotan Cahaya Radial ke Bawah Menyinari Ikon */}
                      <span
                        className="w-16 h-12 -mt-0.5 rounded-b-full opacity-90"
                        style={{
                          background:
                            'radial-gradient(ellipse 75% 85% at 50% 0%, rgba(52,211,153,0.34) 0%, rgba(16,185,129,0.12) 48%, rgba(16,185,129,0) 100%)',
                        }}
                      />
                    </motion.div>
                  )}

                  <motion.span
                    animate={{
                      y: isActive ? -1 : 0,
                      scale: isActive ? 1.06 : 1,
                    }}
                    transition={{ type: 'spring', stiffness: 420, damping: 26 }}
                    className={`relative z-10 transition-colors duration-200 ${
                      isActive
                        ? 'text-[#34D399] drop-shadow-[0_0_8px_rgba(52,211,153,0.65)]'
                        : 'text-emerald-100/45 hover:text-emerald-100/80'
                    }`}
                  >
                    {item.icon}
                  </motion.span>
                  <span
                    className={`relative z-10 text-[10px] leading-none tracking-tight whitespace-nowrap transition-colors duration-200 ${
                      isActive
                        ? 'font-bold text-emerald-100'
                        : 'font-medium text-emerald-100/45'
                    }`}
                  >
                    {item.label}
                  </span>
                </motion.button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* POPOUT MODAL INPUT & EDIT MATRIKS (4 LANGKAH LENGKAP DARI REKENING S.D. REALISASI) */}
      <MatrixInputModal
        isOpen={isInputModalOpen}
        initialRow={latestEditingMatrixRow}
        initialSipdItem={prefillSipdItem}
        allOpds={allOpds}
        activeOpd={activeOpd}
        activePeriode={activePeriode}
        userRole={userRole}
        selectedSemester={activeSemesterNum}
        existingRows={enrichedRows}
        auditLogs={auditLogs}
        onClose={() => {
          setIsInputModalOpen(false);
          setEditingMatrixRow(null);
          setPrefillSipdItem(null);
        }}
        onSave={handleSaveMatrixModal}
      />

      {/* WIDGET GRUP DISKUSI LIVE CHAT & STATUS ONLINE/OFFLINE INSTANSI (POJOK KANAN BAWAH) */}
      <LiveChatWidget
        currentUser={currentUser}
        activeOpd={activeOpd}
        allOpds={allOpds}
        allUsers={allUsers}
      />

      {/* Notifikasi Toast Sukses & Gagal dengan Transisi Halus (Naik di atas Floating Dock & Tombol Live Chat) */}
      <div className="fixed bottom-40 md:bottom-20 right-3 sm:right-5 left-3 sm:left-auto z-50 flex flex-col gap-2 max-w-sm w-auto sm:w-full pointer-events-none">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.2 }}
              className={`pointer-events-auto flex items-start gap-2.5 p-4 rounded-2xl border shadow-lg text-xs font-medium ${
                t.type === 'success'
                  ? 'bg-white border-emerald-200 text-slate-900'
                  : 'bg-white border-rose-200 text-slate-900'
              }`}
            >
              {t.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed">{t.text}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
