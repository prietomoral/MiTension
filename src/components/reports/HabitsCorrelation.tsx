import { useState, useEffect, useMemo } from 'react';
import { localDb, saveDailyHabit } from '../../lib/offlineSync';
import type { BpReading, DailyHabit } from '../../types/health';
import { CalendarCheck, Dumbbell, Moon, Scale, CloudSun } from 'lucide-react';

interface HabitsCorrelationProps {
  userId: string;
}

export function HabitsCorrelation({ userId }: HabitsCorrelationProps) {
  const today = new Date().toISOString().slice(0, 10);
  const [trained, setTrained] = useState(false);
  const [sleepHours, setSleepHours] = useState('7.5');
  const [weightKg, setWeightKg] = useState('');
  const [pressureHpa, setPressureHpa] = useState('');
  const [savedMsg, setSavedMsg] = useState(false);

  const [habits, setHabits] = useState<DailyHabit[]>([]);
  const [readings, setReadings] = useState<BpReading[]>([]);

  const loadAll = async () => {
    const hList = await localDb.habits.toArray();
    const rList = await localDb.readings.toArray();
    setHabits(hList);
    setReadings(rList);

    const todayHabit = hList.find((h) => h.log_date === today);
    if (todayHabit) {
      setTrained(todayHabit.trained);
      if (todayHabit.sleep_hours) setSleepHours(String(todayHabit.sleep_hours));
      if (todayHabit.weight_kg) setWeightKg(String(todayHabit.weight_kg));
      if (todayHabit.atmospheric_pressure_hpa)
        setPressureHpa(String(todayHabit.atmospheric_pressure_hpa));
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveDailyHabit({
      user_id: userId,
      log_date: today,
      trained,
      sleep_hours: sleepHours ? Number(sleepHours) : undefined,
      weight_kg: weightKg ? Number(weightKg) : undefined,
      atmospheric_pressure_hpa: pressureHpa ? Number(pressureHpa) : undefined,
    });
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 2500);
    await loadAll();
  };

  // Correlación: días de entrenamiento vs descanso
  const stats = useMemo(() => {
    const habitByDate = new Map(habits.map((h) => [h.log_date, h]));
    const trainReadings: BpReading[] = [];
    const restReadings: BpReading[] = [];
    const lowSleepReadings: BpReading[] = [];

    readings.forEach((r) => {
      const dateKey = r.measured_at.slice(0, 10);
      const h = habitByDate.get(dateKey);
      if (h?.trained || r.tags.includes('entreno')) {
        trainReadings.push(r);
      } else {
        restReadings.push(r);
      }
      if ((h?.sleep_hours && h.sleep_hours < 6.5) || r.tags.includes('estres')) {
        lowSleepReadings.push(r);
      }
    });

    const avg = (arr: BpReading[]) =>
      arr.length
        ? `${Math.round(arr.reduce((a, b) => a + b.systolic, 0) / arr.length)}/${Math.round(
            arr.reduce((a, b) => a + b.diastolic, 0) / arr.length
          )}`
        : 'Sin datos';

    return {
      trainAvg: avg(trainReadings),
      trainCount: trainReadings.length,
      restAvg: avg(restReadings),
      restCount: restReadings.length,
      lowSleepAvg: avg(lowSleepReadings),
    };
  }, [habits, readings]);

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
      <div>
        <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <CalendarCheck className="w-5 h-5 text-indigo-600" />
          Hábitos Diarios y Correlación Arterial
        </h3>
        <p className="text-xs text-slate-500">
          Registra tu actividad, descanso, peso y presión atmosférica para comparar su impacto en tu tensión
        </p>
      </div>

      <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
        <div className="flex flex-col justify-center">
          <label className="text-xs font-medium text-slate-700 mb-1 flex items-center gap-1">
            <Dumbbell className="w-3.5 h-3.5" /> Actividad hoy
          </label>
          <button
            type="button"
            onClick={() => setTrained(!trained)}
            className={`py-2 px-3 rounded-lg text-xs font-semibold border transition ${
              trained
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            {trained ? '✓ Día de entrenamiento' : 'Día de descanso'}
          </button>
        </div>

        <div>
          <label className="text-xs font-medium text-slate-700 mb-1 flex items-center gap-1">
            <Moon className="w-3.5 h-3.5" /> Horas de sueño
          </label>
          <input
            type="number"
            step="0.5"
            value={sleepHours}
            onChange={(e) => setSleepHours(e.target.value)}
            placeholder="7.5"
            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-slate-700 mb-1 flex items-center gap-1">
            <Scale className="w-3.5 h-3.5" /> Peso (kg)
          </label>
          <input
            type="number"
            step="0.1"
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
            placeholder="74.5"
            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-slate-700 mb-1 flex items-center gap-1">
            <CloudSun className="w-3.5 h-3.5" /> Presión atm. (hPa)
          </label>
          <input
            type="number"
            value={pressureHpa}
            onChange={(e) => setPressureHpa(e.target.value)}
            placeholder="1015"
            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>

        <div className="flex flex-col justify-end">
          <button
            type="submit"
            className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition"
          >
            {savedMsg ? '✓ Guardado' : 'Guardar hábitos hoy'}
          </button>
        </div>
      </form>

      {/* Comparativa */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
        <div className="p-3.5 rounded-xl border border-slate-200 bg-emerald-50/40">
          <div className="text-xs text-slate-500">Media en días de entrenamiento ({stats.trainCount})</div>
          <div className="text-xl font-extrabold text-slate-900 mt-1">{stats.trainAvg} <span className="text-xs font-normal">mmHg</span></div>
        </div>
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
          <div className="text-xs text-slate-500">Media en días de descanso ({stats.restCount})</div>
          <div className="text-xl font-extrabold text-slate-900 mt-1">{stats.restAvg} <span className="text-xs font-normal">mmHg</span></div>
        </div>
        <div className="p-3.5 rounded-xl border border-slate-200 bg-amber-50/40">
          <div className="text-xs text-slate-500">Media con poco sueño (&lt;6.5h) o estrés</div>
          <div className="text-xl font-extrabold text-slate-900 mt-1">{stats.lowSleepAvg} <span className="text-xs font-normal">mmHg</span></div>
        </div>
      </div>
    </div>
  );
}