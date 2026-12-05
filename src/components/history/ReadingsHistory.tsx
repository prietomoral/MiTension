import { useState, useEffect } from 'react';
import { localDb, syncPendingData } from '../../lib/offlineSync';
import { supabase } from '../../lib/supabase';
import type { BpReading } from '../../types/health';
import {
  History,
  Pencil,
  Trash2,
  Check,
  X,
  Search,
  Calendar,
  HeartPulse,
  Filter,
} from 'lucide-react';

interface ReadingsHistoryProps {
  userId: string;
  refreshTrigger?: number;
  onChanged?: () => void;
}

export function ReadingsHistory({
  userId,
  refreshTrigger = 0,
  onChanged,
}: ReadingsHistoryProps) {
  const [readings, setReadings] = useState<BpReading[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterDate, setFilterDate] = useState('');

  // Estado de edición inline
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editSys, setEditSys] = useState<number>(120);
  const [editDia, setEditDia] = useState<number>(80);
  const [editPul, setEditPul] = useState<number>(70);
  const [editNotes, setEditNotes] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadReadings = async () => {
    setLoading(true);
    try {
      const all = await localDb.readings.orderBy('measured_at').reverse().toArray();
      setReadings(all.filter((r) => !userId || r.user_id === userId));
    } catch (err) {
      console.error('Error cargando historial:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReadings();
  }, [userId, refreshTrigger]);

  const startEditing = (r: BpReading) => {
    const dt = new Date(r.measured_at);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const hh = String(dt.getHours()).padStart(2, '0');
    const min = String(dt.getMinutes()).padStart(2, '0');

    setEditingId(r.id);
    setEditDate(`${yyyy}-${mm}-${dd}`);
    setEditTime(`${hh}:${min}`);
    setEditSys(r.systolic);
    setEditDia(r.diastolic);
    setEditPul(r.pulse);
    setEditNotes(r.notes || '');
  };

  const cancelEditing = () => {
    setEditingId(null);
  };

  const handleSaveEdit = async (record: BpReading) => {
    if (!editDate || !editTime) return;
    setBusyId(record.id);

    try {
      const parsed = new Date(`${editDate}T${editTime}:00`);
      const isoDate = Number.isNaN(parsed.getTime())
        ? record.measured_at
        : parsed.toISOString();

      const updated: BpReading = {
        ...record,
        systolic: Number(editSys),
        diastolic: Number(editDia),
        pulse: Number(editPul),
        measured_at: isoDate,
        notes: editNotes.trim() || undefined,
        synced: false,
      };

      // 1. Actualizar en IndexedDB local
      await localDb.readings.put(updated);

      // 2. Actualizar en Supabase
      await supabase
        .from('bp_readings')
        .update({
          systolic: updated.systolic,
          diastolic: updated.diastolic,
          pulse: updated.pulse,
          measured_at: updated.measured_at,
          notes: updated.notes ?? null,
        })
        .eq('id', record.id)
        .eq('user_id', userId);

      syncPendingData().catch(console.error);
      setEditingId(null);
      await loadReadings();
      onChanged?.();
    } catch (err) {
      console.error('Error al rectificar toma:', err);
      alert('No se pudo guardar la rectificación.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    const confirmed = window.confirm(
      '¿Seguro que quieres eliminar esta toma de tensión? Esta acción no se puede deshacer.'
    );
    if (!confirmed) return;

    setBusyId(id);
    try {
      // 1. Eliminar de IndexedDB local
      await localDb.readings.delete(id);

      // 2. Eliminar en Supabase
      await supabase
        .from('bp_readings')
        .delete()
        .eq('id', id)
        .eq('user_id', userId);

      await loadReadings();
      onChanged?.();
    } catch (err) {
      console.error('Error eliminando toma:', err);
      alert('No se pudo eliminar la toma.');
    } finally {
      setBusyId(null);
    }
  };

  const getBadgeColor = (sys: number, dia: number) => {
    if (sys >= 140 || dia >= 90)
      return 'bg-rose-100 text-rose-800 border-rose-200';
    if (sys >= 130 || dia >= 85)
      return 'bg-amber-100 text-amber-800 border-amber-200';
    return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  };

  const filteredReadings = readings.filter((r) => {
    const matchesDate = filterDate
      ? new Date(r.measured_at).toISOString().startsWith(filterDate)
      : true;
    const matchesText = searchTerm.trim()
      ? (r.notes || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        `${r.systolic}/${r.diastolic}`.includes(searchTerm.trim())
      : true;
    return matchesDate && matchesText;
  });

  return (
    <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
      {/* Cabecera y filtros */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <History className="w-5 h-5 text-indigo-600" />
            Historial de Tomas ({filteredReadings.length})
          </h3>
          <p className="text-xs text-slate-500">
            Consulta, rectifica valores/horas o elimina registros erróneos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar nota o 140/90..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-50 focus:bg-white"
            />
          </div>

          <div className="relative flex items-center">
            <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
            <input
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="pl-8 pr-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-50 focus:bg-white"
            />
            {filterDate && (
              <button
                type="button"
                onClick={() => setFilterDate('')}
                className="ml-1 text-xs text-slate-500 hover:text-rose-600 px-1"
                title="Limpiar filtro de fecha"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tabla de historial */}
      {loading ? (
        <div className="py-8 text-center text-xs text-slate-500">
          Cargando historial de mediciones...
        </div>
      ) : filteredReadings.length === 0 ? (
        <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl space-y-1">
          <Filter className="w-6 h-6 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-500">
            No hay mediciones que coincidan con el filtro
          </p>
        </div>
      ) : (
        <div className="border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Fecha y Hora</th>
                <th className="py-2.5 px-3 text-center">Tensión (mmHg)</th>
                <th className="py-2.5 px-3 text-center">Pulso</th>
                <th className="py-2.5 px-3">Notas / Origen</th>
                <th className="py-2.5 px-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredReadings.map((row) => {
                const isEditing = editingId === row.id;
                const dt = new Date(row.measured_at);
                const dateFormatted = dt.toLocaleDateString('es-ES', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                });
                const timeFormatted = dt.toLocaleTimeString('es-ES', {
                  hour: '2-digit',
                  minute: '2-digit',
                });

                return (
                  <tr
                    key={row.id}
                    className={
                      isEditing ? 'bg-indigo-50/60' : 'hover:bg-slate-50/80'
                    }
                  >
                    {/* Fecha y Hora */}
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {isEditing ? (
                        <div className="flex flex-wrap gap-1">
                          <input
                            type="date"
                            value={editDate}
                            onChange={(e) => setEditDate(e.target.value)}
                            className="border border-indigo-300 bg-white rounded px-1.5 py-1 text-xs"
                          />
                          <input
                            type="time"
                            value={editTime}
                            onChange={(e) => setEditTime(e.target.value)}
                            className="border border-indigo-300 bg-white rounded px-1.5 py-1 text-xs"
                          />
                        </div>
                      ) : (
                        <div>
                          <span className="font-semibold text-slate-900">
                            {dateFormatted}
                          </span>{' '}
                          <span className="text-slate-500">{timeFormatted}h</span>
                        </div>
                      )}
                    </td>

                    {/* Sistólica / Diastólica */}
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            value={editSys}
                            onChange={(e) => setEditSys(Number(e.target.value))}
                            className="w-14 text-center font-bold border border-indigo-300 bg-white rounded py-1"
                          />
                          <span className="font-bold text-slate-400">/</span>
                          <input
                            type="number"
                            value={editDia}
                            onChange={(e) => setEditDia(Number(e.target.value))}
                            className="w-14 text-center font-bold border border-indigo-300 bg-white rounded py-1"
                          />
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-full font-bold border ${getBadgeColor(
                              row.systolic,
                              row.diastolic
                            )}`}
                          >
                            {row.systolic} / {row.diastolic}
                          </span>
                          {row.is_triple_avg && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                              Triple
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Pulso */}
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="number"
                          value={editPul}
                          onChange={(e) => setEditPul(Number(e.target.value))}
                          className="w-14 text-center font-semibold text-rose-600 border border-indigo-300 bg-white rounded py-1"
                        />
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-rose-600">
                          <HeartPulse className="w-3.5 h-3.5" />
                          {row.pulse} lpm
                        </span>
                      )}
                    </td>

                    {/* Notas */}
                    <td className="py-2.5 px-3 max-w-xs">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          placeholder="Añadir o corregir nota..."
                          className="w-full border border-indigo-300 bg-white rounded px-2 py-1 text-xs"
                        />
                      ) : (
                        <span className="text-slate-600 line-clamp-1">
                          {row.notes || '—'}
                        </span>
                      )}
                    </td>

                    {/* Acciones: Rectificar / Eliminar */}
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busyId === row.id}
                            onClick={() => handleSaveEdit(row)}
                            className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                            title="Guardar rectificación"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === row.id}
                            onClick={cancelEditing}
                            className="p-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700"
                            title="Cancelar"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busyId === row.id}
                            onClick={() => startEditing(row)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition"
                            title="Rectificar toma"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === row.id}
                            onClick={() => handleDelete(row.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition"
                            title="Eliminar toma"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}