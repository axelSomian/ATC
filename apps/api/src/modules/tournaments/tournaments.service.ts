import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.js';
import { categoryLabel, type LicenceCategory } from '../licence/licence.rules.js';
import { canUnregister, registrationState } from './registration.rules.js';
import { CATEGORY_LABEL, categoryOf, tournamentLevel, pointsTable, CATEGORY_MIN_PLAYERS } from './ranking.rules.js';

/** Infos de classement d'un tournoi : catégorie, niveau qui compte, points en jeu. */
function rankingInfo(t: { maxLevel: number | null; category: string; maxPlayers: number | null }, players: number) {
  const category = categoryOf(t.category);
  const level = tournamentLevel(t.maxLevel);
  // Taille du tableau : le plafond s'il existe, sinon le nombre d'inscrits (minimum de la catégorie).
  const size = Math.max(t.maxPlayers ?? players, CATEGORY_MIN_PLAYERS[category], 2);
  const totalRounds = Math.ceil(Math.log2(size));
  return {
    categoryLabel: CATEGORY_LABEL[category],
    rankingLevel: level,
    pointsAtStake: pointsTable(level, category, totalRounds).map((row) => ({
      label: row.isChampion ? 'Vainqueur' : roundLabel(row.roundReached, totalRounds, true),
      points: row.points,
    })),
  };
}

const TOURNAMENT_SELECT = {
  id: true,
  name: true,
  description: true,
  location: true,
  startDate: true,
  endDate: true,
  registrationDeadline: true,
  status: true,
  genderRule: true,
  maxLevel: true,
  category: true,
  maxPlayers: true,
  allowedLicenceCategories: true,
  bracketPublished: true,
  setsToWin: true,
  decidingSetFormat: true,
} as const;

interface Rules {
  genderRule: string | null;
  maxLevel: number | null;
  maxPlayers: number | null;
  allowedLicenceCategories: string[];
}

/** Libellé lisible des règles d'un tournoi (affiché aux joueurs), null si aucune restriction. */
function rulesLabel(t: Rules): string | null {
  const parts: string[] = [];
  if (t.genderRule) parts.push(t.genderRule === 'femme' ? 'Réservé aux femmes' : 'Réservé aux hommes');
  // Surclassement autorisé : un tournoi N3 est ouvert aux N1, N2 et N3.
  if (t.maxLevel != null) parts.push(t.maxLevel === 1 ? 'Niveau 1' : `Niveau 1 à ${t.maxLevel}`);
  if (t.allowedLicenceCategories.length) {
    parts.push(`Licence ${t.allowedLicenceCategories.map((c) => categoryLabel(c as LicenceCategory)).join(' ou ')}`);
  }
  return parts.length ? parts.join(' · ') : null;
}

/** null = éligible, sinon le motif d'inéligibilité à afficher au joueur. */
function ineligibilityReason(
  t: Rules,
  user: { gender: string | null; level: number; licenceCategory: string | null },
  registrationsCount: number,
): string | null {
  if (t.genderRule && t.genderRule !== user.gender) {
    const who = t.genderRule === 'femme' ? 'femmes' : 'hommes';
    return user.gender ? `Tournoi réservé aux ${who}` : `Réservé aux ${who} : renseigne ton genre dans ton profil`;
  }
  if (t.maxLevel != null && user.level > t.maxLevel) {
    return `Tournoi de niveau ${t.maxLevel} : on peut jouer au-dessus de son niveau, jamais en dessous`;
  }
  if (t.allowedLicenceCategories.length && !t.allowedLicenceCategories.includes(user.licenceCategory ?? '')) {
    const labels = t.allowedLicenceCategories.map((c) => categoryLabel(c as LicenceCategory)).join(', ');
    return `Réservé aux détenteurs d'une licence active : ${labels}`;
  }
  if (t.maxPlayers != null && registrationsCount >= t.maxPlayers) return 'Tournoi complet';
  return null;
}

