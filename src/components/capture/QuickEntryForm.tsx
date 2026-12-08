import { useState, useRef, useEffect } from 'react';
import { saveBpReading, localDb } from '../../lib/offlineSync';
import type { ContextTag, Medication, MedicationLog } from '../../types/health';
import { TripleMeasureModal } from './TripleMeasureModal';
import { VoiceOcrCapture } from './VoiceOcrCapture';
import { SheetAiImporterModal } from './SheetAiImporterModal';
import { ReadingsHistory } from '../history/ReadingsHistory';
import { AppFooter } from '../AppFooter';
import {
  Timer,
  CheckCircle2,
  Coffee,
  Dumbbell,
  Moon,
  Pill,
  Sunrise,
  Clock,
  FileSpreadsheet,
  BellRing,
  HeartPulse,
  AlertTriangle,
  ShieldAlert,
  Info,
  X,
  Plus,
} from 'lucide-react';

interface QuickEntryFormProps {
  userId: string;
  refreshTrigger?: number;
}

interface ReadingFeedback {
  systolic: number;
  diastolic: number;
  pulse: number;
  level: 'optimal' | 'normal-high' | 'elevated' | 'high' | 'crisis' | 'low';
  title: string;
  summary: string;
  tips: string[];
}

const CONTEXT_OPTIONS: Array<{ id: ContextTag; label: string; icon: any }> = [
  { id: 'ayunas', label: 'En ayunas', icon: Sunrise },
  { id: 'entreno', label: 'Tras entrenar', icon: Dumbbell },
  { id: 'cafe', label: 'Con café', icon: Coffee },
  { id: 'estres', label: 'Estrés / mal descanso', icon: Moon },
  { id: 'medicacion', label: 'Con medicación', icon: Pill },
];

const COMMON_SYMPTOMS = [
  'Ninguno',
  'Dolor de cabeza',
  'Mareo / vértigo',
  'Palpitaciones',
  'Cansancio',
  'Zumbido oídos',
];

function isSameCalendarDay(dateStr: string | undefined, targetDate: Date): boolean {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === targetDate.getFullYear() &&
    d.getMonth() === targetDate.getMonth() &&
    d.getDate() === targetDate.getDate()
  );
}

function formatMedicationLabel(med: Medication): string {
  const name = String((med as any).name ?? '').trim();
  const dosage = String((med as any).dosage ?? '').trim();
  if (!name) return '';
  return dosage && dosage.toLowerCase() !== 'según pauta' ? `${name} ${dosage}` : name;
}

