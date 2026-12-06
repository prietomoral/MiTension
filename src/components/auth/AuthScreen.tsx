import React, { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { HeartPulse, Mail, Lock, AlertCircle, CheckCircle2, Loader2, Smartphone } from 'lucide-react';
import { AppFooter } from '../AppFooter';

interface AuthScreenProps {
  onGuestMode: () => void;
}

export function AuthScreen({ onGuestMode }: AuthScreenProps) {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setConfirmationSent(false);

    try {
      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;

        if (data.user && !data.session) {
          setConfirmationSent(true);
        }
      }
    } catch (err: any) {
      setError(err.message || 'Error al autenticar');
    } finally {
      setLoading(false);
    }
  };

  const handleResendEmail = async () => {
    setLoading(true);
    setError(null);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
      });
      if (error) throw error;
      alert('Correo de validación reenviado. Revisa también tu carpeta de Spam.');
    } catch (err: any) {
      setError(err.message || 'No se pudo reenviar el correo');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50/80 via-stone-50 to-amber-50/60 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-md border border-emerald-900/10 overflow-hidden">
        {/* Banner superior con la imagen */}
        <div className="relative h-36 w-full bg-emerald-100">
          <img
            src="/portada-salud.jpg"
            alt="Bienestar cardiovascular y naturaleza"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-white via-white/25 to-transparent" />
          <div className="absolute -bottom-5 left-1/2 -translate-x-1/2 w-12 h-12 bg-rose-100 text-rose-600 ring-4 ring-white rounded-2xl flex items-center justify-center shadow-sm">
            <HeartPulse className="w-6 h-6" />
          </div>
        </div>

        <div className="px-6 sm:px-8 pt-8 pb-7">
          <div className="flex flex-col items-center mb-6 text-center">
            <h1 className="text-2xl font-bold text-slate-900">MiTensión</h1>
            <p className="text-sm text-slate-500 mt-1">
              Control arterial inteligente, medicación y evolución clínica
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {confirmationSent ? (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold">¡Cuenta creada! Revisa tu correo</p>
                  <p className="mt-1 text-emerald-800">
                    Hemos enviado un enlace de validación a <strong>{email}</strong>. Haz clic en él para activar tu cuenta y poder iniciar sesión (revisa también la carpeta de <em>Spam</em>).
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmationSent(false);
                    setIsLogin(true);
                  }}
                  className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-xl transition cursor-pointer"
                >
                  Ya lo he confirmado, ir a Iniciar sesión
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleResendEmail}
                  className="w-full py-1.5 text-xs text-emerald-700 hover:underline cursor-pointer"
                >
                  ¿No te ha llegado? Reenviar correo de validación
                </button>
              </div>
            </div>
          ) : (
            <>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Correo electrónico
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="tu@email.com"
                      className="w-full pl-10 pr-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Contraseña
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full pl-10 pr-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium rounded-xl transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  {isLogin ? 'Iniciar sesión' : 'Crear cuenta'}
                </button>
              </form>

              <div className="mt-4 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setIsLogin(!isLogin);
                    setError(null);
                  }}
                  className="text-sm text-emerald-700 hover:underline cursor-pointer"
                >
                  {isLogin ? '¿No tienes cuenta? Regístrate' : '¿Ya tienes cuenta? Inicia sesión'}
                </button>
              </div>
            </>
          )}

          <div className="mt-6 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onGuestMode}
              className="w-full py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Smartphone className="w-4 h-4 text-slate-500" />
              <span>Continuar sin cuenta (solo guardado local)</span>
            </button>
          </div>

          <AppFooter compact />
        </div>
      </div>
    </div>
  );
}
