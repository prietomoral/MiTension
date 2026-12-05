import { useState, useRef } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { localDb } from '../../lib/offlineSync';
import { computeSummaryMetrics } from '../../lib/bpCalculations';
import { exportToCSV, exportToJSON, importFromFile } from '../../lib/dataPortability';
import type { BpReading, ContextTag } from '../../types/health';
import { FileText, Download, Upload, CheckCircle2 } from 'lucide-react';

interface ReportsAndPortabilityProps {
  userId: string;
}

const CONTEXT_LABELS: Record<string, string> = {
  ayunas: 'En ayunas',
  medicacion: 'Con medicación',
  entreno: 'Tras entrenar',
  estres: 'Estrés / mal descanso',
  reposo: 'En reposo',
  manana: 'Mañana',
  tarde: 'Tarde',
  noche: 'Noche',
  cafeina: 'Cafeína',
};

function formatContextColumn(reading: BpReading): string {
  const labels = (reading.tags || []).map((tag) => {
    const clean = tag.trim().toLowerCase();
    return CONTEXT_LABELS[clean] || tag.charAt(0).toUpperCase() + tag.slice(1);
  });

  if (reading.is_triple_avg) {
    labels.push('Triple toma');
  }

  return labels.length > 0 ? labels.join(', ') : '-';
}

export function ReportsAndPortability({ userId }: ReportsAndPortabilityProps) {
  const [periodDays, setPeriodDays] = useState<'7' | '30' | '90' | 'all'>('30');
  const [tagFilter, setTagFilter] = useState<ContextTag | 'all'>('all');
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const generateMedicalPdf = async () => {
    const allReadings = await localDb.readings.orderBy('measured_at').reverse().toArray();
    const meds = await localDb.medications.filter((m) => m.active).toArray();
    const medLogs = await localDb.medicationLogs.toArray();

    const now = Date.now();
    const limitMs = periodDays === 'all' ? Infinity : Number(periodDays) * 86400000;

    const filtered = allReadings
      .filter((r) => now - new Date(r.measured_at).getTime() <= limitMs)
      .filter((r) => (tagFilter === 'all' ? true : r.tags.includes(tagFilter)));

    const metrics = computeSummaryMetrics(filtered);
    const doc = new jsPDF();

    // Cabecera clínica
    doc.setFontSize(18);
    doc.setTextColor(15, 23, 42);
    doc.text('Informe de Seguimiento de Tensión Arterial', 14, 20);

    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Generado por MiTensión • Fecha: ${new Date().toLocaleDateString('es-ES')} • Periodo: ${
        periodDays === 'all' ? 'Todo el historial' : `Últimos ${periodDays} días`
      }`,
      14,
      27
    );

    // Resumen estadístico
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(14, 33, 182, 26, 3, 3, 'FD');

    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    if (metrics) {
      doc.text(
        `Media del periodo: ${metrics.avgSys}/${metrics.avgDia} mmHg   |   Pulso medio: ${metrics.avgPulse} lpm`,
        20,
        43
      );
      doc.text(
        `PAM media: ${metrics.map} mmHg   |   Presión de pulso: ${metrics.pulsePressure} mmHg   |   Tomas: ${filtered.length}`,
        20,
        52
      );
    } else {
      doc.text('Sin mediciones en el periodo seleccionado.', 20, 46);
    }

    // Adherencia a la medicación
    let nextY = 68;
    if (meds.length > 0) {
      doc.setFontSize(12);
      doc.text('Tratamiento y Adherencia Registrada', 14, nextY);
      nextY += 6;
      doc.setFontSize(9.5);
      doc.setTextColor(71, 85, 105);
      meds.forEach((m) => {
        const count = medLogs.filter(
          (l) => l.medication_id === m.id && now - new Date(l.taken_at).getTime() <= limitMs
        ).length;
        doc.text(
          `• ${m.name} (${m.dosage || 'dosis estándar'}) — Hora: ${m.reminder_time.slice(
            0,
            5
          )}h — Tomas registradas en periodo: ${count} — Stock: ${m.pills_remaining} comp.`,
          16,
          nextY
        );
        nextY += 5.5;
      });
      nextY += 4;
    }

    // Tabla detallada de tomas
    autoTable(doc, {
      startY: nextY,
      head: [['Fecha y Hora', 'Sistólica', 'Diastólica', 'Pulso', 'Contexto', 'Síntomas / Notas']],
      body: filtered.map((r) => [
        new Date(r.measured_at).toLocaleString('es-ES', {
          day: '2-digit',
          month: '2-digit',
          year: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }),
        `${r.systolic} mmHg`,
        `${r.diastolic} mmHg`,
        `${r.pulse} lpm`,
        formatContextColumn(r),
        [...r.symptoms, r.notes].filter(Boolean).join(', ') || '-',
      ]),
      styles: { fontSize: 8.5, cellPadding: 2.5 },
      headStyles: { fillColor: [225, 29, 72] },
    });

    doc.save(`Informe_Medico_MiTension_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const count = await importFromFile(file, userId);
      setImportStatus(`✓ Se han importado ${count} registros correctamente.`);
    } catch (err: any) {
      setImportStatus(`Error al importar: ${err.message}`);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Generador Informe PDF para el médico */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-5 h-5 text-rose-600" />
            Informe Clínico PDF para el Médico
          </h2>
          <p className="text-xs text-slate-500">
            Incluye resumen de medias, PAM, presión de pulso, adherencia a medicación y tabla filtrada de tomas
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Periodo a incluir</label>
            <select
              value={periodDays}
              onChange={(e) => setPeriodDays(e.target.value as any)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value="7">Últimos 7 días</option>
              <option value="30">Últimos 30 días</option>
              <option value="90">Últimos 3 meses (90 días)</option>
              <option value="all">Todo el historial</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Filtrar por contexto</label>
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value as any)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">Todas las tomas</option>
              <option value="ayunas">Solo en ayunas</option>
              <option value="medicacion">Solo con medicación</option>
              <option value="entreno">Solo tras entrenar</option>
              <option value="estres">Solo estrés / mal descanso</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={generateMedicalPdf}
          className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold rounded-xl transition inline-flex items-center gap-2 shadow-xs"
        >
          <Download className="w-4 h-4" />
          Descargar Informe PDF
        </button>
      </div>

      {/* Portabilidad CSV y JSON */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">Copia de Seguridad y Portabilidad</h3>
          <p className="text-xs text-slate-500">
            Exporta tus datos para Excel o restaura copias anteriores en CSV y JSON
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={exportToCSV}
            className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-xl hover:bg-slate-800 transition"
          >
            <Download className="w-4 h-4" />
            Exportar CSV (Excel)
          </button>

          <button
            type="button"
            onClick={exportToJSON}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl hover:bg-slate-50 transition"
          >
            <Download className="w-4 h-4" />
            Exportar JSON completo
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl hover:bg-emerald-100 transition"
          >
            <Upload className="w-4 h-4" />
            Importar CSV o JSON
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.json"
            onChange={handleImport}
            className="hidden"
          />
        </div>

        {importStatus && (
          <div className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            {importStatus}
          </div>
        )}
      </div>
    </div>
  );
}