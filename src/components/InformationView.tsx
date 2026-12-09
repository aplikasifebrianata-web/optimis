import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  BookOpen,
  MessageCircle,
  Phone,
  ExternalLink,
  Maximize2,
  Minimize2,
  Plus,
  Edit3,
  Trash2,
  X,
  Clock,
  Building2,
  Download,
} from 'lucide-react';
import { OPD, PeriodePelaporan, UserRole } from '../types/oppkpke';

export interface ContactPersonItem {
  id: string;
  kategori_cp: string;
  nama: string;
  jabatan: string;
  bidang: string;
  whatsapp: string;
  whatsapp_display: string;
  jam_layanan: string;
  topik_bantuan: string;
}

interface InformationViewProps {
  userRole: UserRole;
  activeOpd: OPD;
  activePeriode: PeriodePelaporan;
  userDisplayName: string;
  onShowToast?: (type: 'success' | 'error', text: string) => void;
}

const OFFICIAL_MANUAL_BOOK_PDF_PATH = '/assets/aistudio/manual_book_optimis_df9a3f0f.pdf';
const STORAGE_KEY_CONTACTS = 'e_oppkpke_blora_contact_persons_v3';

const DEFAULT_CONTACT_PERSONS: ContactPersonItem[] = [
  {
    id: 'cp-oppkpke-nita',
    kategori_cp: 'CP OPPKPKE',
    nama: 'Nita',
    jabatan: 'Contact Person Substansi OPPKPKE',
    bidang: 'Bapperida Kabupaten Blora',
    whatsapp: '6282225095694',
    whatsapp_display: '0822-2509-5694',
    jam_layanan: 'Senin – Jumat (Jam Kerja)',
    topik_bantuan:
      'Konsultasi substansi matriks OPPKPKE, strategi penanggulangan kemiskinan, pengisian program/sub kegiatan, dan verifikasi laporan Semester 1 & Semester 2.',
  },
  {
    id: 'cp-optimis-febri',
    kategori_cp: 'CP App OPTIMIS',
    nama: 'Febri',
    jabatan: 'Contact Person Aplikasi OPTIMIS',
    bidang: 'Dinsos PPPA Kabupaten Blora',
    whatsapp: '6281266549200',
    whatsapp_display: '0812-6654-9200',
    jam_layanan: 'Senin – Jumat (Jam Kerja)',
    topik_bantuan:
      'Bantuan teknis penggunaan aplikasi OPTIMIS, kendala login akun instansi/OPD, katalog kode rekening SIPD, dan penginputan matriks.',
  },
];

function normalizeWhatsappNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

function formatDisplayFromPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const local = digits.startsWith('62') ? `0${digits.slice(2)}` : digits;
  if (local.length >= 11) {
    return `${local.slice(0, 4)}-${local.slice(4, 8)}-${local.slice(8)}`;
  }
  return raw;
}

