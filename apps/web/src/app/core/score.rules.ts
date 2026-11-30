// Copie de apps/api/src/modules/tournaments/score.rules.ts — garder les deux fichiers identiques.
// Côté front : retour immédiat pendant la saisie ; le serveur revalide toujours.
/**
 * Validation d'un score de match de tournoi (fonctions pures, testées).
 *
 * Format défini par tournoi : `setsToWin` (2 ou 3 sets gagnants) et le set
 * décisif joué en set classique ou en super tie-break à 10 points.
 * Les jeux sont saisis du point de vue du joueur A : [[jeuxA, jeuxB], ...].
 *
 * - normal   : score complet, le vainqueur est déduit du score.
 * - retired  : abandon — score partiel (dernier set éventuellement inachevé),
 *              le vainqueur est l'adversaire de celui qui abandonne.
 * - walkover : forfait — pas de score, on désigne le qualifié.
 */

export const DECIDING_SET_FORMATS = ['set', 'super_tiebreak'] as const;
export type DecidingSetFormat = (typeof DECIDING_SET_FORMATS)[number];
export const MATCH_OUTCOMES = ['normal', 'walkover', 'retired'] as const;
export type MatchOutcome = (typeof MATCH_OUTCOMES)[number];

export type SetScore = [number, number];
export type Side = 'A' | 'B';

export interface MatchFormat {
  setsToWin: number;
  decidingSetFormat: DecidingSetFormat;
}

export interface ScoreInput {
  outcome: MatchOutcome;
  sets: SetScore[];
  /** Forfait / abandon : côté qui gagne le match (l'autre est forfait / abandonne). */
  winner?: Side | null;
}

export type ScoreResult = { ok: true; winner: Side; text: string } | { ok: false; error: string };

/** Index (0-based) du set décisif : 3e set en 2 sets gagnants, 5e en 3. */
export function decidingSetIndex(format: MatchFormat): number {
  return format.setsToWin * 2 - 2;
}

function isSuperTiebreak(index: number, format: MatchFormat): boolean {
  return format.decidingSetFormat === 'super_tiebreak' && index === decidingSetIndex(format);
}

/** Set terminé et valide ? Renvoie le gagnant du set, ou null. */
export function completedSetWinner(set: SetScore, superTiebreak: boolean): Side | null {
  const [a, b] = set;
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  if (a === b) return null;
  if (superTiebreak) {
    // 10 points, 2 d'écart : 10-x (x ≤ 8) ou prolongation n-(n-2) au-delà.
    const valid = (hi === 10 && lo <= 8) || (hi > 10 && hi - lo === 2);
    return valid ? (a > b ? 'A' : 'B') : null;
  }
  const valid = (hi === 6 && lo <= 4) || (hi === 7 && (lo === 5 || lo === 6));
  return valid ? (a > b ? 'A' : 'B') : null;
}

/** Set en cours au moment d'un abandon : plausible mais pas terminé. */
function isPlausibleUnfinishedSet(set: SetScore, superTiebreak: boolean): boolean {
  const [a, b] = set;
  if (completedSetWinner(set, superTiebreak)) return false;
  if (superTiebreak) return Math.abs(a - b) < 2 || Math.max(a, b) < 10;
  // 6-5, 5-5, 6-6 (tie-break en cours), 3-2…
  return Math.max(a, b) <= 6 || (a === 6 && b === 6);
}

function setLabel(set: SetScore, winner: Side): string {
  const [a, b] = set;
  return winner === 'A' ? `${a}-${b}` : `${b}-${a}`;
}

export function validateScore(input: ScoreInput, format: MatchFormat): ScoreResult {
  const { setsToWin } = format;
  const maxSets = setsToWin * 2 - 1;

  if (input.sets.some(([a, b]) => !Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a > 99 || b > 99)) {
    return { ok: false, error: 'Chaque set doit être un nombre de jeux valide.' };
  }

  if (input.outcome === 'walkover') {
    if (!input.winner) return { ok: false, error: 'Forfait : indique le joueur qualifié.' };
    return { ok: true, winner: input.winner, text: 'w.o.' };
  }

  if (input.sets.length === 0) return { ok: false, error: 'Le score est obligatoire.' };
  if (input.sets.length > maxSets) return { ok: false, error: `${maxSets} sets maximum dans ce format.` };

  const wins = { A: 0, B: 0 };
  for (let i = 0; i < input.sets.length; i++) {
    const set = input.sets[i];
    const superTb = isSuperTiebreak(i, format);
    const isLast = i === input.sets.length - 1;
    if (wins.A === setsToWin || wins.B === setsToWin) {
      return { ok: false, error: `Le match est déjà gagné avant le set ${i + 1} : retire les sets en trop.` };
    }
    const w = completedSetWinner(set, superTb);
    if (w) { wins[w]++; continue; }
    // Seul le dernier set d'un abandon peut être inachevé.
    if (input.outcome === 'retired' && isLast && isPlausibleUnfinishedSet(set, superTb)) continue;
    const what = superTb ? 'super tie-break (10 points, 2 d\'écart)' : 'set (6-x avec 2 jeux d\'écart, 7-5 ou 7-6)';
    return { ok: false, error: `Set ${i + 1} (${set[0]}-${set[1]}) invalide : un ${what} attendu.` };
  }

  if (input.outcome === 'normal') {
    const winner: Side | null = wins.A === setsToWin ? 'A' : wins.B === setsToWin ? 'B' : null;
    if (!winner) {
      return { ok: false, error: `Score incomplet : il faut ${setsToWin} sets gagnants (${wins.A}-${wins.B} pour l'instant). En cas d'abandon, choisis « Abandon ».` };
    }
    return { ok: true, winner, text: input.sets.map((s) => setLabel(s, winner)).join(' ') };
  }

  // Abandon
  if (!input.winner) return { ok: false, error: 'Abandon : indique le joueur qui l\'emporte.' };
  if (wins.A === setsToWin || wins.B === setsToWin) {
    return { ok: false, error: 'Le score est complet : ce n\'est pas un abandon, choisis « Score normal ».' };
  }
  return { ok: true, winner: input.winner, text: `${input.sets.map((s) => setLabel(s, input.winner!)).join(' ')} ab.` };
}
