import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { QuickEntryForm } from './components/capture/QuickEntryForm';
import { ClinicalDashboard } from './components/dashboard/ClinicalDashboard';
import { MedicationManager } from './components/health/MedicationManager';
import { ReportsAndPortability } from './components/reports/ReportsAndPortability';
import { DailyMedicationReminder } from './components/medications/DailyMedicationReminder';
import { supabase } from './lib/supabase';
import { pullFromCloud, subscribeToCloudChanges } from './lib/offlineSync';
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
} from 'lucide-react';

type Tab = 'registro' | 'dashboard' | 'salud' | 'informes';

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [guestMode, setGuestMode] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('registro');
  const [syncVersion, setSyncVersion] = useState(0);
  const { isOnline, pendingCount, isSyncing, triggerSync } = useOfflineSync();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session?.user) {
        pullFromCloud(session.user.id)
          .then(() => setSyncVersion((v) => v + 1))
          .catch(console.error);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session?.user) {
        pullFromCloud(session.user.id)
          .then(() => setSyncVersion((v) => v + 1))
          .catch(console.error);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Suscripción en tiempo real para recibir inserciones, cambios y borrados al instante
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) return;

    const unsubscribe = subscribeToCloudChanges(uid, () => {
      setSyncVersion((v) => v + 1);
    });

    return () => unsubscribe();
  }, [session?.user?.id]);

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
              onClick={async () => {
                if (guestMode) {
                  setGuestMode(false);
                } else {
                  await supabase.auth.signOut({ scope: 'local' });
                  setSession(null);
                }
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
            { id: 'salud', label: 'Mi Pastillero', icon: Pill },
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
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6 space-y-6">
        <DailyMedicationReminder
          key={`rem-${syncVersion}-${activeTab}`}
          userId={userId}
          onMedicationTaken={() => setSyncVersion((v) => v + 1)}
        />

        {activeTab === 'registro' && (
          <QuickEntryForm userId={userId} refreshTrigger={syncVersion} />
        )}

        {activeTab === 'dashboard' && <ClinicalDashboard key={`dash-${syncVersion}`} />}

        {activeTab === 'salud' && <MedicationManager key={`med-${syncVersion}`} userId={userId} />}

        {activeTab === 'informes' && <ReportsAndPortability key={`rep-${syncVersion}`} userId={userId} />}
      </main>
    </div>
  );
}

export default App;