import * as XLSX from 'xlsx';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { db, auth, syncFirebaseEmailAuth } from '../firebase';
import { KodeSipdItem, OPD } from '../types/oppkpke';

// Data awal Kode SIPD di-0-kan (kosong) sampai pengguna melampirkan / mengunggah CSV baru
const SIPD_CSV_URLS: string[] = [];
const SIPD_CHUNK_SIZE = 120;
const SIPD_BATCH_CONCURRENCY = 3;

export interface SipdSyncProgress {
  phase:
    | 'auth'
    | 'checking'
    | 'pushing'
    | 'pulling'
    | 'cleaning'
    | 'finalizing'
    | 'done'
    | 'error';
  percent: number;
  current: number;
  total: number;
  message: string;
}

export type SipdSyncProgressCallback = (progress: SipdSyncProgress) => void;

const LEGACY_SIPD_KEYS = [
  'e_oppkpke_blora_sipd_uploaded_master_v1',
  'e_oppkpke_blora_sipd_uploaded_meta_v1',
  'e_oppkpke_blora_sipd_custom_v1',
  'e_oppkpke_blora_sipd_edited_v1',
  'e_oppkpke_blora_sipd_deleted_v1',
];

const SIPD_STORAGE_KEYS = {
  UPLOADED_MASTER: 'e_oppkpke_blora_sipd_uploaded_master_v2',
  UPLOADED_META: 'e_oppkpke_blora_sipd_uploaded_meta_v2',
  CUSTOM_ITEMS: 'e_oppkpke_blora_sipd_custom_v2',
  EDITED_MAP: 'e_oppkpke_blora_sipd_edited_v2',
  DELETED_IDS: 'e_oppkpke_blora_sipd_deleted_v2',
  DIRTY_AT: 'e_oppkpke_blora_sipd_dirty_at_v2',
};

// Bersihkan cache v1 lama agar data Kode SIPD benar-benar 0
try {
  LEGACY_SIPD_KEYS.forEach((k) => localStorage.removeItem(k));
} catch {
  // ignore storage errors
}

let cachedAllCsvRows: KodeSipdItem[] | null = null;
let cachedUniqueCsvRows: KodeSipdItem[] | null = null;
let loadingPromise: Promise<{
  uniqueRows: KodeSipdItem[];
  allRows: KodeSipdItem[];
}> | null = null;

// Lock agar pull/snapshot dari Firestore tidak pernah menimpa proses push yang sedang berjalan
let isPushingToCloud = false;
let inFlightPushPromise: Promise<{ success: boolean; error?: string }> | null = null;
let lastPushFinishedAtMs = 0;

/**
 * Kamus singkatan resmi Perangkat Daerah / Instansi Kabupaten Blora ke Nama Sub Unit SIPD
 * agar pencocokan instansi 100% akurat dan tidak pernah salah kamar antar-dinas/unit.
 */
const INSTANSI_ALIAS_TO_CANONICAL: Record<string, string> = {
  DINSOS: 'DINAS SOSIAL PEMBERDAYAAN PEREMPUAN DAN PERLINDUNGAN ANAK',
  'DINSOS P3A': 'DINAS SOSIAL PEMBERDAYAAN PEREMPUAN DAN PERLINDUNGAN ANAK',
  'DINSOS PPPA': 'DINAS SOSIAL PEMBERDAYAAN PEREMPUAN DAN PERLINDUNGAN ANAK',
  'DINAS P3A': 'DINAS SOSIAL PEMBERDAYAAN PEREMPUAN DAN PERLINDUNGAN ANAK',
  'DINAS SOSIAL': 'DINAS SOSIAL PEMBERDAYAAN PEREMPUAN DAN PERLINDUNGAN ANAK',
  'DINAS SOSIAL P3A': 'DINAS SOSIAL PEMBERDAYAAN PEREMPUAN DAN PERLINDUNGAN ANAK',
  'DINAS SOSIAL PPPA': 'DINAS SOSIAL PEMBERDAYAAN PEREMPUAN DAN PERLINDUNGAN ANAK',
  DINKES: 'DINAS KESEHATAN DAERAH',
  DINKESDA: 'DINAS KESEHATAN DAERAH',
  'DINAS KESEHATAN': 'DINAS KESEHATAN DAERAH',
  DINDIK: 'DINAS PENDIDIKAN',
  DPUPR: 'DINAS PEKERJAAN UMUM DAN PENATAAN RUANG',
  DINRUMKIMHUB: 'DINAS PERUMAHAN PERMUKIMAN DAN PERHUBUNGAN',
  'SATPOL PP': 'SATUAN POLISI PAMONG PRAJA DAN PEMADAM KEBAKARAN',
  'SATPOL PP DAN DAMKAR': 'SATUAN POLISI PAMONG PRAJA DAN PEMADAM KEBAKARAN',
  SATPOLPP: 'SATUAN POLISI PAMONG PRAJA DAN PEMADAM KEBAKARAN',
  BPBD: 'BADAN PENANGGULANGAN BENCANA DAERAH',
  DP4: 'DINAS PANGAN PERTANIAN PETERNAKAN DAN PERIKANAN',
  'DP4 BLORA': 'DINAS PANGAN PERTANIAN PETERNAKAN DAN PERIKANAN',
  DLH: 'DINAS LINGKUNGAN HIDUP',
  DUKCAPIL: 'DINAS KEPENDUDUKAN DAN PENCATATAN SIPIL',
  DISDUKCAPIL: 'DINAS KEPENDUDUKAN DAN PENCATATAN SIPIL',
  DINDAGKOP: 'DINAS PERDAGANGAN KOPERASI USAHA KECIL DAN MENENGAH',
  'DINDAGKOP UKM': 'DINAS PERDAGANGAN KOPERASI USAHA KECIL DAN MENENGAH',
  DPMPTSP: 'DINAS PENANAMAN MODAL DAN PELAYANAN TERPADU SATU PINTU',
  DINPORABUDPAR: 'DINAS KEPEMUDAAN OLAHRAGA KEBUDAYAAN DAN PARIWISATA',
  DINARPUS: 'DINAS PERPUSTAKAAN DAN KEARSIPAN',
  DINNAKERPERIN: 'DINAS PERINDUSTRIAN DAN TENAGA KERJA',
  DPMD: 'DINAS PEMBERDAYAAN MASYARAKAT DAN DESA',
  DALDUKKB: 'DINAS PENGENDALIAN PENDUDUK DAN KELUARGA BERENCANA',
  DINKOMINFO: 'DINAS KOMUNIKASI DAN INFORMATIKA',
  DISKOMINFO: 'DINAS KOMUNIKASI DAN INFORMATIKA',
  SETDA: 'SEKRETARIAT DAERAH',
  SEKDA: 'SEKRETARIAT DAERAH',
  SETWAN: 'SEKRETARIAT DPRD',
  SEKWAN: 'SEKRETARIAT DPRD',
  BAPPERIDA: 'BADAN PERENCANAAN PEMBANGUNAN RISET DAN INOVASI DAERAH',
  'ADMIN BAPPERIDA': 'BADAN PERENCANAAN PEMBANGUNAN RISET DAN INOVASI DAERAH',
  BAPPEDA: 'BADAN PERENCANAAN PEMBANGUNAN RISET DAN INOVASI DAERAH',
  BPPKAD: 'BADAN PENDAPATAN PENGELOLAAN KEUANGAN DAN ASET DAERAH',
  BKPSDM: 'BADAN KEPEGAWAIAN DAN PENGEMBANGAN SUMBER DAYA MANUSIA',
  INSPEKTORAT: 'INSPEKTORAT DAERAH',
  BAKESBANGPOL: 'BADAN KESATUAN BANGSA DAN POLITIK',
  KESBANGPOL: 'BADAN KESATUAN BANGSA DAN POLITIK',
  'RSUD BLORA': 'RSUD DR R SOETIJONO BLORA',
  'RSUD SOETIJONO': 'RSUD DR R SOETIJONO BLORA',
  'RSUD CEPU': 'RSUD DR R SOEPRAPTO CEPU',
  'RSUD SOEPRAPTO': 'RSUD DR R SOEPRAPTO CEPU',
  'RSUD RANDUBLATUNG': 'RSUD SAMIN SUROSENTIKO RANDUBLATUNG',
  'RSUD SAMIN SUROSENTIKO': 'RSUD SAMIN SUROSENTIKO RANDUBLATUNG',
};

