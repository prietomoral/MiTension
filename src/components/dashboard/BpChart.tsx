import { useState, useEffect, useMemo } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
  ReferenceLine,
} from 'recharts';
import { localDb } from '../../lib/offlineSync';
import type { BpReading, MedicationLog } from '../../types/health';
import { TrendingUp, HeartPulse, Pill, Sun, Moon } from 'lucide-react';

interface BpChartProps {
  readings: BpReading[];
  targetSysMax: number;
  targetDiaMax: number;
}

function toLocalDayKey(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function BpChart({ readings, targetSysMax, targetDiaMax }: BpChartProps) {
  const [period, setPeriod] = useState<'7d' | '14d' | '30d' | 'all'>('14d');
  const [timeSlot, setTimeSlot] = useState<'all' | 'morning' | 'evening'>('all');
  const [showPulse, setShowPulse] = useState(true);
  const [medDays, setMedDays] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    localDb.medicationLogs
      .toArray()
      .then((logs: MedicationLog[]) => {
        if (cancelled) return;
        const days = new Set<string>();
        for (const log of logs) {
          if (log.taken_at) days.add(toLocalDayKey(log.taken_at));
        }
        setMedDays(days);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [readings.length]);

  const filteredData = useMemo(() => {
    const now = Date.now();
    const limitMs =
      period === '7d'
        ? 7 * 86400000
        : period === '14d'
        ? 14 * 86400000
        : period === '30d'
        ? 30 * 86400000
        : Infinity;

    return [...readings]
      .filter((r) => now - new Date(r.measured_at).getTime() <= limitMs)
      .filter((r) => {
        if (timeSlot === 'all') return true;
        const hour = new Date(r.measured_at).getHours();
        if (timeSlot === 'morning') return hour >= 5 && hour < 14;
        return hour >= 14 || hour < 5;
      })
      .sort((a, b) => new Date(a.measured_at).getTime() - new Date(b.measured_at).getTime())
      .map((r) => {
        const hasMed =
          r.tags?.includes('medicacion') || medDays.has(toLocalDayKey(r.measured_at));
        return {
          dateLabel: new Date(r.measured_at).toLocaleDateString('es-ES', {
            day: '2-digit',
            month: '2-digit',
          }),
          fullDate: new Date(r.measured_at).toLocaleString('es-ES', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          }),
          Sistolica: r.systolic,
          Diastolica: r.diastolic,
          Pulso: r.pulse,
          hasMed,
          notes: r.notes || '',
        };
      });
  }, [readings, period, timeSlot, medDays]);

  const periodAverages = useMemo(() => {
    if (filteredData.length === 0) return null;
    const sum = filteredData.reduce(
      (acc, d) => ({
        sys: acc.sys + d.Sistolica,
        dia: acc.dia + d.Diastolica,
        pul: acc.pul + d.Pulso,
      }),
      { sys: 0, dia: 0, pul: 0 }
    );
    const n = filteredData.length;
    return {
      sys: Math.round(sum.sys / n),
      dia: Math.round(sum.dia / n),
      pul: Math.round(sum.pul / n),
    };
  }, [filteredData]);

  return (
    <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
      {/* Cabecera y controles */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-rose-600" />
            Evolución de Tensión y Pulso
          </h3>
          <p className="text-xs text-slate-500">
            Objetivo activo: &lt;{targetSysMax}/{targetDiaMax} mmHg • Anillo morado: día con medicación
          </p>
        </div>

        {/* Filtros de Periodo, Franja y Pulso */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            {(
              [
                { id: '7d', label: '7d' },
                { id: '14d', label: '14d' },
                { id: '30d', label: '30d' },
                { id: 'all', label: 'Todo' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  period === p.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTimeSlot('all')}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                timeSlot === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Todo el día
            </button>
            <button
              type="button"
              onClick={() => setTimeSlot('morning')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                timeSlot === 'morning' ? 'bg-white text-amber-800 shadow-2xs' : 'text-slate-600'
              }`}
            >
              <Sun className="w-3 h-3" />
              Mañana
            </button>
            <button
              type="button"
              onClick={() => setTimeSlot('evening')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                timeSlot === 'evening' ? 'bg-white text-indigo-800 shadow-2xs' : 'text-slate-600'
              }`}
            >
              <Moon className="w-3 h-3" />
              Tarde/Noche
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowPulse((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
              showPulse
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-white text-slate-500 border-slate-200'
            }`}
          >
            <HeartPulse className="w-3.5 h-3.5" />
            Pulso
          </button>
        </div>
      </div>

      {/* Medias del tramo seleccionado */}
      {periodAverages && (
        <div className="grid grid-cols-3 gap-3">
          <div className="p-2.5 sm:p-3 rounded-xl bg-rose-50/70 border border-rose-200/80">
            <span className="text-[11px] font-semibold text-rose-800 uppercase">
              Media Sistólica
            </span>
            <div className="text-base sm:text-lg font-extrabold text-rose-950">
              {periodAverages.sys} <span className="text-xs font-normal">mmHg</span>
            </div>
          </div>
          <div className="p-2.5 sm:p-3 rounded-xl bg-sky-50/70 border border-sky-200/80">
            <span className="text-[11px] font-semibold text-sky-800 uppercase">
              Media Diastólica
            </span>
            <div className="text-base sm:text-lg font-extrabold text-sky-950">
              {periodAverages.dia} <span className="text-xs font-normal">mmHg</span>
            </div>
          </div>
          <div className="p-2.5 sm:p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
            <span className="text-[11px] font-semibold text-emerald-800 uppercase">
              Media Pulso
            </span>
            <div className="text-base sm:text-lg font-extrabold text-emerald-950">
              {periodAverages.pul} <span className="text-xs font-normal">lpm</span>
            </div>
          </div>
        </div>
      )}

      {filteredData.length === 0 ? (
        <div className="h-64 flex items-center justify-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-xl">
          No hay mediciones en este filtro. Registra tu primera toma para ver la gráfica.
        </div>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={filteredData} margin={{ top: 10, right: 14, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="dateLabel" tick={{ fontSize: 11 }} stroke="#64748b" />
              <YAxis domain={[40, 195]} tick={{ fontSize: 11 }} stroke="#64748b" />

              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const item = payload[0].payload;
                  return (
                    <div className="bg-white/95 backdrop-blur-xs p-3 rounded-xl border border-slate-200 shadow-lg text-xs space-y-1.5">
                      <div className="font-bold text-slate-900">{item.fullDate}h</div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-rose-600">
                          {item.Sistolica}/{item.Diastolica} mmHg
                        </span>
                        <span className="text-slate-400">•</span>
                        <span className="font-semibold text-emerald-600">{item.Pulso} lpm</span>
                      </div>
                      {item.hasMed && (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-semibold">
                          <Pill className="w-3 h-3" />
                          Con medicación
                        </div>
                      )}
                      {item.notes && (
                        <div className="text-slate-500 max-w-[220px] truncate">{item.notes}</div>
                      )}
                    </div>
                  );
                }}
              />

              {/* Banda objetivo */}
              <ReferenceArea
                y1={targetDiaMax}
                y2={targetSysMax}
                fill="#10b981"
                fillOpacity={0.08}
              />

              {/* Líneas límite de referencia */}
              <ReferenceLine
                y={targetSysMax}
                stroke="#f43f5e"
                strokeDasharray="4 4"
                strokeWidth={1.2}
              />
              <ReferenceLine
                y={targetDiaMax}
                stroke="#0284c7"
                strokeDasharray="4 4"
                strokeWidth={1.2}
              />

              <Line
                type="monotone"
                dataKey="Sistolica"
                name="Sistólica (mmHg)"
                stroke="#e11d48"
                strokeWidth={2.6}
                dot={(props: any) => {
                  const { cx, cy, payload } = props;
                  if (cx == null || cy == null) return <g />;
                  return (
                    <g key={`sys-${cx}-${cy}`}>
                      {payload.hasMed && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={7}
                          fill="none"
                          stroke="#6366f1"
                          strokeWidth={1.8}
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={4}
                        fill="#e11d48"
                        stroke="#ffffff"
                        strokeWidth={1.5}
                      />
                    </g>
                  );
                }}
              />

              <Line
                type="monotone"
                dataKey="Diastolica"
                name="Diastólica (mmHg)"
                stroke="#0284c7"
                strokeWidth={2.4}
                dot={{ r: 3.5, fill: '#0284c7', stroke: '#ffffff', strokeWidth: 1.5 }}
              />

              {showPulse && (
                <Line
                  type="monotone"
                  dataKey="Pulso"
                  name="Pulso (lpm)"
                  stroke="#10b981"
                  strokeWidth={1.8}
                  strokeDasharray="4 3"
                  dot={{ r: 3, fill: '#10b981', stroke: '#ffffff', strokeWidth: 1 }}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Leyenda unificada */}
      <div className="flex flex-wrap items-center justify-center gap-4 pt-1 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className="w-3 h-3 rounded-full bg-rose-600 inline-block" />
          Sistólica (Alta)
        </span>
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className="w-3 h-3 rounded-full bg-sky-600 inline-block" />
          Diastólica (Baja)
        </span>
        {showPulse && (
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block" />
            Pulso (lpm)
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 font-medium">
          <span className="w-3.5 h-3.5 rounded-full border-2 border-indigo-500 inline-block" />
          Con medicación
        </span>
      </div>
    </div>
  );
}