function evaluateReading(
  systolic: number,
  diastolic: number,
  pulse: number,
  tags: ContextTag[],
  symptoms: string[]
): ReadingFeedback {
  const activeSymptoms = symptoms.filter((s) => s !== 'Ninguno');
  const tips: string[] = [];

  let level: ReadingFeedback['level'] = 'optimal';
  let title = '';
  let summary = '';

  if (systolic >= 180 || diastolic >= 120) {
    level = 'crisis';
    title = 'Tensión muy alta (Crisis hipertensiva)';
    summary = `Tus valores (${systolic}/${diastolic} mmHg) están muy por encima del rango seguro.`;
    tips.push(
      'Permanece sentado y tranquilo durante 5 minutos y repite la medición para confirmar.',
      'Si persiste en ≥180/120 mmHg o notas dolor en el pecho, falta de aire, mareo intenso o debilidad, acude a urgencias médicas.'
    );
  } else if (systolic < 90 || diastolic < 60) {
    level = 'low';
    title = 'Tensión baja (Hipotensión)';
    summary = `Tus cifras (${systolic}/${diastolic} mmHg) están por debajo de lo habitual.`;
    tips.push(
      'Levántate despacio si estás sentado o tumbado para evitar mareos.',
      'Hidrátate con agua y consulta con tu médico si esta bajada se repite tras tomar tu medicación.'
    );
  } else if (systolic >= 160 || diastolic >= 100) {
    level = 'high';
    title = 'Tensión elevada (Rango alto)';
    summary = `Tu lectura (${systolic}/${diastolic} mmHg) está significativamente alta para una toma en casa.`;
    tips.push(
      'Reposa 5 minutos con la espalda apoyada y los pies en el suelo antes de repetir la toma.',
      'Evita sal, café y esfuerzos hoy, y comenta estos registros con tu médico si se mantienen.'
    );
  } else if (systolic >= 135 || diastolic >= 85) {
    level = 'elevated';
    title = 'Tensión ligeramente alta para casa';
    summary = `En mediciones domiciliarias (${systolic}/${diastolic} mmHg) se recomienda mantenerse por debajo de 135/85 mmHg.`;
    tips.push(
      'Una toma aislada puede subir por nervios o actividad previa; revisa la tendencia de los próximos días.',
      'Prioriza caminar 30 minutos al día, reducir ultraprocesados/sal y mantener horarios regulares de descanso.'
    );
  } else if (systolic >= 130 || diastolic >= 80) {
    level = 'normal-high';
    title = 'Tensión normal-alta';
    summary = `Estás en un rango aceptable (${systolic}/${diastolic} mmHg), aunque cerca del límite recomendado en casa (135/85 mmHg).`;
    tips.push(
      'Buen momento para cuidar hábitos: buena hidratación, moderar la sal y mantener actividad física suave.'
    );
  } else {
    level = 'optimal';
    title = '¡Tensión en rango óptimo!';
    summary = `Tus cifras (${systolic}/${diastolic} mmHg) están dentro de los valores ideales en casa (<130/80 mmHg).`;
    tips.push(
      'Sigue manteniendo tu rutina habitual, el descanso y la constancia con tu tratamiento si lo tienes pautado.'
    );
  }

  if (pulse > 100 && !tags.includes('entreno')) {
    tips.push(
      `Tu pulso está algo acelerado (${pulse} lpm en reposo). Respira profundo 2 minutos y vuelve a comprobarlo.`
    );
  } else if (pulse < 50) {
    tips.push(
      `Tu pulso es bajo (${pulse} lpm). Si no eres deportista habitual o notas cansancio/mareo, coméntalo con tu médico.`
    );
  } else {
    tips.push(`Pulso en ritmo adecuado (${pulse} lpm).`);
  }

  if (tags.includes('cafe')) {
    tips.push('La cafeína puede elevar temporalmente la tensión entre 5 y 10 mmHg durante 1–2 horas.');
  }
  if (tags.includes('estres')) {
    tips.push('El estrés o dormir mal suben la tensión basal; intenta medirla otro día tras descansar bien.');
  }
  if (tags.includes('entreno')) {
    tips.push('Tras hacer ejercicio es normal que el pulso y la sistólica tarden 30–45 minutos en volver a su nivel basal.');
  }
  if (tags.includes('medicacion') && (systolic >= 140 || diastolic >= 90)) {
    tips.push('Si la tensión sigue alta pese a haber tomado la medicación, lleva este historial a tu próxima revisión.');
  }
  if (activeSymptoms.length > 0) {
    tips.push(
      `Has indicado síntomas (${activeSymptoms.join(', ')}). Si no remiten o empeoran, consulta con un profesional sanitario.`
    );
  }

  return { systolic, diastolic, pulse, level, title, summary, tips };
}