export const InformationView: React.FC<InformationViewProps> = ({
  userRole,
  activeOpd,
  activePeriode,
  userDisplayName,
  onShowToast,
}) => {
  const [isFullscreenPreview, setIsFullscreenPreview] = useState<boolean>(false);

  // State Contact Person (Default: 1. CP OPPKPKE: Nita, 2. CP App OPTIMIS: Febri)
  const [contactPersons, setContactPersons] = useState<ContactPersonItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CONTACTS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_CONTACT_PERSONS;
  });

  // State Modal Edit/Tambah Contact Person (Khusus Admin)
  const [editingContact, setEditingContact] = useState<ContactPersonItem | null>(null);
  const [isContactModalOpen, setIsContactModalOpen] = useState<boolean>(false);
  const [cpKategori, setCpKategori] = useState('');
  const [cpNama, setCpNama] = useState('');
  const [cpJabatan, setCpJabatan] = useState('');
  const [cpBidang, setCpBidang] = useState('Bapperida Kabupaten Blora');
  const [cpWhatsapp, setCpWhatsapp] = useState('');
  const [cpJamLayanan, setCpJamLayanan] = useState('Senin – Jumat (Jam Kerja)');
  const [cpTopik, setCpTopik] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CONTACTS, JSON.stringify(contactPersons));
    } catch {
      // ignore
    }
  }, [contactPersons]);

  const buildWhatsappUrl = (contact: ContactPersonItem) => {
    const cleanPhone = normalizeWhatsappNumber(contact.whatsapp);
    const senderLabel =
      userRole === 'ADMIN'
        ? 'Admin Bapperida'
        : `${userDisplayName} (${activeOpd.singkatan} - ${activeOpd.nama_opd})`;
    const greetingText = `Halo Kak ${contact.nama} (${contact.kategori_cp}), saya ${senderLabel} pengguna aplikasi OPTIMIS Kabupaten Blora (${activePeriode.nama_periode}). Mohon bantuan/konsultasi terkait: `;
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(greetingText)}`;
  };

  const handleOpenAddContact = () => {
    setEditingContact(null);
    setCpKategori('CP Pendamping OPTIMIS');
    setCpNama('');
    setCpJabatan('Tim Koordinator Bapperida');
    setCpBidang('Bapperida Kabupaten Blora');
    setCpWhatsapp('08');
    setCpJamLayanan('Senin – Jumat (Jam Kerja)');
    setCpTopik('');
    setIsContactModalOpen(true);
  };

  const handleOpenEditContact = (cp: ContactPersonItem) => {
    setEditingContact(cp);
    setCpKategori(cp.kategori_cp);
    setCpNama(cp.nama);
    setCpJabatan(cp.jabatan);
    setCpBidang(cp.bidang);
    setCpWhatsapp(cp.whatsapp_display || cp.whatsapp);
    setCpJamLayanan(cp.jam_layanan);
    setCpTopik(cp.topik_bantuan);
    setIsContactModalOpen(true);
  };

  const handleSaveContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cpNama.trim() || !cpWhatsapp.trim()) return;
    const normalizedPhone = normalizeWhatsappNumber(cpWhatsapp.trim());
    const formattedDisplay = formatDisplayFromPhone(cpWhatsapp.trim());

    if (editingContact) {
      setContactPersons((prev) =>
        prev.map((item) =>
          item.id === editingContact.id
            ? {
                ...item,
                kategori_cp: cpKategori.trim() || 'Contact Person',
                nama: cpNama.trim(),
                jabatan: cpJabatan.trim() || 'Tim Pendamping OPTIMIS',
                bidang: cpBidang.trim() || 'Bapperida Kabupaten Blora',
                whatsapp: normalizedPhone,
                whatsapp_display: formattedDisplay,
                jam_layanan: cpJamLayanan.trim() || 'Senin – Jumat (Jam Kerja)',
                topik_bantuan:
                  cpTopik.trim() || 'Layanan konsultasi dan bantuan aplikasi OPTIMIS.',
              }
            : item
        )
      );
      onShowToast?.('success', `Contact Person "${cpNama.trim()}" berhasil diperbarui.`);
    } else {
      const newItem: ContactPersonItem = {
        id: `cp-${Date.now()}`,
        kategori_cp: cpKategori.trim() || 'Contact Person',
        nama: cpNama.trim(),
        jabatan: cpJabatan.trim() || 'Tim Pendamping OPTIMIS',
        bidang: cpBidang.trim() || 'Bapperida Kabupaten Blora',
        whatsapp: normalizedPhone,
        whatsapp_display: formattedDisplay,
        jam_layanan: cpJamLayanan.trim() || 'Senin – Jumat (Jam Kerja)',
        topik_bantuan:
          cpTopik.trim() || 'Layanan konsultasi dan bantuan aplikasi OPTIMIS.',
      };
      setContactPersons((prev) => [...prev, newItem]);
      onShowToast?.('success', `Contact Person "${cpNama.trim()}" berhasil ditambahkan.`);
    }
    setIsContactModalOpen(false);
  };

  const handleDeleteContact = (id: string, nama: string) => {
    setContactPersons((prev) => prev.filter((item) => item.id !== id));
    onShowToast?.('success', `Contact Person "${nama}" telah dihapus.`);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24 }}
      className="space-y-4 sm:space-y-6"
    >
      {/* BAGIAN 1: MANUAL BOOK (LANGSUNG PREVIEW & BISA DI-DOWNLOAD) */}
      <div
        className={`bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-[0_10px_28px_-8px_rgba(15,23,42,0.06)] overflow-hidden transition-all ${
          isFullscreenPreview ? 'fixed inset-2 sm:inset-3 z-50 flex flex-col' : ''
        }`}
      >
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-emerald-50 border border-emerald-200 text-[#059669] flex items-center justify-center shrink-0">
              <BookOpen className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-xl font-extrabold tracking-tight text-slate-900">
                Manual Book
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 line-clamp-2 sm:line-clamp-none">
                Panduan Penggunaan Aplikasi OPTIMIS — Bapperida Kab. Blora
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <a
              href={OFFICIAL_MANUAL_BOOK_PDF_PATH}
              download="Manual_Book_OPTIMIS_Bapperida_Kab_Blora.pdf"
              className="min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-[#059669] to-[#047857] hover:from-[#047857] hover:to-[#065F46] rounded-xl shadow-[0_6px_16px_-4px_rgba(5,150,105,0.45)] transition-all cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Download Manual Book (.PDF)</span>
            </a>

            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <a
                href={OFFICIAL_MANUAL_BOOK_PDF_PATH}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>Buka Tab Baru</span>
              </a>

              <button
                type="button"
                onClick={() => setIsFullscreenPreview((prev) => !prev)}
                className="min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[#047857] text-xs font-bold transition-colors cursor-pointer"
              >
                {isFullscreenPreview ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Keluar Penuh</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Layar Penuh</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Live Preview PDF Manual Book */}
        <div
          className={`w-full bg-slate-100 relative ${
            isFullscreenPreview ? 'flex-1 min-h-[420px]' : 'h-[430px] sm:h-[680px]'
          }`}
        >
          <iframe
            src={`${OFFICIAL_MANUAL_BOOK_PDF_PATH}#view=FitH`}
            title="Manual Book OPTIMIS Bapperida Kabupaten Blora"
            className="w-full h-full border-0"
          />
        </div>
      </div>

      {/* BAGIAN 2: CONTACT PERSON DENGAN TOMBOL WHATSAPP */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <MessageCircle className="w-5 h-5 text-emerald-600" />
              <span>Contact Person</span>
            </h3>
            <p className="text-xs text-slate-500">
              Klik tombol <strong className="text-emerald-700">Chat WhatsApp</strong> untuk langsung terhubung ke WhatsApp Contact Person.
            </p>
          </div>

          {userRole === 'ADMIN' && (
            <button
              type="button"
              onClick={handleOpenAddContact}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#059669] to-[#047857] hover:from-[#047857] hover:to-[#065F46] rounded-xl shadow-xs transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Contact Person</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {contactPersons.map((cp, index) => {
            const waUrl = buildWhatsappUrl(cp);
            return (
              <div
                key={cp.id}
                className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-[0_6px_20px_-6px_rgba(15,23,42,0.05)] hover:border-emerald-300 transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0 font-extrabold text-base">
                        <MessageCircle className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-emerald-50 text-[#047857] border border-emerald-200/80">
                            {index + 1}. {cp.kategori_cp}
                          </span>
                          <span className="text-[11px] font-semibold text-emerald-700">
                            · WhatsApp Aktif
                          </span>
                        </div>
                        <h4 className="text-base sm:text-lg font-extrabold text-slate-900 mt-1 leading-snug">
                          {cp.nama}{' '}
                          <span className="text-sm font-mono-tabular font-bold text-emerald-700">
                            ({cp.whatsapp_display || formatDisplayFromPhone(cp.whatsapp)})
                          </span>
                        </h4>
                      </div>
                    </div>

                    {userRole === 'ADMIN' && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenEditContact(cp)}
                          title="Edit Contact Person"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#059669] hover:bg-emerald-50 transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {contactPersons.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteContact(cp.id, cp.nama)}
                            title="Hapus Contact Person"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#F4F9F7] border border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="flex items-center gap-2 text-slate-700 font-semibold">
                      <Building2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                      <span className="truncate">{cp.bidang}</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-500 text-[11px]">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{cp.jam_layanan}</span>
                    </div>
                    <div className="flex items-center gap-2 text-emerald-700 font-mono-tabular font-bold text-xs sm:col-span-2 pt-0.5">
                      <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>
                        Nomor WhatsApp: {cp.whatsapp_display || formatDisplayFromPhone(cp.whatsapp)}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    {cp.topik_bantuan}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 hover:to-emerald-600 active:scale-[0.98] text-white font-bold text-xs shadow-[0_6px_16px_-4px_rgba(16,185,129,0.45)] flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      Chat WhatsApp {cp.nama} ({cp.whatsapp_display || formatDisplayFromPhone(cp.whatsapp)})
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-85 shrink-0" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* MODAL TAMBAH / EDIT CONTACT PERSON (KHUSUS ADMIN) */}
      <AnimatePresence>
        {isContactModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsContactModalOpen(false)}
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl border border-slate-200 max-w-lg w-full p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {editingContact
                      ? 'Edit Contact Person WhatsApp'
                      : 'Tambah Contact Person WhatsApp'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Nomor WhatsApp akan langsung terhubung ke tombol Chat WhatsApp pada menu Informasi.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsContactModalOpen(false)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveContact} className="space-y-3.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Kategori CP <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={cpKategori}
                      onChange={(e) => setCpKategori(e.target.value)}
                      placeholder="Contoh: CP OPPKPKE / CP App OPTIMIS"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Nama Contact Person <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={cpNama}
                      onChange={(e) => setCpNama(e.target.value)}
                      placeholder="Contoh: Nita / Febri"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#059669]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Nomor WhatsApp <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={cpWhatsapp}
                      onChange={(e) => setCpWhatsapp(e.target.value)}
                      placeholder="Contoh: 082225095694"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Instansi / Bidang
                    </label>
                    <input
                      type="text"
                      value={cpBidang}
                      onChange={(e) => setCpBidang(e.target.value)}
                      placeholder="Bapperida Kabupaten Blora"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#059669]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Deskripsi Topik Bantuan
                  </label>
                  <textarea
                    rows={3}
                    value={cpTopik}
                    onChange={(e) => setCpTopik(e.target.value)}
                    placeholder="Tuliskan lingkup konsultasi yang dilayani oleh Contact Person ini..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#059669]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsContactModalOpen(false)}
                    className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl cursor-pointer"
                  >
                    Simpan Contact Person
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
