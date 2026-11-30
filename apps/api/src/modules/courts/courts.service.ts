import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/error.js';
import { bg } from '../../lib/bg.js';
import { log } from '../../lib/logger.js';
import { createNotification } from '../notifications/notifications.service.js';
import {
  HOUR_MS,
  SURFACE_LABEL,
  parseHours,
  parseDay,
  dayKey,
  startOfDay,
  slotsForDay,
  slotRefusal,
  lastBookableDay,
  cancellationGivesCredit,
  bookingState,
  type BookingSettings,
  type Surface,
  type WeekHours,
} from './courts.rules.js';
import type { BookSlotsDto, CourtDto, SaveSiteDto, SettingsDto, UpdateCourtDto, UpdateSiteDto } from './courts.schema.js';

// Location de terrains fédéraux — Lot 1 (17/11/2026). Paiement SIMULÉ comme la
// licence : aucun prestataire n'est appelé, le montant est seulement figé.

/* ─────────────────────────── Réglages ─────────────────────────── */

export async function getSettings(): Promise<BookingSettings> {
  const s = await prisma.courtBookingSettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  return { maxAdvanceDays: s.maxAdvanceDays, maxUpcomingPerUser: s.maxUpcomingPerUser, creditCancelHours: s.creditCancelHours };
}

export async function updateSettings(dto: SettingsDto): Promise<BookingSettings> {
  await prisma.courtBookingSettings.upsert({ where: { id: 1 }, create: { id: 1, ...dto }, update: dto });
  return getSettings();
}

/* ─────────────────────────── Helpers ─────────────────────────── */

const COURT_PUBLIC = { id: true, name: true, surface: true, covered: true, lights: true } as const;

function courtView(c: { id: string; name: string; surface: string | null; covered: boolean; lights: boolean }) {
  return { ...c, surfaceLabel: c.surface ? SURFACE_LABEL[c.surface as Surface] ?? c.surface : null };
}

function newVerificationCode(): string {
  return crypto.randomBytes(20).toString('hex');
}

async function availableCredits(userId: string): Promise<number> {
  return prisma.courtCredit.count({ where: { userId, usedByBookingId: null } });
}

async function upcomingCount(userId: string, now = new Date()): Promise<number> {
  return prisma.courtBooking.count({ where: { userId, status: 'confirmed', startsAt: { gt: now } } });
}

/** Site fédéral réservable (actif, tarif et horaires configurés). */
function isBookable(site: { isFederal: boolean; active: boolean; courtHourlyRate: number | null; courtHours: unknown }): boolean {
  const hours = parseHours(site.courtHours);
  return site.isFederal && site.active && site.courtHourlyRate != null && Object.values(hours).some(Boolean);
}

/* ─────────────────────────── Joueur ─────────────────────────── */

