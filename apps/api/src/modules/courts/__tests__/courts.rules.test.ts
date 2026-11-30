import {
  parseHours, parseDay, slotsForDay, isOpenSlot, slotRefusal, cancellationGivesCredit, bookingState, lastBookableDay,
} from '../courts.rules';

const settings = { maxAdvanceDays: 14, maxUpcomingPerUser: 3, creditCancelHours: 2 };
// Lundi 16/11/2026 7h–22h, dimanche fermé.
const hours = parseHours({ 1: [7, 22], 2: [7, 22], 3: [7, 22], 4: [7, 22], 5: [7, 22], 6: [8, 20] });
const NOW = new Date('2026-11-17T10:30:00Z'); // mardi

describe('horaires', () => {
  it('parse et ignore les valeurs invalides', () => {
    const h = parseHours({ 0: [10, 8], 1: [7, 22], 2: 'x', 3: [7, 25] });
    expect(h[0]).toBeNull();
    expect(h[1]).toEqual([7, 22]);
    expect(h[2]).toBeNull();
    expect(h[3]).toBeNull();
    expect(parseHours(null)[1]).toBeNull();
  });

  it('créneaux d’un jour', () => {
    const slots = slotsForDay(parseDay('2026-11-21')!, hours); // samedi 8–20
    expect(slots).toHaveLength(12);
    expect(slots[0].toISOString()).toBe('2026-11-21T08:00:00.000Z');
    expect(slotsForDay(parseDay('2026-11-22')!, hours)).toHaveLength(0); // dimanche
  });

  it('date invalide', () => {
    expect(parseDay('2026-02-30')).toBeNull();
    expect(parseDay('abc')).toBeNull();
  });

  it('créneau à l’heure pile et dans les horaires', () => {
    expect(isOpenSlot(new Date('2026-11-18T07:00:00Z'), hours)).toBe(true);
    expect(isOpenSlot(new Date('2026-11-18T21:00:00Z'), hours)).toBe(true);
    expect(isOpenSlot(new Date('2026-11-18T22:00:00Z'), hours)).toBe(false); // fermeture exclue
    expect(isOpenSlot(new Date('2026-11-18T07:30:00Z'), hours)).toBe(false);
  });
});

describe('réservabilité', () => {
  it('passé / en cours refusé', () => {
    expect(slotRefusal(new Date('2026-11-17T10:00:00Z'), hours, settings, NOW)).toMatch(/passé/);
  });
  it('fermé refusé', () => {
    expect(slotRefusal(new Date('2026-11-22T10:00:00Z'), hours, settings, NOW)).toMatch(/fermé/);
  });
  it('au-delà de 14 jours refusé, 14e jour accepté', () => {
    expect(lastBookableDay(NOW, 14).toISOString().slice(0, 10)).toBe('2026-12-01');
    expect(slotRefusal(new Date('2026-12-01T10:00:00Z'), hours, settings, NOW)).toBeNull();
    expect(slotRefusal(new Date('2026-12-02T10:00:00Z'), hours, settings, NOW)).toMatch(/14 jours/);
  });
  it('créneau valide', () => {
    expect(slotRefusal(new Date('2026-11-17T12:00:00Z'), hours, settings, NOW)).toBeNull();
  });
});

describe('annulation', () => {
  it('crédit si ≥ 2 h avant', () => {
    expect(cancellationGivesCredit(new Date('2026-11-17T12:30:00Z'), settings, NOW)).toBe(true);
    expect(cancellationGivesCredit(new Date('2026-11-17T12:00:00Z'), settings, NOW)).toBe(false);
  });
});

describe('état d’une réservation', () => {
  const b = (start: string, extra: Partial<{ status: string; checkedInAt: Date | null }> = {}) => ({
    status: 'confirmed', startsAt: new Date(start), endsAt: new Date(new Date(start).getTime() + 3_600_000), checkedInAt: null, ...extra,
  });
  it('à venir, en cours, annulée', () => {
    expect(bookingState(b('2026-11-17T12:00:00Z'), NOW)).toBe('upcoming');
    expect(bookingState(b('2026-11-17T10:00:00Z'), NOW)).toBe('in_progress');
    expect(bookingState(b('2026-11-17T12:00:00Z', { status: 'cancelled' }), NOW)).toBe('cancelled');
  });
  it('passée : jouée sans contrôle, absence avec contrôle actif', () => {
    expect(bookingState(b('2026-11-16T10:00:00Z'), NOW)).toBe('played');
    expect(bookingState(b('2026-11-16T10:00:00Z'), NOW, true)).toBe('absent');
    expect(bookingState(b('2026-11-16T10:00:00Z', { checkedInAt: NOW }), NOW, true)).toBe('played');
  });
});