async function getEligibilityContext(userId: string) {
  const [user, licence] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { gender: true, level: true } }),
    prisma.licence.findFirst({
      where: { userId, expiresAt: { gt: new Date() } },
      orderBy: { paidAt: 'desc' },
      select: { category: true },
    }),
  ]);
  return { gender: user?.gender ?? null, level: user?.level ?? 1, licenceCategory: licence?.category ?? null };
}

export async function listTournaments(userId: string) {
  const [tournaments, user] = await Promise.all([
    prisma.tournament.findMany({
      orderBy: { startDate: 'asc' },
      select: {
        ...TOURNAMENT_SELECT,
        _count: { select: { registrations: true, matches: true } },
        registrations: { where: { userId }, select: { userId: true } },
      },
    }),
    getEligibilityContext(userId),
  ]);

  const now = new Date();
  return tournaments.map(({ registrations, _count, ...t }) => ({
    ...t,
    registrationsCount: _count.registrations,
    registration: registrationState({ ...t, registrationsCount: _count.registrations, hasDraw: _count.matches > 0 }, now),
    unregisterBlockedReason: canUnregister({ status: t.status, hasDraw: _count.matches > 0 }),
    registered: registrations.length > 0,
    rulesLabel: rulesLabel(t),
    ineligibleReason: ineligibilityReason(t, user, _count.registrations),
    categoryLabel: CATEGORY_LABEL[categoryOf(t.category)],
  }));
}

export async function getTournament(id: string, userId: string) {
  const [tournament, user] = await Promise.all([
    prisma.tournament.findUnique({
      where: { id },
      select: {
        ...TOURNAMENT_SELECT,
        registrations: {
          orderBy: { registeredAt: 'asc' },
          select: { userId: true, user: { select: { id: true, name: true, initials: true, avatarUrl: true, level: true } } },
        },
        _count: { select: { matches: true } },
        results: {
          orderBy: { points: 'desc' },
          select: { userId: true, points: true, position: true, user: { select: { id: true, name: true, initials: true, avatarUrl: true } } },
        },
      },
    }),
    getEligibilityContext(userId),
  ]);
  if (!tournament) throw new AppError(404, 'Tournoi introuvable');

  const { registrations, _count, ...rest } = tournament;
  const hasDraw = _count.matches > 0;
  return {
    ...rest,
    registration: registrationState({ ...rest, registrationsCount: registrations.length, hasDraw }, new Date()),
    unregisterBlockedReason: canUnregister({ status: rest.status, hasDraw }),
    registered: registrations.some((r) => r.userId === userId),
    participants: registrations.map((r) => r.user),
    ...rankingInfo(tournament, registrations.length),
    rulesLabel: rulesLabel(tournament),
    ineligibleReason: ineligibilityReason(tournament, user, registrations.length),
  };
}

