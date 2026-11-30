// Règles de la location de terrains fédéraux (décisions PO du 17/11/2026).
// Fonctions pures — testées dans __tests__/courts.rules.test.ts.
// Fuseau : Africa/Abidjan = UTC toute l'année → toutes les heures sont en UTC.

export const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const SURFACES = ['dur', 'terre_battue', 'gazon', 'synthetique'] as const;
export type Surface = (typeof SURFACES)[number];
export const SURFACE_LABEL: Record<Surface, string> = {
  dur: 'Dur',
  terre_battue: 'Terre battue',
  gazon: 'Gazon',
  synthetique: 'Synthétique',
};

/** Horaires par jour de la semaine (0 = dimanche) : [ouverture, fermeture) en heures, ou null = fermé. */
export type WeekHours = Record<number, [number, number] | null>;

export interface BookingSettings {
  maxAdvanceDays: number;
  maxUpcomingPerUser: number;
  creditCancelHours: number;
}

/** Lit le JSON stocké sur le club ; tout ce qui est invalide = jour fermé. */
export function parseHours(raw: unknown): WeekHours {
  const out: WeekHours = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null };
  if (!raw || typeof raw !== 'object') return out;
  for (let d = 0; d < 7; d++) {
    const v = (raw as Record<string, unknown>)[String(d)];
    if (Array.isArray(v) && v.length === 2) {
      const [o, c] = v.map(Number);
      if (Number.isInteger(o) && Number.isInteger(c) && o >= 0 && c <= 24 && o < c) out[d] = [o, c];
    }
  }
  return out;
}

/** Date « YYYY-MM-DD » → minuit UTC, ou null si invalide. */
export function parseDay(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const d = new Date(`${day}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== day ? null : d;
}

export function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function startOfDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Heures de début des créneaux d'1 h d'un jour donné (vide si fermé). */
export function slotsForDay(day: Date, hours: WeekHours): Date[] {
  const h = hours[day.getUTCDay()];
  if (!h) return [];
  const [open, close] = h;
  const base = startOfDay(day).getTime();
  return Array.from({ length: close - open }, (_, i) => new Date(base + (open + i) * HOUR_MS));
}

/** Le créneau commence-t-il pile sur une heure d'ouverture du site ? */
export function isOpenSlot(startsAt: Date, hours: WeekHours): boolean {
  if (startsAt.getUTCMinutes() !== 0 || startsAt.getUTCSeconds() !== 0 || startsAt.getUTCMilliseconds() !== 0) return false;
  const h = hours[startsAt.getUTCDay()];
  if (!h) return false;
  const hour = startsAt.getUTCHours();
  return hour >= h[0] && hour < h[1];
}

/** Dernier jour réservable (inclus) : aujourd'hui + maxAdvanceDays. */
export function lastBookableDay(now: Date, maxAdvanceDays: number): Date {
  return new Date(startOfDay(now).getTime() + maxAdvanceDays * DAY_MS);
}

/**
 * Motif de refus d'un créneau, ou null s'il est réservable (hors conflit avec
 * une autre réservation, vérifié par la base).
 */
export function slotRefusal(startsAt: Date, hours: WeekHours, settings: BookingSettings, now: Date = new Date()): string | null {
  if (startsAt.getTime() <= now.getTime()) return 'Ce créneau est déjà passé ou en cours.';
  if (!isOpenSlot(startsAt, hours)) return 'Le site est fermé sur ce créneau.';
  if (startOfDay(startsAt).getTime() > lastBookableDay(now, settings.maxAdvanceDays).getTime()) {
    return `On ne peut réserver que ${settings.maxAdvanceDays} jours à l'avance.`;
  }
  return null;
}

/** Une annulation donne-t-elle droit à un crédit ? (≥ N heures avant le début) */
export function cancellationGivesCredit(startsAt: Date, settings: BookingSettings, now: Date = new Date()): boolean {
  return startsAt.getTime() - now.getTime() >= settings.creditCancelHours * HOUR_MS;
}

export type BookingState = 'upcoming' | 'cancelled' | 'played' | 'absent' | 'in_progress';

/**
 * État affiché d'une réservation, calculé à la lecture (pas de tâche planifiée) :
 * une réservation confirmée dont le créneau est fini sans entrée validée = absence.
 * Tant que le contrôle sur place (Lot 2) n'est pas en service, une réservation
 * passée sans entrée validée est simplement « jouée ».
 */
export function bookingState(
  b: { status: string; startsAt: Date; endsAt: Date; checkedInAt: Date | null },
  now: Date = new Date(),
  checkInEnabled = false,
): BookingState {
  if (b.status === 'cancelled') return 'cancelled';
  if (now < b.startsAt) return 'upcoming';
  if (now < b.endsAt) return 'in_progress';
  if (b.checkedInAt || !checkInEnabled) return 'played';
  return 'absent';
}
