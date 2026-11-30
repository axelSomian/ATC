import { canUnregister, datesError, deadlinePassed, registrationState, type RegistrationInput } from '../registration.rules';

const base: RegistrationInput = {
  status: 'open',
  registrationDeadline: new Date('2026-11-22T00:00:00Z'),
  startDate: new Date('2026-11-25T00:00:00Z'),
  maxPlayers: 8,
  registrationsCount: 3,
  hasDraw: false,
};
const now = new Date('2026-11-20T10:00:00Z');

describe('deadlinePassed', () => {
  it('inclut toute la journée de la date limite', () => {
    const d = new Date('2026-11-22T00:00:00Z');
    expect(deadlinePassed(d, new Date('2026-11-22T00:00:01Z'))).toBe(false);
    expect(deadlinePassed(d, new Date('2026-11-22T23:59:59Z'))).toBe(false);
    expect(deadlinePassed(d, new Date('2026-11-23T00:00:00Z'))).toBe(true);
    expect(deadlinePassed(null, now)).toBe(false);
  });
});

describe('registrationState', () => {
  it('ouvert quand tout est réuni', () => {
    expect(registrationState(base, now)).toEqual({ open: true, reason: null, message: null });
  });
  it('fermé selon le statut', () => {
    expect(registrationState({ ...base, status: 'upcoming' }, now).reason).toBe('not_open');
    expect(registrationState({ ...base, status: 'closed' }, now).reason).toBe('closed');
    expect(registrationState({ ...base, status: 'completed' }, now).reason).toBe('closed');
  });
  it('fermé après la date limite, le début ou le tirage', () => {
    expect(registrationState(base, new Date('2026-11-23T08:00:00Z')).reason).toBe('deadline_passed');
    expect(registrationState({ ...base, registrationDeadline: null }, new Date('2026-11-25T08:00:00Z')).reason).toBe('started');
    expect(registrationState({ ...base, hasDraw: true }, now).reason).toBe('drawn');
  });
  it('fermé quand complet', () => {
    expect(registrationState({ ...base, registrationsCount: 8 }, now).reason).toBe('full');
    expect(registrationState({ ...base, maxPlayers: null, registrationsCount: 500 }, now).open).toBe(true);
  });
});

describe('canUnregister', () => {
  it('bloque après le tirage ou la fin', () => {
    expect(canUnregister({ status: 'open', hasDraw: false })).toBeNull();
    expect(canUnregister({ status: 'closed', hasDraw: true })).not.toBeNull();
    expect(canUnregister({ status: 'completed', hasDraw: false })).not.toBeNull();
  });
});

describe('datesError', () => {
  const s = new Date('2026-11-25T00:00:00Z');
  it('contrôle fin ≥ début et date limite ≤ début', () => {
    expect(datesError({ startDate: s, endDate: s, registrationDeadline: s })).toBeNull();
    expect(datesError({ startDate: s, endDate: new Date('2026-11-24T00:00:00Z'), registrationDeadline: null })).not.toBeNull();
    expect(datesError({ startDate: s, endDate: s, registrationDeadline: new Date('2026-11-26T00:00:00Z') })).not.toBeNull();
  });
});
