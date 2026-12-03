import type { DailyCheckin, WorkoutIntensity, WorkoutLog } from '@/types';

const GUEST_CHECKINS_KEY = 'runsense_guest_checkins_v1';
const GUEST_WORKOUTS_KEY = 'runsense_guest_workouts_v1';
const GUEST_PLANNED_INTENSITY_KEY = 'runsense_guest_planned_intensity_v1';

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadGuestCheckins(): DailyCheckin[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_CHECKINS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DailyCheckin[]) : [];
  } catch {
    return [];
  }
}

export function getGuestTodayCheckin(): DailyCheckin | null {
  const today = getTodayDateString();
  const all = loadGuestCheckins();
  return all.find((c) => c.checkinDate === today) ?? null;
}

export function saveGuestCheckin(checkin: DailyCheckin): DailyCheckin {
  if (typeof window === 'undefined') return checkin;
  const all = loadGuestCheckins();
  const filtered = all.filter((c) => c.checkinDate !== checkin.checkinDate);
  const next = [checkin, ...filtered].slice(0, 60);
  try {
    window.localStorage.setItem(GUEST_CHECKINS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return checkin;
}

export function loadGuestWorkouts(): WorkoutLog[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_WORKOUTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WorkoutLog[]) : [];
  } catch {
    return [];
  }
}

export function addGuestWorkout(workout: WorkoutLog): WorkoutLog[] {
  if (typeof window === 'undefined') return [workout];
  const all = loadGuestWorkouts();
  const next = [workout, ...all].sort((a, b) =>
    b.workoutDate.localeCompare(a.workoutDate)
  );
  try {
    window.localStorage.setItem(GUEST_WORKOUTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function deleteGuestWorkout(workoutId: string): WorkoutLog[] {
  if (typeof window === 'undefined') return [];
  const all = loadGuestWorkouts();
  const next = all.filter((w) => w.id !== workoutId);
  try {
    window.localStorage.setItem(GUEST_WORKOUTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function loadGuestPlannedIntensity(): WorkoutIntensity | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(GUEST_PLANNED_INTENSITY_KEY);
    return (val as WorkoutIntensity) || null;
  } catch {
    return null;
  }
}

export function saveGuestPlannedIntensity(intensity: WorkoutIntensity): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GUEST_PLANNED_INTENSITY_KEY, intensity);
  } catch {
    // Ignore storage errors
  }
}
