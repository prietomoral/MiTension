import { useState, useEffect, useMemo } from 'react';
import { localDb } from '../../lib/offlineSync';
import type { BpReading, MedicationLog } from '../../types/health';
import { TrendingUp, HeartPulse, Pill, Sun, Moon } from 'lucide-react';

interface BpTrendChartProps {
  userId: string;
  refreshTrigger?: number;
}

type RangeFilter = '7d' | '14d' | '30d' | 'all';
type PeriodFilter = 'all' | 'morning' | 'evening';

function toLocalDayKey(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function BpTrendChart({ userId, refreshTrigger = 0 }: BpTrendChartProps) {
  const [readings, setReadings] = useState<BpReading[]>([]);
  const [medDays, setMedDays] = useState<Set<string>>(new Set());
  const [range, setRange] = useState<RangeFilter>('14d');
  const [period, setPeriod] = useState<PeriodFilter>('all');
  const [showPulse, setShowPulse] = useState(true);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadChartData = async () => {
      try {
        const [allReadings, allLogs]: [BpReading[], MedicationLog[]] = await Promise.all([
          localDb.readings.orderBy('measured_at').toArray(),
          localDb.medicationLogs.toArray(),
        ]);

        const userReadings = allReadings.filter(
          (r) => !userId || r.user_id === userId || userId === 'local-guest-user'
        );

        const daysWithMed = new Set<string>();
        for (const log of allLogs) {
          const belongs =
            !(log as any).user_id ||
            (log as any).user_id === userId ||
            userId === 'local-guest-user';
          if (belongs && log.taken_at) {
            daysWithMed.add(toLocalDayKey(log.taken_at));
          }
        }

        if (!cancelled) {
          setReadings(userReadings);
          setMedDays(daysWithMed);
        }
      } catch (err) {
        console.error('Error cargando datos para gráfica:', err);
      }
    };

    loadChartData();
    return () => {
      cancelled = true;
    };
  }, [userId, refreshTrigger]);

  const filteredData = useMemo(() => {
    const now = Date.now();
    const daysMs =
      range === '7d'
        ? 7 * 86400_000
        : range === '14d'
        ? 14 * 86400_000
        : range === '30d'
        ? 30 * 86400_000
        : Infinity;

    return readings
      .filter((r) => {
        const ts = new Date(r.measured_at).getTime();
        if (Number.isNaN(ts)) return false;
        if (daysMs !== Infinity && now - ts > daysMs) return false;

        if (period !== 'all') {
          const hour = new Date(ts).getHours();
          if (period === 'morning' && hour >= 14) return false;
          if (period === 'evening' && hour < 14) return false;
        }
        return true;
      })
      .slice(-45); // Máximo 45 puntos para legibilidad óptima
  }, [readings, range, period]);

  useEffect(() => {
    setSelectedIdx(filteredData.length > 0 ? filteredData.length - 1 : null);
  }, [filteredData.length, range, period]);

  const averages = useMemo(() => {
    if (filteredData.length === 0) return null;
    const sum = filteredData.reduce(
      (acc, r) => ({
        sys: acc.sys + r.systolic,
        dia: acc.dia + r.diastolic,
        pul: acc.pul + r.pulse,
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

  // Dimensiones del lienzo SVG
  const width = 760;
  const height = 270;
  const padLeft = 42;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minY, maxY } = useMemo(() => {
    if (filteredData.length === 0) return { minY: 45, maxY: 185 };
    let lo = 50;
    let hi = 160;
    for (const r of filteredData) {
      lo = Math.min(lo, r.diastolic - 8, showPulse ? r.pulse - 8 : 999);
      hi = Math.max(hi, r.systolic + 10);
    }
    return {
      minY: Math.max(30, Math.floor(lo / 10) * 10),
      maxY: Math.min(240, Math.ceil(hi / 10) * 10),
    };
  }, [filteredData, showPulse]);

  const getX = (index: number) => {
    if (filteredData.length <= 1) return padLeft + plotW / 2;
    return padLeft + (index / (filteredData.length - 1)) * plotW;
  };

  const getY = (val: number) => {
    const ratio = (val - minY) / Math.max(1, maxY - minY);
    return padTop + plotH - ratio * plotH;
  };

  const buildPath = (values: number[]) =>
    values
      .map((v, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(v).toFixed(1)}`)
      .join(' ');

  const yTicks = useMemo(() => {
    const ticks: number[] = [];
    for (let v = minY; v <= maxY; v += 20) {
      ticks.push(v);
    }
    return ticks;
  }, [minY, maxY]);

  const activeReading =
    selectedIdx !== null && filteredData[selectedIdx] ? filteredData[selectedIdx] : null;

  return (
    <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
      {/* Cabecera y controles */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-rose-600" />
            Evolución de Tensión y Pulso
          </h3>
          <p className="text-xs text-slate-500">
            Tendencia domiciliaria con límites recomendados (&lt;135/85 mmHg) y días con medicación
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector de rango */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            {(
              [
                { id: '7d', label: '7 días' },
                { id: '14d', label: '14 días' },
                { id: '30d', label: '30 días' },
                { id: 'all', label: 'Todo' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  range === opt.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Selector de tramo horario */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setPeriod('all')}
              className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                period === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Todo el día
            </button>
            <button
              type="button"
              onClick={() => setPeriod('morning')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                period === 'morning' ? 'bg-white text-amber-800 shadow-2xs' : 'text-slate-600'
              }`}
            >
              <Sun className="w-3 h-3" />
              Mañana
            </button>
            <button
              type="button"
              onClick={() => setPeriod('evening')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                period === 'evening' ? 'bg-white text-indigo-800 shadow-2xs' : 'text-slate-600'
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

      {/* Resumen de medias del periodo */}
      {averages && (
        <div className="grid grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/80">
            <span className="text-[11px] font-semibold text-rose-800 uppercase">
              Media Sistólica
            </span>
            <div className="text-lg sm:text-xl font-extrabold text-rose-950">
              {averages.sys} <span className="text-xs font-normal">mmHg</span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200/80">
            <span className="text-[11px] font-semibold text-sky-800 uppercase">
              Media Diastólica
            </span>
            <div className="text-lg sm:text-xl font-extrabold text-sky-950">
              {averages.dia} <span className="text-xs font-normal">mmHg</span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
            <span className="text-[11px] font-semibold text-emerald-800 uppercase">
              Media Pulso
            </span>
            <div className="text-lg sm:text-xl font-extrabold text-emerald-950">
              {averages.pul} <span className="text-xs font-normal">lpm</span>
            </div>
          </div>
        </div>
      )}

      {/* Detalle del punto seleccionado */}
      {activeReading && (
        <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-900">
              {new Date(activeReading.measured_at).toLocaleDateString('es-ES', {
                day: '2-digit',
                month: 'short',
              })}{' '}
              ·{' '}
              {new Date(activeReading.measured_at).toLocaleTimeString('es-ES', {
                hour: '2-digit',
                minute: '2-digit',
              })}
              h
            </span>
            <span className="px-2 py-0.5 rounded-full font-bold bg-rose-100 text-rose-900">
              {activeReading.systolic}/{activeReading.diastolic} mmHg
            </span>
            <span className="px-2 py-0.5 rounded-full font-semibold bg-emerald-100 text-emerald-900">
              {activeReading.pulse} lpm
            </span>
            {(activeReading.tags?.includes('medicacion') ||
              medDays.has(toLocalDayKey(activeReading.measured_at))) && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold bg-indigo-100 text-indigo-800">
                <Pill className="w-3 h-3" />
                Con medicación
              </span>
            )}
          </div>
          {activeReading.notes && (
            <span className="text-slate-600 truncate max-w-md">{activeReading.notes}</span>
          )}
        </div>
      )}

      {/* Gráfica SVG */}
      {filteredData.length < 2 ? (
        <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
          Registra al menos 2 mediciones en este periodo para visualizar la curva de evolución.
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full min-w-[540px] h-auto select-none"
          >
            {/* Banda verde de referencia óptima domiciliaria (85 - 135 mmHg) */}
            <rect
              x={padLeft}
              y={Math.max(padTop, getY(135))}
              width={plotW}
              height={Math.max(
                0,
                Math.min(padTop + plotH, getY(85)) - Math.max(padTop, getY(135))
              )}
              fill="#ecfdf5"
              opacity="0.75"
            />

            {/* Líneas horizontales de rejilla */}
            {yTicks.map((val) => {
              const y = getY(val);
              return (
                <g key={val}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="10"
                    fill="#64748b"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Líneas límite 135 mmHg y 85 mmHg */}
            {135 >= minY && 135 <= maxY && (
              <g>
                <line
                  x1={padLeft}
                  y1={getY(135)}
                  x2={width - padRight}
                  y2={getY(135)}
                  stroke="#f43f5e"
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                />
                <text
                  x={width - padRight - 4}
                  y={getY(135) - 4}
                  textAnchor="end"
                  fontSize="9.5"
                  fontWeight="600"
                  fill="#e11d48"
                >
                  Límite sistólica casa (135)
                </text>
              </g>
            )}

            {85 >= minY && 85 <= maxY && (
              <g>
                <line
                  x1={padLeft}
                  y1={getY(85)}
                  x2={width - padRight}
                  y2={getY(85)}
                  stroke="#0284c7"
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                />
                <text
                  x={width - padRight - 4}
                  y={getY(85) - 4}
                  textAnchor="end"
                  fontSize="9.5"
                  fontWeight="600"
                  fill="#0369a1"
                >
                  Límite diastólica casa (85)
                </text>
              </g>
            )}

            {/* Curva de Pulso */}
            {showPulse && (
              <path
                d={buildPath(filteredData.map((r) => r.pulse))}
                fill="none"
                stroke="#10b981"
                strokeWidth="2"
                strokeDasharray="3 2"
              />
            )}

            {/* Curva de Diastólica */}
            <path
              d={buildPath(filteredData.map((r) => r.diastolic))}
              fill="none"
              stroke="#0284c7"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Curva de Sistólica */}
            <path
              d={buildPath(filteredData.map((r) => r.systolic))}
              fill="none"
              stroke="#e11d48"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Puntos interactivos y etiquetas de fecha */}
            {filteredData.map((r, idx) => {
              const cx = getX(idx);
              const cySys = getY(r.systolic);
              const cyDia = getY(r.diastolic);
              const cyPul = getY(r.pulse);
              const isSelected = selectedIdx === idx;
              const hasMed =
                r.tags?.includes('medicacion') || medDays.has(toLocalDayKey(r.measured_at));

              const stepLabel = Math.max(1, Math.ceil(filteredData.length / 8));
              const showDateLabel =
                idx === 0 || idx === filteredData.length - 1 || idx % stepLabel === 0;

              return (
                <g
                  key={r.id}
                  onClick={() => setSelectedIdx(idx)}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  className="cursor-pointer"
                >
                  {/* Línea vertical de guía al seleccionar */}
                  {isSelected && (
                    <line
                      x1={cx}
                      y1={padTop}
                      x2={cx}
                      y2={padTop + plotH}
                      stroke="#94a3b8"
                      strokeWidth="1"
                      strokeDasharray="2 2"
                    />
                  )}

                  {/* Anillo morado si hubo medicación */}
                  {hasMed && (
                    <circle
                      cx={cx}
                      cy={cySys}
                      r={isSelected ? 8.5 : 6.5}
                      fill="none"
                      stroke="#6366f1"
                      strokeWidth="1.8"
                    />
                  )}

                  {/* Punto Sistólica */}
                  <circle
                    cx={cx}
                    cy={cySys}
                    r={isSelected ? 5.5 : 4}
                    fill="#e11d48"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />

                  {/* Punto Diastólica */}
                  <circle
                    cx={cx}
                    cy={cyDia}
                    r={isSelected ? 5 : 3.6}
                    fill="#0284c7"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />

                  {/* Punto Pulso */}
                  {showPulse && (
                    <circle
                      cx={cx}
                      cy={cyPul}
                      r={isSelected ? 4.2 : 3}
                      fill="#10b981"
                      stroke="#ffffff"
                      strokeWidth="1.2"
                    />
                  )}

                  {/* Etiqueta de fecha en eje X */}
                  {showDateLabel && (
                    <text
                      x={cx}
                      y={height - 12}
                      textAnchor="middle"
                      fontSize="10"
                      fill={isSelected ? '#0f172a' : '#64748b'}
                      fontWeight={isSelected ? '700' : '400'}
                    >
                      {new Date(r.measured_at).toLocaleDateString('es-ES', {
                        day: '2-digit',
                        month: '2-digit',
                      })}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {/* Leyenda */}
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
          Día con medicación
        </span>
      </div>
    </div>
  );
}