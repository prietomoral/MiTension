import { useState, useRef, useEffect } from 'react';
import { saveBpReading, localDb, syncPendingData } from '../../lib/offlineSync';
import {
  FileSpreadsheet,
  Camera,
  Upload,
  Loader2,
  X,
  CheckCircle2,
  Trash2,
  Pill,
  Aperture,
} from 'lucide-react';

interface ParsedSheetReading {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  period: 'Mañana' | 'Tarde/Noche' | 'Extra';
  systolic: number;
  diastolic: number;
  pulse: number;
  isTripleAvg?: boolean;
}

interface ParsedSheetResponse {
  medication?: string | null;
  readings: ParsedSheetReading[];
}

interface SheetAiImporterModalProps {
  userId: string;
  onClose: () => void;
  onImported: (count: number) => void;
}

export function SheetAiImporterModal({
  userId,
  onClose,
  onImported,
}: SheetAiImporterModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [medication, setMedication] = useState('');
  const [saveMedicationToProfile, setSaveMedicationToProfile] = useState(true);
  const [markReadingsWithMed, setMarkReadingsWithMed] = useState(true);
  const [readings, setReadings] = useState<ParsedSheetReading[]>([]);

  // Webcam en vivo dentro del importador
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const openWebcam = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(console.error);
        }
      }, 50);
    } catch {
      setError('No se pudo abrir la cámara. Revisa los permisos del navegador.');
    }
  };

  const captureFromWebcam = () => {
    const video = videoRef.current;
    if (!video) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    stopCamera();
    canvas.toBlob(
      (blob) => {
        if (blob) {
          const file = new File([blob], 'hoja_tension.jpg', { type: 'image/jpeg' });
          analyzeImageWithGemini(file);
        }
      },
      'image/jpeg',
      0.92
    );
  };

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        resolve(result.split(',')[1]);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const normalizeTime = (rawTime?: string): string => {
    if (!rawTime) return '08:00';
    const match = rawTime.trim().match(/^(\d{1,2}):(\d{1,2})/);
    if (!match) return '08:00';
    const hh = match[1].padStart(2, '0');
    const mm = match[2].padStart(2, '0');
    return `${hh}:${mm}`;
  };

  const normalizeDate = (rawDate?: string): string => {
    if (!rawDate) return new Date().toISOString().slice(0, 10);
    const isoMatch = rawDate.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
      return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
    }
    const esMatch = rawDate.trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    if (esMatch) {
      const year = esMatch[3].length === 2 ? `20${esMatch[3]}` : esMatch[3];
      return `${year}-${esMatch[2].padStart(2, '0')}-${esMatch[1].padStart(2, '0')}`;
    }
    return new Date().toISOString().slice(0, 10);
  };

  const analyzeImageWithGemini = async (file: File) => {
    const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
    if (!apiKey) {
      setError('Falta VITE_GEMINI_API_KEY en tu archivo .env.local.');
      return;
    }

    setLoading(true);
    setError(null);
    setPreviewUrl(URL.createObjectURL(file));

    try {
      const base64Data = await fileToBase64(file);

      const prompt = `Analiza esta imagen de una hoja de registro de tensión arterial (como hojas SEFAC/farmacia o tablas manuscritas).
Extrae:
1. "medication": El nombre y dosis del medicamento si aparece escrito en la cabecera o notas (ej. "ENALAPRIL 5 mg"). Si no hay ninguno, pon null.
2. "readings": Lista cronológica con TODAS las mediciones individuales escritas en la hoja:
   - "date": Fecha en formato YYYY-MM-DD (deduce el año de la cabecera; si pone 23/10/26 es 2026-10-23).
   - "time": Hora en formato HH:MM (24h con 2 dígitos en hora y minuto, ej. "07:30", "08:01"). Si en un bloque de Mañana o Tarde/Noche hay 3 tomas bajo una misma hora (ej. 7:30), suma 1 minuto a cada una ("07:30", "07:31", "07:32"). Si hay una columna extra anotada al margen derecho con su hora (ej. 20h -> "20:00"), inclúyela también con period "Extra".
   - "period": "Mañana", "Tarde/Noche" o "Extra".
   - "systolic": Número entero de MÁXIMA / Sistólica.
   - "diastolic": Número entero de MÍNIMA / Diastólica.
   - "pulse": Número entero de PULSO (si falta en alguna casilla, estima 60).
   - "isTripleAvg": false.

No incluyas la fila final de "MEDIA" global en readings. Devuelve ÚNICAMENTE JSON válido con esta estructura:
{
  "medication": "string o null",
  "readings": [
    { "date": "2026-10-23", "time": "07:30", "period": "Mañana", "systolic": 142, "diastolic": 89, "pulse": 54, "isTripleAvg": false }
  ]
}`;

      const modelsToTry = ['gemini-3.5-flash-lite', 'gemini-2.5-flash'];
      let json: any = null;
      let lastError = '';

      for (const modelName of modelsToTry) {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: prompt },
                    {
                      inline_data: {
                        mime_type: file.type || 'image/jpeg',
                        data: base64Data,
                      },
                    },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0.1,
                responseMimeType: 'application/json',
              },
            }),
          }
        );

        if (response.ok) {
          json = await response.json();
          break;
        }

        lastError = `Error API Gemini (${response.status}): ${await response.text()}`;
        if (response.status !== 503 && response.status !== 429) {
          throw new Error(lastError);
        }
      }

      if (!json) {
        throw new Error(lastError || 'Los modelos de IA están saturados temporalmente.');
      }

      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      const parsed: ParsedSheetResponse = JSON.parse(rawText);

      setMedication(parsed.medication || '');
      setMarkReadingsWithMed(Boolean(parsed.medication));

      const normalizedReadings = Array.isArray(parsed.readings)
        ? parsed.readings.map((r) => ({
            ...r,
            date: normalizeDate(r.date),
            time: normalizeTime(r.time),
          }))
        : [];

      setReadings(normalizedReadings);

      if (normalizedReadings.length === 0) {
        setError('No se encontraron mediciones claras en la imagen. Prueba con una foto más nítida.');
      }
    } catch (err: any) {
      setError(err.message || 'No se pudo procesar la hoja.');
    } finally {
      setLoading(false);
    }
  };

  const updateRow = (index: number, field: keyof ParsedSheetReading, value: string | number) => {
    setReadings((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
  };

  const removeRow = (index: number) => {
    setReadings((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSaveAll = async () => {
    if (readings.length === 0) return;
    setSaving(true);
    setError(null);

    try {
      // 1. Si hay medicamento detectado y el usuario quiere guardarlo en su ficha
      if (medication.trim() && saveMedicationToProfile) {
        const parts = medication.trim().split(/\s+/);
        const medName = parts[0];
        const dosage = parts.slice(1).join(' ') || 'Según pauta';
        await localDb.medications.put({
          id: crypto.randomUUID(),
          user_id: userId,
          name: medName,
          dosage,
          reminder_time: '08:30',
          pills_remaining: 30,
          pills_per_box: 30,
          alert_days_margin: 7,
          active: true,
          synced: false,
        });
      }

      // 2. Guardar todas las mediciones detectadas con fecha/hora validadas
      for (const r of readings) {
        const safeDate = normalizeDate(r.date);
        const safeTime = normalizeTime(r.time);
        const parsedDate = new Date(`${safeDate}T${safeTime}:00`);
        const isoDate = Number.isNaN(parsedDate.getTime())
          ? new Date().toISOString()
          : parsedDate.toISOString();

        await saveBpReading({
          user_id: userId,
          systolic: Number(r.systolic),
          diastolic: Number(r.diastolic),
          pulse: Number(r.pulse),
          measured_at: isoDate,
          is_triple_avg: Boolean(r.isTripleAvg),
          tags: markReadingsWithMed && medication.trim() ? ['medicacion'] : [],
          symptoms: [],
          notes: `Importado de hoja (${r.period})${medication.trim() ? ` • Med: ${medication.trim()}` : ''}`,
        });
      }

      syncPendingData().catch(console.error);
      onImported(readings.length);
      onClose();
    } catch (err: any) {
      setError(`Ocurrió un error al guardar los registros: ${err?.message || ''}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Cabecera */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
            <div>
              <h3 className="font-bold text-slate-900 text-base">
                Importar Hoja de Registro Completa (IA)
              </h3>
              <p className="text-xs text-slate-500">
                Lee tablas manuscritas o impresas con múltiples días, tomas y medicación
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cuerpo */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* Botones de captura o subida */}
          {!cameraOpen && (
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={openWebcam}
                disabled={loading}
                className="flex-1 min-w-[180px] py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition"
              >
                <Camera className="w-4 h-4" />
                Hacer foto a la hoja
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={loading}
                className="flex-1 min-w-[180px] py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition"
              >
                <Upload className="w-4 h-4" />
                Subir archivo / foto de hoja
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) analyzeImageWithGemini(file);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </div>
          )}

          {/* Visor webcam si está abierto */}
          {cameraOpen && (
            <div className="space-y-3 bg-slate-900 p-3 rounded-xl">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full max-h-80 object-contain rounded-lg bg-black"
              />
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={stopCamera}
                  className="px-4 py-2 rounded-lg bg-slate-700 text-white text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={captureFromWebcam}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Aperture className="w-4 h-4" />
                  Capturar hoja completa
                </button>
              </div>
            </div>
          )}

          {loading && (
            <div className="py-10 text-center space-y-3 bg-indigo-50/60 rounded-xl border border-indigo-100">
              <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto" />
              <p className="text-sm font-semibold text-indigo-950">
                Extrayendo todas las filas, fechas, horas y medicación...
              </p>
              <p className="text-xs text-indigo-700">Esto tarda unos 3–5 segundos.</p>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
              {error}
            </div>
          )}

          {/* Resultados extraídos para revisar */}
          {!loading && readings.length > 0 && (
            <div className="space-y-4">
              {/* Bloque Medicamento detectado */}
              <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 space-y-2.5">
                <div className="flex items-center gap-2 text-amber-900 font-bold text-xs uppercase tracking-wide">
                  <Pill className="w-4 h-4 text-amber-600" />
                  Medicamento indicado en la hoja
                </div>
                <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
                  <input
                    type="text"
                    value={medication}
                    onChange={(e) => setMedication(e.target.value)}
                    placeholder="Ej. ENALAPRIL 5 mg (dejar vacío si no hay)"
                    className="flex-1 px-3 py-2 text-sm bg-white border border-amber-300 rounded-lg font-semibold text-slate-900"
                  />
                  {medication.trim() && (
                    <div className="flex flex-col gap-1 text-xs text-amber-950">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={saveMedicationToProfile}
                          onChange={(e) => setSaveMedicationToProfile(e.target.checked)}
                        />
                        Añadir a mi tratamiento activo
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={markReadingsWithMed}
                          onChange={(e) => setMarkReadingsWithMed(e.target.checked)}
                        />
                        Etiquetar tomas con &quot;Con medicación&quot;
                      </label>
                    </div>
                  )}
                </div>
              </div>

              {/* Tabla editable de todas las tomas */}
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-800">
                  {readings.length} mediciones detectadas (revisa o corrige si es necesario):
                </span>
                {previewUrl && (
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-indigo-600 underline font-medium"
                  >
                    Ver imagen original
                  </a>
                )}
              </div>

              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Fecha</th>
                      <th className="py-2 px-3">Hora</th>
                      <th className="py-2 px-3">Tramo</th>
                      <th className="py-2 px-2 text-center">Sistólica</th>
                      <th className="py-2 px-2 text-center">Diastólica</th>
                      <th className="py-2 px-2 text-center">Pulso</th>
                      <th className="py-2 px-2 text-center">Quitar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {readings.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="py-1.5 px-2">
                          <input
                            type="date"
                            value={row.date}
                            onChange={(e) => updateRow(idx, 'date', e.target.value)}
                            className="border border-slate-300 rounded px-1.5 py-1 text-xs"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="time"
                            value={row.time}
                            onChange={(e) => updateRow(idx, 'time', e.target.value)}
                            className="border border-slate-300 rounded px-1.5 py-1 text-xs"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-slate-600 font-medium">{row.period}</td>
                        <td className="py-1.5 px-1 text-center">
                          <input
                            type="number"
                            value={row.systolic}
                            onChange={(e) => updateRow(idx, 'systolic', Number(e.target.value))}
                            className="w-16 text-center font-bold border border-slate-300 rounded py-1"
                          />
                        </td>
                        <td className="py-1.5 px-1 text-center">
                          <input
                            type="number"
                            value={row.diastolic}
                            onChange={(e) => updateRow(idx, 'diastolic', Number(e.target.value))}
                            className="w-16 text-center font-bold border border-slate-300 rounded py-1"
                          />
                        </td>
                        <td className="py-1.5 px-1 text-center">
                          <input
                            type="number"
                            value={row.pulse}
                            onChange={(e) => updateRow(idx, 'pulse', Number(e.target.value))}
                            className="w-14 text-center font-semibold text-rose-600 border border-slate-300 rounded py-1"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeRow(idx)}
                            className="p-1 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Pie */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-100"
          >
            Cerrar
          </button>

          {readings.length > 0 && (
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 shadow-xs"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              Guardar las {readings.length} tomas
            </button>
          )}
        </div>
      </div>
    </div>
  );
}