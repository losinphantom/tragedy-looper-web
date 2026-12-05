import { CHARACTERS, MZ_ROLES } from '@tragedy/domain';
import type { GoodwillDeclaration, TragedyGameState } from './game';
import { getEffectiveRoleId } from './rules/ahrEffectiveRoles';

export function getNinjaClaimChoices(G: TragedyGameState, characterId: string) {
  if (G.scriptOpen?.tragedySetId !== 'midnight_zone'
    || !G.v1.characters[characterId]?.alive
    || getEffectiveRoleId(G, characterId) !== 'ninja') return [];

  const roleIds = new Set(['ninja', ...Object.values(G.v1.hiddenRoles).filter(role => role !== 'person')]);
  return [...roleIds].map(id => ({ id, label: MZ_ROLES[id]?.label['zh-CN'] ?? id }));
}

/** Use the same reveal target for the director's ruling and for the effect itself. */
export function getGoodwillRoleRevealTarget(
  G: TragedyGameState,
  { characterId, abilityId, selectedTargets }: GoodwillDeclaration,
): string | undefined {
  if (abilityId === 'office_worker_gw3' || abilityId === 'temp_worker_question_gw2') return characterId;
  if (abilityId === 'outsider_gw3') return G.loopIndex >= 1 ? characterId : undefined;
  if (abilityId !== 'miko_gw5' && abilityId !== 'rich_man_gw4' && abilityId !== 'teacher_gw4') return;

  const self = G.v1.characters[characterId];
  if (!self?.alive) return;
  const local = Object.entries(G.v1.characters)
    .filter(([id, target]) => id !== characterId && target.alive && target.locationId === self.locationId)
    .map(([id]) => id);
  const selected = selectedTargets?.target;
  if (abilityId === 'miko_gw5' && selected && local.includes(selected)) return selected;

  const available = local.filter(id => (abilityId === 'rich_man_gw4'
    ? G.v1.hiddenRoles[id] : getEffectiveRoleId(G, id))
    && !G.v1.loopState.revealedRoles[id]
    && (abilityId !== 'teacher_gw4' || CHARACTERS[id]?.traits.includes('student')));
  return selected && available.includes(selected) ? selected : available[0];
}

export function getGoodwillNinjaClaimChoices(G: TragedyGameState, declaration: GoodwillDeclaration) {
  if (G.scriptOpen?.tragedySetId !== 'midnight_zone') return [];
  const target = getGoodwillRoleRevealTarget(G, declaration);
  return target ? getNinjaClaimChoices(G, target) : [];
}

/** Record the declared identity, not a second assignment of the real role. */
export function recordRevealedRole(
  G: TragedyGameState,
  characterId: string,
  roleId: string,
  claimId?: string,
): string {
  const declared = claimId && roleId === 'ninja' && getNinjaClaimChoices(G, characterId).some(c => c.id === claimId)
    ? claimId : roleId;
  G.v1.revealedRoleMemory ??= {};
  if (G.scriptOpen?.tragedySetId === 'midnight_zone') {
    const history = G.v1.loopState.declaredRoleIds ??= Object.values(G.v1.loopState.revealedRoles);
    if (!history.includes(declared)) history.push(declared);
  }
  G.v1.loopState.revealedRoles[characterId] = declared;
  G.v1.revealedRoleMemory[characterId] = declared;
  return declared;
}

export function wasRoleRevealedBefore(
  G: TragedyGameState,
  characterId: string,
): boolean {
  return !!G.v1.revealedRoleMemory?.[characterId];
}
