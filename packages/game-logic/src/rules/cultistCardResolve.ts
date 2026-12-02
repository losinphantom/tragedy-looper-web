import type { TragedyGameState } from '../game';
import { getCard } from '../data/cardService';

const CULTIST_CARD_RULES = new Set([
  'cultist_ignore_forbid_intrigue',
  'wm_cultist_ignore_forbid_intrigue',
  'mz_cultist_ignore_forbid_intrigue',
]);

const CULTIST_TRAGEDY_SETS = new Set(['first_steps', 'basic_tragedy', 'weird_mythology', 'midnight_zone']);

/** Gate on revealed cards, never on the presence of a hidden role. */
export function hasCardResolveChoiceWindow(G: TragedyGameState): boolean {
  if (!G.scriptOpen || !CULTIST_TRAGEDY_SETS.has(G.scriptOpen.tragedySetId)) return false;
  const intrigueTargets = new Set(G.v1.playedCards
    .filter(card => getCard(card.cardTemplateId)?.actionFamily === 'intrigue')
    .map(card => `${card.targetType}:${card.targetId}`));
  return G.v1.playedCards.some(card =>
    getCard(card.cardTemplateId)?.actionFamily === 'forbid_intrigue'
    && intrigueTargets.has(`${card.targetType}:${card.targetId}`));
}

export function getCultistCardResolveChoices(G: TragedyGameState): string[] {
  return [...new Set(G.v1.activeRuleDefinitions
    .filter(rule => rule.timing === 'card_resolve' && CULTIST_CARD_RULES.has(rule.ruleId))
    .flatMap(({ characterId }) => characterId && isOnBoard(G, characterId) ? [characterId] : []))];
}

function isOnBoard(G: TragedyGameState, characterId: string): boolean {
  return !!G.v1.characters[characterId]?.alive
    && !G.v1.loopState.abilityUsage[`__removed_from_board_${characterId}`]?.usedThisLoop;
}

export function applyCultistForbidIntrigueImmunity(
  G: TragedyGameState,
  characterId: string,
  positions: TragedyGameState['v1']['characters'] = G.v1.characters,
): void {
  const { locationId } = positions[characterId];
  const immuneToForbid = 'forbid_intrigue';
  G.v1.cardResolveImmunities.push({ locationId, immuneToForbid });
  for (const [id, character] of Object.entries(positions)) {
    if (character.locationId === locationId && isOnBoard(G, id)) {
      G.v1.cardResolveImmunities.push({ characterId: id, immuneToForbid });
    }
  }
  G.fullLog.push(`[身份能力] 邪教徒 ${characterId} 无视了同一区域的禁止密谋`);
}
