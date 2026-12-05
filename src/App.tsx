import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { pullFromCloud } from './lib/offlineSync';
import { exportToCSV, exportToJSON } from './lib/dataPortability';
import { useOfflineSync } from './hooks/useOfflineSync';
import { AuthScreen } from './components/auth/AuthScreen';
import {
  HeartPulse,
  Wifi,
  WifiOff,
  RefreshCw,
  LogOut,
  PlusCircle,
  Activity,
  Pill,
  FileText,
  Download
} from 'lucide-react';

type Tab = 'registro' | 'dashboard' | 'salud' | 'informes';

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [guestMode, setGuestMode] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('registro');
  const { isOnline, pendingCount, isSyncing, triggerSync } = useOfflineSync();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session?.user) {
        pullFromCloud(session.user.id).catch(console.error);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session?.user) {
        pullFromCloud(session.user.id).catch(console.error);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  if (!session && !guestMode) {
    return <AuthScreen onGuestMode={() => setGuestMode(true)} />;
  }

  const userId = session?.user?.id || 'local-guest-user';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Cabecera */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-rose-600 text-white rounded-lg flex items-center justify-center">
              <HeartPulse className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight">MiTensión</span>
              <span className="hidden sm:inline-block ml-2 text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                {guestMode ? 'Modo Local' : session?.user.email}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Indicador Offline / Sync */}
            <button
              onClick={triggerSync}
              title="Sincronizar ahora"
              className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-full border transition ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span>{isOnline ? 'En línea' : 'Sin conexión'}</span>
              {pendingCount > 0 && (
                <span className="ml-1 px-1.5 py-0.2 bg-amber-500 text-white rounded-full">
                  {pendingCount}
                </span>
              )}
              {isSyncing && <RefreshCw className="w-3 h-3 animate-spin" />}
            </button>

            <button
              onClick={() => {
                if (guestMode) setGuestMode(false);
                else supabase.auth.signOut();
              }}
              title="Cerrar sesión"
              className="p-2 text-slate-500 hover:text-rose-600 hover:bg-slate-100 rounded-lg transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navegación por pestañas */}
        <nav className="max-w-5xl mx-auto px-4 flex gap-1 overflow-x-auto border-t border-slate-100">
          {[
            { id: 'registro', label: 'Registrar Toma', icon: PlusCircle },
            { id: 'dashboard', label: 'Gráficas y Corazón', icon: Activity },
            { id: 'salud', label: 'Medicación y Hábitos', icon: Pill },
            { id: 'informes', label: 'Informes y Datos', icon: FileText },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as Tab)}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition whitespace-nowrap ${
                  active
                    ? 'border-rose-600 text-rose-600'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Contenido principal */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6">
        {activeTab === 'registro' && (
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h2 className="text-lg font-semibold mb-1">Nueva medición</h2>
            <p className="text-sm text-slate-500 mb-4">
              Aquí irá el formulario con autopaso, triple toma, voz y OCR (Usuario activo: {userId.slice(0, 8)}...).
            </p>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h2 className="text-lg font-semibold mb-1">Evolución y Análisis Vascular</h2>
            <p className="text-sm text-slate-500">
              Aquí irán las gráficas de doble curva, métricas PAM/PP y el esquema interactivo de corazón y arterias.
            </p>
          </div>
        )}

        {activeTab === 'salud' && (
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h2 className="text-lg font-semibold mb-1">Medicación, Dieta y Ejercicio</h2>
            <p className="text-sm text-slate-500">
              Aquí irá el control de stock de pastillas, avisos de receta y recomendaciones adaptativas.
            </p>
          </div>
        )}

        {activeTab === 'informes' && (
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <h2 className="text-lg font-semibold">Portabilidad e Informes Clínicos</h2>
            <p className="text-sm text-slate-500">
              Exporta tu historial completo o genera el informe PDF para tu consulta médica.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                onClick={exportToCSV}
                className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition"
              >
                <Download className="w-4 h-4" />
                Exportar CSV (Excel)
              </button>
              <button
                onClick={exportToJSON}
                className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition"
              >
                <Download className="w-4 h-4" />
                Copia de seguridad JSON
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;