/**
 * Normalisasi kanonik nama instansi agar setiap OPD/RSUD/Puskesmas/Kecamatan/Kelurahan
 * terpetakan 1-ke-1 ke NAMA SUB UNIT pada SIPD tanpa risiko salah kamar.
 */
export function canonicalizeInstansiName(rawName: string | null | undefined): string {
  if (!rawName) return '';
  let s = rawName.toUpperCase().trim();

  // Cek langsung pada kamus alias
  if (INSTANSI_ALIAS_TO_CANONICAL[s]) {
    return INSTANSI_ALIAS_TO_CANONICAL[s];
  }

  s = s.replace(/\bRUMAH SAKIT UMUM DAERAH\b/g, 'RSUD');
  s = s.replace(/\bUPTD\s+PUSKESMAS\b/g, 'PUSKESMAS');
  s = s.replace(/\bUPT\s+PUSKESMAS\b/g, 'PUSKESMAS');
  s = s.replace(/^PKM\.?\s+/g, 'PUSKESMAS ');
  s = s.replace(/^KEC\.?\s+/g, 'KECAMATAN ');
  s = s.replace(/^KEL\.?\s+/g, 'KELURAHAN ');
  s = s.replace(/\bKABUPATEN\s+BLORA\b/g, '');
  s = s.replace(/\bKAB\.\s*BLORA\b/g, '');
  s = s.replace(/\bKAB\s+BLORA\b/g, '');
  s = s.replace(/\bOLAH\s+RAGA\b/g, 'OLAHRAGA');
  s = s.replace(/[.,/\-()_]/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();

  if (INSTANSI_ALIAS_TO_CANONICAL[s]) {
    return INSTANSI_ALIAS_TO_CANONICAL[s];
  }

  return s;
}

/**
 * Parser CSV dengan delimiter titik koma (;), koma (,), atau tab (\t) yang mendukung kutipan multiline (RFC-4180)
 */
export function parseDelimitedCsv(text: string, delimiter = ';'): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field.replace(/\s+/g, ' ').trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.replace(/\s+/g, ' ').trim());
        if (row.some(Boolean)) rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.replace(/\s+/g, ' ').trim());
        if (row.some(Boolean)) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field || row.length > 0) {
    row.push(field.replace(/\s+/g, ' ').trim());
    if (row.some(Boolean)) rows.push(row);
  }

  return rows;
}