/** Sites FIT réservables + solde de crédits du joueur + réglages. */
export async function listSites(userId: string) {
  const [sites, settings, credits, upcoming] = await Promise.all([
    prisma.club.findMany({
      where: { isFederal: true, active: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { courts: { where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: COURT_PUBLIC } },
    }),
    getSettings(),
    availableCredits(userId),
    upcomingCount(userId),
  ]);
  return {
    settings,
    credits,
    upcoming,
    lastBookableDay: dayKey(lastBookableDay(new Date(), settings.maxAdvanceDays)),
    sites: sites
      .filter((s) => isBookable(s) && s.courts.length > 0)
      .map((s) => ({
        id: s.id, slug: s.slug, name: s.name, location: s.location, address: s.address, imageUrl: s.imageUrl,
        lat: s.lat, lng: s.lng, hourlyRate: s.courtHourlyRate as number, hours: parseHours(s.courtHours),
        courts: s.courts.map(courtView),
      })),
  };
}

/** Grille d'un jour : pour chaque terrain, l'état de chaque créneau d'1 h. */
export async function getAvailability(slug: string, day: string, userId: string) {
  const date = parseDay(day);
  if (!date) throw new AppError(400, 'Date invalide');
  const site = await prisma.club.findUnique({
    where: { slug },
    include: { courts: { where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: COURT_PUBLIC } },
  });
  if (!site || !isBookable(site)) throw new AppError(404, 'Site non réservable');

  const settings = await getSettings();
  const hours = parseHours(site.courtHours);
  const now = new Date();
  const slots = slotsForDay(date, hours);
  const from = startOfDay(date);
  const to = new Date(from.getTime() + 24 * HOUR_MS);
  const bookings = await prisma.courtBooking.findMany({
    where: { status: 'confirmed', courtId: { in: site.courts.map((c) => c.id) }, startsAt: { gte: from, lt: to } },
    select: { courtId: true, startsAt: true, userId: true },
  });
  const taken = new Map(bookings.map((b) => [`${b.courtId}|${b.startsAt.getTime()}`, b.userId]));

  return {
    date: day,
    hourlyRate: site.courtHourlyRate as number,
    closed: slots.length === 0,
    hours: slots.map((s) => s.toISOString()),
    courts: site.courts.map((c) => ({
      ...courtView(c),
      slots: slots.map((s) => {
        const who = taken.get(`${c.id}|${s.getTime()}`);
        const refusal = slotRefusal(s, hours, settings, now);
        const state = who ? (who === userId ? 'mine' : 'taken') : refusal ? 'unavailable' : 'free';
        return { startsAt: s.toISOString(), state };
      }),
    })),
  };
}

/** Réserve un ou plusieurs créneaux — paiement simulé ou crédits (1 crédit = 1 heure). */
export async function bookSlots(userId: string, dto: BookSlotsDto) {
  const keys = new Set(dto.slots.map((s) => `${s.courtId}|${s.startsAt.getTime()}`));
  if (keys.size !== dto.slots.length) throw new AppError(400, 'Le même créneau est sélectionné deux fois.');

  const courtIds = [...new Set(dto.slots.map((s) => s.courtId))];
  const courts = await prisma.court.findMany({ where: { id: { in: courtIds }, active: true }, include: { club: true } });
  if (courts.length !== courtIds.length) throw new AppError(404, 'Terrain introuvable ou indisponible');
  const byId = new Map(courts.map((c) => [c.id, c]));

  const settings = await getSettings();
  const now = new Date();
  for (const s of dto.slots) {
    const court = byId.get(s.courtId)!;
    if (!isBookable(court.club)) throw new AppError(409, `${court.club.name} n'est pas ouvert à la réservation.`);
    const refusal = slotRefusal(s.startsAt, parseHours(court.club.courtHours) as WeekHours, settings, now);
    if (refusal) throw new AppError(400, refusal);
  }

  // Cas courant (créneau pris depuis l'affichage de la grille) : message clair sans
  // passer par l'erreur d'index. L'index unique reste le vrai garde-fou (courses).
  const clash = await prisma.courtBooking.findFirst({
    where: { status: 'confirmed', OR: dto.slots.map((s) => ({ courtId: s.courtId, startsAt: s.startsAt })) },
    select: { id: true },
  });
  if (clash) throw new AppError(409, "Un des créneaux vient d'être réservé par quelqu'un d'autre. Choisis-en un autre.");

  const upcoming = await upcomingCount(userId, now);
  if (upcoming + dto.slots.length > settings.maxUpcomingPerUser) {
    const left = Math.max(0, settings.maxUpcomingPerUser - upcoming);
    throw new AppError(
      409,
      left === 0
        ? `Tu as déjà ${upcoming} réservation(s) à venir, le maximum est ${settings.maxUpcomingPerUser}. Joue ou annule-en une pour réserver à nouveau.`
        : `Tu peux encore réserver ${left} créneau(x) (maximum ${settings.maxUpcomingPerUser} réservations à venir).`,
    );
  }

  let credits: { id: string }[] = [];
  if (dto.payWith === 'credit') {
    credits = await prisma.courtCredit.findMany({
      where: { userId, usedByBookingId: null },
      orderBy: { createdAt: 'asc' },
      take: dto.slots.length,
      select: { id: true },
    });
    if (credits.length < dto.slots.length) {
      throw new AppError(409, `Crédits insuffisants : ${credits.length} disponible(s) pour ${dto.slots.length} créneau(x).`);
    }
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const out = [];
      for (const [i, s] of dto.slots.entries()) {
        const court = byId.get(s.courtId)!;
        const booking = await tx.courtBooking.create({
          data: {
            courtId: s.courtId,
            userId,
            startsAt: s.startsAt,
            endsAt: new Date(s.startsAt.getTime() + HOUR_MS),
            amount: dto.payWith === 'credit' ? 0 : (court.club.courtHourlyRate as number),
            paidWith: dto.payWith,
            verificationCode: newVerificationCode(),
          },
        });
        if (dto.payWith === 'credit') {
          // Conditionnel : si le crédit a été consommé entre-temps (double clic), on annule tout.
          const used = await tx.courtCredit.updateMany({
            where: { id: credits[i].id, usedByBookingId: null },
            data: { usedByBookingId: booking.id, usedAt: new Date() },
          });
          if (used.count !== 1) throw new AppError(409, 'Un de tes crédits vient déjà d’être utilisé. Réessaie.');
        }
        out.push(booking.id);
      }
      return out;
    });
    log.info('court.booked', { userId, count: created.length, payWith: dto.payWith });
    return getMyBookings(userId);
  } catch (err) {
    // Index unique partiel (courtId, startsAt) WHERE confirmed : quelqu'un a pris le créneau.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError(409, "Un des créneaux vient d'être réservé par quelqu'un d'autre. Choisis-en un autre.");
    }
    throw err;
  }
}

