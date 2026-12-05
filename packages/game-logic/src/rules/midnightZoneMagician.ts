import type { TargetSlot, TragedyGameState } from '../game';
import { getMovementDestination, isValidLocation } from '../data/boardGraph';
import { canCharacterMoveBetween, isPrintedLocationAllowed } from '../runtime/movementRestrictions';
import { getToken } from '../utils/tokenHelpers';
import { getEffectiveRoleId } from './ahrEffectiveRoles';

export const MZ_MAGICIAN_TELEPORT_RULE_ID = 'mz_magician_teleport';
// The existing persisted key is shared by the Magicians in each match, not across sets.
export const MZ_MAGICIAN_TELEPORT_USAGE_KEY = 'ahr_magician_teleport';

export function getMidnightZoneMagicianMoves(G: TragedyGameState, characterId?: string) {
  const magician = characterId && G.v1.characters[characterId];
  const usage = G.v1.loopState.abilityUsage;
  const moves: Record<string, string[]> = {};
  if (!characterId || !magician || !magician.alive
    || usage[MZ_MAGICIAN_TELEPORT_USAGE_KEY]?.usedThisLoop
    || usage[`__removed_from_board_${characterId}`]?.usedThisLoop
    || getEffectiveRoleId(G, characterId) !== 'magician') return moves;

  const from = magician.locationId;
  if (!isValidLocation(from) || !G.v1.locations[from]) return moves;
  const adjacent = (['vertical', 'horizontal'] as const).flatMap(axis => {
    const destination = getMovementDestination(from, axis);
    return destination && G.v1.locations[destination] ? [destination] : [];
  });
  for (const [id, target] of Object.entries(G.v1.characters)) {
    if (!target.alive || target.locationId !== from || getToken(target, 'paranoia') < 1
      || usage[`__removed_from_board_${id}`]?.usedThisLoop) continue;
    const destinations = adjacent.filter(destination => isPrintedLocationAllowed(G, id, destination)
      && canCharacterMoveBetween(G, id, from, destination));
    if (destinations.length > 0) moves[id] = destinations;
  }
  return moves;
}

export function buildMidnightZoneMagicianTargetSlots(
  { G, characterId }: { G: TragedyGameState; characterId?: string },
): TargetSlot[] {
  const moves = getMidnightZoneMagicianMoves(G, characterId);
  const targets = Object.keys(moves);
  return targets.length > 0 ? [
    { slotId: 'target', kind: 'character', label: '移动角色', eligibleCharacterIds: targets },
    {
      slotId: 'location', kind: 'location', label: '目的地',
      eligibleLocationIds: [...new Set(Object.values(moves).flat())],
      eligibleLocationIdsByTarget: moves,
    },
  ] : [];
}
