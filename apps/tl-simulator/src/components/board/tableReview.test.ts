import { describe, expect, it } from 'vitest';
import {
  appendTimelineFact, createInitialTimelineState, createMastermindTimelineVisibility,
  createPublicTimelineVisibility, type TimelineJsonValue, type TimelineVisibility,
} from '@tragedy/game-logic';
import { getTableReviewDays } from './tableReview';

function timeline() {
  const host = { loopIndex: 0, day: 2, v1: { timeline: createInitialTimelineState() } };
  const add = (flowId: string, event: string, payload: TimelineJsonValue = {},
    visibility: TimelineVisibility = createPublicTimelineVisibility()) => appendTimelineFact(host, {
    type: 'card_resolution', source: { system: 'phase', id: 'beginResolveCardsPhase' },
    gameTime: { phase: 'resolve_cards' }, flowId, visibility,
    payload: {
      type: 'card_resolution', family: 'resolution', changes: [], outcome: event, summary: event,
      metadata: { compatibility: { eventLogs: [{ type: event, payload }] } },
    },
  });
  return { host, add, facts: host.v1.timeline.facts };
}

const move = {
  id: 'mm-move', owner: 'mastermind', playedBySeat: '0', cardTemplateId: 'mastermind_move_vertical',
  faceUp: true, targetType: 'character', targetId: 'girl_student',
};
const forbid = {
  ...move, id: 'p-forbid', owner: 'protagonist', cardTemplateId: 'protagonist_forbid_movement',
  playedBySeat: '1', playedFromDeck: '2',
};
const blocked = {
  targetKey: 'character:girl_student', effects: [{ kind: 'forbidden', reason: '被"禁止移动"抵消' }],
};

describe('public flip record', () => {
  it('keeps both original deck colors and records the blocked move on its own loop/day', () => {
    const { add, facts, host } = timeline();
    add('a', 'resolve_flip_all', { cards: [move, forbid] });
    add('a', 'resolve_effect', blocked);
    add('a', 'resolve_effect', {
      targetKey: 'character:girl_student', effects: [{ kind: 'counter', counter: 'unease', delta: 1 }],
    });
    add('a', 'resolve_dismiss_all');
    host.loopIndex = 1;
    host.day = 2;
    add('b', 'resolve_flip_all', { cards: [move] });
    add('b', 'resolve_move', { targetKey: 'character:girl_student', from: 'school', to: 'shrine' });
    add('b', 'resolve_dismiss_all');
    const [earlier, later] = getTableReviewDays(facts);
    expect(earlier.key).toBe('0:2');
    expect(earlier.reveals[0].targets[0]).toMatchObject({ cards: [move, forbid], outcomes: ['移动受阻', '不安+1'] });
    expect(later.key).toBe('1:2');
    expect(later.reveals[0].targets[0].outcomes[0]).toMatch(/学校.*神社/);
    expect(getTableReviewDays(facts, { loop: 1, day: 2 })).toEqual([earlier]);
  });

  it('does not combine different flows or take the live or secret card face', () => {
    const { add, facts } = timeline();
    add('unfinished', 'resolve_flip_all', { cards: [move] });
    add('unrelated', 'resolve_dismiss_all');
    add('secret', 'resolve_flip_all', { cards: [move] }, createMastermindTimelineVisibility());
    add('secret', 'resolve_dismiss_all');
    add('private-field', 'resolve_flip_all', { cards: [move] }, {
      ...createPublicTimelineVisibility(),
      fieldOverrides: { payload: { audience: 'mastermind', seatIds: [] } },
    });
    add('private-field', 'resolve_dismiss_all');
    add('closed', 'resolve_flip_all', { cards: [{ ...move, faceUp: false }, { ...move, cardTemplateId: 'hidden' }] });
    add('closed', 'resolve_dismiss_all');
    expect(getTableReviewDays(facts)).toEqual([]);
  });
});
