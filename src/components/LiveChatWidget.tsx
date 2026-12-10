import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  MessageCircle,
  X,
  Send,
  Users,
  Search,
  ShieldCheck,
  Reply,
  Trash2,
  ChevronDown,
  AlertTriangle,
  Loader2,
  Building2,
} from 'lucide-react';
import { AuthUser, InstansiKategori, OPD, UserRole } from '../types/oppkpke';
import {
  ADMIN_PRESENCE_ID,
  formatChatDayLabel,
  formatChatTime,
  formatRelativeLastSeen,
  getChatDisplayLabel,
  getChatFullInstansi,
  getPresenceIdForUser,
  isPresenceRecordOnline,
  LiveChatMessage,
  LiveChatService,
  LivePresenceRecord,
  ReplyTarget,
} from '../services/liveChatService';

interface LiveChatWidgetProps {
  currentUser: AuthUser;
  activeOpd: OPD;
  allOpds: OPD[];
  allUsers: AuthUser[];
}

interface RosterItem {
  presence_id: string;
  instansi_label: string;
  instansi_lengkap: string;
  kategori: InstansiKategori;
  role: UserRole;
  isOnline: boolean;
  isMe: boolean;
  lastSeenMs: number | null;
  activeUserName: string | null;
}

const HEARTBEAT_INTERVAL_MS = 50_000;
const CLOCK_TICK_MS = 15_000;
const LAST_READ_KEY_PREFIX = 'optimis_live_chat_last_read_v1_';

