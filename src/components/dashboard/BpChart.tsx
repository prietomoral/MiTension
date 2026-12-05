import { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
  Legend,
} from 'recharts';
import type { BpReading } from '../../types/health';

interface BpChartProps {
  readings: BpReading[];
  targetSysMax: number;
  targetDiaMax: number;
}

export function BpChart({ readings, targetSysMax, targetDiaMax }: BpChartProps) {
  const [period, setPeriod] = useState<'7d' | '30d' | 'all'>('30d');
  const [timeSlot, setTimeSlot] = useState<'all' | 'morning' | 'evening'>('all');

  const filteredData = useMemo(() => {
    const now = Date.now();
    const limitMs =
      period === '7d'
        ? 7 * 86400000
        : period === '30d'
        ? 30 * 86400000
        : Infinity;

    return [...readings]
      .filter((r) => now - new Date(r.measured_at).getTime() <= limitMs)
      .filter((r) => {
        if (timeSlot === 'all') return true;
        const hour = new Date(r.measured_at).getHours();
        if (timeSlot === 'morning') return hour >= 5 && hour < 13;
        return hour >= 13 || hour < 5;
      })
      .sort((a, b) => new Date(a.measured_at).getTime() - new Date(b.measured_at).getTime())
      .map((r) => ({
        dateLabel: new Date(r.measured_at).toLocaleDateString('es-ES', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }),
        Sistolica: r.systolic,
        Diastolica: r.diastolic,
        Pulso: r.pulse,
      }));
  }, [readings, period, timeSlot]);

  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Evolución de Tensión y Pulso</h3>
          <p className="text-xs text-slate-500">
            Franja verde: zona objetivo (&lt;{targetSysMax}/{targetDiaMax} mmHg)
          </p>
        </div>

        {/* Filtros de Periodo y Franja */}
        <div className="flex flex-wrap gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-1 text-xs">
            {[
              { id: '7d', label: '7 días' },
              { id: '30d', label: '30 días' },
              { id: 'all', label: 'Todo' },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setPeriod(p.id as any)}
                className={`px-2.5 py-1 rounded-md font-medium transition ${
                  period === p.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg bg-slate-100 p-1 text-xs">
            {[
              { id: 'all', label: 'Todo el día' },
              { id: 'morning', label: 'Mañana' },
              { id: 'evening', label: 'Tarde/Noche' },
            ].map((slot) => (
              <button
                key={slot.id}
                onClick={() => setTimeSlot(slot.id as any)}
                className={`px-2.5 py-1 rounded-md font-medium transition ${
                  timeSlot === slot.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {slot.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filteredData.length === 0 ? (
        <div className="h-64 flex items-center justify-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-xl">
          No hay mediciones en este filtro. Registra tu primera toma para ver la gráfica.
        </div>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={filteredData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="dateLabel" tick={{ fontSize: 11 }} stroke="#64748b" />
              <YAxis domain={[40, 190]} tick={{ fontSize: 11 }} stroke="#64748b" />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: '12px' }} />

              {/* Banda objetivo */}
              <ReferenceArea
                y1={60}
                y2={targetSysMax}
                fill="#10b981"
                fillOpacity={0.08}
              />

              <Line
                type="monotone"
                dataKey="Sistolica"
                name="Sistólica (mmHg)"
                stroke="#e11d48"
                strokeWidth={2.5}
                dot={{ r: 4 }}
              />
              <Line
                type="monotone"
                dataKey="Diastolica"
                name="Diastólica (mmHg)"
                stroke="#0284c7"
                strokeWidth={2.5}
                dot={{ r: 4 }}
              />
              <Line
                type="monotone"
                dataKey="Pulso"
                name="Pulso (lpm)"
                stroke="#8b5cf6"
                strokeWidth={1.8}
                strokeDasharray="4 4"
                dot={{ r: 3 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}