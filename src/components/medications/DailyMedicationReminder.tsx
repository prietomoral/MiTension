import { useState, useEffect, useCallback } from 'react';
import { localDb, syncPendingData } from '../../lib/offlineSync';
import type { Medication, MedicationLog } from '../../types/health';
import { BellRing, CheckCircle2, Bell, Pill } from 'lucide-react';

interface DailyMedicationReminderProps {
  userId: string;
  onMedicationTaken?: () => void;
}

function isToday(dateStr?: string): boolean {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function DailyMedicationReminder({
  userId,
  onMedicationTaken,
}: DailyMedicationReminderProps) {
  const [pendingMeds, setPendingMeds] = useState<Medication[]>([]);
  const [loading, setLoading] = useState(true);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'denied'
  );

  const checkPendingMedications = useCallback(async () => {
    try {
      const [allMeds, allLogs]: [Medication[], MedicationLog[]] = await Promise.all([
        localDb.medications.toArray(),
        localDb.medicationLogs.toArray(),
      ]);

      const activeMeds = allMeds.filter((m) => {
        const belongs =
          !(m as any).user_id || (m as any).user_id === userId || userId === 'guest';
        return belongs && m.active !== false;
      });

      const takenMedIdsToday = new Set(
        allLogs
          .filter((log) => {
            const belongs =
              !(log as any).user_id || (log as any).user_id === userId || userId === 'guest';
            return belongs && isToday(log.taken_at);
          })
          .map((log) => log.medication_id)
      );

      const stillPending = activeMeds.filter((m) => !takenMedIdsToday.has(m.id));
      setPendingMeds(stillPending);
    } catch (err) {
      console.error('Error comprobando medicación pendiente:', err);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    checkPendingMedications();

    // Comprueba periódicamente por si cambia el día o se marca desde otra pestaña
    const interval = setInterval(checkPendingMedications, 60_000);
    return () => clearInterval(interval);
  }, [checkPendingMedications]);

  // Lanza notificación del sistema si hay permiso y medicación pendiente
  useEffect(() => {
    if (loading || pendingMeds.length === 0) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

    const todayKey = `mitension_med_notified_${new Date().toISOString().slice(0, 10)}`;
    const lastNotifiedHour = sessionStorage.getItem(todayKey);
    const currentHour = String(new Date().getHours());

    if (lastNotifiedHour !== currentHour) {
      const names = pendingMeds
        .map((m: any) => `${m.name}${m.dosage ? ` (${m.dosage})` : ''}`)
        .join(', ');

      try {
        new Notification('MiTensión · Recordatorio de medicación', {
          body: `Tienes pendiente tomar hoy: ${names}`,
          icon: '/favicon.ico',
          tag: 'mitension-daily-med',
        });
        sessionStorage.setItem(todayKey, currentHour);
      } catch {
        // Algunos navegadores móviles requieren ServiceWorker para new Notification()
      }
    }
  }, [loading, pendingMeds]);

  const handleRequestNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    const result = await Notification.requestPermission();
    setNotifPermission(result);
  };

  const handleMarkAsTaken = async (med: Medication) => {
    setMarkingId(med.id);
    try {
      const newLog: any = {
        id: crypto.randomUUID(),
        user_id: userId,
        medication_id: med.id,
        taken_at: new Date().toISOString(),
        synced: false,
      };

      await localDb.medicationLogs.put(newLog);

      if (navigator.onLine) {
        syncPendingData().catch(console.error);
      }

      await checkPendingMedications();
      onMedicationTaken?.();
    } catch (err) {
      console.error('Error marcando toma de medicación:', err);
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAllAsTaken = async () => {
    setMarkingId('ALL');
    try {
      const nowIso = new Date().toISOString();
      const logs: any[] = pendingMeds.map((med) => ({
        id: crypto.randomUUID(),
        user_id: userId,
        medication_id: med.id,
        taken_at: nowIso,
        synced: false,
      }));

      await localDb.medicationLogs.bulkPut(logs);

      if (navigator.onLine) {
        syncPendingData().catch(console.error);
      }

      await checkPendingMedications();
      onMedicationTaken?.();
    } catch (err) {
      console.error('Error marcando todas las tomas:', err);
    } finally {
      setMarkingId(null);
    }
  };

  if (loading || pendingMeds.length === 0) return null;

  return (
    <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 shadow-sm space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="p-2 bg-amber-100 text-amber-700 rounded-xl shrink-0">
            <BellRing className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-amber-950">
              Medicación pendiente de tomar hoy
            </h3>
            <p className="text-xs text-amber-800">
              Este aviso seguirá activo hasta que marques tu toma diaria.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          {typeof Notification !== 'undefined' && notifPermission === 'default' && (
            <button
              type="button"
              onClick={handleRequestNotifications}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-xs font-semibold transition cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              Activar avisos en el dispositivo
            </button>
          )}

          {pendingMeds.length > 1 && (
            <button
              type="button"
              disabled={markingId !== null}
              onClick={handleMarkAllAsTaken}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              Marcar todas tomadas
            </button>
          )}
        </div>
      </div>

      <div className="divide-y divide-amber-200/70 bg-white/80 rounded-xl border border-amber-200 px-3">
        {pendingMeds.map((med: any) => (
          <div
            key={med.id}
            className="py-2.5 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Pill className="w-4 h-4 text-amber-600 shrink-0" />
              <div className="truncate">
                <span className="text-sm font-semibold text-slate-900">{med.name}</span>
                {med.dosage && (
                  <span className="ml-2 text-xs text-slate-500">{med.dosage}</span>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={markingId !== null}
              onClick={() => handleMarkAsTaken(med)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold transition shrink-0 disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {markingId === med.id ? 'Guardando...' : 'He tomado la pastilla'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}