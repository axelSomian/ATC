/**
 * Ouverture des inscriptions d'un tournoi — calculée à la lecture (pas de cron :
 * Render se met en veille). Fonctions pures, testées.
 *
 * Les inscriptions sont ouvertes si : statut « open », date limite non dépassée
 * (le jour même compris, jusqu'à 23 h 59 — Abidjan = UTC), tournoi pas commencé,
 * tableau pas encore tiré, et places restantes.
 */

export type RegistrationClosedReason = 'not_open' | 'closed' | 'deadline_passed' | 'started' | 'drawn' | 'full';

export interface RegistrationState {
  open: boolean;
  reason: RegistrationClosedReason | null;
  /** Message affiché au joueur quand c'est fermé. */
  message: string | null;
}

export interface RegistrationInput {
  status: string;
  registrationDeadline: Date | null;
  startDate: Date;
  maxPlayers: number | null;
  registrationsCount: number;
  hasDraw: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Les dates sont saisies au jour (minuit UTC) : la date limite inclut toute la journée. */
export function endOfDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + DAY_MS);
}

export function deadlinePassed(deadline: Date | null, now: Date): boolean {
  return deadline != null && now >= endOfDay(deadline);
}

const MESSAGES: Record<RegistrationClosedReason, string> = {
  not_open: 'Les inscriptions ne sont pas encore ouvertes',
  closed: 'Les inscriptions sont closes',
  deadline_passed: 'La date limite d\'inscription est dépassée',
  started: 'Le tournoi a commencé',
  drawn: 'Le tableau est tiré : les inscriptions sont closes',
  full: 'Tournoi complet',
};

export function registrationState(t: RegistrationInput, now: Date): RegistrationState {
  const closed = (reason: RegistrationClosedReason): RegistrationState => ({ open: false, reason, message: MESSAGES[reason] });
  if (t.status === 'upcoming') return closed('not_open');
  if (t.status !== 'open') return closed('closed');
  if (t.hasDraw) return closed('drawn');
  if (now >= t.startDate) return closed('started');
  if (deadlinePassed(t.registrationDeadline, now)) return closed('deadline_passed');
  if (t.maxPlayers != null && t.registrationsCount >= t.maxPlayers) return closed('full');
  return { open: true, reason: null, message: null };
}

/** Un joueur peut se désinscrire tant que le tableau n'est pas tiré et que le tournoi n'est pas terminé. */
export function canUnregister(t: { status: string; hasDraw: boolean }): string | null {
  if (t.status === 'completed') return 'Ce tournoi est déjà terminé';
  if (t.hasDraw) return 'Le tableau est tiré : contacte la fédération pour te retirer';
  return null;
}

/** Cohérence des dates d'un tournoi ; null si tout va bien. */
export function datesError(d: { startDate: Date; endDate: Date; registrationDeadline: Date | null }): string | null {
  if (d.endDate < d.startDate) return 'La date de fin précède la date de début';
  if (d.registrationDeadline && d.registrationDeadline > d.startDate) {
    return 'La date limite d\'inscription doit être au plus tard le jour du début du tournoi';
  }
  return null;
}
