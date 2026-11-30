import { completedSetWinner, validateScore, type MatchFormat } from '../score.rules';

const bo3: MatchFormat = { setsToWin: 2, decidingSetFormat: 'set' };
const bo3stb: MatchFormat = { setsToWin: 2, decidingSetFormat: 'super_tiebreak' };
const bo5: MatchFormat = { setsToWin: 3, decidingSetFormat: 'set' };

describe('completedSetWinner', () => {
  it('accepte les sets classiques valides', () => {
    expect(completedSetWinner([6, 4], false)).toBe('A');
    expect(completedSetWinner([3, 6], false)).toBe('B');
    expect(completedSetWinner([7, 5], false)).toBe('A');
    expect(completedSetWinner([6, 7], false)).toBe('B');
    expect(completedSetWinner([6, 0], false)).toBe('A');
  });
  it('refuse les sets classiques impossibles ou inachevés', () => {
    expect(completedSetWinner([6, 5], false)).toBeNull();
    expect(completedSetWinner([7, 3], false)).toBeNull();
    expect(completedSetWinner([8, 6], false)).toBeNull();
    expect(completedSetWinner([5, 3], false)).toBeNull();
  });
  it('gère le super tie-break', () => {
    expect(completedSetWinner([10, 8], true)).toBe('A');
    expect(completedSetWinner([12, 14], true)).toBe('B');
    expect(completedSetWinner([10, 9], true)).toBeNull();
    expect(completedSetWinner([13, 10], true)).toBeNull();
    expect(completedSetWinner([6, 4], true)).toBeNull();
  });
});

describe('validateScore — score normal', () => {
  it('déduit le vainqueur et écrit le score de son point de vue', () => {
    expect(validateScore({ outcome: 'normal', sets: [[6, 4], [6, 3]] }, bo3)).toEqual({ ok: true, winner: 'A', text: '6-4 6-3' });
    expect(validateScore({ outcome: 'normal', sets: [[4, 6], [6, 3], [5, 7]] }, bo3)).toEqual({ ok: true, winner: 'B', text: '6-4 3-6 7-5' });
  });
  it('exige un score', () => {
    expect(validateScore({ outcome: 'normal', sets: [] }, bo3)).toMatchObject({ ok: false });
  });
  it('refuse un score incomplet', () => {
    const r = validateScore({ outcome: 'normal', sets: [[6, 4], [3, 6]] }, bo3);
    expect(r.ok).toBe(false);
  });
  it('refuse un set en trop après la victoire', () => {
    expect(validateScore({ outcome: 'normal', sets: [[6, 4], [6, 3], [6, 2]] }, bo3).ok).toBe(false);
  });
  it('respecte le super tie-break au set décisif uniquement', () => {
    expect(validateScore({ outcome: 'normal', sets: [[6, 4], [3, 6], [10, 7]] }, bo3stb)).toEqual({ ok: true, winner: 'A', text: '6-4 3-6 10-7' });
    expect(validateScore({ outcome: 'normal', sets: [[6, 4], [3, 6], [6, 3]] }, bo3stb).ok).toBe(false);
    expect(validateScore({ outcome: 'normal', sets: [[10, 4], [6, 3]] }, bo3stb).ok).toBe(false);
  });
  it('gère 3 sets gagnants', () => {
    expect(validateScore({ outcome: 'normal', sets: [[6, 4], [6, 3]] }, bo5).ok).toBe(false);
    expect(validateScore({ outcome: 'normal', sets: [[6, 4], [3, 6], [6, 2], [7, 6]] }, bo5)).toEqual({ ok: true, winner: 'A', text: '6-4 3-6 6-2 7-6' });
  });
});

describe('validateScore — forfait et abandon', () => {
  it('forfait : pas de score, qualifié obligatoire', () => {
    expect(validateScore({ outcome: 'walkover', sets: [], winner: 'B' }, bo3)).toEqual({ ok: true, winner: 'B', text: 'w.o.' });
    expect(validateScore({ outcome: 'walkover', sets: [] }, bo3).ok).toBe(false);
  });
  it('abandon : score partiel avec dernier set inachevé', () => {
    expect(validateScore({ outcome: 'retired', sets: [[6, 4], [2, 1]], winner: 'A' }, bo3)).toEqual({ ok: true, winner: 'A', text: '6-4 2-1 ab.' });
    expect(validateScore({ outcome: 'retired', sets: [[4, 6], [3, 1]], winner: 'A' }, bo3)).toEqual({ ok: true, winner: 'A', text: '4-6 3-1 ab.' });
  });
  it('abandon : refuse un score complet ou un set intermédiaire invalide', () => {
    expect(validateScore({ outcome: 'retired', sets: [[6, 4], [6, 3]], winner: 'B' }, bo3).ok).toBe(false);
    expect(validateScore({ outcome: 'retired', sets: [[5, 4], [2, 1]], winner: 'A' }, bo3).ok).toBe(false);
    expect(validateScore({ outcome: 'retired', sets: [], winner: 'A' }, bo3).ok).toBe(false);
  });
});
