import { describe, expect, it } from 'vitest';
import { deleteChange, gameKey, gameLabel, saveChange, type GameFields } from '@/lib/gameChanges';

const fields = (over: Partial<GameFields> = {}): GameFields => ({
  leader: 'Mina',
  name: 'Relay',
  description: '',
  tools: '',
  pdf_url: '',
  pdf_name: '',
  media_url: '',
  ...over,
});
const saved = (over: Partial<GameFields> = {}) => {
  const g = fields(over);
  return { ...g, original: gameKey(g) };
};

describe('games email: what changed', () => {
  it('a game that was never saved is added', () => {
    expect(saveChange({ ...fields(), original: null }, 0)).toEqual({ action: 'added', name: 'Relay' });
  });

  it('a saved game with different fields is edited', () => {
    expect(saveChange({ ...saved(), tools: 'Balls' }, 1)).toEqual({ action: 'edited', name: 'Relay' });
    expect(saveChange({ ...saved(), media_url: 'https://youtu.be/x' }, 1)).toEqual({ action: 'edited', name: 'Relay' });
  });

  it('opening and saving a game again without changes sends nothing', () => {
    expect(saveChange(saved(), 0)).toBeNull();
    // Spaces around the text don't count (they're trimmed when saved).
    expect(saveChange({ ...saved(), name: 'Relay  ' }, 0)).toBeNull();
  });

  it('deleting counts only for games that were saved', () => {
    expect(deleteChange(saved(), 2)).toEqual({ action: 'deleted', name: 'Relay' });
    expect(deleteChange({ ...fields(), original: null }, 2)).toBeNull();
  });

  it('names a game without a name by its number', () => {
    expect(gameLabel({ name: '  ' }, 2)).toBe('Game 3');
    expect(saveChange({ ...fields({ name: '' }), original: null }, 0)).toEqual({ action: 'added', name: 'Game 1' });
  });
});
