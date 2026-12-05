import Dexie, { type Table } from 'dexie';
import { supabase } from './supabase';
import type { BpReading, Medication, MedicationLog } from '../types/health';

class MiTensionDB extends Dexie {
  readings!: Table<BpReading, string>;
  medications!: Table<Medication, string>;
  medicationLogs!: Table<MedicationLog, string>;

  constructor() {
    super('MiTensionLocalDB');
    this.version(1).stores({
      readings: 'id, user_id, measured_at, synced',
      medications: 'id, user_id, active, synced',
      medicationLogs: 'id, medication_id, taken_at, synced',
    });
  }
}

export const localDb = new MiTensionDB();

// Guardar toma de tensión (Offline-First)
export async function saveBpReading(reading: Omit<BpReading, 'id' | 'synced'>): Promise<BpReading> {
  const newReading: BpReading = {
    ...reading,
    id: crypto.randomUUID(),
    synced: false,
  };

  await localDb.readings.put(newReading);

  if (navigator.onLine) {
    syncPendingData().catch(console.error);
  }

  return newReading;
}

// Borrar toma de tensión en local y en Supabase
export async function deleteBpReading(id: string): Promise<void> {
  await localDb.readings.delete(id);

  if (navigator.onLine) {
    const { error } = await supabase.from('bp_readings').delete().eq('id', id);
    if (error) {
      console.error('Error borrando toma en Supabase:', error);
    }
  }
}

// Sincronizar todos los registros pendientes con Supabase
export async function syncPendingData(): Promise<{ syncedCount: number }> {
  if (!navigator.onLine) return { syncedCount: 0 };

  const { data: sessionData } = await supabase.auth.getSession();
  const activeUserId = sessionData.session?.user?.id;
  if (!activeUserId) return { syncedCount: 0 };

  let syncedCount = 0;

  // 1. Sincronizar lecturas de tensión
  const unsyncedReadings = await localDb.readings.filter((r) => !r.synced).toArray();
  if (unsyncedReadings.length > 0) {
    const normalized = unsyncedReadings.map((r) => ({
      ...r,
      user_id: activeUserId,
    }));
    const payload = normalized.map(({ synced, ...rest }) => rest);
    const { error } = await supabase.from('bp_readings').upsert(payload);

    if (error) {
      console.error('Error sincronizando bp_readings:', error);
    } else {
      await localDb.readings.bulkPut(normalized.map((r) => ({ ...r, synced: true })));
      syncedCount += normalized.length;
    }
  }

  // 2. Sincronizar medicación
  const unsyncedMeds = await localDb.medications.filter((m) => !m.synced).toArray();
  if (unsyncedMeds.length > 0) {
    const normalized = unsyncedMeds.map((m) => ({
      ...m,
      user_id: activeUserId,
    }));
    const payload = normalized.map(({ synced, ...rest }) => rest);
    const { error } = await supabase.from('medications').upsert(payload);

    if (error) {
      console.error('Error sincronizando medications:', error);
    } else {
      await localDb.medications.bulkPut(normalized.map((m) => ({ ...m, synced: true })));
      syncedCount += normalized.length;
    }
  }

  // 3. Sincronizar tomas de pastillas
  const unsyncedLogs = await localDb.medicationLogs.filter((l) => !l.synced).toArray();
  if (unsyncedLogs.length > 0) {
    const normalized = unsyncedLogs.map((l) => ({
      ...l,
      user_id: activeUserId,
    }));
    const payload = normalized.map(({ synced, ...rest }) => rest);
    const { error } = await supabase.from('medication_logs').upsert(payload);

    if (error) {
      console.error('Error sincronizando medication_logs:', error);
    } else {
      await localDb.medicationLogs.bulkPut(normalized.map((l) => ({ ...l, synced: true })));
      syncedCount += normalized.length;
    }
  }

  return { syncedCount };
}

// Descargar historial completo y eliminar localmente lo borrado en la nube
export async function pullFromCloud(userId: string) {
  if (!navigator.onLine || !userId) return;

  const [readingsRes, medsRes, logsRes] = await Promise.all([
    supabase
      .from('bp_readings')
      .select('*')
      .eq('user_id', userId)
      .order('measured_at', { ascending: false }),
    supabase
      .from('medications')
      .select('*')
      .eq('user_id', userId),
    supabase
      .from('medication_logs')
      .select('*')
      .eq('user_id', userId)
      .order('taken_at', { ascending: false }),
  ]);

  if (readingsRes.error) console.error('Error descargando bp_readings:', readingsRes.error);
  if (medsRes.error) console.error('Error descargando medications:', medsRes.error);
  if (logsRes.error) console.error('Error descargando medication_logs:', logsRes.error);

  if (readingsRes.data) {
    const cloudIds = new Set(readingsRes.data.map((r) => r.id));
    const localSynced = await localDb.readings.filter((r) => Boolean(r.synced)).toArray();
    const deletedIds = localSynced.filter((r) => !cloudIds.has(r.id)).map((r) => r.id);

    if (deletedIds.length > 0) {
      await localDb.readings.bulkDelete(deletedIds);
    }
    await localDb.readings.bulkPut(readingsRes.data.map((r) => ({ ...r, synced: true })));
  }

  if (medsRes.data) {
    const cloudMedIds = new Set(medsRes.data.map((m) => m.id));
    const localSyncedMeds = await localDb.medications.filter((m) => Boolean(m.synced)).toArray();
    const deletedMedIds = localSyncedMeds.filter((m) => !cloudMedIds.has(m.id)).map((m) => m.id);

    if (deletedMedIds.length > 0) {
      await localDb.medications.bulkDelete(deletedMedIds);
    }
    await localDb.medications.bulkPut(medsRes.data.map((m) => ({ ...m, synced: true })));
  }

  if (logsRes.data) {
    const cloudLogIds = new Set(logsRes.data.map((l) => l.id));
    const localSyncedLogs = await localDb.medicationLogs.filter((l) => Boolean(l.synced)).toArray();
    const deletedLogIds = localSyncedLogs.filter((l) => !cloudLogIds.has(l.id)).map((l) => l.id);

    if (deletedLogIds.length > 0) {
      await localDb.medicationLogs.bulkDelete(deletedLogIds);
    }
    await localDb.medicationLogs.bulkPut(logsRes.data.map((l) => ({ ...l, synced: true })));
  }
}

// Suscripción en tiempo real para actualizar otros navegadores al instante
export function subscribeToCloudChanges(userId: string, onDataUpdated: () => void) {
  const channel = supabase
    .channel(`mitension-sync-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'bp_readings', filter: `user_id=eq.${userId}` },
      async () => {
        await pullFromCloud(userId);
        onDataUpdated();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'medications', filter: `user_id=eq.${userId}` },
      async () => {
        await pullFromCloud(userId);
        onDataUpdated();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'medication_logs', filter: `user_id=eq.${userId}` },
      async () => {
        await pullFromCloud(userId);
        onDataUpdated();
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// Listener global para reconexión automática
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    syncPendingData().catch(console.error);
  });
}