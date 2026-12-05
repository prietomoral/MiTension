export type GuidelineType = 'ESC_ESH' | 'ACC_AHA' | 'CUSTOM';

export type ContextTag = 
  | 'ayunas' 
  | 'entreno' 
  | 'cafe' 
  | 'estres' 
  | 'medicacion';

export interface BpReading {
  id: string; // UUID generado en cliente para permitir creación offline
  user_id: string;
  systolic: number;
  diastolic: number;
  pulse: number;
  measured_at: string; // ISO String
  is_triple_avg: boolean;
  raw_readings?: Array<{ systolic: number; diastolic: number; pulse: number }>;
  tags: ContextTag[];
  symptoms: string[];
  notes?: string;
  synced?: boolean; // Control interno para IndexedDB
}

export interface Medication {
  id: string;
  user_id: string;
  name: string;
  dosage: string;
  reminder_time: string;
  pills_remaining: number;
  pills_per_box: number;
  alert_days_margin: number;
  active: boolean;
  synced?: boolean;
}

export interface MedicationLog {
  id: string;
  medication_id: string;
  user_id: string;
  taken_at: string;
  linked_reading_id?: string | null;
  synced?: boolean;
}

export interface DailyHabit {
  id: string;
  user_id: string;
  log_date: string; // YYYY-MM-DD
  trained: boolean;
  sleep_hours?: number;
  sleep_quality?: number;
  weight_kg?: number;
  atmospheric_pressure_hpa?: number;
  synced?: boolean;
}