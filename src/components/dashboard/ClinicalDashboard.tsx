import { useEffect, useState } from 'react';
import { localDb } from '../../lib/offlineSync';
import {
  classifyBloodPressure,
  classifyRestingPulse,
  computeSummaryMetrics,
} from '../../lib/bpCalculations';
import type { BpReading, GuidelineType } from '../../types/health';
import { BpChart } from './BpChart';
import { HeartArteryViz } from './HeartArteryViz';
import { SlidersHorizontal, Activity, Sunrise, Heart } from 'lucide-react';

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

      {/* Tarjetas de métricas clínicas */}
      {metrics ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
              <span>Media ({metrics.sampleLabel})</span>
              <Activity className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {metrics.avgSys}/{metrics.avgDia} <span className="text-xs font-normal">mmHg</span>
            </div>
            <div className="text-xs text-slate-600 mt-1">
              Pulso medio: <strong>{metrics.avgPulse} lpm</strong>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
              <span>PAM y Presión de Pulso</span>
              <Heart className="w-4 h-4 text-sky-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {metrics.map} <span className="text-xs font-normal">mmHg PAM</span>
            </div>
            <div className="text-xs text-slate-600 mt-1">
              Presión pulso: <strong>{metrics.pulsePressure} mmHg</strong>{' '}
              {metrics.pulsePressure > 60 ? '(Elevada)' : '(Normal)'}
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
              <span>Picos Matutinos</span>
              <Sunrise className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900">
              {metrics.morningAvgSys ? `${metrics.morningAvgSys} mmHg` : 'Sin datos AM'}
            </div>
            <div className="text-xs text-slate-600 mt-1">
              {metrics.morningSurge !== null
                ? `Diferencia mañana/noche: ${metrics.morningSurge > 0 ? '+' : ''}${metrics.morningSurge} mmHg`
                : 'Registra tomas de mañana y noche'}
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
            <div className="text-xs text-slate-500 mb-1">Último Pulso en Reposo</div>
            <div className="text-2xl font-extrabold text-slate-900">
              {latest.pulse} <span className="text-xs font-normal">lpm</span>
            </div>
            <span className={`inline-block mt-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full ${pulseStatus.color}`}>
              {pulseStatus.label}
            </span>
          </div>
        </div>
      ) : null}

      {/* Gráfica y Esquema Vascular */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7">
          <BpChart
            readings={readings}
            targetSysMax={classification.targetSysMax}
            targetDiaMax={classification.targetDiaMax}
          />
        </div>
        <div className="lg:col-span-5">
          <HeartArteryViz
            systolic={latest.systolic}
            diastolic={latest.diastolic}
            pulse={latest.pulse}
            classification={classification}
            contextTags={latest.tags}
          />
        </div>
      </div>
    </div>
  );
}