export function QuickEntryForm({ userId, refreshTrigger = 0 }: QuickEntryFormProps) {
  const [systolic, setSystolic] = useState('');
  const [diastolic, setDiastolic] = useState('');
  const [pulse, setPulse] = useState('');
  const [measuredAt, setMeasuredAt] = useState(() => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
  });

  const [selectedTags, setSelectedTags] = useState<ContextTag[]>([]);
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [medReminder, setMedReminder] = useState<string | null>(null);
  const [takenTodayMeds, setTakenTodayMeds] = useState<string[]>([]);

  // Datos de triple toma si procede
  const [isTripleAvg, setIsTripleAvg] = useState(false);
  const [rawReadings, setRawReadings] = useState<
    Array<{ systolic: number; diastolic: number; pulse: number }> | undefined
  >(undefined);
  const [showTripleModal, setShowTripleModal] = useState(false);
  const [showSheetImporter, setShowSheetImporter] = useState(false);

  const [savedToast, setSavedToast] = useState(false);
  const [readingFeedback, setReadingFeedback] = useState<ReadingFeedback | null>(null);
  const [feedbackPulseHighlight, setFeedbackPulseHighlight] = useState(false);
  const [importedCountToast, setImportedCountToast] = useState<number | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);

  const sysRef = useRef<HTMLInputElement>(null);
  const diaRef = useRef<HTMLInputElement>(null);
  const pulRef = useRef<HTMLInputElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  // Desplaza automáticamente hasta el comentario de valoración en cuanto aparece
  useEffect(() => {
    if (!readingFeedback) return;

    // Cierra el teclado virtual en móvil si estaba abierto
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    setFeedbackPulseHighlight(true);
    const scrollTimer = setTimeout(() => {
      feedbackRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 80);

    const highlightTimer = setTimeout(() => {
      setFeedbackPulseHighlight(false);
    }, 1600);

    return () => {
      clearTimeout(scrollTimer);
      clearTimeout(highlightTimer);
    };
  }, [readingFeedback]);

  // Consulta las tomas registradas hoy en medicationLogs y las cruza con medications
  useEffect(() => {
    let cancelled = false;

    const loadTakenTodayMedications = async () => {
      try {
        const targetDay = measuredAt ? new Date(measuredAt) : new Date();
        const [allMeds, allLogs]: [Medication[], MedicationLog[]] = await Promise.all([
          localDb.medications.toArray(),
          localDb.medicationLogs.toArray(),
        ]);

        const medsById = new Map<string, Medication>();
        for (const med of allMeds) {
          const belongsToUser =
            !(med as any).user_id ||
            (med as any).user_id === userId ||
            userId === 'local-guest-user';
          if (belongsToUser && med.active !== false) {
            medsById.set(med.id, med);
          }
        }

        const takenLabels: string[] = [];
        for (const log of allLogs) {
          const logBelongsToUser =
            !(log as any).user_id ||
            (log as any).user_id === userId ||
            userId === 'local-guest-user';
          if (!logBelongsToUser) continue;
          if (!isSameCalendarDay(log.taken_at, targetDay)) continue;

          const med = medsById.get(log.medication_id);
          if (med) {
            const label = formatMedicationLabel(med);
            if (label) takenLabels.push(label);
          }
        }

        if (!cancelled) {
          setTakenTodayMeds(Array.from(new Set(takenLabels)));
        }
      } catch {
        if (!cancelled) {
          setTakenTodayMeds([]);
        }
      }
    };

    loadTakenTodayMedications();
    return () => {
      cancelled = true;
    };
  }, [userId, measuredAt, historyVersion, showSheetImporter, refreshTrigger]);

  const appendTakenMedsToNotes = (meds: string[]) => {
    const text = `Medicación tomada hoy: ${meds.join(', ')}`;
    setNotes((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return text;
      if (trimmed.toLowerCase().includes(text.toLowerCase())) return trimmed;
      return `${trimmed} · ${text}`;
    });
  };

  // Autopaso inteligente entre campos
  const handleSystolicChange = (value: string) => {
    const clean = value.replace(/\D/g, '').slice(0, 3);
    setSystolic(clean);
    setIsTripleAvg(false);

    if (clean.length === 3 || (clean.length === 2 && Number(clean[0]) >= 4)) {
      diaRef.current?.focus();
    }
  };

  const handleDiastolicChange = (value: string) => {
    const clean = value.replace(/\D/g, '').slice(0, 3);
    setDiastolic(clean);
    setIsTripleAvg(false);

    if (clean.length === 3 || (clean.length === 2 && Number(clean[0]) >= 3)) {
      pulRef.current?.focus();
    }
  };

  const toggleTag = (tag: ContextTag) => {
    const activating = !selectedTags.includes(tag);

    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );

    if (tag === 'medicacion') {
      if (!activating) {
        setMedReminder(null);
        return;
      }

      if (takenTodayMeds.length > 0) {
        setMedReminder(null);
        appendTakenMedsToNotes(takenTodayMeds);
      } else {
        setMedReminder(
          'No consta ninguna toma registrada hoy en tu pastillero. Recuerda tomar tu medicación si corresponde y anotarla.'
        );
      }
    }
  };

  const toggleSymptom = (symptom: string) => {
    if (symptom === 'Ninguno') {
      setSelectedSymptoms(['Ninguno']);
      return;
    }
    setSelectedSymptoms((prev) => {
      const filtered = prev.filter((s) => s !== 'Ninguno');
      return filtered.includes(symptom)
        ? filtered.filter((s) => s !== symptom)
        : [...filtered, symptom];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!systolic || !diastolic || !pulse) return;

    const sysNum = Number(systolic);
    const diaNum = Number(diastolic);
    const pulNum = Number(pulse);

    await saveBpReading({
      user_id: userId,
      systolic: sysNum,
      diastolic: diaNum,
      pulse: pulNum,
      measured_at: new Date(measuredAt).toISOString(),
      is_triple_avg: isTripleAvg,
      raw_readings: rawReadings,
      tags: selectedTags,
      symptoms: selectedSymptoms.filter((s) => s !== 'Ninguno'),
      notes: notes.trim() || undefined,
    });

    const evaluation = evaluateReading(
      sysNum,
      diaNum,
      pulNum,
      selectedTags,
      selectedSymptoms
    );
    setReadingFeedback(evaluation);

    setSystolic('');
    setDiastolic('');
    setPulse('');
    setNotes('');
    setMedReminder(null);
    setIsTripleAvg(false);
    setRawReadings(undefined);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 3000);
    setHistoryVersion((v) => v + 1);
  };

  const handleStartNewEntry = () => {
    setReadingFeedback(null);
    sysRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => sysRef.current?.focus(), 200);
  };

  const getFeedbackStyles = (level: ReadingFeedback['level']) => {
    switch (level) {
      case 'optimal':
        return {
          box: 'bg-emerald-50 border-emerald-400 text-emerald-950',
          ring: 'ring-4 ring-emerald-200',
          badge: 'bg-emerald-100 text-emerald-800',
          icon: <HeartPulse className="w-5 h-5 text-emerald-600 shrink-0" />,
        };
      case 'normal-high':
        return {
          box: 'bg-sky-50 border-sky-400 text-sky-950',
          ring: 'ring-4 ring-sky-200',
          badge: 'bg-sky-100 text-sky-800',
          icon: <Info className="w-5 h-5 text-sky-600 shrink-0" />,
        };
      case 'elevated':
      case 'low':
        return {
          box: 'bg-amber-50 border-amber-400 text-amber-950',
          ring: 'ring-4 ring-amber-200',
          badge: 'bg-amber-100 text-amber-800',
          icon: <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />,
        };
      case 'high':
      case 'crisis':
        return {
          box: 'bg-rose-50 border-rose-400 text-rose-950',
          ring: 'ring-4 ring-rose-200',
          badge: 'bg-rose-100 text-rose-800',
          icon: <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />,
        };
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Registro Rápido de Tensión</h2>
            <p className="text-xs text-slate-500">
              Autopaso automático entre campos • Guarda al instante offline y sincroniza
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowSheetImporter(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 rounded-xl text-sm font-semibold transition"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Importar Hoja (IA)
            </button>

            <button
              type="button"
              onClick={() => setShowTripleModal(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 rounded-xl text-sm font-semibold transition"
            >
              <Timer className="w-4 h-4" />
              Triple Toma (1 min)
            </button>
          </div>
        </div>

        {/* Captura por Voz y Foto OCR individual */}
        <VoiceOcrCapture
          onValuesExtracted={({ systolic: s, diastolic: d, pulse: p }) => {
            if (s !== undefined) setSystolic(String(s));
            if (d !== undefined) setDiastolic(String(d));
            if (p !== undefined) setPulse(String(p));
          }}
        />

        {importedCountToast !== null && (
          <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs font-medium">
            ✓ Se importaron {importedCountToast} mediciones desde la hoja correctamente.
          </div>
        )}

        {isTripleAvg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between">
            <span>
              <strong>Promedio de Triple Toma aplicado</strong> (1ª descartada, media de 2ª y 3ª).
            </span>
            <button
              type="button"
              onClick={() => {
                setIsTripleAvg(false);
                setRawReadings(undefined);
              }}
              className="underline font-medium"
            >
              Limpiar
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Cifras principales con autopaso */}
          <div className="grid grid-cols-3 gap-3 sm:gap-4">
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
              <label className="block text-xs font-semibold text-slate-600 mb-1 text-center">
                SISTÓLICA (Alta)
              </label>
              <input
                ref={sysRef}
                type="text"
                inputMode="numeric"
                required
                value={systolic}
                onChange={(e) => handleSystolicChange(e.target.value)}
                placeholder="120"
                className="w-full text-center text-2xl sm:text-3xl font-extrabold text-slate-900 bg-white py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-rose-500 outline-none"
              />
              <span className="block text-[11px] text-slate-400 text-center mt-1">mmHg</span>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
              <label className="block text-xs font-semibold text-slate-600 mb-1 text-center">
                DIASTÓLICA (Baja)
              </label>
              <input
                ref={diaRef}
                type="text"
                inputMode="numeric"
                required
                value={diastolic}
                onChange={(e) => handleDiastolicChange(e.target.value)}
                placeholder="80"
                className="w-full text-center text-2xl sm:text-3xl font-extrabold text-slate-900 bg-white py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-rose-500 outline-none"
              />
              <span className="block text-[11px] text-slate-400 text-center mt-1">mmHg</span>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
              <label className="block text-xs font-semibold text-slate-600 mb-1 text-center">
                PULSO
              </label>
              <input
                ref={pulRef}
                type="text"
                inputMode="numeric"
                required
                value={pulse}
                onChange={(e) => setPulse(e.target.value.replace(/\D/g, '').slice(0, 3))}
                placeholder="70"
                className="w-full text-center text-2xl sm:text-3xl font-extrabold text-rose-600 bg-white py-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-rose-500 outline-none"
              />
              <span className="block text-[11px] text-slate-400 text-center mt-1">lpm</span>
            </div>
          </div>

          {/* Fecha y hora */}
          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              Fecha y hora de la medición
            </label>
            <input
              type="datetime-local"
              required
              value={measuredAt}
              onChange={(e) => setMeasuredAt(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none"
            />
          </div>

          {/* Etiquetas de contexto rápido */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Contexto de la toma
            </label>
            <div className="flex flex-wrap gap-2">
              {CONTEXT_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = selectedTags.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleTag(opt.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {medReminder && (
              <div className="mt-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <BellRing className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{medReminder}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMedReminder(null)}
                  className="underline font-medium shrink-0"
                >
                  Entendido
                </button>
              </div>
            )}
          </div>

          {/* Síntomas */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Síntomas percibidos
            </label>
            <div className="flex flex-wrap gap-2">
              {COMMON_SYMPTOMS.map((sym) => {
                const active = selectedSymptoms.includes(sym);
                return (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => toggleSymptom(sym)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                      active
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {sym}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notas libres */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Notas adicionales (opcional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Brazo izquierdo, tras 5 min sentado..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none"
            />
          </div>

          {/* Botón Guardar */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              className="flex-1 sm:flex-none px-6 py-3 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl transition flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <CheckCircle2 className="w-5 h-5" />
              Guardar medición
            </button>

            {savedToast && (
              <span className="text-sm font-medium text-emerald-600">
                ✓ Toma registrada
              </span>
            )}
          </div>
        </form>

        {/* Valoración y consejos automáticos centrados tras guardar */}
        {readingFeedback && (() => {
          const styles = getFeedbackStyles(readingFeedback.level);
          return (
            <div
              ref={feedbackRef}
              tabIndex={-1}
              className={`p-5 rounded-2xl border-2 space-y-3 shadow-md transition-all duration-300 outline-none ${
                styles.box
              } ${feedbackPulseHighlight ? styles.ring : ''}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5">{styles.icon}</div>
                  <div>
                    <span className="inline-block text-[11px] font-bold uppercase tracking-wider opacity-75 mb-0.5">
                      ✓ Toma guardada · Valoración de tu medición
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold">{readingFeedback.title}</h3>
                      <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${styles.badge}`}>
                        {readingFeedback.systolic}/{readingFeedback.diastolic} mmHg · {readingFeedback.pulse} lpm
                      </span>
                    </div>
                    <p className="text-sm mt-1.5 leading-relaxed opacity-95">{readingFeedback.summary}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setReadingFeedback(null)}
                  title="Cerrar valoración"
                  className="p-1.5 rounded-lg opacity-70 hover:opacity-100 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ul className="space-y-1.5 pl-7 text-xs sm:text-sm list-disc opacity-95">
                {readingFeedback.tips.map((tip, idx) => (
                  <li key={idx}>{tip}</li>
                ))}
              </ul>

              <div className="pl-7 pt-1 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] opacity-75">
                  Orientación informativa según rangos domiciliarios; no sustituye el criterio médico.
                </p>

                <button
                  type="button"
                  onClick={handleStartNewEntry}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/80 hover:bg-white text-xs font-semibold border border-current/20 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nueva medición
                </button>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Historial completo con rectificación y eliminación */}
      <ReadingsHistory userId={userId} refreshTrigger={historyVersion} />

      <AppFooter />

      {/* Modal Triple Toma */}
      {showTripleModal && (
        <TripleMeasureModal
          onClose={() => setShowTripleModal(false)}
          onComplete={(avg, raw) => {
            setSystolic(String(avg.systolic));
            setDiastolic(String(avg.diastolic));
            setPulse(String(avg.pulse));
            setIsTripleAvg(true);
            setRawReadings(raw);
            setShowTripleModal(false);
          }}
        />
      )}

      {/* Modal Importador de Hoja Completa con IA */}
      {showSheetImporter && (
        <SheetAiImporterModal
          userId={userId}
          onClose={() => setShowSheetImporter(false)}
          onImported={(count) => {
            setImportedCountToast(count);
            setTimeout(() => setImportedCountToast(null), 5000);
            setHistoryVersion((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}