import { useState, useRef, useEffect } from 'react';
import { Mic, MicOff, Camera, Upload, Loader2, X, Aperture, Check } from 'lucide-react';

interface ExtractedReading {
  systolic: number;
  diastolic: number;
  pulse?: number;
}

interface VoiceOcrCaptureProps {
  onValuesExtracted: (values: { systolic?: number; diastolic?: number; pulse?: number }) => void;
}

export function VoiceOcrCapture({ onValuesExtracted }: VoiceOcrCaptureProps) {
  const [isListening, setIsListening] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [detectedBatch, setDetectedBatch] = useState<ExtractedReading[]>([]);

  const [showCameraModal, setShowCameraModal] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setShowCameraModal(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const applyExtractedReadings = (readings: ExtractedReading[]) => {
    if (readings.length === 1) {
      const r = readings[0];
      setDetectedBatch([]);
      onValuesExtracted(r);
      setFeedback(
        `Detectado: ${r.systolic}/${r.diastolic} mmHg${r.pulse ? ` • Pulso: ${r.pulse} lpm` : ''}`
      );
    } else if (readings.length > 1) {
      setDetectedBatch(readings);
      onValuesExtracted(readings[0]);
      setFeedback(
        `Se detectaron ${readings.length} tomas. Primera aplicada (${readings[0].systolic}/${readings[0].diastolic}); pulsa abajo otra si quieres cargarla:`
      );
    } else {
      setDetectedBatch([]);
      setFeedback(
        'No se pudieron leer cifras claras. Acerca más la pantalla del tensiómetro o la toma con buena luz.'
      );
    }
  };

  // Extrae tríadas desde texto dictado por voz
  const parseReadingsFromText = (rawText: string) => {
    const numbers = (rawText.match(/\d{2,3}/g) || [])
      .map(Number)
      .filter((n) => n >= 40 && n <= 250);

    const readings: ExtractedReading[] = [];
    let i = 0;

    while (i + 1 < numbers.length) {
      const a = numbers[i];
      const b = numbers[i + 1];

      if (a >= 85 && a <= 245 && b >= 40 && b <= 140 && a > b) {
        const c = numbers[i + 2];
        const hasPulse = c !== undefined && c >= 40 && c <= 190;
        readings.push({
          systolic: a,
          diastolic: b,
          pulse: hasPulse ? c : undefined,
        });
        i += hasPulse ? 3 : 2;
      } else {
        i += 1;
      }
    }

    applyExtractedReadings(readings);
  };

  const handleVoiceDictation = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setFeedback('Tu navegador no soporta dictado por voz. Usa Chrome o Edge.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'es-ES';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    setIsListening(true);
    setFeedback('Escuchando... Di por ejemplo: "125 80 pulso 68"');

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      parseReadingsFromText(transcript);
    };

    recognition.onerror = () => {
      setFeedback('No se pudo captar el audio. Revisa los permisos del micrófono.');
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.start();
  };

  // Convierte el canvas/imagen a JPEG limpio y comprimido para enviar a /api/gemini
  const sourceToJpegBase64 = (source: HTMLVideoElement | HTMLImageElement): string => {
    const rawW = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
    const rawH = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;

    const maxDim = 1400;
    let width = rawW || 1280;
    let height = rawH || 720;

    if (width > maxDim || height > maxDim) {
      const scale = Math.min(maxDim / width, maxDim / height);
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(source, 0, 0, width, height);
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    return dataUrl.split(',')[1] || '';
  };

  const runGeminiOcr = async (base64Data: string) => {
    setOcrLoading(true);
    setFeedback('Leyendo cifras de tensión con IA...');

    try {
      const prompt = `Analiza esta foto de un tensiómetro digital o de una o varias mediciones de tensión arterial.
Extrae todas las lecturas visibles con:
- "systolic": número entero de presión sistólica (alta, normalmente 80-250).
- "diastolic": número entero de presión diastólica (baja, normalmente 40-150).
- "pulse": número entero de pulso/latidos por minuto (si no se ve claramente, pon null).

No inventes cifras. Si algún dato no está claro o no aparece, pon null. Devuelve ÚNICAMENTE JSON válido con esta estructura:
{
  "readings": [
    { "systolic": 124, "diastolic": 78, "pulse": 66 }
  ]
}`;

      const response = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: 'image/jpeg',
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
      });

      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error || `Error del servidor (${response.status})`);
      }

      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      const parsed = JSON.parse(rawText);

      const cleanReadings: ExtractedReading[] = Array.isArray(parsed.readings)
        ? parsed.readings
            .filter(
              (r: any) =>
                typeof r?.systolic === 'number' &&
                r.systolic >= 70 &&
                r.systolic <= 260 &&
                typeof r?.diastolic === 'number' &&
                r.diastolic >= 35 &&
                r.diastolic <= 160
            )
            .map((r: any) => ({
              systolic: Math.round(r.systolic),
              diastolic: Math.round(r.diastolic),
              pulse:
                typeof r?.pulse === 'number' && r.pulse >= 35 && r.pulse <= 220
                  ? Math.round(r.pulse)
                  : undefined,
            }))
        : [];

      applyExtractedReadings(cleanReadings);
    } catch (err: any) {
      setFeedback(err?.message || 'No se pudo analizar la imagen con IA.');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleOpenCamera = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setFeedback('Tu navegador no permite acceso directo a la cámara.');
      return;
    }

    try {
      setFeedback(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment',
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });

      streamRef.current = stream;
      setShowCameraModal(true);

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(console.error);
        }
      }, 50);
    } catch {
      setFeedback('No se pudo abrir la webcam. Revisa los permisos del navegador.');
    }
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video) return;

    const base64Data = sourceToJpegBase64(video);
    stopCamera();
    await runGeminiOcr(base64Data);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const img = new Image();
    img.onload = async () => {
      const base64Data = sourceToJpegBase64(img);
      URL.revokeObjectURL(img.src);
      await runGeminiOcr(base64Data);
    };
    img.src = URL.createObjectURL(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleVoiceDictation}
          disabled={isListening || ocrLoading}
          className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition ${
            isListening
              ? 'bg-rose-600 text-white border-rose-600 animate-pulse'
              : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
          }`}
        >
          {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-rose-600" />}
          {isListening ? 'Escuchando...' : 'Dictar por voz'}
        </button>

        <button
          type="button"
          onClick={handleOpenCamera}
          disabled={ocrLoading || isListening}
          className="flex-1 min-w-[140px] py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition"
        >
          {ocrLoading ? (
            <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
          ) : (
            <Camera className="w-4 h-4 text-sky-600" />
          )}
          Hacer foto
        </button>

        <button
          type="button"
          onClick={() => galleryInputRef.current?.click()}
          disabled={ocrLoading || isListening}
          className="flex-1 min-w-[140px] py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition"
        >
          {ocrLoading ? (
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
          ) : (
            <Upload className="w-4 h-4 text-indigo-600" />
          )}
          Subir imagen
        </button>

        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {showCameraModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-xl border border-slate-200">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">
                Encuadra la pantalla del tensiómetro o la toma
              </span>
              <button
                type="button"
                onClick={stopCamera}
                className="p-1 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-black relative aspect-video flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-4 border-2 border-dashed border-emerald-400/80 rounded-xl pointer-events-none" />
            </div>

            <div className="px-4 py-2 bg-amber-50 text-[11px] text-amber-800 border-t border-amber-100">
              Consejo: evita reflejos directos en la pantalla LCD y procura que los dígitos se vean nítidos.
            </div>

            <div className="p-4 flex gap-3 bg-slate-50">
              <button
                type="button"
                onClick={stopCamera}
                className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCaptureFrame}
                className="flex-1 py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center justify-center gap-2"
              >
                <Aperture className="w-4 h-4" />
                Capturar y leer
              </button>
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <p className="text-xs text-slate-700 bg-slate-100 px-3 py-2 rounded-lg">
          {feedback}
        </p>
      )}

      {detectedBatch.length > 1 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {detectedBatch.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onValuesExtracted(item)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100"
            >
              <Check className="w-3 h-3" />
              Toma {idx + 1}: {item.systolic}/{item.diastolic}
              {item.pulse ? ` (${item.pulse})` : ''}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}