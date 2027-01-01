import { describe, expect, it } from 'vitest';
import { startBattle, chooseBattle } from './battle';

describe('photo battle', () => {
  it('carries each round winner forward and finishes only after the final challenger', () => {
    const first = startBattle(['a', 'b', 'c']);
    expect(first).toEqual({ champion: 'a', challenger: 1, done: false });
    const second = chooseBattle(first, ['a', 'b', 'c'], 'b');
    expect(second).toEqual({ champion: 'b', challenger: 2, done: false });
    expect(chooseBattle(second, ['a', 'b', 'c'], 'c')).toEqual({ champion: 'c', challenger: 3, done: true });
  });
  it('does not accept an unrelated candidate and handles a single photo', () => {
    expect(chooseBattle(startBattle(['a', 'b']), ['a', 'b'], 'c')).toEqual(startBattle(['a', 'b']));
    expect(startBattle(['a'])).toEqual({ champion: 'a', challenger: 1, done: true });
  });
});
