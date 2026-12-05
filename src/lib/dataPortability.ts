import Papa from 'papaparse';
import { localDb, syncPendingData } from './offlineSync';
import type { BpReading, ContextTag } from '../types/health';

// --- EXPORTACIÓN ---

export async function exportToJSON() {
  const readings = await localDb.readings.toArray();
  const medications = await localDb.medications.toArray();
  const logs = await localDb.medicationLogs.toArray();
  const habits = await localDb.habits.toArray();

  const backup = {
    app: 'MiTension',
    exported_at: new Date().toISOString(),
    version: 1,
    data: { readings, medications, logs, habits }
  };

  triggerDownload(
    JSON.stringify(backup, null, 2),
    `MiTension_Backup_${new Date().toISOString().slice(0, 10)}.json`,
    'application/json'
  );
}

export async function exportToCSV() {
  const readings = await localDb.readings.orderBy('measured_at').reverse().toArray();

  const flatRows = readings.map(r => ({
    Fecha_Hora: r.measured_at,
    Sistolica_mmHg: r.systolic,
    Diastolica_mmHg: r.diastolic,
    Pulso_lpm: r.pulse,
    Triple_Toma: r.is_triple_avg ? 'Si' : 'No',
    Etiquetas: r.tags.join('; '),
    Sintomas: r.symptoms.join('; '),
    Notas: r.notes || ''
  }));

  const csv = Papa.unparse(flatRows, { delimiter: ';' }); // ';' ideal para Excel en español
  // Añadir BOM UTF-8 para que Excel reconozca tildes correctamente
  const csvWithBom = '\uFEFF' + csv;

  triggerDownload(
    csvWithBom,
    `MiTension_Registros_${new Date().toISOString().slice(0, 10)}.csv`,
    'text/csv;charset=utf-8;'
  );
}

// --- IMPORTACIÓN ---

export async function importFromFile(file: File, userId: string): Promise<number> {
  const text = await file.text();

  if (file.name.endsWith('.json')) {
    const parsed = JSON.parse(text);
    const readings: BpReading[] = (parsed.data?.readings || parsed).map((r: any) => ({
      ...r,
      id: r.id || crypto.randomUUID(),
      user_id: userId,
      synced: false
    }));

    await localDb.readings.bulkPut(readings);
    await syncPendingData();
    return readings.length;
  }

  if (file.name.endsWith('.csv')) {
    return new Promise((resolve, reject) => {
      Papa.parse(text, {
        header: true,
        skipEmptyLines: true,
        complete: async (results) => {
          try {
            const imported: BpReading[] = results.data.map((row: any) => ({
              id: crypto.randomUUID(),
              user_id: userId,
              measured_at: row.Fecha_Hora || row.measured_at || new Date().toISOString(),
              systolic: Number(row.Sistolica_mmHg || row.systolic),
              diastolic: Number(row.Diastolica_mmHg || row.diastolic),
              pulse: Number(row.Pulso_lpm || row.pulse),
              is_triple_avg: (row.Triple_Toma || '').toLowerCase() === 'si',
              tags: row.Etiquetas ? row.Etiquetas.split(';').map((t: string) => t.trim() as ContextTag) : [],
              symptoms: row.Sintomas ? row.Sintomas.split(';').map((s: string) => s.trim()) : [],
              notes: row.Notas || '',
              synced: false
            })).filter(r => !isNaN(r.systolic) && !isNaN(r.diastolic));

            await localDb.readings.bulkPut(imported);
            await syncPendingData();
            resolve(imported.length);
          } catch (err) {
            reject(err);
          }
        },
        error: reject
      });
    });
  }

  throw new Error('Formato no soportado. Usa .json o .csv');
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}