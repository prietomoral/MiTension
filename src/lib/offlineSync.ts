import Dexie, { type Table } from 'dexie';
import { supabase } from './supabase';
import type { BpReading, Medication, MedicationLog, DailyHabit } from '../types/health';

class MiTensionDB extends Dexie {
  readings!: Table<BpReading, string>;
  medications!: Table<Medication, string>;
  medicationLogs!: Table<MedicationLog, string>;
  habits!: Table<DailyHabit, string>;

  constructor() {
    super('MiTensionLocalDB');
    this.version(1).stores({
      readings: 'id, user_id, measured_at, synced',
      medications: 'id, user_id, active, synced',
      medicationLogs: 'id, medication_id, taken_at, synced',
      habits: 'id, user_id, log_date, synced'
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

  // 1. Guardar inmediatamente en dispositivo local
  await localDb.readings.put(newReading);

  // 2. Intentar sincronizar en segundo plano si hay red
  if (navigator.onLine) {
    syncPendingData().catch(console.error);
  }

  return newReading;
}

// Sincronizar todos los registros pendientes con Supabase
export async function syncPendingData(): Promise<{ syncedCount: number }> {
  if (!navigator.onLine) return { syncedCount: 0 };

  let syncedCount = 0;

  // 1. Sincronizar lecturas de tensión
  const unsyncedReadings = await localDb.readings.where('synced').equals(0 as any).toArray()
    .catch(() => localDb.readings.filter(r => r.synced === false).toArray());

  if (unsyncedReadings.length > 0) {
    const payload = unsyncedReadings.map(({ synced, ...rest }) => rest);
    const { error } = await supabase.from('bp_readings').upsert(payload);
    
    if (!error) {
      await localDb.readings.bulkPut(
        unsyncedReadings.map(r => ({ ...r, synced: true }))
      );
      syncedCount += unsyncedReadings.length;
    }
  }

  // 2. Sincronizar medicación
  const unsyncedMeds = await localDb.medications.filter(m => m.synced === false).toArray();
  if (unsyncedMeds.length > 0) {
    const payload = unsyncedMeds.map(({ synced, ...rest }) => rest);
    const { error } = await supabase.from('medications').upsert(payload);
    if (!error) {
      await localDb.medications.bulkPut(unsyncedMeds.map(m => ({ ...m, synced: true })));
      syncedCount += unsyncedMeds.length;
    }
  }

  // 3. Sincronizar tomas de pastillas
  const unsyncedLogs = await localDb.medicationLogs.filter(l => l.synced === false).toArray();
  if (unsyncedLogs.length > 0) {
    const payload = unsyncedLogs.map(({ synced, ...rest }) => rest);
    const { error } = await supabase.from('medication_logs').upsert(payload);
    if (!error) {
      await localDb.medicationLogs.bulkPut(unsyncedLogs.map(l => ({ ...l, synced: true })));
      syncedCount += unsyncedLogs.length;
    }
  }

  return { syncedCount };
}

// Descargar historial desde Supabase (al iniciar sesión en un dispositivo nuevo)
export async function pullFromCloud(userId: string) {
  if (!navigator.onLine) return;

  const { data: readings } = await supabase
    .from('bp_readings')
    .select('*')
    .eq('user_id', userId)
    .order('measured_at', { ascending: false });

  if (readings) {
    await localDb.readings.bulkPut(readings.map(r => ({ ...r, synced: true })));
  }
}

// Listener global para reconexión automática
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    syncPendingData().catch(console.error);
  });
}

export async function saveDailyHabit(habit: Omit<DailyHabit, 'id' | 'synced'>): Promise<DailyHabit> {
  const existing = await localDb.habits.where('log_date').equals(habit.log_date).first();
  const record: DailyHabit = {
    ...habit,
    id: existing?.id || crypto.randomUUID(),
    synced: false,
  };

  await localDb.habits.put(record);

  if (navigator.onLine) {
    const { synced, ...payload } = record;
    supabase.from('daily_habits').upsert(payload).then(({ error }) => {
      if (!error) localDb.habits.update(record.id, { synced: true });
    });
  }

  return record;
}