export async function registerForTournament(tournamentId: string, userId: string) {
  const tournament = await prisma.tournament.findUnique({ where: { id: tournamentId } });
  if (!tournament) throw new AppError(404, 'Tournoi introuvable');
  const [user, registrationsCount, matches] = await Promise.all([
    getEligibilityContext(userId),
    prisma.tournamentRegistration.count({ where: { tournamentId } }),
    prisma.tournamentMatch.count({ where: { tournamentId } }),
  ]);
  const state = registrationState({ ...tournament, registrationsCount, hasDraw: matches > 0 }, new Date());
  if (!state.open) throw new AppError(409, state.message!);
  const reason = ineligibilityReason(tournament, user, registrationsCount);
  if (reason) throw new AppError(403, reason);

  try {
    await prisma.tournamentRegistration.create({ data: { tournamentId, userId } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError(409, 'Vous êtes déjà inscrit à ce tournoi');
    }
    throw err;
  }
  return getTournament(tournamentId, userId);
}

export async function unregisterFromTournament(tournamentId: string, userId: string) {
  const tournament = await prisma.tournament.findUnique({ where: { id: tournamentId } });
  if (!tournament) throw new AppError(404, 'Tournoi introuvable');
  const matches = await prisma.tournamentMatch.count({ where: { tournamentId } });
  const blocked = canUnregister({ status: tournament.status, hasDraw: matches > 0 });
  if (blocked) throw new AppError(409, blocked);

  await prisma.tournamentRegistration.deleteMany({ where: { tournamentId, userId } });
  return getTournament(tournamentId, userId);
}

/* ─────────────────────────── Tableau (bracket) ───────────────────────────
 * Lecture seule, partagée par l'admin (toujours autorisé) et par le public
 * (gatée par `bracketPublished` — voir getPublishedBracket). */

const PLAYER_SELECT = { id: true, name: true, initials: true, avatarUrl: true } as const;

/** Nom du tour ; `asResult` = libellé du joueur éliminé à ce tour (« Finaliste », « Demi-finaliste »...). */
function roundLabel(round: number, totalRounds: number, asResult = false): string {
  const distance = totalRounds - round;
  if (asResult) {
    switch (distance) {
      case 0: return 'Finaliste';
      case 1: return 'Demi-finaliste';
      case 2: return 'Quart de finale';
      case 3: return 'Huitième de finale';
      case 4: return 'Seizième de finale';
      default: return `Tour ${round}`;
    }
  }
  switch (distance) {
    case 0: return 'Finale';
    case 1: return 'Demi-finale';
    case 2: return 'Quart de finale';
    case 3: return 'Huitième de finale';
    case 4: return 'Seizième de finale';
    default: return `Tour ${round}`;
  }
}

/** Lecture du tableau — `generated: false` si aucun tirage n'a encore été fait. */
export async function getBracket(tournamentId: string) {
  const tournament = await prisma.tournament.findUnique({ where: { id: tournamentId } });
  if (!tournament) throw new AppError(404, 'Tournoi introuvable');

  const matches = await prisma.tournamentMatch.findMany({
    where: { tournamentId },
    orderBy: [{ round: 'asc' }, { slot: 'asc' }],
    include: { playerA: { select: PLAYER_SELECT }, playerB: { select: PLAYER_SELECT }, winner: { select: PLAYER_SELECT } },
  });
  const format = { setsToWin: tournament.setsToWin, decidingSetFormat: tournament.decidingSetFormat };
  if (matches.length === 0) return { generated: false as const, totalRounds: 0, champion: null, rounds: [], seeds: {} as Record<string, number>, format };

  // Têtes de série fixées au tirage (userId → numéro), affichées « TS n » dans le tableau.
  const seeded = await prisma.tournamentRegistration.findMany({
    where: { tournamentId, seed: { not: null } },
    select: { userId: true, seed: true },
  });
  const seeds: Record<string, number> = Object.fromEntries(seeded.map((r) => [r.userId, r.seed as number]));

  const totalRounds = Math.max(...matches.map((m) => m.round));
  const rounds = Array.from({ length: totalRounds }, (_, i) => {
    const round = i + 1;
    return { round, label: roundLabel(round, totalRounds), matches: matches.filter((m) => m.round === round) };
  });
  const final = matches.find((m) => m.round === totalRounds);
  return { generated: true as const, totalRounds, champion: final?.winner ?? null, rounds, seeds, format };
}

/** Vue publique du tableau — ne renvoie les données que si l'admin l'a publié. */
export async function getPublishedBracket(tournamentId: string) {
  const tournament = await prisma.tournament.findUnique({ where: { id: tournamentId }, select: { bracketPublished: true } });
  if (!tournament) throw new AppError(404, 'Tournoi introuvable');
  if (!tournament.bracketPublished) {
    return { published: false as const, generated: false as const, totalRounds: 0, champion: null, rounds: [], seeds: {} as Record<string, number> };
  }
  return { published: true as const, ...(await getBracket(tournamentId)) };
}