const BOOKING_INCLUDE = {
  court: { select: { ...COURT_PUBLIC, club: { select: { id: true, slug: true, name: true, location: true, address: true, lat: true, lng: true } } } },
  creditGiven: { select: { id: true } },
} as const;

type BookingRow = Prisma.CourtBookingGetPayload<{ include: typeof BOOKING_INCLUDE }>;

function bookingView(b: BookingRow, settings: BookingSettings, now: Date) {
  const state = bookingState(b, now);
  return {
    id: b.id,
    startsAt: b.startsAt,
    endsAt: b.endsAt,
    status: b.status,
    state,
    amount: b.amount,
    paidWith: b.paidWith,
    paidAt: b.paidAt,
    cancelledAt: b.cancelledAt,
    cancelledBy: b.cancelledBy,
    creditGiven: Boolean(b.creditGiven),
    court: courtView(b.court),
    site: b.court.club,
    canCancel: state === 'upcoming',
    cancelGivesCredit: state === 'upcoming' && cancellationGivesCredit(b.startsAt, settings, now),
  };
}

export async function getMyBookings(userId: string) {
  const now = new Date();
  const [rows, settings, credits] = await Promise.all([
    prisma.courtBooking.findMany({ where: { userId }, orderBy: { startsAt: 'desc' }, take: 100, include: BOOKING_INCLUDE }),
    getSettings(),
    availableCredits(userId),
  ]);
  const all = rows.map((b) => bookingView(b, settings, now));
  return {
    credits,
    settings,
    upcoming: all.filter((b) => b.state === 'upcoming' || b.state === 'in_progress').reverse(),
    past: all.filter((b) => b.state !== 'upcoming' && b.state !== 'in_progress'),
  };
}

/** Annulation par le joueur : le créneau se libère ; crédit d'1 heure si ≥ N h avant. */
export async function cancelBooking(userId: string, bookingId: string) {
  const booking = await prisma.courtBooking.findUnique({ where: { id: bookingId } });
  if (!booking || booking.userId !== userId) throw new AppError(404, 'Réservation introuvable');
  if (booking.status !== 'confirmed') throw new AppError(409, 'Cette réservation est déjà annulée');
  const now = new Date();
  if (booking.startsAt <= now) throw new AppError(409, 'Le créneau a déjà commencé, il ne peut plus être annulé');

  const settings = await getSettings();
  const credit = cancellationGivesCredit(booking.startsAt, settings, now);
  await cancelWithCredit(booking.id, booking.userId, 'user', credit);
  log.info('court.cancelled', { userId, bookingId, credit });
  return { creditGranted: credit, ...(await getMyBookings(userId)) };
}

