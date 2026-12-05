import type { TargetSlot, TragedyGameState } from '../game';
import { getLivingBoardCharacterIds } from '../runtime/interactions';
import { getToken } from '../utils/tokenHelpers';
import { getEffectiveRoleId } from './ahrEffectiveRoles';

export const MZ_NINJA_ASSASSINATE_RULE_ID = 'mz_ninja_assassinate';

export function getMidnightZoneNinjaTargets(G: TragedyGameState, characterId?: string): string[] {
  if (!characterId || getEffectiveRoleId(G, characterId) !== 'ninja') return [];
  const living = getLivingBoardCharacterIds(G);
  if (!living.includes(characterId)) return [];
  const area = G.v1.characters[characterId].locationId;
  return living.filter(id => G.v1.characters[id].locationId === area
    && getToken(G.v1.characters[id], 'intrigue') >= 2);
}

export function buildMidnightZoneNinjaTargetSlots(
  { G, characterId }: { G: TragedyGameState; characterId?: string },
): TargetSlot[] {
  const eligibleCharacterIds = getMidnightZoneNinjaTargets(G, characterId);
  return eligibleCharacterIds.length > 0
    ? [{ slotId: 'target', kind: 'character', label: '选择角色', eligibleCharacterIds }]
    : [];
}
