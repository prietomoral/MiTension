import type { BpReading, GuidelineType } from '../types/health';

export interface ClassificationResult {
  label: string;
  level: 'optimal' | 'normal' | 'elevated' | 'high1' | 'high2';
  colorClass: string;
  badgeBg: string;
  hexColor: string;
  arteryWallThickness: number; // px para SVG
  targetSysMax: number;
  targetDiaMax: number;
}

export function classifyBloodPressure(
  sys: number,
  dia: number,
  guideline: GuidelineType = 'ESC_ESH',
  customSys = 135,
  customDia = 85
): ClassificationResult {
  if (guideline === 'CUSTOM') {
    const isHigh = sys > customSys || dia > customDia;
    const isBorderline = sys > customSys - 10 || dia > customDia - 5;
    if (isHigh) {
      return {
        label: 'Por encima de tu umbral',
        level: 'high1',
        colorClass: 'text-rose-700',
        badgeBg: 'bg-rose-100 text-rose-800 border-rose-200',
        hexColor: '#e11d48',
        arteryWallThickness: 9,
        targetSysMax: customSys,
        targetDiaMax: customDia,
      };
    }
    if (isBorderline) {
      return {
        label: 'Cerca de tu límite',
        level: 'elevated',
        colorClass: 'text-amber-700',
        badgeBg: 'bg-amber-100 text-amber-800 border-amber-200',
        hexColor: '#d97706',
        arteryWallThickness: 7,
        targetSysMax: customSys,
        targetDiaMax: customDia,
      };
    }
    return {
      label: 'En tu rango objetivo',
      level: 'optimal',
      colorClass: 'text-emerald-700',
      badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      hexColor: '#059669',
      arteryWallThickness: 5,
      targetSysMax: customSys,
      targetDiaMax: customDia,
    };
  }

  if (guideline === 'ACC_AHA') {
    if (sys >= 140 || dia >= 90) {
      return {
        label: 'HTA Estadio 2 (ACC/AHA)',
        level: 'high2',
        colorClass: 'text-red-700',
        badgeBg: 'bg-red-100 text-red-800 border-red-200',
        hexColor: '#dc2626',
        arteryWallThickness: 10,
        targetSysMax: 120,
        targetDiaMax: 80,
      };
    }
    if (sys >= 130 || dia >= 80) {
      return {
        label: 'HTA Estadio 1 (ACC/AHA)',
        level: 'high1',
        colorClass: 'text-rose-700',
        badgeBg: 'bg-rose-100 text-rose-800 border-rose-200',
        hexColor: '#e11d48',
        arteryWallThickness: 8.5,
        targetSysMax: 120,
        targetDiaMax: 80,
      };
    }
    if (sys >= 120 && dia < 80) {
      return {
        label: 'Elevada (ACC/AHA)',
        level: 'elevated',
        colorClass: 'text-amber-700',
        badgeBg: 'bg-amber-100 text-amber-800 border-amber-200',
        hexColor: '#d97706',
        arteryWallThickness: 7,
        targetSysMax: 120,
        targetDiaMax: 80,
      };
    }
    return {
      label: 'Normal (ACC/AHA)',
      level: 'optimal',
      colorClass: 'text-emerald-700',
      badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      hexColor: '#059669',
      arteryWallThickness: 5,
      targetSysMax: 120,
      targetDiaMax: 80,
    };
  }

  // Guía Europea ESC/ESH por defecto
  if (sys >= 160 || dia >= 100) {
    return {
      label: 'HTA Grado 2 (ESC/ESH)',
      level: 'high2',
      colorClass: 'text-red-700',
      badgeBg: 'bg-red-100 text-red-800 border-red-200',
      hexColor: '#dc2626',
      arteryWallThickness: 10,
      targetSysMax: 135,
      targetDiaMax: 85,
    };
  }
  if (sys >= 140 || dia >= 90) {
    return {
      label: 'HTA Grado 1 (ESC/ESH)',
      level: 'high1',
      colorClass: 'text-rose-700',
      badgeBg: 'bg-rose-100 text-rose-800 border-rose-200',
      hexColor: '#e11d48',
      arteryWallThickness: 8.5,
      targetSysMax: 135,
      targetDiaMax: 85,
    };
  }
  if (sys >= 130 || dia >= 85) {
    return {
      label: 'Normal-Alta (ESC/ESH)',
      level: 'elevated',
      colorClass: 'text-amber-700',
      badgeBg: 'bg-amber-100 text-amber-800 border-amber-200',
      hexColor: '#d97706',
      arteryWallThickness: 7,
      targetSysMax: 135,
      targetDiaMax: 85,
    };
  }
  if (sys >= 120 || dia >= 80) {
    return {
      label: 'Normal (ESC/ESH)',
      level: 'normal',
      colorClass: 'text-teal-700',
      badgeBg: 'bg-teal-100 text-teal-800 border-teal-200',
      hexColor: '#0d9488',
      arteryWallThickness: 5.5,
      targetSysMax: 135,
      targetDiaMax: 85,
    };
  }
  return {
    label: 'Óptima (ESC/ESH)',
    level: 'optimal',
    colorClass: 'text-emerald-700',
    badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    hexColor: '#059669',
    arteryWallThickness: 5,
    targetSysMax: 135,
    targetDiaMax: 85,
  };
}

