import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  LogIn,
  BarChart3,
  Check,
  Info,
  X,
} from 'lucide-react';
import { AuthUser } from '../types/oppkpke';
import { DatabaseService } from '../services/databaseService';
import { BloraShieldLogo } from './ui/BloraVisuals';

interface LoginViewProps {
  users: AuthUser[];
  onLoginCredentials: (username: string, password: string) => {
    success: boolean;
    message: string;
  };
  onQuickDemoLogin: (user: AuthUser) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onLoginCredentials,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showForgotInfo, setShowForgotInfo] = useState(false);
  const [isCheckingCloud, setIsCheckingCloud] = useState(false);

  useEffect(() => {
    void DatabaseService.pullAllFromFirestore();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = onLoginCredentials(username, password);
    if (res.success) return;

    setIsCheckingCloud(true);
    try {
      await DatabaseService.pullAllFromFirestore();
      const retryRes = onLoginCredentials(username, password);
      if (!retryRes.success) {
        setErrorMsg(retryRes.message);
      }
    } finally {
      setIsCheckingCloud(false);
    }
  };

  return (
    <div className="min-h-screen w-full relative flex flex-col items-center justify-between p-4 sm:p-6 lg:p-10 overflow-hidden select-none bg-gradient-to-br from-[#071F17] via-[#0A3628] to-[#0E5940]">
      {/* Latar Belakang Pemandangan Alam Blora */}
      <div
        className="fixed inset-0 bg-cover bg-center bg-no-repeat scale-[1.01]"
        style={{
          backgroundImage: `url('/assets/aistudio/image_5a766d37.png')`,
        }}
      />

      {/* Overlay Atmosfer Forest Emerald Lembut agar Kontras Glassmorphism Selaras dengan Tema */}
      <div className="fixed inset-0 bg-gradient-to-tr from-[#071F17]/55 via-[#0B3D2C]/35 to-[#10B981]/25 pointer-events-none" />

      {/* Ornamen Cincin Emerald Transparan di Kanan Atas */}
      <div className="fixed -top-28 -right-28 w-[440px] h-[440px] rounded-full border-[52px] border-emerald-300/20 pointer-events-none hidden sm:block" />

      <div className="w-full" />

      {/* KARTU UTAMA GLASSMORPHISM */}
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-[960px] rounded-[32px] bg-gradient-to-br from-white/75 via-white/60 to-white/45 backdrop-blur-md border border-white/70 shadow-[0_28px_80px_-15px_rgba(4,28,20,0.48)] grid grid-cols-1 lg:grid-cols-12 overflow-hidden"
      >
        {/* PANEL KIRI (7/12): Identitas Kabupaten Blora & OPTIMIS */}
        <div className="lg:col-span-7 p-8 sm:p-11 lg:p-12 flex flex-col justify-between gap-8 relative">
          {/* Atas: Logo Kabupaten Blora */}
          <div className="flex items-center gap-4">
            <BloraShieldLogo className="w-16 h-16 shrink-0 drop-shadow-md" />
            <div className="leading-tight">
              <p className="text-xl sm:text-[22px] font-extrabold text-[#07261C] tracking-tight">
                Kabupaten
              </p>
              <p className="text-xl sm:text-[22px] font-extrabold text-[#07261C] tracking-tight">
                Blora
              </p>
            </div>
          </div>

          {/* Tengah: Judul Utama OPTIMIS */}
          <div className="space-y-2.5 my-auto py-2">
            <h1 className="text-3xl sm:text-[42px] font-black tracking-tight text-[#07261C] leading-none">
              OPTIMIS
            </h1>
            <p className="text-base sm:text-[19px] font-bold text-[#0A3628] tracking-tight leading-snug">
              (Optimalisasi Pengentasan Kemiskinan)
            </p>

            {/* Garis Aksen Forest Emerald */}
            <div className="pt-2 pb-2 flex items-center">
              <div className="w-20 h-1 bg-[#059669] rounded-full" />
              <div className="w-28 h-0.5 bg-white/60 rounded-full" />
            </div>

            <p className="text-sm sm:text-[16px] font-medium text-[#113D2E] leading-snug max-w-md">
              Sistem informasi laporan kemiskinan
              <br />
              kabupaten Blora.
            </p>
          </div>

          {/* Bawah: Badge Bersama Membangun Blora */}
          <div className="inline-flex items-center gap-3.5 px-5 py-3.5 rounded-2xl bg-white/55 backdrop-blur-md border border-white/75 shadow-[0_8px_24px_-6px_rgba(4,28,20,0.14)] max-w-sm">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-b from-[#10B981] to-[#047857] flex items-center justify-center text-white shadow-sm shrink-0">
              <div className="w-6 h-6 rounded-full border-2 border-white/90 flex items-center justify-center">
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </div>
            </div>
            <div className="text-xs sm:text-[13.5px] font-semibold text-[#0A3426] leading-snug">
              <p>Bersama Membangun Blora</p>
              <p>Lebih Maju dan Sejahtera</p>
            </div>
          </div>
        </div>

        {/* PANEL KANAN (5/12): Kartu Form Login Akun */}
        <div className="lg:col-span-5 bg-gradient-to-b from-white/92 via-white/85 to-white/75 backdrop-blur-xl lg:rounded-l-[30px] border-t lg:border-t-0 lg:border-l border-white/85 p-8 sm:p-10 flex flex-col justify-center shadow-[-10px_0_30px_rgba(4,28,20,0.08)]">
          <div className="w-full max-w-sm mx-auto space-y-6">
            {/* Ikon Forest Emerald & Judul Login Akun */}
            <div className="text-center space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-b from-[#10B981] to-[#047857] shadow-[0_12px_26px_-6px_rgba(5,150,105,0.55)] flex items-center justify-center mx-auto text-white mb-3">
                <BarChart3 className="w-7 h-7 stroke-[2.2]" />
              </div>
              <h2 className="text-2xl font-extrabold text-[#07261C] tracking-tight">
                Login Akun
              </h2>
              <p className="text-xs font-medium text-slate-600">
                Silakan masuk untuk melanjutkan
              </p>
            </div>

            {errorMsg && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-3 rounded-xl bg-rose-50/95 border border-rose-200 text-xs text-rose-700 font-semibold text-center"
              >
                {errorMsg}
              </motion.div>
            )}

            {/* Form Username & Password */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Input Username */}
              <div className="relative flex items-center bg-white/95 hover:bg-white focus-within:bg-white rounded-xl border border-emerald-950/10 focus-within:border-[#059669] focus-within:ring-2 focus-within:ring-emerald-500/20 shadow-[0_4px_14px_rgba(4,28,20,0.04)] transition-all">
                <div className="pl-4 pr-2.5 text-[#0A4A36]">
                  <User className="w-4 h-4 stroke-[2.2]" />
                </div>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Username atau Email"
                  className="w-full py-3.5 pr-4 text-xs sm:text-[13px] font-medium text-slate-900 placeholder-slate-400 bg-transparent focus:outline-none"
                />
              </div>

              {/* Input Password */}
              <div className="relative flex items-center bg-white/95 hover:bg-white focus-within:bg-white rounded-xl border border-emerald-950/10 focus-within:border-[#059669] focus-within:ring-2 focus-within:ring-emerald-500/20 shadow-[0_4px_14px_rgba(4,28,20,0.04)] transition-all">
                <div className="pl-4 pr-2.5 text-[#0A4A36]">
                  <Lock className="w-4 h-4 stroke-[2.2]" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full py-3.5 pr-10 text-xs sm:text-[13px] font-medium text-slate-900 placeholder-slate-400 bg-transparent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 text-slate-400 hover:text-[#047857] cursor-pointer"
                  aria-label="Tampilkan Password"
                >
                  {showPassword ? (
                    <Eye className="w-4 h-4" />
                  ) : (
                    <EyeOff className="w-4 h-4" />
                  )}
                </button>
              </div>

              {/* Baris Ingat Saya & Lupa Password */}
              <div className="flex items-center justify-between pt-0.5 text-xs">
                <label className="inline-flex items-center gap-2 text-slate-700 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#059669] focus:ring-[#059669]"
                  />
                  <span>Ingat saya</span>
                </label>

                <button
                  type="button"
                  onClick={() => setShowForgotInfo(true)}
                  className="font-semibold text-[#047857] hover:underline cursor-pointer"
                >
                  Lupa Password?
                </button>
              </div>

              {/* Tombol Masuk */}
              <div className="pt-2">
                <motion.button
                  type="submit"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  disabled={isCheckingCloud}
                  className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-[#0E6B4E] via-[#059669] to-[#047857] hover:from-[#0A573F] hover:to-[#065F46] disabled:opacity-70 text-white text-sm font-bold shadow-[0_12px_26px_-6px_rgba(5,150,105,0.6)] flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <LogIn className="w-4 h-4 stroke-[2.5]" />
                  <span>{isCheckingCloud ? 'Menyinkronkan Cloud...' : 'Masuk'}</span>
                </motion.button>
              </div>
            </form>
          </div>
        </div>
      </motion.div>

      {/* FOOTER HAK CIPTA */}
      <div className="relative z-10 w-full max-w-xl flex items-center justify-center gap-4 pt-4 text-white/90 text-xs font-medium drop-shadow-xs">
        <div className="h-px flex-1 bg-gradient-to-r from-transparent to-white/60" />
        <span>© 2026 Pemerintah Kabupaten Blora. All rights reserved.</span>
        <div className="h-px flex-1 bg-gradient-to-l from-transparent to-white/60" />
      </div>

      {/* Modal Informasi Lupa Password / Petunjuk Akun */}
      <AnimatePresence>
        {showForgotInfo && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#059669] flex items-center justify-center">
                    <Info className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Informasi Akses & Reset Password
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowForgotInfo(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs text-slate-600 space-y-2 leading-relaxed">
                <p>
                  Pengelolaan akun dan reset password dilakukan oleh <strong>Administrator Bapperida Kabupaten Blora</strong> melalui menu <strong>Manajemen User</strong>.
                </p>
                <div className="p-3 rounded-xl bg-[#F4F9F7] border border-emerald-950/10 space-y-1 font-mono text-[11px] text-slate-800">
                  <p className="font-sans font-bold text-slate-900">Kredensial Standar:</p>
                  <p>• Role Admin : user <strong>admin</strong> / pass <strong>admin</strong></p>
                  <p>• Contoh OPD : user <strong>dinporabudpar</strong> / pass <strong>lamis123</strong></p>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowForgotInfo(false)}
                  className="px-4 py-2 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-bold cursor-pointer transition-colors"
                >
                  Mengerti
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