function getUploadedMasterItems(): KodeSipdItem[] | null {
  if (cachedUniqueCsvRows && cachedUniqueCsvRows.length > 0) {
    return cachedUniqueCsvRows;
  }
  try {
    const raw = localStorage.getItem(SIPD_STORAGE_KEYS.UPLOADED_MASTER);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as KodeSipdItem[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      cachedUniqueCsvRows = parsed;
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveUploadedMasterItems(
  items: KodeSipdItem[],
  meta: { fileName: string; totalRawRows: number; uniqueCount: number; uploadedAt: string }
): boolean {
  cachedUniqueCsvRows = items;
  try {
    localStorage.setItem(SIPD_STORAGE_KEYS.UPLOADED_META, JSON.stringify(meta));
    localStorage.setItem(SIPD_STORAGE_KEYS.UPLOADED_MASTER, JSON.stringify(items));
    return true;
  } catch (e) {
    console.error('Gagal menyimpan master CSV SIPD ke storage:', e);
    try {
      localStorage.setItem(SIPD_STORAGE_KEYS.UPLOADED_META, JSON.stringify(meta));
    } catch {
      // ignore meta storage failure
    }
    return false;
  }
}

export function getUploadedSipdMeta(): {
  fileName: string;
  totalRawRows: number;
  uniqueCount: number;
  uploadedAt: string;
} | null {
  try {
    const raw = localStorage.getItem(SIPD_STORAGE_KEYS.UPLOADED_META);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function getLocalDirtyAt(): string | null {
  try {
    return localStorage.getItem(SIPD_STORAGE_KEYS.DIRTY_AT);
  } catch {
    return null;
  }
}

function setLocalDirtyAt(iso: string | null): void {
  try {
    if (iso) {
      localStorage.setItem(SIPD_STORAGE_KEYS.DIRTY_AT, iso);
    } else {
      localStorage.removeItem(SIPD_STORAGE_KEYS.DIRTY_AT);
    }
  } catch {
    // ignore storage errors
  }
}

function parseIsoMs(iso?: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function getCustomSipdItems(): KodeSipdItem[] {
  try {
    const raw = localStorage.getItem(SIPD_STORAGE_KEYS.CUSTOM_ITEMS);
    if (!raw) return [];
    return JSON.parse(raw) as KodeSipdItem[];
  } catch {
    return [];
  }
}

function saveCustomSipdItems(items: KodeSipdItem[]): void {
  try {
    localStorage.setItem(SIPD_STORAGE_KEYS.CUSTOM_ITEMS, JSON.stringify(items));
  } catch (e) {
    console.error('Gagal menyimpan custom SIPD:', e);
  }
}

function getEditedSipdMap(): Record<string, KodeSipdItem> {
  try {
    const raw = localStorage.getItem(SIPD_STORAGE_KEYS.EDITED_MAP);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, KodeSipdItem>;
  } catch {
    return {};
  }
}

function saveEditedSipdMap(map: Record<string, KodeSipdItem>): void {
  try {
    localStorage.setItem(SIPD_STORAGE_KEYS.EDITED_MAP, JSON.stringify(map));
  } catch (e) {
    console.error('Gagal menyimpan edited SIPD:', e);
  }
}

function getDeletedSipdIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SIPD_STORAGE_KEYS.DELETED_IDS);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

function saveDeletedSipdIds(ids: Set<string>): void {
  try {
    localStorage.setItem(SIPD_STORAGE_KEYS.DELETED_IDS, JSON.stringify(Array.from(ids)));
  } catch (e) {
    console.error('Gagal menyimpan deleted SIPD IDs:', e);
  }
}

function clearLocalOverlayStores(): void {
  try {
    localStorage.removeItem(SIPD_STORAGE_KEYS.CUSTOM_ITEMS);
    localStorage.removeItem(SIPD_STORAGE_KEYS.EDITED_MAP);
    localStorage.removeItem(SIPD_STORAGE_KEYS.DELETED_IDS);
  } catch {
    // ignore storage errors
  }
}

function applyLocalOverrides(baseRows: KodeSipdItem[]): KodeSipdItem[] {
  const customItems = getCustomSipdItems();
  const editedMap = getEditedSipdMap();
  const deletedIds = getDeletedSipdIds();

  const seenIds = new Set<string>();
  const result: KodeSipdItem[] = [];

  for (const item of customItems) {
    if (!item?.sipd_id || deletedIds.has(item.sipd_id) || seenIds.has(item.sipd_id)) continue;
    seenIds.add(item.sipd_id);
    result.push(editedMap[item.sipd_id] ? { ...editedMap[item.sipd_id] } : item);
  }

  for (const item of baseRows) {
    if (!item?.sipd_id || deletedIds.has(item.sipd_id) || seenIds.has(item.sipd_id)) continue;
    seenIds.add(item.sipd_id);
    result.push(editedMap[item.sipd_id] ? { ...editedMap[item.sipd_id] } : item);
  }

  return result;
}

function serializeSipdItemForFirestore(
  item: KodeSipdItem
): Record<string, string | boolean> {
  const clean: Record<string, string | boolean> = {
    sipd_id: String(item.sipd_id || ''),
    nama_urusan: String(item.nama_urusan || ''),
    kode_skpd: String(item.kode_skpd || ''),
    nama_skpd: String(item.nama_skpd || ''),
    kode_sub_unit: String(item.kode_sub_unit || ''),
    nama_sub_unit: String(item.nama_sub_unit || ''),
    kode_bidang_urusan: String(item.kode_bidang_urusan || ''),
    nama_bidang_urusan: String(item.nama_bidang_urusan || ''),
    kode_program: String(item.kode_program || ''),
    nama_program: String(item.nama_program || ''),
    kode_kegiatan: String(item.kode_kegiatan || ''),
    nama_kegiatan: String(item.nama_kegiatan || ''),
    kode_sub_kegiatan: String(item.kode_sub_kegiatan || ''),
    nama_sub_kegiatan: String(item.nama_sub_kegiatan || ''),
  };
  if (item.is_custom) {
    clean.is_custom = true;
  }
  return clean;
}

async function ensureSipdAuth(): Promise<void> {
  if (auth.currentUser) return;
  try {
    await syncFirebaseEmailAuth('admin@oppkpke.com', 'admin');
  } catch {
    // ignore auth errors
  }
}

async function writeChunkWithRetry(
  chunkIndex: number,
  slice: Record<string, string | boolean>[],
  maxRetries = 2
): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      await setDoc(doc(db, 'sipd_chunks', `chunk_${chunkIndex}`), {
        chunkIndex,
        items: slice,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

async function syncSipdMasterToFirestore(
  items: KodeSipdItem[],
  meta: {
    fileName: string;
    totalRawRows: number;
    uniqueCount: number;
    uploadedAt: string;
  } | null,
  onProgress?: SipdSyncProgressCallback
): Promise<{ success: boolean; error?: string; uploadedAt?: string }> {
  // Jika sudah ada proses push yang berjalan, tunggu selesai dulu agar tidak balapan menimpa chunk
  if (inFlightPushPromise) {
    await inFlightPushPromise.catch(() => null);
  }

  const runPush = async (): Promise<{
    success: boolean;
    error?: string;
    uploadedAt?: string;
  }> => {
    isPushingToCloud = true;
    try {
      onProgress?.({
        phase: 'auth',
        percent: 5,
        current: 0,
        total: Math.max(1, Math.ceil(items.length / SIPD_CHUNK_SIZE)),
        message: 'Menghubungkan ke Cloud Firestore...',
      });

      await ensureSipdAuth();

      const totalChunks = Math.ceil(items.length / SIPD_CHUNK_SIZE);
      const effectiveUploadedAt = meta?.uploadedAt || new Date().toISOString();
      const effectiveMeta = {
        fileName: meta?.fileName || 'Master_SIPD_Cloud.csv',
        totalRawRows: Math.max(meta?.totalRawRows ?? items.length, items.length),
        uniqueCount: items.length,
        uploadedAt: effectiveUploadedAt,
      };

      // 1. Unggah seluruh chunk dalam batch terkontrol (3 chunk paralel + retry) agar 100% terjamin tersimpan
      let completedChunks = 0;
      if (totalChunks > 0) {
        onProgress?.({
          phase: 'pushing',
          percent: 12,
          current: 0,
          total: totalChunks,
          message: `Mengunggah paket data SIPD (0 / ${totalChunks})...`,
        });

        for (let start = 0; start < totalChunks; start += SIPD_BATCH_CONCURRENCY) {
          const end = Math.min(start + SIPD_BATCH_CONCURRENCY, totalChunks);
          const batchPromises: Promise<void>[] = [];

          for (let c = start; c < end; c++) {
            const slice = items
              .slice(c * SIPD_CHUNK_SIZE, (c + 1) * SIPD_CHUNK_SIZE)
              .map(serializeSipdItemForFirestore);
            batchPromises.push(writeChunkWithRetry(c, slice));
          }

          await Promise.all(batchPromises);
          completedChunks = end;
          const pct = 12 + Math.round((completedChunks / totalChunks) * 74);
          onProgress?.({
            phase: 'pushing',
            percent: Math.min(86, pct),
            current: completedChunks,
            total: totalChunks,
            message: `Mengunggah paket data SIPD (${completedChunks} / ${totalChunks})...`,
          });
        }
      }

      // 2. Hapus sisa chunk lama (jika jumlah chunk menyusut)
      onProgress?.({
        phase: 'cleaning',
        percent: 90,
        current: completedChunks,
        total: Math.max(1, totalChunks),
        message: 'Membersihkan paket lama di Cloud...',
      });

      const existingChunksSnap = await getDocs(collection(db, 'sipd_chunks'));
      const deletions: Promise<void>[] = [];
      existingChunksSnap.forEach((d) => {
        const idx = Number(d.id.replace('chunk_', ''));
        if (Number.isNaN(idx) || idx >= totalChunks) {
          deletions.push(deleteDoc(doc(db, 'sipd_chunks', d.id)));
        }
      });
      if (deletions.length > 0) {
        await Promise.all(deletions);
      }

      // 3. Perbarui dokumen metadata master HANYA setelah seluruh chunk 100% berhasil ditulis
      onProgress?.({
        phase: 'finalizing',
        percent: 95,
        current: completedChunks,
        total: Math.max(1, totalChunks),
        message: 'Menyimpan versi metadata terbaru ke Cloud...',
      });

      await setDoc(doc(db, 'sipd_meta', 'master'), {
        fileName: effectiveMeta.fileName,
        totalRawRows: effectiveMeta.totalRawRows,
        uniqueCount: effectiveMeta.uniqueCount,
        chunkCount: totalChunks,
        uploadedAt: effectiveMeta.uploadedAt,
        updatedAt: serverTimestamp(),
      });

      // Sinkronkan localStorage & bersihkan flag dirty setelah Cloud 100% mengonfirmasi
      const persistedMaster = saveUploadedMasterItems(items, effectiveMeta);
      if (persistedMaster) {
        clearLocalOverlayStores();
      }
      setLocalDirtyAt(null);
      lastPushFinishedAtMs = Date.now();

      onProgress?.({
        phase: 'done',
        percent: 100,
        current: Math.max(1, totalChunks),
        total: Math.max(1, totalChunks),
        message: `Sinkronisasi selesai (${items.length.toLocaleString('id-ID')} Kode SIPD tersimpan di Cloud).`,
      });

      return { success: true, uploadedAt: effectiveMeta.uploadedAt };
    } catch (err) {
      const errMessage =
        err instanceof Error ? err.message : 'Gagal menyinkronkan Kode SIPD ke Cloud Firestore.';
      console.warn('Gagal menyinkronkan Kode SIPD ke Cloud Firestore:', err);
      onProgress?.({
        phase: 'error',
        percent: 100,
        current: 0,
        total: 1,
        message: 'Gagal mengunggah ke Cloud Firestore. Data tetap aman di perangkat ini.',
      });
      return { success: false, error: errMessage };
    } finally {
      isPushingToCloud = false;
    }
  };

  inFlightPushPromise = runPush();
  try {
    return await inFlightPushPromise;
  } finally {
    inFlightPushPromise = null;
  }
}

async function pullSipdMasterFromFirestore(
  onProgress?: SipdSyncProgressCallback,
  options?: { allowOverwriteLocal?: boolean }
): Promise<{
  items: KodeSipdItem[] | null;
  pulledFromCloud: boolean;
  upToDate: boolean;
}> {
  // Jangan pernah menarik/menimpa data lokal saat proses push sedang berjalan atau masih ada perubahan lokal yang belum terkirim
  if (isPushingToCloud || getLocalDirtyAt()) {
    const current = applyLocalOverrides(getUploadedMasterItems() || []);
    return { items: current, pulledFromCloud: false, upToDate: false };
  }

  try {
    onProgress?.({
      phase: 'checking',
      percent: 15,
      current: 0,
      total: 1,
      message: 'Memeriksa versi terbaru di Cloud Firestore...',
    });

    await ensureSipdAuth();
    const localMeta = getUploadedSipdMeta();
    const localMaster = getUploadedMasterItems();
    const localMerged = applyLocalOverrides(localMaster || []);
    const localTimeMs = parseIsoMs(localMeta?.uploadedAt);

    const metaSnap = await getDoc(doc(db, 'sipd_meta', 'master'));
    if (!metaSnap.exists()) {
      return { items: localMerged.length > 0 ? localMerged : null, pulledFromCloud: false, upToDate: true };
    }

    const metaData = metaSnap.data();
    const chunkCount = Number(metaData.chunkCount) || 0;
    const remoteUploadedAt = String(metaData.uploadedAt || '');
    const remoteUniqueCount = Number(metaData.uniqueCount) || 0;
    const remoteTimeMs = parseIsoMs(remoteUploadedAt);

    // Jika Cloud kosong / di-reset secara eksplisit lebih baru dari data lokal
    if (chunkCount === 0 || remoteUniqueCount === 0) {
      if (
        remoteTimeMs > localTimeMs &&
        remoteUploadedAt &&
        !getLocalDirtyAt() &&
        !isPushingToCloud
      ) {
        cachedAllCsvRows = [];
        cachedUniqueCsvRows = [];
        localStorage.removeItem(SIPD_STORAGE_KEYS.UPLOADED_MASTER);
        localStorage.setItem(
          SIPD_STORAGE_KEYS.UPLOADED_META,
          JSON.stringify({
            fileName: String(metaData.fileName || ''),
            totalRawRows: 0,
            uniqueCount: 0,
            uploadedAt: remoteUploadedAt,
          })
        );
        clearLocalOverlayStores();
        onProgress?.({
          phase: 'done',
          percent: 100,
          current: 1,
          total: 1,
          message: 'Data Kode SIPD diselaraskan (kosong sesuai Cloud).',
        });
        return { items: [], pulledFromCloud: true, upToDate: true };
      }
      return { items: localMerged, pulledFromCloud: false, upToDate: true };
    }

    // Jika data lokal sudah sama persis dengan versi Cloud (timestamp & jumlah cocok)
    if (
      !options?.allowOverwriteLocal &&
      localMaster &&
      localMeta &&
      localMeta.uploadedAt === remoteUploadedAt &&
      localMerged.length === remoteUniqueCount
    ) {
      onProgress?.({
        phase: 'done',
        percent: 100,
        current: 1,
        total: 1,
        message: 'Data Kode SIPD sudah versi terbaru.',
      });
      return { items: localMerged, pulledFromCloud: false, upToDate: true };
    }

    // Lindungi data lokal jika timestamp lokal LEBIH BARU dari Cloud (jangan pernah downgrade!)
    if (localMerged.length > 0 && localTimeMs > remoteTimeMs) {
      return { items: localMerged, pulledFromCloud: false, upToDate: false };
    }

    onProgress?.({
      phase: 'pulling',
      percent: 45,
      current: 0,
      total: Math.max(1, chunkCount),
      message: `Mengunduh ${chunkCount} paket data Kode SIPD dari Cloud...`,
    });

    const chunksSnap = await getDocs(collection(db, 'sipd_chunks'));
    if (chunksSnap.empty) {
      return { items: localMerged.length > 0 ? localMerged : null, pulledFromCloud: false, upToDate: false };
    }

    // Cek ulang lock tepat sebelum menimpa lokal (mencegah race condition saat user baru saja klik Simpan)
    if (isPushingToCloud || getLocalDirtyAt()) {
      const latestLocal = applyLocalOverrides(getUploadedMasterItems() || []);
      return { items: latestLocal, pulledFromCloud: false, upToDate: false };
    }

    onProgress?.({
      phase: 'finalizing',
      percent: 82,
      current: chunksSnap.size,
      total: Math.max(1, chunkCount),
      message: 'Menyusun & menyimpan data Kode SIPD ke perangkat...',
    });

    const sortedChunks = chunksSnap.docs
      .map((d) => d.data() as { chunkIndex?: number; items?: KodeSipdItem[] })
      .sort((a, b) => (Number(a.chunkIndex) || 0) - (Number(b.chunkIndex) || 0));

    const combined: KodeSipdItem[] = [];
    const seenIds = new Set<string>();
    sortedChunks.forEach((ch) => {
      if (Array.isArray(ch.items)) {
        ch.items.forEach((item) => {
          if (item?.sipd_id && !seenIds.has(item.sipd_id)) {
            seenIds.add(item.sipd_id);
            combined.push(item);
          }
        });
      }
    });

    if (combined.length > 0) {
      const persisted = saveUploadedMasterItems(combined, {
        fileName: String(metaData.fileName || 'Kode_SIPD_Firestore.csv'),
        totalRawRows: Number(metaData.totalRawRows) || combined.length,
        uniqueCount: combined.length,
        uploadedAt: remoteUploadedAt || new Date().toISOString(),
      });
      if (persisted) {
        clearLocalOverlayStores();
      }
      cachedAllCsvRows = combined;
    }

    onProgress?.({
      phase: 'done',
      percent: 100,
      current: Math.max(1, chunkCount),
      total: Math.max(1, chunkCount),
      message: `Berhasil menarik ${combined.length.toLocaleString('id-ID')} Kode SIPD dari Cloud.`,
    });

    return { items: combined, pulledFromCloud: true, upToDate: true };
  } catch (err) {
    console.warn('Gagal menarik Kode SIPD dari Cloud Firestore:', err);
    return { items: null, pulledFromCloud: false, upToDate: false };
  }
}

function parse2DRowsIntoSipdDataset(
  rawRows: string[][],
  idPrefix = 'sipd'
): { allParsed: KodeSipdItem[]; uniqueParsed: KodeSipdItem[] } {
  const allParsed: KodeSipdItem[] = [];
  const uniqueMap = new Map<string, KodeSipdItem>();

  if (rawRows.length <= 1) {
    return { allParsed, uniqueParsed: [] };
  }

  const header = rawRows[0].map((h) => h.toUpperCase().trim());
  const findCol = (keywords: string[], fallbackIdx: number) => {
    const foundIdx = header.findIndex((h) => keywords.every((kw) => h.includes(kw)));
    return foundIdx >= 0 ? foundIdx : fallbackIdx;
  };

  const isStandard13Col = rawRows[0].length >= 13;

  const idxUrusan = isStandard13Col ? 0 : findCol(['URUSAN'], 0);
  const idxKodeSkpd = isStandard13Col ? 1 : findCol(['KODE', 'SKPD'], 1);
  const idxNamaSkpd = isStandard13Col ? 2 : findCol(['NAMA', 'SKPD'], 2);
  const idxKodeSubUnit = isStandard13Col ? 3 : findCol(['KODE', 'SUB', 'UNIT'], idxKodeSkpd);
  const idxNamaSubUnit = isStandard13Col ? 4 : findCol(['NAMA', 'SUB', 'UNIT'], idxNamaSkpd);
  const idxKodeBidang = isStandard13Col ? 5 : findCol(['KODE', 'BIDANG'], 5);
  const idxNamaBidang = isStandard13Col ? 6 : findCol(['NAMA', 'BIDANG'], 6);
  const idxKodeProg = isStandard13Col ? 7 : findCol(['KODE', 'PROGRAM'], 7);
  const idxNamaProg = isStandard13Col ? 8 : findCol(['NAMA', 'PROGRAM'], 8);
  const idxKodeKeg = isStandard13Col ? 9 : findCol(['KODE', 'KEGIATAN'], 9);
  const idxNamaKeg = isStandard13Col ? 10 : findCol(['NAMA', 'KEGIATAN'], 10);
  const idxKodeSubKeg = isStandard13Col ? 11 : findCol(['KODE', 'SUB', 'KEGIATAN'], 11);
  const idxNamaSubKeg = isStandard13Col ? 12 : findCol(['NAMA', 'SUB', 'KEGIATAN'], 12);

  for (let i = 1; i < rawRows.length; i++) {
    const cols = rawRows[i];
    if (!cols || cols.length < 4) continue;

    const nama_urusan = (cols[idxUrusan] || '').trim();
    const kode_skpd = (cols[idxKodeSkpd] || '').trim();
    const nama_skpd = (cols[idxNamaSkpd] || '').trim();
    const kode_sub_unit = (cols[idxKodeSubUnit] || kode_skpd || '').trim();
    const nama_sub_unit = (cols[idxNamaSubUnit] || nama_skpd || '').trim();
    const kode_bidang_urusan = (cols[idxKodeBidang] || '').trim();
    const nama_bidang_urusan = (cols[idxNamaBidang] || '').trim();
    const kode_program = (cols[idxKodeProg] || '').trim();
    const nama_program = (cols[idxNamaProg] || '').trim();
    const kode_kegiatan = (cols[idxKodeKeg] || '').trim();
    const nama_kegiatan = (cols[idxNamaKeg] || '').trim();
    const kode_sub_kegiatan = (cols[idxKodeSubKeg] || '').trim();
    const nama_sub_kegiatan = (cols[idxNamaSubKeg] || '').trim();

    if (!kode_sub_kegiatan && !nama_sub_kegiatan) continue;

    const unitCanonical = canonicalizeInstansiName(nama_sub_unit || nama_skpd);
    const uniqueKey = `${unitCanonical}|${kode_program}|${kode_kegiatan}|${kode_sub_kegiatan}|${nama_sub_kegiatan}`;
    const uniqueSipdId = `${idPrefix}-u-${kode_sub_unit.replace(/[^a-zA-Z0-9]/g, '')}-${kode_sub_kegiatan.replace(/[^a-zA-Z0-9]/g, '')}`;

    const rowItem: KodeSipdItem = {
      sipd_id: `${idPrefix}-row-${i}`,
      nama_urusan,
      kode_skpd,
      nama_skpd,
      kode_sub_unit,
      nama_sub_unit,
      kode_bidang_urusan,
      nama_bidang_urusan,
      kode_program,
      nama_program,
      kode_kegiatan,
      nama_kegiatan,
      kode_sub_kegiatan,
      nama_sub_kegiatan,
    };

    allParsed.push(rowItem);

    if (!uniqueMap.has(uniqueKey)) {
      uniqueMap.set(uniqueKey, {
        ...rowItem,
        sipd_id: `${uniqueSipdId}-${uniqueMap.size + 1}`,
      });
    }
  }

  return {
    allParsed,
    uniqueParsed: Array.from(uniqueMap.values()),
  };
}

export class SipdService {
  static hasPendingLocalChanges(): boolean {
    return Boolean(getLocalDirtyAt());
  }

  /**
   * Memuat data Kode SIPD dari penyimpanan lokal terlebih dahulu, lalu memeriksa pembaruan dari Cloud secara aman
   * tanpa pernah menimpa perubahan lokal yang belum tersinkronkan.
   */
  static async loadSipdDataset(options?: { skipBackgroundPull?: boolean }): Promise<{
    uniqueRows: KodeSipdItem[];
    allRows: KodeSipdItem[];
  }> {
    const uploadedMaster = getUploadedMasterItems();
    const hasLocalCustom = getCustomSipdItems().length > 0;

    if (uploadedMaster || hasLocalCustom) {
      // Hanya periksa pembaruan Cloud jika tidak sedang push dan tidak ada perubahan lokal yang tertunda
      if (!options?.skipBackgroundPull && !isPushingToCloud && !getLocalDirtyAt()) {
        void pullSipdMasterFromFirestore();
      }
      const merged = applyLocalOverrides(uploadedMaster || []);
      return {
        uniqueRows: merged,
        allRows: cachedAllCsvRows ? applyLocalOverrides(cachedAllCsvRows) : merged,
      };
    }

    // Tarik dari Cloud Firestore apabila localStorage di perangkat/Vercel masih kosong
    const remoteRes = await pullSipdMasterFromFirestore();
    if (remoteRes.items && remoteRes.items.length > 0) {
      const merged = applyLocalOverrides(remoteRes.items);
      return {
        uniqueRows: merged,
        allRows: merged,
      };
    }

    if (cachedUniqueCsvRows && cachedAllCsvRows) {
      return {
        uniqueRows: applyLocalOverrides(cachedUniqueCsvRows),
        allRows: applyLocalOverrides(cachedAllCsvRows),
      };
    }

    if (loadingPromise) {
      return loadingPromise;
    }

    loadingPromise = (async () => {
      let csvText = '';
      for (const url of SIPD_CSV_URLS) {
        try {
          const res = await fetch(url);
          if (res.ok) {
            csvText = await res.text();
            if (csvText.trim().length > 100) break;
          }
        } catch {
          // try next fallback URL
        }
      }

      if (!csvText) {
        cachedAllCsvRows = [];
        cachedUniqueCsvRows = [];
        return {
          uniqueRows: applyLocalOverrides([]),
          allRows: applyLocalOverrides([]),
        };
      }

      const rawRows = parseDelimitedCsv(csvText, ';');
      const { allParsed, uniqueParsed } = parse2DRowsIntoSipdDataset(rawRows, 'sipd');

      cachedAllCsvRows = allParsed;
      cachedUniqueCsvRows = uniqueParsed;

      return {
        uniqueRows: applyLocalOverrides(cachedUniqueCsvRows),
        allRows: applyLocalOverrides(cachedAllCsvRows),
      };
    })();

    try {
      return await loadingPromise;
    } finally {
      loadingPromise = null;
    }
  }

  /**
   * Tambah atau Edit item Kode SIPD lalu langsung unggah ke Cloud Firestore dengan timestamp versi baru
   */
  static async saveSipdItem(
    item: Omit<KodeSipdItem, 'sipd_id'> & { sipd_id?: string | null },
    onProgress?: SipdSyncProgressCallback
  ): Promise<{ item: KodeSipdItem; cloudSynced: boolean; error?: string }> {
    const cleanItem: KodeSipdItem = {
      sipd_id:
        item.sipd_id ||
        `sipd-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      nama_urusan:
        item.nama_urusan.trim() ||
        'URUSAN PEMERINTAHAN WAJIB YANG BERKAITAN DENGAN PELAYANAN DASAR',
      kode_skpd: item.kode_skpd.trim() || '1.00.0.00.0.00.01.0000',
      nama_skpd: item.nama_skpd.trim().toUpperCase(),
      kode_sub_unit:
        item.kode_sub_unit.trim() ||
        item.kode_skpd.trim() ||
        '1.00.0.00.0.00.01.0000',
      nama_sub_unit: (item.nama_sub_unit.trim() || item.nama_skpd.trim()).toUpperCase(),
      kode_bidang_urusan:
        item.kode_bidang_urusan.trim() ||
        item.kode_program.trim().slice(0, 4) ||
        '1.01',
      nama_bidang_urusan:
        item.nama_bidang_urusan.trim().toUpperCase() || 'URUSAN PEMERINTAHAN DAERAH',
      kode_program:
        item.kode_program.trim() || item.kode_sub_kegiatan.trim().slice(0, 7),
      nama_program: item.nama_program.trim(),
      kode_kegiatan:
        item.kode_kegiatan.trim() || item.kode_sub_kegiatan.trim().slice(0, 12),
      nama_kegiatan: item.nama_kegiatan.trim(),
      kode_sub_kegiatan: item.kode_sub_kegiatan.trim(),
      nama_sub_kegiatan: item.nama_sub_kegiatan.trim(),
      is_custom: true,
    };

    const currentBase = applyLocalOverrides(getUploadedMasterItems() || []);
    const existingIdx = currentBase.findIndex((r) => r.sipd_id === cleanItem.sipd_id);
    const updatedMerged =
      existingIdx >= 0
        ? currentBase.map((r, idx) => (idx === existingIdx ? cleanItem : r))
        : [cleanItem, ...currentBase];

    const nowIso = new Date().toISOString();
    const prevMeta = getUploadedSipdMeta();
    const nextMeta = {
      fileName: prevMeta?.fileName || 'Master_SIPD_Cloud.csv',
      totalRawRows: Math.max(prevMeta?.totalRawRows || 0, updatedMerged.length),
      uniqueCount: updatedMerged.length,
      uploadedAt: nowIso,
    };

    // Tandai dirty terlebih dahulu agar listener/pull tidak pernah menimpa perubahan baru ini
    setLocalDirtyAt(nowIso);

    const persistedMaster = saveUploadedMasterItems(updatedMerged, nextMeta);
    if (persistedMaster) {
      clearLocalOverlayStores();
    } else {
      // Fallback jika kuota localStorage penuh: simpan di overlay store
      const customList = getCustomSipdItems();
      const customIdx = customList.findIndex((c) => c.sipd_id === cleanItem.sipd_id);
      if (customIdx >= 0) {
        customList[customIdx] = cleanItem;
        saveCustomSipdItems(customList);
      } else if (existingIdx >= 0) {
        const editedMap = getEditedSipdMap();
        editedMap[cleanItem.sipd_id] = cleanItem;
        saveEditedSipdMap(editedMap);
      } else {
        saveCustomSipdItems([cleanItem, ...customList]);
      }
    }
    cachedAllCsvRows = updatedMerged;

    const pushRes = await syncSipdMasterToFirestore(updatedMerged, nextMeta, onProgress);

    return {
      item: cleanItem,
      cloudSynced: pushRes.success,
      error: pushRes.error,
    };
  }

  /**
   * Hapus item Kode SIPD lalu sinkronkan ke Cloud Firestore dengan timestamp versi baru
   */
  static async deleteSipdItem(
    sipdId: string,
    onProgress?: SipdSyncProgressCallback
  ): Promise<{ cloudSynced: boolean; error?: string }> {
    const currentBase = applyLocalOverrides(getUploadedMasterItems() || []);
    const updatedMerged = currentBase.filter((r) => r.sipd_id !== sipdId);

    const nowIso = new Date().toISOString();
    const prevMeta = getUploadedSipdMeta();
    const nextMeta = {
      fileName: prevMeta?.fileName || 'Master_SIPD_Cloud.csv',
      totalRawRows: updatedMerged.length,
      uniqueCount: updatedMerged.length,
      uploadedAt: nowIso,
    };

    setLocalDirtyAt(nowIso);

    const persistedMaster = saveUploadedMasterItems(updatedMerged, nextMeta);
    if (persistedMaster) {
      clearLocalOverlayStores();
    } else {
      const customList = getCustomSipdItems().filter((c) => c.sipd_id !== sipdId);
      saveCustomSipdItems(customList);
      const deletedIds = getDeletedSipdIds();
      deletedIds.add(sipdId);
      saveDeletedSipdIds(deletedIds);
    }
    cachedAllCsvRows = updatedMerged;

    const pushRes = await syncSipdMasterToFirestore(updatedMerged, nextMeta, onProgress);
    return { cloudSynced: pushRes.success, error: pushRes.error };
  }

  /**
   * Reset seluruh perubahan kustom ke data 0 dan sinkronkan ke Cloud Firestore
   */
  static async resetCustomChanges(
    onProgress?: SipdSyncProgressCallback
  ): Promise<{ cloudSynced: boolean; error?: string }> {
    const nowIso = new Date().toISOString();
    setLocalDirtyAt(nowIso);
    localStorage.removeItem(SIPD_STORAGE_KEYS.UPLOADED_MASTER);
    localStorage.removeItem(SIPD_STORAGE_KEYS.UPLOADED_META);
    clearLocalOverlayStores();
    cachedAllCsvRows = [];
    cachedUniqueCsvRows = [];

    const pushRes = await syncSipdMasterToFirestore(
      [],
      {
        fileName: 'Master_SIPD_Kosong.csv',
        totalRawRows: 0,
        uniqueCount: 0,
        uploadedAt: nowIso,
      },
      onProgress
    );
    return { cloudSynced: pushRes.success, error: pushRes.error };
  }

  /**
   * Import baris Kode SIPD dari file CSV atau Excel (.csv, .xlsx, .xls)
   * Mendukung mode 'replace' (ganti master CSV) maupun 'append' (tambahkan ke daftar)
   */
  static async importFromFile(
    file: File,
    mode: 'replace' | 'append' = 'replace',
    onProgress?: SipdSyncProgressCallback
  ): Promise<{
    importedCount: number;
    totalRawRows: number;
    instansiCount: number;
    cloudSynced: boolean;
    error?: string;
  }> {
    onProgress?.({
      phase: 'checking',
      percent: 4,
      current: 0,
      total: 1,
      message: `Membaca file "${file.name}"...`,
    });

    const fileName = file.name.toLowerCase();
    let rows2D: string[][] = [];

    if (fileName.endsWith('.csv')) {
      const text = await file.text();
      const firstLine = text.split(/\r?\n/)[0] || '';
      const semiCount = (firstLine.match(/;/g) || []).length;
      const commaCount = (firstLine.match(/,/g) || []).length;
      const tabCount = (firstLine.match(/\t/g) || []).length;
      const delimiter =
        semiCount >= commaCount && semiCount >= tabCount
          ? ';'
          : tabCount > commaCount
          ? '\t'
          : ',';
      rows2D = parseDelimitedCsv(text, delimiter);
    } else {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawJson = XLSX.utils.sheet_to_json<(string | number)[]>(firstSheet, {
        header: 1,
        defval: '',
      });
      rows2D = rawJson.map((r) => r.map((cell) => String(cell ?? '').trim()));
    }

    if (rows2D.length <= 1) {
      return {
        importedCount: 0,
        totalRawRows: 0,
        instansiCount: 0,
        cloudSynced: false,
      };
    }

    const { allParsed, uniqueParsed } = parse2DRowsIntoSipdDataset(
      rows2D,
      `sipd-upl-${Date.now().toString(36)}`
    );

    if (uniqueParsed.length === 0) {
      return {
        importedCount: 0,
        totalRawRows: 0,
        instansiCount: 0,
        cloudSynced: false,
      };
    }

    const unitSet = new Set(
      uniqueParsed.map((r) => canonicalizeInstansiName(r.nama_sub_unit || r.nama_skpd))
    );

    const nowIso = new Date().toISOString();
    setLocalDirtyAt(nowIso);

    let pushRes: { success: boolean; error?: string };

    if (mode === 'replace') {
      cachedAllCsvRows = allParsed;
      cachedUniqueCsvRows = uniqueParsed;
      clearLocalOverlayStores();
      const newMeta = {
        fileName: file.name,
        totalRawRows: allParsed.length,
        uniqueCount: uniqueParsed.length,
        uploadedAt: nowIso,
      };
      saveUploadedMasterItems(uniqueParsed, newMeta);
      pushRes = await syncSipdMasterToFirestore(uniqueParsed, newMeta, onProgress);
    } else {
      const currentMerged = applyLocalOverrides(getUploadedMasterItems() || []);
      const markedCustom = uniqueParsed.map((item) => ({ ...item, is_custom: true }));
      const combined = [...markedCustom, ...currentMerged];
      const prevMeta = getUploadedSipdMeta();
      const nextMeta = {
        fileName: prevMeta?.fileName || file.name,
        totalRawRows: Math.max((prevMeta?.totalRawRows || 0) + allParsed.length, combined.length),
        uniqueCount: combined.length,
        uploadedAt: nowIso,
      };
      const persisted = saveUploadedMasterItems(combined, nextMeta);
      if (persisted) {
        clearLocalOverlayStores();
      } else {
        saveCustomSipdItems([...markedCustom, ...getCustomSipdItems()]);
      }
      cachedAllCsvRows = combined;
      pushRes = await syncSipdMasterToFirestore(combined, nextMeta, onProgress);
    }

    return {
      importedCount: uniqueParsed.length,
      totalRawRows: allParsed.length,
      instansiCount: unitSet.size,
      cloudSynced: pushRes.success,
      error: pushRes.error,
    };
  }

  /**
   * Tarik data terbaru dari Cloud Firestore saja (READ-ONLY — tidak pernah menimpa Cloud dengan cache lama browser lain).
   * Digunakan oleh DatabaseService.pullAllFromFirestore() saat login/startup.
   */
  static async pullFromCloudOnly(onProgress?: SipdSyncProgressCallback): Promise<boolean> {
    if (isPushingToCloud || getLocalDirtyAt()) {
      return true;
    }
    const res = await pullSipdMasterFromFirestore(onProgress);
    return res.items !== null;
  }

  /**
   * Sinkronisasi eksplisit 2 arah Kode SIPD dengan Cloud Firestore berbasis versi timestamp & dirty-flag.
   * Tidak pernah menimpa data Cloud yang lebih baru menggunakan cache lama!
   */
  static async syncWithCloud(
    onProgress?: SipdSyncProgressCallback,
    options?: { forcePushIfAdmin?: boolean }
  ): Promise<{
    success: boolean;
    direction: 'pushed' | 'pulled' | 'up_to_date' | 'empty';
    count: number;
    error?: string;
  }> {
    try {
      onProgress?.({
        phase: 'auth',
        percent: 5,
        current: 0,
        total: 1,
        message: 'Menghubungkan ke Cloud Firestore...',
      });

      const localMaster = getUploadedMasterItems();
      const localMerged = applyLocalOverrides(localMaster || []);
      const localMeta = getUploadedSipdMeta();
      const dirtyAt = getLocalDirtyAt();
      const localTimeMs = Math.max(parseIsoMs(localMeta?.uploadedAt), parseIsoMs(dirtyAt));

      await ensureSipdAuth();

      onProgress?.({
        phase: 'checking',
        percent: 12,
        current: 0,
        total: 1,
        message: 'Membandingkan versi data lokal & Cloud Firestore...',
      });

      const metaSnap = await getDoc(doc(db, 'sipd_meta', 'master'));
      const remoteExists = metaSnap.exists();
      const remoteData = remoteExists ? metaSnap.data() : null;
      const remoteUniqueCount = remoteData ? Number(remoteData.uniqueCount) || 0 : 0;
      const remoteChunkCount = remoteData ? Number(remoteData.chunkCount) || 0 : 0;
      const remoteUploadedAt = remoteData ? String(remoteData.uploadedAt || '') : '';
      const remoteTimeMs = parseIsoMs(remoteUploadedAt);

      const hasLegacyOverlays =
        getCustomSipdItems().length > 0 ||
        Object.keys(getEditedSipdMap()).length > 0 ||
        getDeletedSipdIds().size > 0;

      // 1. Jika ada perubahan lokal yang tertunda (dirty / overlay), ATAU lokal lebih baru dari Cloud, ATAU Cloud belum punya data
      const shouldPushLocal =
        Boolean(dirtyAt) ||
        hasLegacyOverlays ||
        (!remoteExists && localMerged.length > 0) ||
        (localMerged.length > 0 && localTimeMs > remoteTimeMs) ||
        (localMerged.length > 0 && remoteUniqueCount === 0 && !remoteUploadedAt);

      if (shouldPushLocal) {
        const pushUploadedAt =
          hasLegacyOverlays && !dirtyAt
            ? new Date().toISOString()
            : dirtyAt || localMeta?.uploadedAt || new Date().toISOString();
        const pushMeta = {
          fileName: localMeta?.fileName || 'Master_SIPD_Cloud.csv',
          totalRawRows: Math.max(localMeta?.totalRawRows || 0, localMerged.length),
          uniqueCount: localMerged.length,
          uploadedAt: pushUploadedAt,
        };
        const pushRes = await syncSipdMasterToFirestore(localMerged, pushMeta, onProgress);
        return {
          success: pushRes.success,
          direction: 'pushed',
          count: localMerged.length,
          error: pushRes.error,
        };
      }

      // 2. Jika Cloud lebih baru daripada lokal, atau lokal masih kosong sedangkan Cloud punya data -> TARIK dari Cloud
      if (
        remoteExists &&
        remoteUniqueCount > 0 &&
        (localMerged.length === 0 || remoteTimeMs > localTimeMs)
      ) {
        const pulled = await pullSipdMasterFromFirestore(onProgress, {
          allowOverwriteLocal: true,
        });
        if (pulled.items && pulled.items.length > 0) {
          return {
            success: true,
            direction: 'pulled',
            count: pulled.items.length,
          };
        }
      }

      // 3. Jika versi lokal & Cloud sama: verifikasi keutuhan chunk di Cloud (jika ada chunk kurang/korup, unggah ulang)
      if (localMerged.length > 0 && remoteExists) {
        const chunksSnap = await getDocs(collection(db, 'sipd_chunks'));
        const expectedChunks = Math.ceil(localMerged.length / SIPD_CHUNK_SIZE);
        const cloudCorrupted =
          chunksSnap.size < Math.max(1, remoteChunkCount) ||
          (options?.forcePushIfAdmin && chunksSnap.size !== expectedChunks);

        if (cloudCorrupted) {
          const repairMeta = {
            fileName: localMeta?.fileName || 'Master_SIPD_Cloud.csv',
            totalRawRows: Math.max(localMeta?.totalRawRows || 0, localMerged.length),
            uniqueCount: localMerged.length,
            uploadedAt: new Date().toISOString(),
          };
          const pushRes = await syncSipdMasterToFirestore(localMerged, repairMeta, onProgress);
          return {
            success: pushRes.success,
            direction: 'pushed',
            count: localMerged.length,
            error: pushRes.error,
          };
        }

        onProgress?.({
          phase: 'done',
          percent: 100,
          current: 1,
          total: 1,
          message: `Data sudah sinkron dengan Cloud (${localMerged.length.toLocaleString('id-ID')} Kode SIPD).`,
        });

        return {
          success: true,
          direction: 'up_to_date',
          count: localMerged.length,
        };
      }

      onProgress?.({
        phase: 'done',
        percent: 100,
        current: 1,
        total: 1,
        message: 'Sinkronisasi selesai (belum ada data Kode SIPD).',
      });

      return {
        success: true,
        direction: 'empty',
        count: 0,
      };
    } catch (err) {
      const errMessage =
        err instanceof Error ? err.message : 'Gagal menyinkronkan Kode SIPD dengan Cloud Firestore.';
      onProgress?.({
        phase: 'error',
        percent: 100,
        current: 0,
        total: 1,
        message: 'Sinkronisasi gagal. Periksa koneksi internet Anda.',
      });
      return {
        success: false,
        direction: 'empty',
        count: 0,
        error: errMessage,
      };
    }
  }

  /**
   * Berlangganan perubahan real-time Kode SIPD di Cloud Firestore secara aman
   * (hanya menarik data bila Cloud benar-benar lebih baru dan tidak ada proses push / dirty lokal)
   */
  static subscribeToSipdCloud(onChanged: () => void): () => void {
    let isDisposed = false;
    let unsub: (() => void) | null = null;

    void ensureSipdAuth().then(() => {
      if (isDisposed) return;
      unsub = onSnapshot(
        doc(db, 'sipd_meta', 'master'),
        (snap) => {
          // Abaikan snapshot saat browser ini sedang push atau memiliki perubahan lokal tertunda
          if (isPushingToCloud || getLocalDirtyAt()) return;
          // Beri jeda 2.5 detik setelah push selesai agar gema snapshot dari push sendiri tidak memicu re-pull
          if (Date.now() - lastPushFinishedAtMs < 2500) return;

          if (snap.exists()) {
            const data = snap.data();
            const remoteUploadedAt = String(data.uploadedAt || '');
            const remoteCount = Number(data.uniqueCount) || 0;
            const remoteTimeMs = parseIsoMs(remoteUploadedAt);
            const localMeta = getUploadedSipdMeta();
            const localMaster = getUploadedMasterItems();
            const localMerged = applyLocalOverrides(localMaster || []);
            const localTimeMs = parseIsoMs(localMeta?.uploadedAt);

            // Jika Cloud di-reset (0) dan timestamp-nya lebih baru dari lokal
            if (
              remoteCount === 0 &&
              localMerged.length > 0 &&
              remoteUploadedAt &&
              remoteTimeMs > localTimeMs
            ) {
              cachedAllCsvRows = [];
              cachedUniqueCsvRows = [];
              localStorage.removeItem(SIPD_STORAGE_KEYS.UPLOADED_MASTER);
              localStorage.setItem(
                SIPD_STORAGE_KEYS.UPLOADED_META,
                JSON.stringify({
                  fileName: String(data.fileName || ''),
                  totalRawRows: 0,
                  uniqueCount: 0,
                  uploadedAt: remoteUploadedAt,
                })
              );
              clearLocalOverlayStores();
              onChanged();
              return;
            }

            // Tarik hanya bila lokal kosong sementara Cloud berisi data, ATAU Cloud secara ketat lebih baru
            const cloudIsStrictlyNewer = remoteTimeMs > localTimeMs;
            const localEmptyAndCloudHasData = localMerged.length === 0 && remoteCount > 0;

            if (localEmptyAndCloudHasData || cloudIsStrictlyNewer) {
              void pullSipdMasterFromFirestore(undefined, {
                allowOverwriteLocal: true,
              }).then((res) => {
                if (res.pulledFromCloud && !isDisposed) {
                  onChanged();
                }
              });
            }
          }
        },
        () => {
          // ignore snapshot error
        }
      );
    });

    return () => {
      isDisposed = true;
      unsub?.();
    };
  }

  /**
   * Export daftar Kode SIPD yang sedang difilter ke Excel (.xlsx)
   */
  static exportToExcel(rows: KodeSipdItem[], filenameSuffix = 'Kab_Blora'): void {
    const sheetData = rows.map((r, idx) => ({
      NO: idx + 1,
      'NAMA URUSAN': r.nama_urusan,
      'KODE SKPD': r.kode_skpd,
      'NAMA SKPD': r.nama_skpd,
      'KODE SUB UNIT': r.kode_sub_unit,
      'NAMA SUB UNIT': r.nama_sub_unit,
      'KODE BIDANG URUSAN': r.kode_bidang_urusan,
      'NAMA BIDANG URUSAN': r.nama_bidang_urusan,
      'KODE PROGRAM': r.kode_program,
      'NAMA PROGRAM': r.nama_program,
      'KODE KEGIATAN': r.kode_kegiatan,
      'NAMA KEGIATAN': r.nama_kegiatan,
      'KODE SUB KEGIATAN': r.kode_sub_kegiatan,
      'NAMA SUB KEGIATAN': r.nama_sub_kegiatan,
    }));

    const ws = XLSX.utils.json_to_sheet(sheetData);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 38 },
      { wch: 24 },
      { wch: 36 },
      { wch: 24 },
      { wch: 36 },
      { wch: 16 },
      { wch: 34 },
      { wch: 14 },
      { wch: 42 },
      { wch: 16 },
      { wch: 44 },
      { wch: 20 },
      { wch: 52 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Kode_SIPD');
    XLSX.writeFile(wb, `Referensi_Kode_SIPD_${filenameSuffix}.xlsx`);
  }

  /**
   * Export daftar Kode SIPD ke format CSV titik-koma (;) sesuai format SIPD
   */
  static exportToCsv(rows: KodeSipdItem[], filenameSuffix = 'Kab_Blora'): void {
    const header = [
      'NAMA URUSAN',
      'KODE SKPD',
      'NAMA SKPD',
      'KODE SUB UNIT',
      'NAMA SUB UNIT',
      'KODE BIDANG URUSAN',
      'NAMA BIDANG URUSAN',
      'KODE PROGRAM',
      'NAMA PROGRAM',
      'KODE KEGIATAN',
      'NAMA KEGIATAN',
      'KODE SUB KEGIATAN',
      'NAMA SUB KEGIATAN',
    ].join(';');

    const escapeCsv = (val: string) => {
      const clean = (val || '').replace(/"/g, '""');
      return clean.includes(';') || clean.includes('\n') ? `"${clean}"` : clean;
    };

    const lines = rows.map((r) =>
      [
        r.nama_urusan,
        r.kode_skpd,
        r.nama_skpd,
        r.kode_sub_unit,
        r.nama_sub_unit,
        r.kode_bidang_urusan,
        r.nama_bidang_urusan,
        r.kode_program,
        r.nama_program,
        r.kode_kegiatan,
        r.nama_kegiatan,
        r.kode_sub_kegiatan,
        r.nama_sub_kegiatan,
      ]
        .map(escapeCsv)
        .join(';')
    );

    const blob = new Blob([[header, ...lines].join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Kode_SIPD_${filenameSuffix}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  /**
   * Mencocokkan baris Kode SIPD dengan OPD di sistem OPTIMIS secara ketat (anti salah kamar)
   */
  static findMatchingOpdId(sipd: KodeSipdItem, allOpds: OPD[]): string | null {
    const sipdUnitCanon = canonicalizeInstansiName(sipd.nama_sub_unit || sipd.nama_skpd);
    if (!sipdUnitCanon) return null;

    const exactMatch = allOpds.find(
      (o) =>
        canonicalizeInstansiName(o.nama_opd) === sipdUnitCanon ||
        canonicalizeInstansiName(o.singkatan) === sipdUnitCanon
    );
    return exactMatch ? exactMatch.opd_id : null;
  }

  /**
   * Mengecek apakah baris SIPD dimiliki oleh OPD yang sedang aktif secara ketat (100% anti salah kamar).
   * Pencocokan dilakukan HANYA terhadap NAMA SUB UNIT (atau NAMA SKPD bila NAMA SUB UNIT kosong)
   * menggunakan nama kanonik sehingga kegiatan Dinsos PPPA tidak mungkin masuk ke dinas lain,
   * kegiatan Puskesmas/RSUD tidak bercampur dengan Dinkesda, dan Kelurahan tidak bercampur dengan Kecamatan.
   */
  static matchesActiveOpd(sipd: KodeSipdItem, activeOpd: OPD): boolean {
    const sipdUnitCanon = canonicalizeInstansiName(sipd.nama_sub_unit || sipd.nama_skpd);
    const opdNameCanon = canonicalizeInstansiName(activeOpd.nama_opd);
    const opdSingkatanCanon = canonicalizeInstansiName(activeOpd.singkatan);

    if (!sipdUnitCanon) return false;
    if (sipdUnitCanon === opdNameCanon) return true;
    if (opdSingkatanCanon && sipdUnitCanon === opdSingkatanCanon) return true;

    return false;
  }

  /**
   * Mengambil seluruh baris Kode SIPD khusus untuk 1 OPD/Instansi tertentu
   */
  static getSipdRowsForOpd(allRows: KodeSipdItem[], targetOpd: OPD): KodeSipdItem[] {
    return allRows.filter((row) => this.matchesActiveOpd(row, targetOpd));
  }
}
