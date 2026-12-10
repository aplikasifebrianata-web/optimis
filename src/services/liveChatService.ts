import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { db, auth, syncFirebaseEmailAuth } from '../firebase';
import { AuthUser, InstansiKategori, OPD, UserRole } from '../types/oppkpke';

export const LIVE_CHAT_ROOM_ID = 'grup-diskusi-optimis';
export const ADMIN_PRESENCE_ID = 'admin-bapperida';
export const PRESENCE_ONLINE_TTL_MS = 125_000; // 2 menit 5 detik (heartbeat setiap 50 detik)

export interface LiveChatMessage {
  message_id: string;
  room_id: string;
  sender_presence_id: string;
  sender_user_id: string;
  sender_opd_id: string | null;
  sender_name: string;
  sender_instansi: string;
  sender_instansi_full: string;
  sender_role: UserRole;
  text: string;
  reply_to_id?: string | null;
  reply_to_sender?: string | null;
  reply_to_text?: string | null;
  created_at_iso: string;
  created_at_ms: number;
}

export interface LivePresenceRecord {
  presence_id: string;
  opd_id: string | null;
  user_id: string;
  user_name: string;
  instansi_label: string;
  instansi_lengkap: string;
  kategori: InstansiKategori;
  role: UserRole;
  is_online: boolean;
  last_seen_iso: string;
  last_seen_ms: number;
}

export interface ReplyTarget {
  message_id: string;
  sender_instansi: string;
  text: string;
}

const PRESENCE_COLLECTION = 'live_chat_presence';
const MESSAGES_COLLECTION = 'live_chat_messages';

export function getPresenceIdForUser(user: AuthUser, activeOpd?: OPD | null): string {
  if (user.role === 'ADMIN') {
    const adminKey = (user.user_id || user.username || 'admin')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_');
    return `admin_${adminKey}`;
  }
  return user.opd_id || activeOpd?.opd_id || user.user_id;
}

export function getAdminCompactUnit(user: AuthUser): string {
  const rawFull = String(user.instansi_lengkap || '').trim();
  const rawLabel = String(user.instansi_label || '').trim();

  if (
    rawFull &&
    rawFull.toUpperCase().includes('BADAN PERENCANAAN PEMBANGUNAN') &&
    rawFull.length > 32
  ) {
    return 'BAPPERIDA';
  }
  if (rawFull && rawFull.toUpperCase() !== 'ADMIN') {
    return rawFull;
  }
  if (rawLabel && rawLabel.toUpperCase() !== 'ADMIN' && rawLabel.toUpperCase() !== 'ADMIN BAPPERIDA') {
    return rawLabel;
  }
  return 'BAPPERIDA';
}

export function getChatDisplayLabel(user: AuthUser, activeOpd?: OPD | null): string {
  if (user.role === 'ADMIN') {
    const cleanUsername = String(user.username || user.display_name || 'admin').trim();
    const unit = getAdminCompactUnit(user);
    if (unit && unit.toLowerCase() !== cleanUsername.toLowerCase()) {
      return `${cleanUsername} - ${unit}`;
    }
    return cleanUsername;
  }
  return (
    user.instansi_label ||
    activeOpd?.singkatan ||
    user.instansi_lengkap ||
    user.username.toUpperCase()
  );
}

export function getChatFullInstansi(user: AuthUser, activeOpd?: OPD | null): string {
  if (user.role === 'ADMIN') {
    return (
      String(user.instansi_lengkap || '').trim() ||
      getAdminCompactUnit(user)
    );
  }
  return (
    user.instansi_lengkap ||
    activeOpd?.nama_opd ||
    user.display_name ||
    user.username
  );
}

export function isPresenceRecordOnline(
  record: LivePresenceRecord | undefined | null,
  nowMs: number = Date.now()
): boolean {
  if (!record || !record.is_online) return false;
  if (!record.last_seen_ms || Number.isNaN(record.last_seen_ms)) return false;
  return nowMs - record.last_seen_ms <= PRESENCE_ONLINE_TTL_MS;
}

