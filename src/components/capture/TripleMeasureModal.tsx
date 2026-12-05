import { useState, useEffect, useRef } from 'react';
import { Timer, CheckCircle2, X, Play, RotateCcw } from 'lucide-react';

interface SingleReading {
  systolic: number;
  diastolic: number;
  pulse: number;
}

interface TripleMeasureModalProps {
  onClose: () => void;
  onComplete: (
    averaged: SingleReading,
    rawReadings: SingleReading[]
  ) => void;
}

export function TripleMeasureModal({ onClose, onComplete }: TripleMeasureModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [readings, setReadings] = useState<SingleReading[]>([]);
  const [sys, setSys] = useState('');
  const [dia, setDia] = useState('');
  const [pul, setPul] = useState('');

  // Temporizador de descanso (60 segundos entre tomas)
  const [restingSeconds, setRestingSeconds] = useState(0);
  const sysRef = useRef<HTMLInputElement>(null);
  const diaRef = useRef<HTMLInputElement>(null);
  const pulRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (restingSeconds <= 0) return;

    const timer = setInterval(() => {
      setRestingSeconds((prev) => {
        if (prev <= 1) {
          playBeep();
          setTimeout(() => sysRef.current?.focus(), 100);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [restingSeconds]);

  // Pitido suave usando Web Audio API nativa (sin archivos externos)
  const playBeep = () => {
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } catch {
      // Ignorar si el navegador bloquea audio sin interacción
    }
  };

  // Autopaso dentro del modal
  const handleSysChange = (val: string) => {
    const clean = val.replace(/\D/g, '').slice(0, 3);
    setSys(clean);
    if (clean.length === 3 || (clean.length === 2 && Number(clean) >= 40 && Number(clean) < 100 && Number(clean[0]) >= 4)) {
      // Si empieza por 4-9 con 2 dígitos (ej. 95) salta; si empieza por 1-2 espera 3er dígito
      if (clean.length === 3 || Number(clean[0]) >= 4) {
        diaRef.current?.focus();
      }
    }
  };

  const handleDiaChange = (val: string) => {
    const clean = val.replace(/\D/g, '').slice(0, 3);
    setDia(clean);
    if (clean.length === 3 || (clean.length === 2 && Number(clean[0]) >= 3)) {
      pulRef.current?.focus();
    }
  };

  const handleSaveStep = (e: React.FormEvent) => {
    e.preventDefault();
    const current: SingleReading = {
      systolic: Number(sys),
      diastolic: Number(dia),
      pulse: Number(pul),
    };

    const updated = [...readings, current];
    setReadings(updated);
    setSys('');
    setDia('');
    setPul('');

    if (step < 3) {
      setStep((step + 1) as 2 | 3);
      setRestingSeconds(60);
    } else {
      // Descarta la 1ª (índice 0) y promedia la 2ª (índice 1) y 3ª (índice 2)
      const avg: SingleReading = {
        systolic: Math.round((updated[1].systolic + updated[2].systolic) / 2),
        diastolic: Math.round((updated[1].diastolic + updated[2].diastolic) / 2),
        pulse: Math.round((updated[1].pulse + updated[2].pulse) / 2),
      };
      onComplete(avg, updated);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Timer className="w-5 h-5 text-rose-600" />
            <h3 className="font-bold text-lg text-slate-900">Protocolo Triple Toma</h3>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-500 mb-4">
          Realiza 3 mediciones separadas por 1 minuto de reposo. La 1ª se descarta automáticamente y se guarda la media de la 2ª y 3ª.
        </p>

        {/* Indicador de pasos */}
        <div className="grid grid-cols-3 gap-2 mb-5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`p-2 rounded-lg border text-center text-xs ${
                readings[n - 1]
                  ? n === 1
                    ? 'bg-slate-100 border-slate-300 text-slate-500 line-through'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800 font-medium'
                  : step === n
                  ? 'bg-rose-50 border-rose-300 text-rose-700 font-bold'
                  : 'bg-slate-50 border-slate-200 text-slate-400'
              }`}
            >
              <div>Toma {n} {n === 1 ? '(Descarte)' : ''}</div>
              {readings[n - 1] && (
                <div className="mt-0.5">
                  {readings[n - 1].systolic}/{readings[n - 1].diastolic}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Temporizador de reposo */}
        {restingSeconds > 0 ? (
          <div className="py-8 text-center space-y-4 bg-amber-50 rounded-xl border border-amber-200 p-4">
            <p className="text-sm font-medium text-amber-900">
              Reposa en silencio sin mover el brazo...
            </p>
            <div className="text-4xl font-mono font-bold text-amber-700">
              00:{restingSeconds.toString().padStart(2, '0')}
            </div>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setRestingSeconds(0)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-amber-300 text-amber-800 rounded-lg hover:bg-amber-100"
              >
                <Play className="w-3.5 h-3.5" />
                Saltar espera
              </button>
              <button
                type="button"
                onClick={() => setRestingSeconds(60)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-700 hover:underline"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reiniciar 60s
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveStep} className="space-y-4">
            <div className="text-sm font-semibold text-slate-800">
              Introduce los valores de la Toma #{step}:
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Sistólica</label>
                <input
                  ref={sysRef}
                  type="text"
                  inputMode="numeric"
                  required
                  autoFocus
                  value={sys}
                  onChange={(e) => handleSysChange(e.target.value)}
                  placeholder="125"
                  className="w-full text-center text-xl font-bold py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-rose-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Diastólica</label>
                <input
                  ref={diaRef}
                  type="text"
                  inputMode="numeric"
                  required
                  value={dia}
                  onChange={(e) => handleDiaChange(e.target.value)}
                  placeholder="80"
                  className="w-full text-center text-xl font-bold py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-rose-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Pulso</label>
                <input
                  ref={pulRef}
                  type="text"
                  inputMode="numeric"
                  required
                  value={pul}
                  onChange={(e) => setPul(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  placeholder="68"
                  className="w-full text-center text-xl font-bold py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-rose-500 outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-medium rounded-xl transition flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              {step < 3 ? `Guardar Toma ${step} e iniciar 1 min` : 'Calcular promedio y rellenar'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}