import { CHARACTERS } from '@tragedy/domain';
import type { TragedyGameState } from '../game';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

export function isDayScheduledCharacterOffBoard(G: TragedyGameState, characterId?: string): boolean {
  if (!characterId || G.v1.characters[characterId]) return false;
  return G.v1.castDefinitions.some(def =>
    def.characterId === characterId && def.appearsOnDay !== undefined,
  );
}

export function placeDayScheduledCharacter(G: TragedyGameState, characterId: string): boolean {
  if (G.v1.characters[characterId]) return false;
  const locationId = CHARACTERS[characterId]?.startingLocations[0];
  if (!locationId) return false;
  G.v1.characters[characterId] = { locationId, alive: true, tokens: createEmptyTokenBag() };
  return true;
}
