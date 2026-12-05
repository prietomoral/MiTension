import type { ClassificationResult } from '../../lib/bpCalculations';
import { Info, HeartPulse } from 'lucide-react';

interface HeartArteryVizProps {
  systolic: number;
  diastolic: number;
  pulse: number;
  classification: ClassificationResult;
  contextTags?: string[];
}

export function HeartArteryViz({
  systolic,
  diastolic,
  pulse,
  classification,
  contextTags = [],
}: HeartArteryVizProps) {
  // Duración de 1 ciclo cardíaco en segundos (ej. 60 lpm -> 1.0s; 100 lpm -> 0.6s)
  const beatDuration = Math.max(0.35, Math.min(1.5, 60 / (pulse || 70)));

  // Diámetro interno de la arteria (más estrecho si la tensión es elevada)
  const lumenRadius =
    classification.level === 'high2'
      ? 12
      : classification.level === 'high1'
      ? 15
      : classification.level === 'elevated'
      ? 18
      : 21;

  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between space-y-4 h-full">
      {/* Cabecera flexible sin solapamientos */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900">Esquema Hemodinámico</h3>
          <p className="text-xs text-slate-500">
            Ritmo ({pulse} lpm) y tono arterial ({systolic}/{diastolic} mmHg)
          </p>
        </div>
        <span
          className={`text-xs font-semibold px-2.5 py-1 rounded-full border shrink-0 ${classification.badgeBg}`}
        >
          {classification.label}
        </span>
      </div>

      {/* Lienzo vertical: Corazón protagonista arriba + Arteria adaptativa abajo */}
      <div className="relative bg-slate-950 rounded-xl px-4 py-5 overflow-hidden flex flex-col items-center justify-center gap-5">
        <style>{`
          @keyframes heartPulse {
            0%, 100% { transform: scale(1); }
            18% { transform: scale(1.13); }
            32% { transform: scale(0.98); }
            48% { transform: scale(1.07); }
          }
          @keyframes haloPulse {
            0%, 100% { transform: scale(0.92); opacity: 0.22; }
            22% { transform: scale(1.18); opacity: 0.42; }
          }
          @keyframes bloodFlow {
            0% { stroke-dashoffset: 48; }
            100% { stroke-dashoffset: 0; }
          }
        `}</style>

        {/* Bloque protagonista: Corazón a gran escala */}
        <div className="relative flex flex-col items-center justify-center w-full">
          {/* Halo luminoso sincronizado con el latido */}
          <div
            className="absolute w-36 h-36 rounded-full blur-2xl pointer-events-none"
            style={{
              backgroundColor: classification.hexColor,
              animation: `haloPulse ${beatDuration.toFixed(2)}s infinite ease-in-out`,
            }}
          />

          <svg
            width="160"
            height="160"
            viewBox="0 0 100 100"
            className="relative z-10 drop-shadow-[0_0_16px_rgba(244,63,94,0.35)]"
            style={{
              animation: `heartPulse ${beatDuration.toFixed(2)}s infinite ease-in-out`,
              transformOrigin: 'center',
            }}
          >
            <defs>
              <radialGradient id="heartGrad" cx="38%" cy="32%" r="68%">
                <stop offset="0%" stopColor="#fda4af" />
                <stop offset="45%" stopColor="#fb7185" />
                <stop offset="100%" stopColor={classification.hexColor} />
              </radialGradient>
            </defs>
            <path
              d="M50 86 C20 66, 8 48, 8 31 C8 18, 18 10, 30 10 C39 10, 46 15, 50 22 C54 15, 61 10, 70 10 C82 10, 92 18, 92 31 C92 48, 80 66, 50 86 Z"
              fill="url(#heartGrad)"
            />
          </svg>

          <div className="relative z-10 mt-1 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/90 border border-slate-800 text-xs font-mono text-slate-200">
            <HeartPulse className="w-3.5 h-3.5 text-rose-400" />
            <span>
              <strong>{pulse} lpm</strong> ({beatDuration.toFixed(2)}s/latido)
            </span>
          </div>
        </div>

        {/* Separador sutil */}
        <div className="w-full border-t border-slate-800/80" />

        {/* Bloque inferior: Sección arterial responsiva sin cortes de texto */}
        <div className="w-full flex flex-col items-center text-center px-1">
          <svg
            viewBox="0 0 240 76"
            className="w-full max-w-[250px] h-[72px] overflow-visible"
          >
            {/* Pared externa arterial */}
            <rect
              x="8"
              y={38 - (lumenRadius + classification.arteryWallThickness)}
              width="224"
              height={(lumenRadius + classification.arteryWallThickness) * 2}
              rx="14"
              fill="#1e293b"
              stroke={classification.hexColor}
              strokeWidth="2.5"
            />
            {/* Luz interior (flujo sanguíneo) */}
            <rect
              x="10"
              y={38 - lumenRadius}
              width="220"
              height={lumenRadius * 2}
              rx="10"
              fill={classification.hexColor}
              fillOpacity="0.28"
            />
            {/* Partículas de flujo */}
            <line
              x1="20"
              y1="38"
              x2="220"
              y2="38"
              stroke={classification.hexColor}
              strokeWidth="4"
              strokeDasharray="10 14"
              strokeLinecap="round"
              style={{
                animation: `bloodFlow ${(beatDuration * 1.4).toFixed(2)}s linear infinite`,
              }}
            />
          </svg>

          <p className="text-xs text-slate-300 leading-snug mt-1">
            {classification.level === 'optimal' || classification.level === 'normal'
              ? 'Flujo laminar y pared arterial relajada'
              : 'Mayor resistencia periférica y tensión de pared'}
          </p>
        </div>
      </div>

      {contextTags.length > 0 && (
        <div className="text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-lg">
          <strong>Contexto activo:</strong> {contextTags.join(', ')} (puede elevar temporalmente la frecuencia o la presión).
        </div>
      )}

      {/* Aviso obligatorio didáctico */}
      <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50/80 border border-amber-200/80 text-[11px] text-amber-900">
        <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <span>
          <strong>Esquema didáctico orientativo:</strong> Representación visual generada a partir de tus cifras para facilitar su comprensión. No constituye imagen médica ni diagnóstico clínico.
        </span>
      </div>
    </div>
  );
}