export function classifyRestingPulse(pulse: number) {
  if (pulse < 50) return { label: 'Bradicardia (<50)', color: 'text-sky-700 bg-sky-50' };
  if (pulse <= 80) return { label: 'Reposo óptimo (50-80)', color: 'text-emerald-700 bg-emerald-50' };
  if (pulse <= 100) return { label: 'Reposo alto (81-100)', color: 'text-amber-700 bg-amber-50' };
  return { label: 'Taquicardia (>100)', color: 'text-rose-700 bg-rose-50' };
}

// Presión Arterial Media: Diastólica + 1/3 (Sistólica - Diastólica)
export function calculateMAP(sys: number, dia: number): number {
  return Math.round(dia + (sys - dia) / 3);
}

// Presión de Pulso: Sistólica - Diastólica
export function calculatePulsePressure(sys: number, dia: number): number {
  return sys - dia;
}

// Estadísticas agregadas (media 7d, PAM, Presión de pulso, pico matutino)
export function computeSummaryMetrics(readings: BpReading[]) {
  if (readings.length === 0) return null;

  const now = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const last7d = readings.filter(
    (r) => now - new Date(r.measured_at).getTime() <= sevenDaysMs
  );
  const sample = last7d.length > 0 ? last7d : readings;

  const avgSys = Math.round(sample.reduce((acc, r) => acc + r.systolic, 0) / sample.length);
  const avgDia = Math.round(sample.reduce((acc, r) => acc + r.diastolic, 0) / sample.length);
  const avgPulse = Math.round(sample.reduce((acc, r) => acc + r.pulse, 0) / sample.length);

  // Picos matutinos (06:00 a 11:00 o etiqueta 'ayunas') vs resto del día
  const morningReadings = readings.filter((r) => {
    const h = new Date(r.measured_at).getHours();
    return (h >= 6 && h <= 11) || r.tags.includes('ayunas');
  });
  const eveningReadings = readings.filter((r) => {
    const h = new Date(r.measured_at).getHours();
    return h >= 17 || h <= 2;
  });

  const morningAvgSys = morningReadings.length
    ? Math.round(morningReadings.reduce((a, b) => a + b.systolic, 0) / morningReadings.length)
    : null;
  const eveningAvgSys = eveningReadings.length
    ? Math.round(eveningReadings.reduce((a, b) => a + b.systolic, 0) / eveningReadings.length)
    : null;

  const morningSurge =
    morningAvgSys !== null && eveningAvgSys !== null ? morningAvgSys - eveningAvgSys : null;

  return {
    sampleLabel: last7d.length > 0 ? `Últimos 7 días (${last7d.length} tomas)` : `Historial (${readings.length} tomas)`,
    avgSys,
    avgDia,
    avgPulse,
    map: calculateMAP(avgSys, avgDia),
    pulsePressure: calculatePulsePressure(avgSys, avgDia),
    morningAvgSys,
    eveningAvgSys,
    morningSurge,
  };
}