import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

import type { TournamentCategory } from '../models/ranking.model';

const API = '/api/v1';

export interface Tournament {
  id: string;
  name: string;
  description: string | null;
  location: string | null;
  startDate: string;
  endDate: string;
  registrationDeadline: string | null;
  status: 'upcoming' | 'open' | 'closed' | 'completed';
  genderRule: 'homme' | 'femme' | null;
  /** Niveau du tournoi (ouvert à ce niveau et en dessous) ; null = open. */
  maxLevel: number | null;
  category: TournamentCategory;
  categoryLabel: string;
  maxPlayers: number | null;
  rulesLabel: string | null;
  /** null = le joueur courant est éligible ; sinon le motif à afficher. */
  ineligibleReason: string | null;
  registrationsCount: number;
  registered: boolean;
  bracketPublished: boolean;
  /** État des inscriptions calculé par le serveur (statut, date limite, début, tirage, places). */
  registration: { open: boolean; reason: RegistrationClosedReason | null; message: string | null };
  /** null = le joueur inscrit peut encore se désinscrire. */
  unregisterBlockedReason: string | null;
}

export type RegistrationClosedReason = 'not_open' | 'closed' | 'deadline_passed' | 'started' | 'drawn' | 'full';

const fmtDay = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Libellé du badge de statut, tenant compte de la fermeture automatique. */
export function tournamentStatusLabel(t: Pick<Tournament, 'status' | 'registration'>): string {
  if (t.status === 'completed') return 'Terminé';
  if (t.status === 'upcoming') return 'Bientôt ouvert';
  if (t.registration?.open) return 'Inscriptions ouvertes';
  switch (t.registration?.reason) {
    case 'drawn': return 'Tableau tiré';
    case 'started': return 'En cours';
    case 'full': return 'Complet';
    default: return 'Inscriptions closes';
  }
}

/** Classe CSS du badge : « open » seulement si on peut réellement s'inscrire. */
export function tournamentStatusClass(t: Pick<Tournament, 'status' | 'registration'>): string {
  if (t.status === 'open' && !t.registration?.open) return 'status-closed';
  return 'status-' + t.status;
}

/** « Inscriptions jusqu'au 22 novembre » quand c'est ouvert avec une date limite. */
export function deadlineLabel(t: Pick<Tournament, 'registrationDeadline' | 'registration'>): string | null {
  if (!t.registration?.open || !t.registrationDeadline) return null;
  return `Inscriptions jusqu'au ${fmtDay.format(new Date(t.registrationDeadline))} inclus`;
}

export interface BracketPlayer {
  id: string;
  name: string;
  initials: string;
  avatarUrl: string | null;
}

export interface BracketMatch {
  id: string;
  round: number;
  slot: number;
  playerA: BracketPlayer | null;
  playerB: BracketPlayer | null;
  winner: BracketPlayer | null;
  scoreText: string | null;
  playedAt: string | null;
}

export interface BracketRound {
  round: number;
  label: string;
  matches: BracketMatch[];
}

export interface Bracket {
  published: boolean;
  generated: boolean;
  totalRounds: number;
  champion: BracketPlayer | null;
  rounds: BracketRound[];
  /** Têtes de série fixées au tirage : userId → numéro. */
  seeds: Record<string, number>;
}

export interface TournamentParticipant {
  id: string;
  name: string;
  initials: string;
  avatarUrl: string | null;
  level: number;
}

export interface TournamentResultEntry {
  userId: string;
  points: number;
  position: number | null;
  user: Pick<TournamentParticipant, 'id' | 'name' | 'initials' | 'avatarUrl'>;
}

export interface TournamentDetail extends Omit<Tournament, 'registrationsCount'> {
  registered: boolean;
  /** Niveau qui compte pour les points (N5 si open). */
  rankingLevel: number;
  pointsAtStake: { label: string; points: number }[];
  participants: TournamentParticipant[];
  results: TournamentResultEntry[];
}

@Injectable({ providedIn: 'root' })
export class TournamentsService {
  private readonly http = inject(HttpClient);

  getAll() {
    return this.http.get<Tournament[]>(`${API}/tournaments`);
  }

  getOne(id: string) {
    return this.http.get<TournamentDetail>(`${API}/tournaments/${id}`);
  }

  register(id: string) {
    return this.http.post<TournamentDetail>(`${API}/tournaments/${id}/register`, {});
  }

  unregister(id: string) {
    return this.http.delete<TournamentDetail>(`${API}/tournaments/${id}/register`);
  }

  getBracket(id: string) {
    return this.http.get<Bracket>(`${API}/tournaments/${id}/bracket`);
  }
}
