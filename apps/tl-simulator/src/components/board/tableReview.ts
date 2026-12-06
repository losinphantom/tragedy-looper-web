import { projectFactToCompatibility, type PlayedCard, type TimelineFact } from '@tragedy/game-logic';
import { buildResolutionSequenceModel } from '../animations/resolutionSequenceModel';

export interface TableReviewTarget {
  key: string;
  type: PlayedCard['targetType'];
  id: string;
  cards: PlayedCard[];
  outcomes: string[];
}
export interface TableReviewReveal {
  key: string;
  loop: number;
  day: number;
  targets: TableReviewTarget[];
}
export interface TableReviewDay {
  key: string;
  loop: number;
  day: number;
  reveals: TableReviewReveal[];
}

export function getTableReviewDays(
  facts: readonly TimelineFact[],
  resolvingDay?: { loop: number; day: number },
): TableReviewDay[] {
  const pending = new Map<string, TableReviewReveal>();
  const days = new Map<string, TableReviewDay>();
  for (const fact of facts) {
    // Use only fully public card-resolution facts, even in the Mastermind's view.
    if (fact.type !== 'card_resolution' || fact.visibility.audience !== 'public'
      || Object.keys(fact.visibility.fieldOverrides).length) continue;
    const { loop, day, phase } = fact.gameTime;
    if (phase !== 'resolve_cards' || (resolvingDay?.loop === loop && resolvingDay.day === day)) continue;
    const dayKey = `${loop}:${day}`;
    const key = `${dayKey}:${fact.flowId}`;
    for (const { type, payload } of projectFactToCompatibility(fact).eventLogs) {
      if (type === 'resolve_flip_all' && Array.isArray(payload?.cards)) {
        const targets = new Map<string, TableReviewTarget>();
        for (const card of payload.cards as PlayedCard[]) {
          if (card.faceUp !== true || card.cardTemplateId === 'hidden') continue;
          const targetKey = `${card.targetType}:${card.targetId}`;
          if (!targets.has(targetKey)) targets.set(targetKey, {
            key: targetKey, type: card.targetType, id: card.targetId, cards: [], outcomes: [],
          });
          targets.get(targetKey)!.cards.push(card);
        }
        pending.set(key, { key, loop, day, targets: [...targets.values()] });
      } else if (type === 'resolve_effect' || type === 'resolve_move') {
        const target = pending.get(key)?.targets.find(item => item.key === payload?.targetKey);
        if (!target) continue;
        const summary = buildResolutionSequenceModel({ type, payload })?.summary;
        if (summary) target.outcomes.push(summary === '被"禁止移动"抵消' ? '移动受阻' : summary);
      } else if (type === 'resolve_dismiss_all') {
        const reveal = pending.get(key);
        pending.delete(key);
        if (!reveal?.targets.length) continue;
        if (!days.has(dayKey)) days.set(dayKey, { key: dayKey, loop, day, reveals: [] });
        days.get(dayKey)!.reveals.push(reveal);
      }
    }
  }
  return [...days.values()].sort((a, b) => a.loop - b.loop || a.day - b.day);
}
