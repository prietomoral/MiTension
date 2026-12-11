import { useState, useEffect } from 'react';
import { localDb, syncPendingData, saveBpReading } from '../../lib/offlineSync';
import { supabase } from '../../lib/supabase';
import type { Medication, MedicationLog } from '../../types/health';
import {
  Pill,
  Plus,
  Check,
  Trash2,
  Pencil,
  Sunrise,
  Sun,
  Moon,
  PackagePlus,
  HeartPulse,
  Sparkles,
  AlertTriangle,
  X,
  CalendarDays,
} from 'lucide-react';

interface MedicationManagerProps {
  userId: string;
}

function isSameLocalDay(dateStr?: string): boolean {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function MedicationManager({ userId }: MedicationManagerProps) {
  const [meds, setMeds] = useState<Medication[]>([]);
  const [logs, setLogs] = useState<MedicationLog[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyMedId, setBusyMedId] = useState<string | null>(null);

  // Campos del formulario (con soporte para fármaco doble)
  const [isCombo, setIsCombo] = useState(false);
  const [name, setName] = useState('');
  const [secondIngredient, setSecondIngredient] = useState('');
  const [dosage, setDosage] = useState('');
  const [reminderTime, setReminderTime] = useState('08:30');
  const [pillsRemaining, setPillsRemaining] = useState(30);
  const [pillsPerBox, setPillsPerBox] = useState(30);

  // Aviso opcional suave tras marcar toma
  const [justTaken, setJustTaken] = useState<{ med: Medication; logId: string } | null>(null);
  const [showLinkBp, setShowLinkBp] = useState(false);
  const [linkSys, setLinkSys] = useState('');
  const [linkDia, setLinkDia] = useState('');
  const [linkPul, setLinkPul] = useState('');

  const loadData = async () => {
    const allMeds = await localDb.medications.filter((m) => m.active !== false).toArray();
    allMeds.sort((a, b) => (a.reminder_time || '08:30').localeCompare(b.reminder_time || '08:30'));

    const allLogs = await localDb.medicationLogs.orderBy('taken_at').reverse().toArray();
    setMeds(allMeds);
    setLogs(allLogs);
  };

  useEffect(() => {
    loadData();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setIsCombo(false);
    setName('');
    setSecondIngredient('');
    setDosage('');
    setReminderTime('08:30');
    setPillsRemaining(30);
    setPillsPerBox(30);
    setShowForm(false);
  };

  const openCreateForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditForm = (med: Medication) => {
    const parts = med.name.split('/').map((s) => s.trim());
    if (parts.length > 1) {
      setIsCombo(true);
      setName(parts[0]);
      setSecondIngredient(parts.slice(1).join(' / '));
    } else {
      setIsCombo(false);
      setName(med.name);
      setSecondIngredient('');
    }
    setEditingId(med.id);
    setDosage(med.dosage || '');
    setReminderTime((med.reminder_time || '08:30').slice(0, 5));
    setPillsRemaining(med.pills_remaining ?? 30);
    setPillsPerBox(med.pills_per_box ?? 30);
    setShowForm(true);
  };

  const handleSaveMedication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const fullName =
      isCombo && secondIngredient.trim()
        ? `${name.trim()} / ${secondIngredient.trim()}`
        : name.trim();

    const boxSize = Math.max(Number(pillsPerBox) || 30, Number(pillsRemaining) || 1);

    const record: Medication = {
      id: editingId || crypto.randomUUID(),
      user_id: userId,
      name: fullName,
      dosage: dosage.trim(),
      reminder_time: reminderTime || '08:30',
      pills_remaining: Number(pillsRemaining),
      pills_per_box: boxSize,
      alert_days_margin: 7,
      active: true,
      synced: false,
    };

    await localDb.medications.put(record);
    syncPendingData().catch(console.error);
    resetForm();
    await loadData();
  };

  const handleDeleteMedication = async (med: Medication) => {
    const ok = window.confirm(`¿Quitar "${med.name}" de tu pastillero?`);
    if (!ok) return;

    await localDb.medications.delete(med.id);
    await supabase.from('medications').delete().eq('id', med.id);
    if (justTaken?.med.id === med.id) setJustTaken(null);
    await loadData();
  };

  const handleTakePill = async (med: Medication) => {
    if (busyMedId === med.id) return;
    setBusyMedId(med.id);

    try {
      // Evita duplicar toma el mismo día si ya consta
      const existingLogs = await localDb.medicationLogs
        .where('medication_id')
        .equals(med.id)
        .toArray();
      if (existingLogs.some((l) => isSameLocalDay(l.taken_at))) {
        await loadData();
        return;
      }

      const freshMed = (await localDb.medications.get(med.id)) || med;
      const logId = crypto.randomUUID();
      const log: MedicationLog = {
        id: logId,
        medication_id: med.id,
        user_id: userId,
        taken_at: new Date().toISOString(),
        linked_reading_id: null,
        synced: false,
      };

      const nextRemaining = Math.max(0, Number(freshMed.pills_remaining ?? 0) - 1);

      await localDb.medicationLogs.put(log);
      await localDb.medications.update(med.id, {
        pills_remaining: nextRemaining,
        synced: false,
      });

      syncPendingData().catch(console.error);
      setJustTaken({ med: { ...freshMed, pills_remaining: nextRemaining }, logId });
      setShowLinkBp(false);
      await loadData();
    } finally {
      setBusyMedId(null);
    }
  };

  const handleUndoTodayTake = async (med: Medication, todayLog: MedicationLog) => {
    if (busyMedId === med.id) return;
    setBusyMedId(med.id);

    try {
      const freshMed = (await localDb.medications.get(med.id)) || med;
      const boxMax = freshMed.pills_per_box || 30;
      const restored = Math.min(boxMax, Number(freshMed.pills_remaining ?? 0) + 1);

      await localDb.medicationLogs.delete(todayLog.id);
      await supabase.from('medication_logs').delete().eq('id', todayLog.id);
      await localDb.medications.update(med.id, {
        pills_remaining: restored,
        synced: false,
      });
      if (justTaken?.med.id === med.id) setJustTaken(null);
      await loadData();
    } finally {
      setBusyMedId(null);
    }
  };

  const handleRefillBox = async (med: Medication) => {
    const boxSize = med.pills_per_box || 30;
    await localDb.medications.update(med.id, {
      pills_remaining: Number(med.pills_remaining ?? 0) + boxSize,
      synced: false,
    });
    syncPendingData().catch(console.error);
    await loadData();
  };

  const handleSaveLinkedBp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!justTaken || !linkSys || !linkDia || !linkPul) return;

    const reading = await saveBpReading({
      user_id: userId,
      systolic: Number(linkSys),
      diastolic: Number(linkDia),
      pulse: Number(linkPul),
      measured_at: new Date().toISOString(),
      is_triple_avg: false,
      tags: ['medicacion'],
      symptoms: [],
      notes: `Con toma de ${justTaken.med.name}`,
    });

    await localDb.medicationLogs.update(justTaken.logId, {
      linked_reading_id: reading.id,
      synced: false,
    });

    syncPendingData().catch(console.error);
    setJustTaken(null);
    setShowLinkBp(false);
    setLinkSys('');
    setLinkDia('');
    setLinkPul('');
  };

  const getTimeSlotBadge = (timeStr: string) => {
    const hour = Number((timeStr || '08:30').split(':')[0]);
    if (hour < 13)
      return { label: 'Mañana', icon: Sunrise, style: 'bg-amber-50 text-amber-700 border-amber-200' };
    if (hour < 20)
      return { label: 'Tarde', icon: Sun, style: 'bg-sky-50 text-sky-700 border-sky-200' };
    return { label: 'Noche', icon: Moon, style: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
  };

  const getRunOutDate = (remaining: number) => {
    if (remaining <= 0) return 'Agotado';
    const d = new Date();
    d.setDate(d.getDate() + remaining);
    return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  };

  const takenCount = meds.filter((m) =>
    logs.some((l) => l.medication_id === m.id && isSameLocalDay(l.taken_at))
  ).length;

  return (
    <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Pill className="w-5 h-5 text-indigo-600" />
            Mi Pastillero Visual
          </h3>
          <p className="text-xs text-slate-500">
            {meds.length > 0
              ? `Hoy llevas ${takenCount} de ${meds.length} ${meds.length === 1 ? 'toma completada' : 'tomas completadas'}`
              : 'Organiza tus recordatorios diarios y controla visualmente tu blíster'}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition shadow-2xs self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Nuevo fármaco
        </button>
      </div>

      {/* Barra de progreso diaria */}
      {meds.length > 0 && (
        <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
          <div
            className="bg-emerald-500 h-full transition-all duration-300"
            style={{ width: `${Math.round((takenCount / meds.length) * 100)}%` }}
          />
        </div>
      )}

      {/* Formulario crear / editar fármaco */}
      {showForm && (
        <form
          onSubmit={handleSaveMedication}
          className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              {editingId ? 'Editar fármaco' : 'Añadir al pastillero'}
            </span>
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 cursor-pointer bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200">
              <input
                type="checkbox"
                checked={isCombo}
                onChange={(e) => setIsCombo(e.target.checked)}
              />
              Fármaco combinado (2 principios activos)
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className={isCombo ? '' : 'sm:col-span-2'}>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {isCombo ? 'Principio activo 1' : 'Nombre del fármaco'}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isCombo ? 'Ej. Valsartán' : 'Ej. Enalapril'}
                className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>

            {isCombo && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Principio activo 2
                </label>
                <input
                  type="text"
                  required
                  value={secondIngredient}
                  onChange={(e) => setSecondIngredient(e.target.value)}
                  placeholder="Ej. Hidroclorotiazida"
                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Dosis y hora</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={dosage}
                  onChange={(e) => setDosage(e.target.value)}
                  placeholder={isCombo ? '160/12,5 mg' : '5 mg'}
                  className="w-3/5 px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                />
                <input
                  type="time"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                  className="w-2/5 px-2 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pastillas disponibles
              </label>
              <input
                type="number"
                min={0}
                value={pillsRemaining}
                onChange={(e) => setPillsRemaining(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tamaño de caja
              </label>
              <input
                type="number"
                min={1}
                value={pillsPerBox}
                onChange={(e) => setPillsPerBox(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-200 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
            >
              {editingId ? 'Guardar cambios' : 'Añadir al pastillero'}
            </button>
          </div>
        </form>
      )}

      {/* Aviso suave opcional tras marcar una toma */}
      {justTaken && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-emerald-900 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              ¡Toma de {justTaken.med.name} anotada! (Quedan {justTaken.med.pills_remaining})
            </span>
            <div className="flex items-center gap-3">
              {!showLinkBp && (
                <button
                  type="button"
                  onClick={() => setShowLinkBp(true)}
                  className="text-emerald-800 underline font-semibold inline-flex items-center gap-1"
                >
                  <HeartPulse className="w-3.5 h-3.5" />
                  Anotar tensión ahora
                </button>
              )}
              <button
                type="button"
                onClick={() => setJustTaken(null)}
                className="text-emerald-700 hover:text-emerald-950"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {showLinkBp && (
            <form onSubmit={handleSaveLinkedBp} className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="number"
                required
                placeholder="Sistólica"
                value={linkSys}
                onChange={(e) => setLinkSys(e.target.value)}
                className="w-24 px-2.5 py-1 text-xs bg-white border border-emerald-300 rounded-lg font-bold"
              />
              <input
                type="number"
                required
                placeholder="Diastólica"
                value={linkDia}
                onChange={(e) => setLinkDia(e.target.value)}
                className="w-24 px-2.5 py-1 text-xs bg-white border border-emerald-300 rounded-lg font-bold"
              />
              <input
                type="number"
                required
                placeholder="Pulso"
                value={linkPul}
                onChange={(e) => setLinkPul(e.target.value)}
                className="w-20 px-2.5 py-1 text-xs bg-white border border-emerald-300 rounded-lg font-bold"
              />
              <button
                type="submit"
                className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
              >
                Guardar tensión
              </button>
            </form>
          )}
        </div>
      )}

      {/* Tarjetas a ancho completo con Blíster Visual Interactivo */}
      {meds.length === 0 ? (
        <div className="text-center py-8 border border-dashed border-slate-200 rounded-2xl space-y-2">
          <Pill className="w-7 h-7 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-600">Tu pastillero está vacío</p>
          <p className="text-xs text-slate-400">
            Añade tus fármacos diarios (simples o combinados) para ver su blíster visual.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {meds.map((med) => {
            const todayLog = logs.find(
              (l) => l.medication_id === med.id && isSameLocalDay(l.taken_at)
            );
            const isTaken = Boolean(todayLog);
            const isDual = med.name.includes('/');
            const comboParts = isDual ? med.name.split('/').map((s) => s.trim()) : [med.name];
            const slot = getTimeSlotBadge(med.reminder_time);
            const SlotIcon = slot.icon;

            const remaining = med.pills_remaining ?? 0;
            const boxTotal = Math.max(med.pills_per_box || 30, remaining || 1);
            const displaySlots = Math.min(boxTotal, 30);
            const filledSlots = Math.round((remaining / boxTotal) * displaySlots);
            const isOut = remaining === 0;
            const isLow = remaining > 0 && remaining <= 7;

            return (
              <div
                key={med.id}
                className={`w-full p-4 sm:p-5 rounded-2xl border transition-all flex flex-col justify-between gap-4 ${
                  isTaken
                    ? 'bg-emerald-50/40 border-emerald-200'
                    : 'bg-white border-slate-200 hover:border-indigo-200 shadow-2xs'
                }`}
              >
                {/* Cabecera: Cápsula realista + Nombre + Botón toma */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                      <svg width="28" height="28" viewBox="0 0 28 28" className="-rotate-45">
                        <defs>
                          <linearGradient id={`cap-${med.id}`} x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="50%" stopColor={isDual ? '#4f46e5' : '#0ea5e9'} />
                            <stop offset="50%" stopColor={isDual ? '#f43f5e' : '#38bdf8'} />
                          </linearGradient>
                        </defs>
                        <rect
                          x="2"
                          y="8"
                          width="24"
                          height="12"
                          rx="6"
                          fill={`url(#cap-${med.id})`}
                        />
                        <line
                          x1="14"
                          y1="8"
                          x2="14"
                          y2="20"
                          stroke="rgba(255,255,255,0.55)"
                          strokeWidth="1.2"
                        />
                      </svg>
                    </div>

                    <div className="min-w-0 space-y-1">
                      {isDual ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-900 text-base">
                            {comboParts[0]}
                          </span>
                          <span className="text-sm font-bold text-rose-600">+</span>
                          <span className="font-bold text-slate-900 text-base">
                            {comboParts.slice(1).join(' / ')}
                          </span>
                        </div>
                      ) : (
                        <div className="font-bold text-slate-900 text-base truncate">
                          {med.name}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {med.dosage && (
                          <span className="font-semibold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-md">
                            {med.dosage}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] font-medium ${slot.style}`}
                        >
                          <SlotIcon className="w-3 h-3" />
                          {(med.reminder_time || '08:30').slice(0, 5)}h
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Botón grande de toma */}
                  <div className="flex flex-col items-center shrink-0">
                    {isTaken && todayLog ? (
                      <button
                        type="button"
                        disabled={busyMedId === med.id}
                        onClick={() => handleUndoTodayTake(med, todayLog)}
                        title="Pulsar para deshacer toma de hoy"
                        className="w-12 h-12 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center shadow-xs transition disabled:opacity-50"
                      >
                        <Check className="w-6 h-6 stroke-[2.5]" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyMedId === med.id}
                        onClick={() => handleTakePill(med)}
                        title="Marcar toma realizada"
                        className="w-12 h-12 rounded-full border-2 border-slate-300 hover:border-indigo-500 hover:bg-indigo-50 text-slate-400 hover:text-indigo-600 flex items-center justify-center transition disabled:opacity-50"
                      >
                        <Check className="w-5 h-5" />
                      </button>
                    )}
                    <span className="text-[11px] font-medium mt-1 text-slate-500">
                      {isTaken && todayLog
                        ? new Date(todayLog.taken_at).toLocaleTimeString('es-ES', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Tomar'}
                    </span>
                  </div>
                </div>

                {/* Blíster visual panorámico */}
                <div
                  className={`p-3.5 sm:p-4 rounded-xl border space-y-3 ${
                    isOut
                      ? 'bg-rose-50/80 border-rose-200'
                      : isLow
                      ? 'bg-amber-50/80 border-amber-200'
                      : 'bg-slate-50/90 border-slate-200/90'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <span
                      className={`font-bold flex items-center gap-1.5 ${
                        isOut
                          ? 'text-rose-800'
                          : isLow
                          ? 'text-amber-900'
                          : 'text-slate-800'
                      }`}
                    >
                      {(isOut || isLow) && <AlertTriangle className="w-4 h-4 shrink-0" />}
                      {isOut
                        ? 'Caja vacía (0 pastillas)'
                        : `${remaining} de ${boxTotal} pastillas`}
                    </span>

                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                      <CalendarDays className="w-3.5 h-3.5" />
                      {isOut ? 'Reponer' : `Hasta ~${getRunOutDate(remaining)}`}
                    </span>
                  </div>

                  <div className="grid grid-cols-10 sm:grid-cols-15 gap-2 pt-0.5">
                    {Array.from({ length: displaySlots }).map((_, idx) => {
                      const available = idx < filledSlots;
                      return (
                        <div
                          key={idx}
                          title={available ? 'Pastilla disponible' : 'Pastilla tomada'}
                          className={`h-4 rounded-full transition-all flex items-center justify-center ${
                            available
                              ? isDual
                                ? 'bg-gradient-to-r from-indigo-500 to-rose-500 shadow-2xs ring-1 ring-black/5'
                                : isLow
                                ? 'bg-amber-500 shadow-2xs'
                                : 'bg-sky-500 shadow-2xs'
                              : 'bg-slate-200/80 border border-dashed border-slate-300'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Acciones inferiores */}
                <div className="flex items-center justify-between pt-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => handleRefillBox(med)}
                    className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg transition"
                  >
                    <PackagePlus className="w-4 h-4" />
                    Añadir caja (+{med.pills_per_box || 30})
                  </button>

                  <div className="flex items-center gap-4 text-slate-500">
                    <button
                      type="button"
                      onClick={() => openEditForm(med)}
                      className="hover:text-indigo-600 inline-flex items-center gap-1 transition"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteMedication(med)}
                      className="hover:text-rose-600 inline-flex items-center gap-1 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Quitar
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}