async function cancelWithCredit(bookingId: string, userId: string, by: 'user' | 'admin', credit: boolean) {
  await prisma.$transaction([
    prisma.courtBooking.update({ where: { id: bookingId }, data: { status: 'cancelled', cancelledAt: new Date(), cancelledBy: by } }),
    ...(credit ? [prisma.courtCredit.create({ data: { userId, sourceBookingId: bookingId } })] : []),
  ]);
}

/* ─────────────────────────── Admin ─────────────────────────── */

/** Tous les clubs (pour désigner les sites FIT) avec leur configuration et leurs terrains. */
export async function adminListSites() {
  const clubs = await prisma.club.findMany({
    orderBy: [{ isFederal: 'desc' }, { sortOrder: 'asc' }, { name: 'asc' }],
    include: { courts: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } },
  });
  return clubs.map((c) => ({
    id: c.id, slug: c.slug, name: c.name, location: c.location, active: c.active,
    isFederal: c.isFederal, courtHourlyRate: c.courtHourlyRate, courtHours: parseHours(c.courtHours),
    bookable: isBookable(c) && c.courts.some((x) => x.active),
    courts: c.courts.map((x) => ({ ...courtView(x), active: x.active, sortOrder: x.sortOrder })),
  }));
}

export async function updateSite(clubId: string, dto: UpdateSiteDto) {
  const data: Prisma.ClubUpdateInput = {};
  if (dto.isFederal !== undefined) data.isFederal = dto.isFederal;
  if (dto.courtHourlyRate !== undefined) data.courtHourlyRate = dto.courtHourlyRate;
  if (dto.courtHours !== undefined) data.courtHours = dto.courtHours === null ? Prisma.DbNull : dto.courtHours;
  try {
    await prisma.club.update({ where: { id: clubId }, data });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') throw new AppError(404, 'Club introuvable');
    throw err;
  }
  return adminListSites();
}

/**
 * Enregistre tout un site FIT d'un coup (un seul bouton côté admin) :
 * tarif, horaires, et la liste complète des terrains (création / modification /
 * suppression), dans une transaction. Un terrain qui a déjà des réservations
 * ne peut pas être supprimé : on demande de le désactiver.
 */
export async function saveSite(clubId: string, dto: SaveSiteDto) {
  const club = await prisma.club.findUnique({ where: { id: clubId }, include: { courts: true } });
  if (!club) throw new AppError(404, 'Club introuvable');

  const existingIds = new Set(club.courts.map((c) => c.id));
  const unknown = dto.courts.find((c) => c.id && !existingIds.has(c.id));
  if (unknown) throw new AppError(400, `Terrain inconnu pour ce site : ${unknown.name}`);

  const names = dto.courts.map((c) => c.name.trim().toLowerCase());
  const dupIndex = names.findIndex((n, i) => names.indexOf(n) !== i);
  if (dupIndex >= 0) throw new AppError(400, `Deux terrains portent le même nom (« ${dto.courts[dupIndex].name.trim()} »).`);

  const keptIds = new Set(dto.courts.map((c) => c.id).filter(Boolean) as string[]);
  const removed = club.courts.filter((c) => !keptIds.has(c.id));
  if (removed.length > 0) {
    const used = await prisma.courtBooking.groupBy({ by: ['courtId'], where: { courtId: { in: removed.map((c) => c.id) } } });
    if (used.length > 0) {
      const names = removed.filter((c) => used.some((u) => u.courtId === c.id)).map((c) => c.name).join(', ');
      throw new AppError(409, `${names} : déjà réservé au moins une fois, impossible de le supprimer. Décoche « Actif » pour le retirer de la réservation.`);
    }
  }

  await prisma.$transaction([
    prisma.club.update({
      where: { id: clubId },
      data: { isFederal: true, courtHourlyRate: dto.courtHourlyRate, courtHours: dto.courtHours },
    }),
    ...removed.map((c) => prisma.court.delete({ where: { id: c.id } })),
    ...dto.courts.map((c, i) => {
      const data = { name: c.name.trim(), surface: c.surface, covered: c.covered, lights: c.lights, active: c.active, sortOrder: i };
      return c.id
        ? prisma.court.update({ where: { id: c.id }, data })
        : prisma.court.create({ data: { ...data, clubId } });
    }),
  ]);
  return adminListSites();
}

