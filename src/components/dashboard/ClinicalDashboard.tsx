import { useEffect, useMemo, useState } from 'react';
import { localDb } from '../../lib/offlineSync';
import {
  classifyBloodPressure,
  classifyRestingPulse,
  computeSummaryMetrics,
} from '../../lib/bpCalculations';
import type { BpReading, GuidelineType } from '../../types/health';
import { BpChart } from './BpChart';
import { HeartArteryViz } from './HeartArteryViz';
import {
  SlidersHorizontal,
  Activity,
  Sunrise,
  Heart,
  HeartPulse,
  TrendingUp,
  Target,
  ArrowUpDown,
  Waves,
  CalendarCheck2,
} from 'lucide-react';

export function ClinicalDashboard() {
  const [readings, setReadings] = useState<BpReading[]>([]);
  const [guideline, setGuideline] = useState<GuidelineType>('ESC_ESH');
  const [customSys, setCustomSys] = useState(135);
  const [customDia, setCustomDia] = useState(85);

  useEffect(() => {
    localDb.readings.orderBy('measured_at').reverse().toArray().then(setReadings);
  }, []);

  const latest = readings[0] || {
    systolic: 120,
    diastolic: 80,
    pulse: 68,
    tags: [],
  };

  const classification = classifyBloodPressure(
    latest.systolic,
    latest.diastolic,
    guideline,
    customSys,
    customDia
  );
  const pulseStatus = classifyRestingPulse(latest.pulse);
  const metrics = computeSummaryMetrics(readings);

  // Métricas clínicas ampliadas calculadas sobre las últimas 30 tomas
  const extraStats = useMemo(() => {
    if (readings.length === 0) return null;

    const sample = readings.slice(0, 30);
    const inTargetCount = sample.filter(
      (r) =>
        r.systolic < classification.targetSysMax &&
        r.diastolic < classification.targetDiaMax
    ).length;
    const inTargetPct = Math.round((inTargetCount / sample.length) * 100);

    const sysValues = sample.map((r) => r.systolic);
    const diaValues = sample.map((r) => r.diastolic);
    const minSys = Math.min(...sysValues);
    const maxSys = Math.max(...sysValues);
    const minDia = Math.min(...diaValues);
    const maxDia = Math.max(...diaValues);

    // Desviación estándar de sistólica y diastólica (variabilidad)
    const meanSys = sysValues.reduce((a, b) => a + b, 0) / sysValues.length;
    const meanDia = diaValues.reduce((a, b) => a + b, 0) / diaValues.length;
    const stdSys = Math.round(
      Math.sqrt(
        sysValues.reduce((acc, v) => acc + Math.pow(v - meanSys, 2), 0) /
          sysValues.length
      )
    );
    const stdDia = Math.round(
      Math.sqrt(
        diaValues.reduce((acc, v) => acc + Math.pow(v - meanDia, 2), 0) /
          diaValues.length
      )
    );

    // Tomas en los últimos 7 días y contexto predominante
    const sevenDaysAgo = Date.now() - 7 * 86400000;
    const last7dCount = readings.filter(
      (r) => new Date(r.measured_at).getTime() >= sevenDaysAgo
    ).length;

    const tagFreq: Record<string, number> = {};
    sample.forEach((r) => {
      (r.tags || []).forEach((t) => {
        tagFreq[t] = (tagFreq[t] || 0) + 1;
      });
    });
    const topTagEntry = Object.entries(tagFreq).sort((a, b) => b[1] - a[1])[0];

    return {
      sampleSize: sample.length,
      inTargetCount,
      inTargetPct,
      minSys,
      maxSys,
      minDia,
      maxDia,
      stdSys,
      stdDia,
      last7dCount,
      topTag: topTagEntry ? `${topTagEntry[0]} (${topTagEntry[1]})` : 'Sin etiquetas',
    };
  }, [readings, classification.targetSysMax, classification.targetDiaMax]);

  return (
    <div className="space-y-6">
      {/* Barra de configuración de guía clínica */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <SlidersHorizontal className="w-4 h-4 text-rose-600" />
          <span>Criterio de clasificación:</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'ESC_ESH', label: 'Europa (ESC/ESH)' },
            { id: 'ACC_AHA', label: 'EE. UU. (ACC/AHA)' },
            { id: 'CUSTOM', label: 'Umbral propio' },
          ].map((g) => (
            <button
              key={g.id}
              onClick={() => setGuideline(g.id as GuidelineType)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                guideline === g.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {g.label}
            </button>
          ))}

          {guideline === 'CUSTOM' && (
            <div className="flex items-center gap-1.5 text-xs ml-1">
              <span>Máx:</span>
              <input
                type="number"
                value={customSys}
                onChange={(e) => setCustomSys(Number(e.target.value))}
                className="w-14 px-2 py-1 border border-slate-300 rounded text-center font-bold"
              />
              <span>/</span>
              <input
                type="number"
                value={customDia}
                onChange={(e) => setCustomDia(Number(e.target.value))}
                className="w-14 px-2 py-1 border border-slate-300 rounded text-center font-bold"
              />
            </div>
          )}
        </div>
      </div>

      {/* Bloque superior: Corazón a la izquierda + 8 Tarjetas clínicas a la derecha */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5">
          <HeartArteryViz
            systolic={latest.systolic}
            diastolic={latest.diastolic}
            pulse={latest.pulse}
            classification={classification}
            contextTags={latest.tags}
          />
        </div>

        <div className="lg:col-span-7 space-y-3.5">
          {/* Cabecera destacada de última medición */}
          <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white p-4 rounded-2xl shadow-sm flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-400/30 flex items-center justify-center text-rose-400">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] text-slate-400 font-medium">Última toma registrada</p>
                <div className="text-xl font-extrabold tracking-tight">
                  {latest.systolic}/{latest.diastolic}{' '}
                  <span className="text-xs font-normal text-slate-300">mmHg</span>
                  <span className="mx-2 text-slate-600">•</span>
                  <span className="text-lg text-rose-300">{latest.pulse}</span>{' '}
                  <span className="text-xs font-normal text-slate-300">lpm</span>
                </div>
              </div>
            </div>
            <span
              className={`text-xs font-semibold px-3 py-1 rounded-full border ${classification.badgeBg}`}
            >
              {classification.label}
            </span>
          </div>

          {metrics && extraStats ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* 1. Media de Tensión */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-sm hover:border-rose-200 transition">
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                    <Activity className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-700 truncate">Media de Tensión</p>
                    <p className="text-[11px] text-slate-400 truncate">{metrics.sampleLabel}</p>
                  </div>
                </div>
                <div className="flex items-baseline justify-between pt-2 border-t border-slate-100">
                  <div className="text-xl font-extrabold text-slate-900">
                    {metrics.avgSys}/{metrics.avgDia}{' '}
                    <span className="text-xs font-medium text-slate-400">mmHg</span>
                  </div>
                  <span className="text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                    Pulso: <strong>{metrics.avgPulse}</strong>
                  </span>
                </div>
              </div>

              {/* 2. Control en Objetivo (%) */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-sm hover:border-emerald-200 transition">
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                    <Target className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-700 truncate">Tomas en Objetivo</p>
                    <p className="text-[11px] text-slate-400 truncate">
                      &lt;{classification.targetSysMax}/{classification.targetDiaMax} mmHg
                    </p>
                  </div>
                </div>
                <div className="flex items-baseline justify-between pt-2 border-t border-slate-100">
                  <div className="text-xl font-extrabold text-slate-900">
                    {extraStats.inTargetPct}%{' '}
                    <span className="text-xs font-medium text-slate-400">
                      ({extraStats.inTargetCount}/{extraStats.sampleSize})
                    </span>
                  </div>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${
                      extraStats.inTargetPct >= 75
                        ? 'bg-emerald-50 text-emerald-700'
                        : extraStats.inTargetPct >= 50
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {extraStats.inTargetPct >= 75
                      ? 'Buen control'
                      : extraStats.inTargetPct >= 50
                      ? 'Moderado'
                      : 'Revisar'}
                  </span>
                </div>
              </div>

              {/* 3. PAM y Presión de Pulso */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-sm hover:border-sky-200 transition">
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                    <Heart className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-700 truncate">PAM y Presión Pulso</p>
                    <p className="text-[11px] text-slate-400 truncate">Carga arterial media</p>
                  </div>
                </div>
                <div className="flex items-baseline justify-between pt-2 border-t border-slate-100">
                  <div className="text-xl font-extrabold text-slate-900">
                    {metrics.map}{' '}
                    <span className="text-xs font-medium text-slate-400">mmHg</span>
                  </div>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${
                      metrics.pulsePressure > 60
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    PP: <strong>{metrics.pulsePressure}</strong>
                  </span>
                </div>
              </div>

              {/* 4. Rango Mínimo y Máximo */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-sm hover:border-indigo-200 transition">
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <ArrowUpDown className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-700 truncate">Rango Mín / Máx</p>
                    <p className="text-[11px] text-slate-400 truncate">
                      Últimas {extraStats.sampleSize} tomas
                    </p>
                  </div>
                </div>
                <div className="flex items-baseline justify-between pt-2 border-t border-slate-100 text-xs">
                  <div>
                    <span className="text-slate-400">Mín: </span>
                    <strong className="text-sm text-slate-900">
                      {extraStats.minSys}/{extraStats.minDia}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Máx: </span>
                    <strong className="text-sm text-rose-600">
                      {extraStats.maxSys}/{extraStats.maxDia}
                    </strong>
                  </div>
                </div>
              </div>

              {/* 5. Picos Matutinos */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-sm hover:border-amber-200 transition">
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                    <Sunrise className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-700 truncate">Picos Matutinos</p>
                    <p className="text-[11px] text-slate-400 truncate">Diferencia mañana/noche</p>
                  </div>
                </div>
                <div className="flex items-baseline justify-between pt-2 border-t border-slate-100">
                  <div className="text-xl font-extrabold text-slate-900">
                    {metrics.morningAvgSys ? (
                      <>
                        {metrics.morningAvgSys}{' '}
                        <span className="text-xs font-medium text-slate-400">mmHg</span>
                      </>
                    ) : (
                      <span className="text-sm font-bold text-slate-400">Sin datos AM</span>
                    )}
                  </div>
                  {metrics.morningSurge !== null && (
                    <span className="text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md font-medium">
                      {metrics.morningSurge > 0
                        ? `+${metrics.morningSurge}`
                        : metrics.morningSurge}{' '}
                      mmHg
                    </span>
                  )}
                </div>
              </div>

              {/* 6. Variabilidad Tensional */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-sm hover:border-teal-200 transition">
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
                    <Waves className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-700 truncate">Variabilidad (DE)</p>
                    <p className="text-[11px] text-slate-400 truncate">Estabilidad entre tomas</p>
                  </div>
                </div>
                <div className="flex items-baseline justify-between pt-2 border-t border-slate-100">
                  <div className="text-xl font-extrabold text-slate-900">
                    ±{extraStats.stdSys}/{extraStats.stdDia}{' '}
                    <span className="text-xs font-medium text-slate-400">mmHg</span>
                  </div>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${
                      extraStats.stdSys <= 12
                        ? 'bg-teal-50 text-teal-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {extraStats.stdSys <= 12 ? 'Estable' : 'Variable'}
                  </span>
                </div>
              </div>

              {/* 7. Último Pulso en Reposo */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-sm hover:border-violet-200 transition">
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div className="w-8 h-8 rounded-lg bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
                    <HeartPulse className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-700 truncate">Pulso en Reposo</p>
                    <p className="text-[11px] text-slate-400 truncate">Frecuencia última toma</p>
                  </div>
                </div>
                <div className="flex items-baseline justify-between pt-2 border-t border-slate-100">
                  <div className="text-xl font-extrabold text-slate-900">
                    {latest.pulse}{' '}
                    <span className="text-xs font-medium text-slate-400">lpm</span>
                  </div>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${pulseStatus.color}`}
                  >
                    {pulseStatus.label}
                  </span>
                </div>
              </div>

              {/* 8. Seguimiento y Contexto */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-sm hover:border-slate-300 transition">
                <div className="flex items-center gap-2.5 mb-2.5">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <CalendarCheck2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-700 truncate">Seguimiento Semanal</p>
                    <p className="text-[11px] text-slate-400 truncate">Frecuencia y contexto</p>
                  </div>
                </div>
                <div className="flex items-baseline justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="text-xl font-extrabold text-slate-900 shrink-0">
                    {extraStats.last7dCount}{' '}
                    <span className="text-xs font-medium text-slate-400">tomas/7d</span>
                  </div>
                  <span className="text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md truncate">
                    {extraStats.topTag}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white p-6 rounded-2xl border border-dashed border-slate-200 text-sm text-slate-500 flex items-center justify-center">
              Registra al menos una toma para ver el resumen de medias y métricas clínicas.
            </div>
          )}
        </div>
      </div>

      {/* Bloque inferior: Gráfica a ancho completo */}
      <div className="w-full">
        <BpChart
          readings={readings}
          targetSysMax={classification.targetSysMax}
          targetDiaMax={classification.targetDiaMax}
        />
      </div>
    </div>
  );
}