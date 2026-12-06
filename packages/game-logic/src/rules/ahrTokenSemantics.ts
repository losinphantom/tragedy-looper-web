import type { TragedyGameState, CharacterState } from '../game';
import { getEffectiveGoodwill, getEffectiveParanoia } from '../utils/effectiveValues';
import { usesReversedEmotionRules } from './ahrWorldShift';

// Change of Heart switches the counted emotion, not the counter modifiers.
export function getIncidentTriggerEmotionValue(
  G: TragedyGameState,
  character: CharacterState | undefined,
): number {
  return usesReversedEmotionRules(G)
    ? getEffectiveGoodwill(character)
    : getEffectiveParanoia(character);
}

export function getGoodwillActivationValue(
  G: TragedyGameState,
  character: CharacterState | undefined,
): number {
  return usesReversedEmotionRules(G)
    ? getEffectiveParanoia(character)
    : getEffectiveGoodwill(character);
}
