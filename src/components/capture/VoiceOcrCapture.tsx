import { useState, useRef, useEffect } from 'react';
import Tesseract from 'tesseract.js';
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

  // Preprocesa imagen/canvas en blanco y negro con alto contraste para mejorar lectura en papel y LCD
  const preprocessForOcr = (source: HTMLVideoElement | HTMLImageElement): HTMLCanvasElement => {
    const width = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
    const height = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;

    const canvas = document.createElement('canvas');
    canvas.width = width || 1280;
    canvas.height = height || 720;

    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;

    // Convertir a escala de grises y aumentar contraste para resaltar lápiz/tinta tenue
    const contrast = 1.65;
    const intercept = 128 * (1 - contrast);

    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const enhanced = Math.min(255, Math.max(0, gray * contrast + intercept));
      data[i] = enhanced;
      data[i + 1] = enhanced;
      data[i + 2] = enhanced;
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas;
  };

  // Extrae una o varias tríadas (Sistólica, Diastólica, Pulso) del texto reconocido
  const parseReadingsFromText = (rawText: string) => {
    const numbers = (rawText.match(/\d{2,3}/g) || [])
      .map(Number)
      .filter((n) => n >= 40 && n <= 250);

    const readings: ExtractedReading[] = [];
    let i = 0;

    while (i + 1 < numbers.length) {
      const a = numbers[i];
      const b = numbers[i + 1];

      // Validar que parezca una pareja sistólica (90-240) / diastólica (45-140)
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
        `Se detectaron ${readings.length} tomas en la hoja. Primera aplicada (${readings[0].systolic}/${readings[0].diastolic}); selecciona abajo otra si quieres cargarla:`
      );
    } else {
      setDetectedBatch([]);
      setFeedback(
        'No se pudieron leer cifras claras. Acerca más la hoja/pantalla a la cámara con buena luz o sube una foto nítida.'
      );
    }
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

  const runOcrOnCanvas = async (canvas: HTMLCanvasElement) => {
    setOcrLoading(true);
    setFeedback('Analizando imagen en alta resolución...');

    try {
      const { data } = await Tesseract.recognize(canvas, 'eng', {
        tessedit_char_whitelist: '0123456789/ ',
      } as any);

      parseReadingsFromText(data.text);
    } catch {
      setFeedback('Error al procesar la imagen.');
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

    const processedCanvas = preprocessForOcr(video);
    stopCamera();
    await runOcrOnCanvas(processedCanvas);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const img = new Image();
    img.onload = async () => {
      const processedCanvas = preprocessForOcr(img);
      URL.revokeObjectURL(img.src);
      await runOcrOnCanvas(processedCanvas);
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

      {/* Modal de vista previa de Webcam */}
      {showCameraModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-xl border border-slate-200">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">
                Acerca el tensiómetro o la sección de la hoja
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
              Consejo: para hojas escritas a lápiz, acércala bien a la cámara con buena luz frontal (sin sombras).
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

      {/* Selector rápido si se detectaron varias tomas en una hoja */}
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