export const LiveChatWidget: React.FC<LiveChatWidgetProps> = ({
  currentUser,
  activeOpd,
  allOpds,
  allUsers,
}) => {
  const myPresenceId = useMemo(
    () => getPresenceIdForUser(currentUser, activeOpd),
    [currentUser, activeOpd]
  );

  const lastReadStorageKey = `${LAST_READ_KEY_PREFIX}${myPresenceId}`;

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'instansi'>('chat');
  const [presenceRecords, setPresenceRecords] = useState<LivePresenceRecord[]>([]);
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [draftText, setDraftText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);

  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterFilter, setRosterFilter] = useState<'all' | 'online' | 'offline'>('all');

  const [lastReadMs, setLastReadMs] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(lastReadStorageKey);
      const parsed = saved ? Number(saved) : 0;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : Date.now();
    } catch {
      return Date.now();
    }
  });

  const [isNearBottom, setIsNearBottom] = useState(true);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Perbarui lastReadMs saat akun berganti
  useEffect(() => {
    try {
      const saved = localStorage.getItem(lastReadStorageKey);
      const parsed = saved ? Number(saved) : 0;
      setLastReadMs(Number.isFinite(parsed) && parsed > 0 ? parsed : Date.now());
    } catch {
      setLastReadMs(Date.now());
    }
  }, [lastReadStorageKey]);

  const markMessagesAsRead = useCallback(
    (latestMs?: number) => {
      const nextMs = Math.max(Date.now(), latestMs || 0);
      setLastReadMs(nextMs);
      try {
        localStorage.setItem(lastReadStorageKey, String(nextMs));
      } catch {
        // abaikan jika storage penuh
      }
    },
    [lastReadStorageKey]
  );

  // Tick jam lokal tiap 15 detik agar status online/offline TTL selalu akurat tanpa query tambahan
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, CLOCK_TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  // Heartbeat presence ke Cloud Firestore (hanya kirim saat tab aktif/visible untuk hemat kuota)
  useEffect(() => {
    let isMounted = true;

    const pushHeartbeat = async (online: boolean) => {
      const res = await LiveChatService.upsertPresence(
        currentUser,
        activeOpd,
        online
      );
      if (isMounted && !res.success && res.error) {
        if (
          res.error.toLowerCase().includes('permission') ||
          res.error.toLowerCase().includes('insufficient')
        ) {
          setSyncError(res.error);
        }
      }
    };

    void pushHeartbeat(true);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pushHeartbeat(true);
      }
    }, HEARTBEAT_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
        void pushHeartbeat(true);
      }
    };

    const handlePageHide = () => {
      void LiveChatService.upsertPresence(currentUser, activeOpd, false);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
    };
  }, [currentUser, activeOpd]);

  // Real-time listeners untuk Presence & Grup Chat
  useEffect(() => {
    const unsubPresence = LiveChatService.subscribeToPresence(
      (records) => {
        setPresenceRecords(records);
        setSyncError((prev) => (prev && prev.includes('presence') ? null : prev));
      },
      (err) => {
        setSyncError(err);
      }
    );

    const unsubMessages = LiveChatService.subscribeToGroupMessages(
      (nextMessages) => {
        setMessages(nextMessages);
        setSyncError(null);
      },
      (err) => {
        setSyncError(err);
      }
    );

    return () => {
      unsubPresence();
      unsubMessages();
    };
  }, [currentUser.user_id]);

  // Peta presence by presence_id
  const presenceById = useMemo(() => {
    const map = new Map<string, LivePresenceRecord>();
    presenceRecords.forEach((rec) => {
      map.set(rec.presence_id, rec);
    });
    return map;
  }, [presenceRecords]);

  // Daftar seluruh akun Admin dari manajemen user (untuk menampilkan masing-masing Admin secara terpisah)
  const adminUsers = useMemo(() => {
    const map = new Map<string, AuthUser>();
    allUsers.forEach((u) => {
      if (u.role === 'ADMIN') {
        map.set(u.user_id, u);
      }
    });
    if (currentUser.role === 'ADMIN' && !map.has(currentUser.user_id)) {
      map.set(currentUser.user_id, currentUser);
    }
    return Array.from(map.values());
  }, [allUsers, currentUser]);

  const adminUsersById = useMemo(() => {
    const map = new Map<string, AuthUser>();
    adminUsers.forEach((u) => map.set(u.user_id, u));
    return map;
  }, [adminUsers]);

  // Daftar lengkap seluruh instansi (semua akun Admin + seluruh OPD) beserta status Online/Offline real-time
  const rosterItems = useMemo<RosterItem[]>(() => {
    const itemsMap = new Map<string, RosterItem>();

    // 1. Seluruh akun Admin terdaftar (format: [username - nama instansi/unit])
    adminUsers.forEach((adminUser) => {
      const pid = getPresenceIdForUser(adminUser, null);
      const rec = presenceById.get(pid);
      const isMe = myPresenceId === pid || currentUser.user_id === adminUser.user_id;
      itemsMap.set(pid, {
        presence_id: pid,
        instansi_label: getChatDisplayLabel(adminUser, null),
        instansi_lengkap: getChatFullInstansi(adminUser, null),
        kategori: 'Admin',
        role: 'ADMIN',
        isOnline: isMe ? true : isPresenceRecordOnline(rec, nowMs),
        isMe,
        lastSeenMs: isMe ? nowMs : rec?.last_seen_ms || null,
        activeUserName: adminUser.username || adminUser.display_name || null,
      });
    });

    // 2. Seluruh OPD / Puskesmas / Kecamatan / Kelurahan dari master allOpds
    allOpds.forEach((opd) => {
      const rec = presenceById.get(opd.opd_id);
      const isMe = myPresenceId === opd.opd_id;
      itemsMap.set(opd.opd_id, {
        presence_id: opd.opd_id,
        instansi_label: opd.singkatan || opd.nama_opd,
        instansi_lengkap: opd.nama_opd,
        kategori: opd.kategori || 'OPD/Dinas/Badan',
        role: 'OPD',
        isOnline: isMe ? true : isPresenceRecordOnline(rec, nowMs),
        isMe,
        lastSeenMs: isMe ? nowMs : rec?.last_seen_ms || null,
        activeUserName: isMe ? currentUser.display_name : rec?.user_name || null,
      });
    });

    // 3. Jika ada akun instansi/admin lain yang sudah pernah aktif di Firestore tetapi belum ada di daftar lokal
    presenceRecords.forEach((rec) => {
      // Abaikan dokumen presence lama 'admin-bapperida' agar tidak duplikat dengan daftar akun Admin per-user
      if (rec.presence_id === ADMIN_PRESENCE_ID && adminUsers.length > 0) {
        return;
      }
      if (!itemsMap.has(rec.presence_id)) {
        const isMe = myPresenceId === rec.presence_id;
        itemsMap.set(rec.presence_id, {
          presence_id: rec.presence_id,
          instansi_label: rec.instansi_label,
          instansi_lengkap: rec.instansi_lengkap,
          kategori: rec.kategori,
          role: rec.role,
          isOnline: isMe ? true : isPresenceRecordOnline(rec, nowMs),
          isMe,
          lastSeenMs: isMe ? nowMs : rec.last_seen_ms,
          activeUserName: isMe ? currentUser.display_name : rec.user_name,
        });
      }
    });

    return Array.from(itemsMap.values()).sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      if (a.role !== b.role) return a.role === 'ADMIN' ? -1 : 1;
      if (!a.isOnline && !b.isOnline) {
        const seenDiff = (b.lastSeenMs || 0) - (a.lastSeenMs || 0);
        if (seenDiff !== 0) return seenDiff;
      }
      return a.instansi_label.localeCompare(b.instansi_label, 'id');
    });
  }, [
    adminUsers,
    allOpds,
    presenceById,
    presenceRecords,
    myPresenceId,
    nowMs,
    currentUser.user_id,
    currentUser.display_name,
  ]);

  const onlineRoster = useMemo(
    () => rosterItems.filter((item) => item.isOnline),
    [rosterItems]
  );

  const offlineRoster = useMemo(
    () => rosterItems.filter((item) => !item.isOnline),
    [rosterItems]
  );

  const onlinePresenceIds = useMemo(
    () => new Set(onlineRoster.map((item) => item.presence_id)),
    [onlineRoster]
  );

  const filteredRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return rosterItems.filter((item) => {
      if (rosterFilter === 'online' && !item.isOnline) return false;
      if (rosterFilter === 'offline' && item.isOnline) return false;
      if (!q) return true;
      return (
        item.instansi_label.toLowerCase().includes(q) ||
        item.instansi_lengkap.toLowerCase().includes(q) ||
        item.kategori.toLowerCase().includes(q) ||
        (item.activeUserName || '').toLowerCase().includes(q)
      );
    });
  }, [rosterItems, rosterSearch, rosterFilter]);

  const filteredOnlineRoster = useMemo(
    () => filteredRoster.filter((item) => item.isOnline),
    [filteredRoster]
  );

  const filteredOfflineRoster = useMemo(
    () => filteredRoster.filter((item) => !item.isOnline),
    [filteredRoster]
  );

  // Hitung pesan belum dibaca saat panel tertutup atau saat berada di tab Instansi
  const unreadCount = useMemo(() => {
    if (isOpen && activeTab === 'chat') return 0;
    return messages.filter(
      (m) =>
        m.created_at_ms > lastReadMs &&
        m.sender_presence_id !== myPresenceId
    ).length;
  }, [messages, lastReadMs, isOpen, activeTab, myPresenceId]);

  // Tandai sudah dibaca saat membuka panel pada tab Chat
  useEffect(() => {
    if (isOpen && activeTab === 'chat') {
      const latestMs =
        messages.length > 0 ? messages[messages.length - 1].created_at_ms : Date.now();
      markMessagesAsRead(latestMs);
    }
  }, [isOpen, activeTab, messages, markMessagesAsRead]);

  // Auto-scroll ke pesan terbaru saat berada di bawah atau pertama kali buka chat
  useEffect(() => {
    if (!isOpen || activeTab !== 'chat') return;
    if (isNearBottom) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isOpen, activeTab, isNearBottom]);

  // Scroll ke paling bawah saat panel baru dibuka
  useEffect(() => {
    if (isOpen && activeTab === 'chat') {
      const id = window.setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
        setIsNearBottom(true);
      }, 80);
      return () => window.clearTimeout(id);
    }
  }, [isOpen, activeTab]);

  const handleChatScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setIsNearBottom(distanceFromBottom < 90);
  };

  const scrollToLatest = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    setIsNearBottom(true);
  };

  const handleSendMessage = async () => {
    const clean = draftText.trim();
    if (!clean || isSending) return;

    setIsSending(true);
    setSendError(null);

    const res = await LiveChatService.sendGroupMessage({
      user: currentUser,
      activeOpd,
      text: clean,
      replyTo: replyTarget,
    });

    setIsSending(false);

    if (res.success) {
      setDraftText('');
      setReplyTarget(null);
      markMessagesAsRead(Date.now());
      window.setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      setSendError(
        res.error || 'Pesan gagal terkirim. Periksa koneksi atau izin Firestore.'
      );
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    const res = await LiveChatService.deleteGroupMessage(messageId, currentUser);
    if (!res.success && res.error) {
      setSendError(res.error);
    }
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendMessage();
    }
  };

  const myInstansiDisplay = useMemo(
    () => getChatDisplayLabel(currentUser, activeOpd),
    [currentUser, activeOpd]
  );

  return (
    <>
      {/* PANEL GRUP DISKUSI LIVE CHAT & STATUS INSTANSI */}
      <AnimatePresence>
        {isOpen && (
          <motion.section
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            aria-label="Grup Diskusi Live Chat OPTIMIS"
            className="fixed inset-x-3 bottom-[84px] top-16 md:inset-auto md:bottom-20 md:right-5 z-50 md:w-[440px] md:h-[600px] max-h-[calc(100vh-6.5rem)] flex flex-col bg-white rounded-3xl border border-emerald-900/15 shadow-[0_24px_60px_rgba(6,44,32,0.28)] overflow-hidden"
          >
            {/* Header Panel */}
            <div className="bg-gradient-to-br from-[#082E22] via-[#0C3F30] to-[#0F513D] text-white px-4 pt-4 pb-3 shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-400/15 border border-emerald-300/25 flex items-center justify-center shrink-0">
                    <MessageCircle className="w-5 h-5 text-emerald-300" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold tracking-tight text-white truncate">
                      Grup Diskusi OPTIMIS
                    </h2>
                    <div className="flex items-center gap-2.5 mt-0.5 text-[11px] text-emerald-100/85">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                        <span className="relative flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                        </span>
                        {onlineRoster.length} Online
                      </span>
                      <span className="text-emerald-200/40">•</span>
                      <span className="inline-flex items-center gap-1 text-emerald-100/75">
                        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                        {offlineRoster.length} Offline
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-2 rounded-xl text-emerald-100/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Tutup Live Chat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Tab Switcher: Grup Chat vs Status Instansi */}
              <div className="grid grid-cols-2 gap-1.5 mt-3 p-1 rounded-2xl bg-black/20 border border-white/10">
                <button
                  type="button"
                  onClick={() => setActiveTab('chat')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    activeTab === 'chat'
                      ? 'bg-white text-[#0B3527] shadow-sm'
                      : 'text-emerald-100/80 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Grup Chat</span>
                  {activeTab !== 'chat' && unreadCount > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500 text-white leading-none">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('instansi')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    activeTab === 'instansi'
                      ? 'bg-white text-[#0B3527] shadow-sm'
                      : 'text-emerald-100/80 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Instansi ({onlineRoster.length}/{rosterItems.length})</span>
                </button>
              </div>
            </div>

            {/* Banner Error Sinkronisasi Firestore (jika aturan Firestore membatasi akses) */}
            {syncError && (
              <div className="px-3.5 py-2.5 bg-amber-50 border-b border-amber-200 flex items-start gap-2 text-[11px] text-amber-900 shrink-0">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="leading-snug">
                  <span className="font-semibold">Sinkronisasi cloud tertahan: </span>
                  Pastikan aturan Firestore mengizinkan baca/tulis pada koleksi{' '}
                  <code className="px-1 py-0.5 rounded bg-amber-100 font-mono text-[10px]">
                    live_chat_messages
                  </code>{' '}
                  dan{' '}
                  <code className="px-1 py-0.5 rounded bg-amber-100 font-mono text-[10px]">
                    live_chat_presence
                  </code>
                  .
                </div>
              </div>
            )}

            {/* KONTEN TAB 1: GRUP CHAT */}
            {activeTab === 'chat' ? (
              <div className="flex-1 flex flex-col min-h-0 bg-[#F4F8F6]">
                {/* Strip Ringkas Instansi Yang Sedang Online */}
                <div className="px-3 py-2 bg-white border-b border-emerald-900/10 flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('instansi')}
                    className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:text-emerald-600 cursor-pointer"
                    title="Lihat semua status Online & Offline instansi"
                  >
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    <span>Online:</span>
                  </button>
                  <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                    {onlineRoster.map((item) => (
                      <button
                        key={item.presence_id}
                        type="button"
                        onClick={() => setActiveTab('instansi')}
                        className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer ${
                          item.role === 'ADMIN'
                            ? 'bg-emerald-900 text-emerald-100 border-emerald-800'
                            : item.isMe
                              ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200/80 hover:bg-emerald-100'
                        }`}
                        title={`${item.instansi_lengkap} • Online`}
                      >
                        {item.role === 'ADMIN' && (
                          <ShieldCheck className="w-3 h-3 text-emerald-300 shrink-0" />
                        )}
                        <span className="max-w-[160px] truncate">
                          {item.instansi_label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Daftar Pesan */}
                <div
                  ref={messagesContainerRef}
                  onScroll={handleChatScroll}
                  className="relative flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5"
                >
                  {messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center px-6 py-8">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mb-3">
                        <MessageCircle className="w-6 h-6" />
                      </div>
                      <p className="text-sm font-bold text-slate-800">
                        Grup Diskusi Masih Kosong
                      </p>
                      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                        Mulai koordinasi pengisian matriks, pagu, atau verifikasi
                        semester secara real-time bersama Admin Bapperida dan seluruh
                        instansi.
                      </p>
                    </div>
                  ) : (
                    messages.map((msg, idx) => {
                      const prev = idx > 0 ? messages[idx - 1] : null;
                      const currentDay = formatChatDayLabel(msg.created_at_ms, nowMs);
                      const prevDay = prev
                        ? formatChatDayLabel(prev.created_at_ms, nowMs)
                        : null;
                      const showDayDivider = currentDay !== prevDay;

                      const matchedAdminUser =
                        msg.sender_role === 'ADMIN' && msg.sender_user_id
                          ? adminUsersById.get(msg.sender_user_id)
                          : undefined;
                      const resolvedSenderLabel = matchedAdminUser
                        ? getChatDisplayLabel(matchedAdminUser, null)
                        : msg.sender_instansi;
                      const resolvedPresenceId = matchedAdminUser
                        ? getPresenceIdForUser(matchedAdminUser, null)
                        : msg.sender_presence_id;

                      const isMine =
                        resolvedPresenceId === myPresenceId ||
                        msg.sender_presence_id === myPresenceId ||
                        (Boolean(msg.sender_user_id) &&
                          msg.sender_user_id === currentUser.user_id);
                      const isSenderOnline =
                        onlinePresenceIds.has(resolvedPresenceId) ||
                        onlinePresenceIds.has(msg.sender_presence_id);
                      const canDelete = isMine || currentUser.role === 'ADMIN';

                      return (
                        <React.Fragment key={msg.message_id}>
                          {showDayDivider && (
                            <div className="flex items-center justify-center my-2">
                              <span className="px-3 py-0.5 rounded-full bg-emerald-900/10 text-[10px] font-semibold text-emerald-900/75">
                                {currentDay}
                              </span>
                            </div>
                          )}

                          <div
                            className={`group flex flex-col ${
                              isMine ? 'items-end' : 'items-start'
                            }`}
                          >
                            {/* Label Pengirim untuk pesan dari instansi lain */}
                            {!isMine && (
                              <div className="flex items-center gap-1.5 mb-1 px-1 max-w-[90%]">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    isSenderOnline ? 'bg-emerald-500' : 'bg-slate-300'
                                  }`}
                                  title={isSenderOnline ? 'Online' : 'Offline'}
                                />
                                {msg.sender_role === 'ADMIN' ? (
                                  <span
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-900 text-emerald-100 text-[10px] font-bold truncate"
                                    title={msg.sender_instansi_full}
                                  >
                                    <ShieldCheck className="w-3 h-3 text-emerald-300 shrink-0" />
                                    <span className="truncate">{resolvedSenderLabel}</span>
                                  </span>
                                ) : (
                                  <>
                                    <span className="text-[11px] font-bold text-emerald-900 truncate">
                                      {resolvedSenderLabel}
                                    </span>
                                    {msg.sender_name &&
                                      msg.sender_name.toLowerCase() !==
                                        resolvedSenderLabel.toLowerCase() && (
                                        <span className="text-[10px] text-slate-400 truncate">
                                          • {msg.sender_name}
                                        </span>
                                      )}
                                  </>
                                )}
                              </div>
                            )}

                            <div
                              className={`flex items-end gap-1.5 max-w-[88%] ${
                                isMine ? 'flex-row-reverse' : 'flex-row'
                              }`}
                            >
                              <div
                                className={`rounded-2xl px-3.5 py-2.5 shadow-xs text-[13px] leading-relaxed break-words ${
                                  isMine
                                    ? 'bg-[#0F4C3A] text-white rounded-br-md'
                                    : msg.sender_role === 'ADMIN'
                                      ? 'bg-emerald-50/90 text-slate-900 border border-emerald-200 rounded-bl-md'
                                      : 'bg-white text-slate-800 border border-slate-200/80 rounded-bl-md'
                                }`}
                              >
                                {/* Kutipan Balasan jika ada */}
                                {msg.reply_to_text && (
                                  <div
                                    className={`mb-2 px-2.5 py-1.5 rounded-xl border-l-2 text-[11px] ${
                                      isMine
                                        ? 'bg-white/10 border-emerald-300 text-emerald-100'
                                        : 'bg-slate-100 border-emerald-600 text-slate-600'
                                    }`}
                                  >
                                    <div className="font-bold text-[10px] truncate">
                                      {msg.reply_to_sender || 'Instansi'}
                                    </div>
                                    <div className="line-clamp-2 opacity-90">
                                      {msg.reply_to_text}
                                    </div>
                                  </div>
                                )}

                                <p className="whitespace-pre-wrap">{msg.text}</p>

                                <div
                                  className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] ${
                                    isMine ? 'text-emerald-200/80' : 'text-slate-400'
                                  }`}
                                >
                                  <span>{formatChatTime(msg.created_at_ms)}</span>
                                </div>
                              </div>

                              {/* Aksi Hover: Balas & Hapus */}
                              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity pb-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyTarget({
                                      message_id: msg.message_id,
                                      sender_instansi: resolvedSenderLabel,
                                      text: msg.text,
                                    });
                                    inputRef.current?.focus();
                                  }}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-700 hover:bg-emerald-100/70 transition-colors cursor-pointer"
                                  title="Balas pesan"
                                  aria-label="Balas pesan"
                                >
                                  <Reply className="w-3.5 h-3.5" />
                                </button>
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleDeleteMessage(msg.message_id)
                                    }
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                    title="Hapus pesan"
                                    aria-label="Hapus pesan"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Tombol Lompat ke Pesan Terbaru */}
                {!isNearBottom && messages.length > 4 && (
                  <div className="relative h-0 flex justify-center">
                    <button
                      type="button"
                      onClick={scrollToLatest}
                      className="absolute -top-10 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#0C3F30] text-white text-[11px] font-semibold shadow-lg hover:bg-[#0F513D] transition-colors cursor-pointer"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>Pesan Terbaru</span>
                    </button>
                  </div>
                )}

                {/* Composer Input Pesan */}
                <div className="bg-white border-t border-emerald-900/10 p-3 shrink-0">
                  {sendError && (
                    <div className="mb-2 px-2.5 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-700 flex items-center justify-between gap-2">
                      <span className="truncate">{sendError}</span>
                      <button
                        type="button"
                        onClick={() => setSendError(null)}
                        className="text-rose-500 hover:text-rose-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {replyTarget && (
                    <div className="mb-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start justify-between gap-2">
                      <div className="min-w-0 text-[11px]">
                        <div className="font-bold text-emerald-900 flex items-center gap-1">
                          <Reply className="w-3 h-3" />
                          <span>Membalas {replyTarget.sender_instansi}</span>
                        </div>
                        <p className="text-slate-600 truncate mt-0.5">
                          {replyTarget.text}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReplyTarget(null)}
                        className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                        aria-label="Batal balas"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="flex items-end gap-2">
                    <div className="flex-1 bg-slate-50 border border-slate-200 focus-within:border-emerald-500 focus-within:bg-white rounded-2xl px-3 py-2 transition-colors">
                      <textarea
                        ref={inputRef}
                        rows={1}
                        value={draftText}
                        onChange={(e) => setDraftText(e.target.value.slice(0, 1000))}
                        onKeyDown={handleComposerKeyDown}
                        placeholder="Tulis pesan untuk grup diskusi..."
                        className="w-full resize-none bg-transparent text-xs sm:text-[13px] text-slate-800 placeholder:text-slate-400 focus:outline-none max-h-24 leading-relaxed"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSendMessage()}
                      disabled={!draftText.trim() || isSending}
                      className="w-10 h-10 rounded-2xl bg-[#0F4C3A] hover:bg-[#0B3A2C] disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed shadow-sm"
                      aria-label="Kirim pesan"
                    >
                      {isSending ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-between mt-1.5 px-1 text-[10px] text-slate-400">
                    <span className="truncate">
                      Masuk sebagai{' '}
                      <strong className="text-emerald-800">{myInstansiDisplay}</strong>
                    </span>
                    <span className="shrink-0">Enter untuk kirim</span>
                  </div>
                </div>
              </div>
            ) : (
              /* KONTEN TAB 2: STATUS INSTANSI (ONLINE & OFFLINE) */
              <div className="flex-1 flex flex-col min-h-0 bg-[#F4F8F6]">
                {/* Pencarian & Filter */}
                <div className="p-3 bg-white border-b border-emerald-900/10 space-y-2.5 shrink-0">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={rosterSearch}
                      onChange={(e) => setRosterSearch(e.target.value)}
                      placeholder="Cari nama instansi, OPD, Puskesmas, Kecamatan..."
                      className="w-full pl-8 pr-8 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 focus:bg-white transition-colors"
                    />
                    {rosterSearch && (
                      <button
                        type="button"
                        onClick={() => setRosterSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: `Semua (${rosterItems.length})` },
                        { id: 'online', label: `Online (${onlineRoster.length})` },
                        { id: 'offline', label: `Offline (${offlineRoster.length})` },
                      ] as const
                    ).map((f) => {
                      const active = rosterFilter === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setRosterFilter(f.id)}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0F4C3A] text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Daftar Instansi Online & Offline */}
                <div className="flex-1 overflow-y-auto p-3 space-y-4">
                  {/* Bagian ONLINE */}
                  {filteredOnlineRoster.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between px-1 mb-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-emerald-500" />
                          Sedang Online ({filteredOnlineRoster.length})
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {filteredOnlineRoster.map((item) => (
                          <div
                            key={item.presence_id}
                            className={`flex items-center justify-between gap-2.5 p-2.5 rounded-2xl border bg-white ${
                              item.isMe
                                ? 'border-emerald-300 ring-1 ring-emerald-200/70'
                                : 'border-emerald-900/10'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`relative w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                  item.role === 'ADMIN'
                                    ? 'bg-emerald-900 text-emerald-200'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {item.role === 'ADMIN' ? (
                                  <ShieldCheck className="w-4 h-4" />
                                ) : (
                                  <Building2 className="w-4 h-4" />
                                )}
                                <span className="absolute -bottom-0.5 -right-0.5 flex h-3 w-3">
                                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                  <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500 border-2 border-white" />
                                </span>
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="text-xs font-bold text-slate-900 truncate">
                                    {item.instansi_label}
                                  </p>
                                  {item.isMe && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[9px] font-bold shrink-0">
                                      Anda
                                    </span>
                                  )}
                                  {item.role === 'ADMIN' && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-900 text-emerald-100 text-[9px] font-bold shrink-0">
                                      Admin
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {item.instansi_lengkap}
                                </p>
                              </div>
                            </div>
                            <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              Online
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Bagian OFFLINE */}
                  {filteredOfflineRoster.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between px-1 mb-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-slate-300" />
                          Sedang Offline ({filteredOfflineRoster.length})
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {filteredOfflineRoster.map((item) => (
                          <div
                            key={item.presence_id}
                            className="flex items-center justify-between gap-2.5 p-2.5 rounded-2xl border border-slate-200/80 bg-white/80"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`relative w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                  item.role === 'ADMIN'
                                    ? 'bg-slate-800 text-slate-200'
                                    : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {item.role === 'ADMIN' ? (
                                  <ShieldCheck className="w-4 h-4" />
                                ) : (
                                  <Building2 className="w-4 h-4" />
                                )}
                                <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-slate-300 border-2 border-white" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="text-xs font-semibold text-slate-700 truncate">
                                    {item.instansi_label}
                                  </p>
                                  {item.role === 'ADMIN' && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-slate-700 text-white text-[9px] font-bold shrink-0">
                                      Admin
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-400 truncate">
                                  {item.instansi_lengkap}
                                </p>
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <span className="inline-block px-2 py-0.5 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-semibold">
                                Offline
                              </span>
                              <p className="text-[9px] text-slate-400 mt-0.5">
                                {formatRelativeLastSeen(item.lastSeenMs, nowMs)}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {filteredRoster.length === 0 && (
                    <div className="py-12 text-center text-xs text-slate-500">
                      Tidak ada instansi yang sesuai dengan pencarian.
                    </div>
                  )}
                </div>

                {/* Tombol Kembali ke Grup Chat */}
                <div className="p-3 bg-white border-t border-emerald-900/10 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('chat')}
                    className="w-full py-2.5 px-4 rounded-2xl bg-[#0F4C3A] hover:bg-[#0B3A2C] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Buka Grup Diskusi Live Chat</span>
                  </button>
                </div>
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {/* TOMBOL FLOATING POJOK KANAN BAWAH (LIVE CHAT + STATUS ONLINE) */}
      <div className="fixed bottom-[86px] right-4 md:bottom-5 md:right-5 z-40">
        <motion.button
          type="button"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.96 }}
          onClick={() => setIsOpen((prev) => !prev)}
          aria-label={isOpen ? 'Tutup Grup Diskusi' : 'Buka Grup Diskusi Live Chat'}
          className="relative flex items-center gap-2.5 pl-3.5 pr-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#093225] via-[#0F4C3A] to-[#065F46] text-white border border-emerald-400/25 shadow-[0_12px_30px_rgba(6,58,42,0.38)] hover:shadow-[0_14px_36px_rgba(6,58,42,0.48)] transition-shadow cursor-pointer"
        >
          <span className="relative flex items-center justify-center w-8 h-8 rounded-xl bg-white/12">
            {isOpen ? (
              <X className="w-4 h-4 text-emerald-200" />
            ) : (
              <MessageCircle className="w-4 h-4 text-emerald-200" />
            )}
          </span>

          <div className="text-left leading-tight">
            <div className="text-xs font-bold tracking-tight text-white">
              Grup Diskusi
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 text-[10px] font-semibold text-emerald-200">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span>{onlineRoster.length} Online</span>
            </div>
          </div>

          {/* Lencana Pesan Belum Dibaca */}
          {!isOpen && unreadCount > 0 && (
            <span className="absolute -top-2 -right-2 min-w-[22px] h-[22px] px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center shadow-md border-2 border-white">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </motion.button>
      </div>
    </>
  );
};