export function formatRelativeLastSeen(
  lastSeenMs: number | undefined | null,
  nowMs: number = Date.now()
): string {
  if (!lastSeenMs || lastSeenMs <= 0) return 'Belum aktif';
  const diffSec = Math.max(0, Math.floor((nowMs - lastSeenMs) / 1000));
  if (diffSec < 60) return 'Baru saja offline';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Aktif ${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `Aktif ${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return 'Aktif kemarin';
  if (diffDay < 7) return `Aktif ${diffDay} hari lalu`;
  return new Date(lastSeenMs).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
  });
}

export function formatChatTime(ms: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatChatDayLabel(ms: number, nowMs: number = Date.now()): string {
  const target = new Date(ms);
  const now = new Date(nowMs);
  const startTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  ).getTime();
  const startNow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const diffDays = Math.round((startNow - startTarget) / 86_400_000);
  if (diffDays === 0) return 'Hari Ini';
  if (diffDays === 1) return 'Kemarin';
  return target.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

async function ensureChatAuth(user?: AuthUser | null): Promise<void> {
  if (auth.currentUser) return;
  try {
    const email =
      user?.email ||
      (user?.username ? `${user.username}@oppkpke.com` : 'admin@oppkpke.com');
    const pwd = user?.password_hint || 'admin';
    await syncFirebaseEmailAuth(email, pwd);
  } catch {
    // Biarkan pemanggil menangani error Firestore jika auth gagal
  }
}

function resolveTimestampMs(rawMs: unknown, rawIso: unknown, serverTs: unknown): number {
  if (typeof rawMs === 'number' && Number.isFinite(rawMs) && rawMs > 0) {
    return rawMs;
  }
  if (
    serverTs &&
    typeof serverTs === 'object' &&
    'toMillis' in serverTs &&
    typeof (serverTs as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (serverTs as { toMillis: () => number }).toMillis();
  }
  if (typeof rawIso === 'string' && rawIso) {
    const parsed = Date.parse(rawIso);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

export const LiveChatService = {
  async upsertPresence(
    user: AuthUser,
    activeOpd: OPD | null,
    isOnline: boolean
  ): Promise<{ success: boolean; error?: string }> {
    try {
      await ensureChatAuth(user);
      const presenceId = getPresenceIdForUser(user, activeOpd);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      const instansiLabel = getChatDisplayLabel(user, activeOpd);
      const instansiLengkap = getChatFullInstansi(user, activeOpd);

      await setDoc(
        doc(db, PRESENCE_COLLECTION, presenceId),
        {
          presence_id: presenceId,
          opd_id: user.role === 'ADMIN' ? null : user.opd_id || activeOpd?.opd_id || null,
          user_id: user.user_id,
          user_name:
            user.role === 'ADMIN'
              ? user.username || user.display_name || instansiLabel
              : user.display_name || instansiLabel,
          instansi_label: instansiLabel,
          instansi_lengkap: instansiLengkap,
          kategori:
            user.role === 'ADMIN'
              ? 'Admin'
              : user.kategori || activeOpd?.kategori || 'OPD/Dinas/Badan',
          role: user.role,
          is_online: isOnline,
          last_seen_iso: nowIso,
          last_seen_ms: nowMs,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      return { success: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { success: false, error: msg };
    }
  },

  subscribeToPresence(
    onUpdate: (records: LivePresenceRecord[]) => void,
    onError?: (errorMessage: string) => void
  ): () => void {
    const colRef = collection(db, PRESENCE_COLLECTION);
    return onSnapshot(
      colRef,
      (snapshot) => {
        const list: LivePresenceRecord[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          const lastSeenMs = resolveTimestampMs(
            data.last_seen_ms,
            data.last_seen_iso,
            data.updatedAt
          );
          list.push({
            presence_id: String(data.presence_id || docSnap.id),
            opd_id: data.opd_id ? String(data.opd_id) : null,
            user_id: String(data.user_id || ''),
            user_name: String(data.user_name || data.instansi_label || 'Pengguna'),
            instansi_label: String(data.instansi_label || docSnap.id),
            instansi_lengkap: String(
              data.instansi_lengkap || data.instansi_label || docSnap.id
            ),
            kategori: (data.kategori as InstansiKategori) || 'OPD/Dinas/Badan',
            role: data.role === 'ADMIN' ? 'ADMIN' : 'OPD',
            is_online: Boolean(data.is_online),
            last_seen_iso: String(
              data.last_seen_iso || new Date(lastSeenMs).toISOString()
            ),
            last_seen_ms: lastSeenMs,
          });
        });
        onUpdate(list);
      },
      (error) => {
        onError?.(error.message || 'Gagal memuat status online/offline instansi.');
      }
    );
  },

  subscribeToGroupMessages(
    onUpdate: (messages: LiveChatMessage[]) => void,
    onError?: (errorMessage: string) => void
  ): () => void {
    const q = query(
      collection(db, MESSAGES_COLLECTION),
      orderBy('created_at_ms', 'desc'),
      limit(120)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const deduped = new Map<string, LiveChatMessage>();
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          const createdMs = resolveTimestampMs(
            data.created_at_ms,
            data.created_at_iso,
            data.createdAt
          );
          const id = String(data.message_id || docSnap.id);
          deduped.set(id, {
            message_id: id,
            room_id: String(data.room_id || LIVE_CHAT_ROOM_ID),
            sender_presence_id: String(
              data.sender_presence_id ||
                (data.sender_role === 'ADMIN'
                  ? ADMIN_PRESENCE_ID
                  : data.sender_opd_id || data.sender_user_id || '')
            ),
            sender_user_id: String(data.sender_user_id || ''),
            sender_opd_id: data.sender_opd_id ? String(data.sender_opd_id) : null,
            sender_name: String(data.sender_name || 'Pengguna'),
            sender_instansi: String(data.sender_instansi || 'Instansi'),
            sender_instansi_full: String(
              data.sender_instansi_full || data.sender_instansi || 'Instansi'
            ),
            sender_role: data.sender_role === 'ADMIN' ? 'ADMIN' : 'OPD',
            text: String(data.text || ''),
            reply_to_id: data.reply_to_id ? String(data.reply_to_id) : null,
            reply_to_sender: data.reply_to_sender ? String(data.reply_to_sender) : null,
            reply_to_text: data.reply_to_text ? String(data.reply_to_text) : null,
            created_at_iso: String(
              data.created_at_iso || new Date(createdMs).toISOString()
            ),
            created_at_ms: createdMs,
          });
        });

        const sortedAsc = Array.from(deduped.values()).sort(
          (a, b) => a.created_at_ms - b.created_at_ms
        );
        onUpdate(sortedAsc);
      },
      (error) => {
        onError?.(error.message || 'Gagal menyambung ke Grup Diskusi Live Chat.');
      }
    );
  },

  async sendGroupMessage(params: {
    user: AuthUser;
    activeOpd: OPD | null;
    text: string;
    replyTo?: ReplyTarget | null;
  }): Promise<{ success: boolean; message?: LiveChatMessage; error?: string }> {
    const cleanText = params.text.trim().slice(0, 1000);
    if (!cleanText) {
      return { success: false, error: 'Pesan tidak boleh kosong.' };
    }

    try {
      await ensureChatAuth(params.user);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const messageId = `msg_${nowMs}_${Math.random().toString(36).slice(2, 8)}`;
      const presenceId = getPresenceIdForUser(params.user, params.activeOpd);

      const senderInstansi = getChatDisplayLabel(params.user, params.activeOpd);
      const senderInstansiFull = getChatFullInstansi(params.user, params.activeOpd);

      const payload: LiveChatMessage = {
        message_id: messageId,
        room_id: LIVE_CHAT_ROOM_ID,
        sender_presence_id: presenceId,
        sender_user_id: params.user.user_id,
        sender_opd_id:
          params.user.role === 'ADMIN'
            ? null
            : params.user.opd_id || params.activeOpd?.opd_id || null,
        sender_name:
          params.user.role === 'ADMIN'
            ? params.user.username || params.user.display_name || senderInstansi
            : params.user.display_name || senderInstansi,
        sender_instansi: senderInstansi,
        sender_instansi_full: senderInstansiFull,
        sender_role: params.user.role,
        text: cleanText,
        reply_to_id: params.replyTo?.message_id || null,
        reply_to_sender: params.replyTo?.sender_instansi || null,
        reply_to_text: params.replyTo?.text
          ? params.replyTo.text.slice(0, 120)
          : null,
        created_at_iso: nowIso,
        created_at_ms: nowMs,
      };

      await setDoc(doc(db, MESSAGES_COLLECTION, messageId), {
        ...payload,
        createdAt: serverTimestamp(),
      });

      return { success: true, message: payload };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { success: false, error: msg };
    }
  },

  async deleteGroupMessage(
    messageId: string,
    user?: AuthUser | null
  ): Promise<{ success: boolean; error?: string }> {
    try {
      await ensureChatAuth(user);
      await deleteDoc(doc(db, MESSAGES_COLLECTION, messageId));
      return { success: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { success: false, error: msg };
    }
  },
};
