import { useState, useEffect, useCallback } from 'react';
import { localDb, syncPendingData } from '../../lib/offlineSync';
import type { Medication, MedicationLog } from '../../types/health';
import { BellRing, CheckCircle2, Bell, Pill } from 'lucide-react';

interface DailyMedicationReminderProps {
  userId: string;
  onMedicationTaken?: () => void;
}

function isTodayLocal(dateStr?: string): boolean {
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

function belongsToCurrentUser(recordUserId: string | undefined, userId: string): boolean {
  return (
    !recordUserId ||
    recordUserId === userId ||
    userId === 'local-guest-user' ||
    userId === 'guest'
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

      const activeMeds = allMeds.filter(
        (m) => belongsToCurrentUser((m as any).user_id, userId) && m.active !== false
      );

      const takenMedIdsToday = new Set(
        allLogs
          .filter(
            (log) =>
              belongsToCurrentUser((log as any).user_id, userId) &&
              isTodayLocal(log.taken_at)
          )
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
    const interval = setInterval(checkPendingMedications, 60_000);
    return () => clearInterval(interval);
  }, [checkPendingMedications]);

  // Notificación silenciosa (silent: true) si hay permiso y medicación pendiente
  useEffect(() => {
    if (loading || pendingMeds.length === 0) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

    const now = new Date();
    const todayKey = `mitension_med_notified_${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
    const lastNotifiedHour = sessionStorage.getItem(todayKey);
    const currentHour = String(now.getHours());

    if (lastNotifiedHour !== currentHour) {
      const names = pendingMeds
        .map((m: any) => `${m.name}${m.dosage ? ` (${m.dosage})` : ''}`)
        .join(', ');

      try {
        new Notification('MiTensión · Recordatorio de medicación', {
          body: `Tienes pendiente tomar hoy: ${names}`,
          icon: '/favicon.ico',
          tag: 'mitension-daily-med',
          silent: true,
        });
        sessionStorage.setItem(todayKey, currentHour);
      } catch {
        // Ignorar si el navegador requiere ServiceWorker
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
      const newLog: MedicationLog = {
        id: crypto.randomUUID(),
        user_id: userId,
        medication_id: med.id,
        taken_at: new Date().toISOString(),
        linked_reading_id: null,
        synced: false,
      };

      const currentRemaining = Number(med.pills_remaining ?? 0);
      const nextRemaining = Math.max(0, currentRemaining - 1);

      await localDb.medicationLogs.put(newLog);
      await localDb.medications.update(med.id, {
        pills_remaining: nextRemaining,
        synced: false,
      });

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

      for (const med of pendingMeds) {
        const log: MedicationLog = {
          id: crypto.randomUUID(),
          user_id: userId,
          medication_id: med.id,
          taken_at: nowIso,
          linked_reading_id: null,
          synced: false,
        };
        const currentRemaining = Number(med.pills_remaining ?? 0);
        const nextRemaining = Math.max(0, currentRemaining - 1);

        await localDb.medicationLogs.put(log);
        await localDb.medications.update(med.id, {
          pills_remaining: nextRemaining,
          synced: false,
        });
      }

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
                <span className="ml-2 text-[11px] text-amber-800 font-medium">
                  ({med.pills_remaining ?? 0} rest.)
                </span>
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