export async function createCourt(clubId: string, dto: CourtDto) {
  const club = await prisma.club.findUnique({ where: { id: clubId } });
  if (!club) throw new AppError(404, 'Club introuvable');
  await prisma.court.create({ data: { ...dto, clubId } });
  return adminListSites();
}

export async function updateCourt(courtId: string, dto: UpdateCourtDto) {
  try {
    await prisma.court.update({ where: { id: courtId }, data: dto });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') throw new AppError(404, 'Terrain introuvable');
    throw err;
  }
  return adminListSites();
}

export async function deleteCourt(courtId: string) {
  const bookings = await prisma.courtBooking.count({ where: { courtId } });
  if (bookings > 0) {
    throw new AppError(409, 'Ce terrain a des réservations (même passées) : désactive-le plutôt que de le supprimer.');
  }
  await prisma.court.delete({ where: { id: courtId } }).catch(() => undefined);
  return adminListSites();
}

/** Planning d'un jour pour un site : chaque terrain × chaque créneau, avec le joueur. */
export async function adminPlanning(clubId: string, day: string) {
  const date = parseDay(day);
  if (!date) throw new AppError(400, 'Date invalide');
  const site = await prisma.club.findUnique({ where: { id: clubId }, include: { courts: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } } });
  if (!site) throw new AppError(404, 'Club introuvable');

  const slots = slotsForDay(date, parseHours(site.courtHours));
  const from = startOfDay(date);
  const bookings = await prisma.courtBooking.findMany({
    where: { courtId: { in: site.courts.map((c) => c.id) }, startsAt: { gte: from, lt: new Date(from.getTime() + 24 * HOUR_MS) } },
    orderBy: { createdAt: 'asc' },
    include: { user: { select: { id: true, name: true, initials: true, avatarUrl: true, phone: true, email: true } } },
  });
  const now = new Date();
  const confirmed = new Map(
    bookings.filter((b) => b.status === 'confirmed').map((b) => [`${b.courtId}|${b.startsAt.getTime()}`, b]),
  );

  return {
    date: day,
    site: { id: site.id, name: site.name, hourlyRate: site.courtHourlyRate },
    hours: slots.map((s) => s.toISOString()),
    courts: site.courts.map((c) => ({
      ...courtView(c),
      active: c.active,
      slots: slots.map((s) => {
        const b = confirmed.get(`${c.id}|${s.getTime()}`);
        return {
          startsAt: s.toISOString(),
          booking: b
            ? { id: b.id, user: b.user, paidWith: b.paidWith, amount: b.amount, state: bookingState(b, now), checkedInAt: b.checkedInAt }
            : null,
        };
      }),
    })),
    stats: {
      booked: bookings.filter((b) => b.status === 'confirmed').length,
      cancelled: bookings.filter((b) => b.status === 'cancelled').length,
      revenue: bookings.filter((b) => b.status === 'confirmed').reduce((sum, b) => sum + b.amount, 0),
      capacity: slots.length * site.courts.filter((c) => c.active).length,
    },
  };
}

/** Annulation par l'admin (fermeture, événement…) : toujours un crédit + notification au joueur. */
export async function adminCancelBooking(bookingId: string) {
  const booking = await prisma.courtBooking.findUnique({ where: { id: bookingId }, include: { court: { include: { club: true } } } });
  if (!booking) throw new AppError(404, 'Réservation introuvable');
  if (booking.status !== 'confirmed') throw new AppError(409, 'Cette réservation est déjà annulée');
  await cancelWithCredit(booking.id, booking.userId, 'admin', true);
  bg(
    createNotification(booking.userId, 'court_booking_cancelled', {
      bookingId: booking.id,
      site: booking.court.club.name,
      court: booking.court.name,
      when: booking.startsAt.toISOString(),
    }),
    'notify.court_cancelled',
    { bookingId },
  );
  return { ok: true, day: dayKey(booking.startsAt) };
}
