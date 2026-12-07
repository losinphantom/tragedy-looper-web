import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { configureExForSet } from '../rules/incidentEx';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const extra = {
  unease: 'protagonist_unease_plus_2', goodwill: 'mastermind_goodwill_plus_1',
  despair: 'mastermind_despair_plus_1', hope: 'protagonist_hope_plus_1',
};
const protagonistDecks = ['1', '2', '3'];
it.each(['another_horizon_revised', 'first_steps'])('deals the correct opening hands over two loops: %s', setId => {
  const ahr = setId === 'another_horizon_revised';
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'time_spiral' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      G.scriptOpen = { tragedySetId: setId, loops: 2, daysPerLoop: 3, specialRules: [], scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: [] };
      configureExForSet(G, setId);
      G.daysPerLoop = 3;
      G.maxLoops = 2;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = true;
      G.v1.leader = '1';
      G.v1.characters = Object.fromEntries([
        ['boy_student', 'school'], ['girl_student', 'school'], ['class_rep', 'school'],
        ['patient', 'hospital'], ['doctor', 'hospital'],
      ].map(([id, locationId]) => [id, { locationId, alive: true, tokens: createEmptyTokenBag() }]));
      G.v1.activeRuleDefinitions = buildActiveRules(setId, [], {}, []);
      return G;
    },
  };
  const transport = Local();
  const make = (playerID: string) => Client({ game, multiplayer: transport, matchID: setId, playerID, numPlayers: 2 });
  const mm = make('0'), p = make('1');
  mm.start();p.start();
  const master = () => mm.getState()!;
  const player = () => p.getState()!;
  const expectHands = (loop: number) => {
    expect(player().G.loopIndex).toBe(loop);
    expect(player().ctx.phase).toBe('day_start');
    expect(Object.keys(player().G.seatHands).sort()).toEqual(protagonistDecks);
    expect(player().G.seatHands['0']).toBeUndefined();
    for (const deck of protagonistDecks) {
      const cards = player().G.seatHands[deck];
      expect(cards.filter(id => id === extra.unease)).toHaveLength(ahr ? 1 : 0);
      expect(cards).not.toContain(extra.hope);
    }
    expect(master().G.seatHands['0'].filter(card => card === extra.goodwill)).toHaveLength(ahr ? 1 : 0);
    expect(master().G.seatHands['0'].filter(card => card === extra.despair)).toHaveLength(ahr && loop === 0 ? 1 : 0);
    expect(master().G.v1.protagonists.tokens.paranoia).toBe(0);
    expect(master().G.v1.mastermind.tokens.goodwill).toBe(0);
    expect(master().G.v1.mastermind.tokens.despair).toBe(0);
  };
  try {
    mm.moves.advancePhase();
    expectHands(0);
    mm.moves.advancePhase();
    if (ahr) {
      mm.moves.playCard(extra.goodwill, 'character', 'doctor', '0');
      mm.moves.playCard(extra.despair, 'character', 'patient', '0');
    } else {
      mm.moves.playCard('mastermind_unease_plus_1', 'location', 'school', '0');
      mm.moves.playCard('mastermind_forbid_goodwill', 'location', 'hospital', '0');
    }
    mm.moves.playCard('mastermind_intrigue_plus_1', 'location', 'city', '0');
    mm.moves.advancePhase();
    const ids = ['boy_student', 'girl_student', 'class_rep'];
    for (const [i, deck] of protagonistDecks.entries()) {
      p.moves.playCard(ahr ? extra.unease : 'protagonist_unease_plus_1', 'character', ids[i], deck);
    }
    expect(master().G.v1.playedCards.filter(card => card.owner === 'protagonist').map(card => card.cardTemplateId)).toEqual(['hidden', 'hidden', 'hidden']);
    expect(player().G.v1.playedCards.filter(card => card.owner === 'mastermind').every(card => card.cardTemplateId === 'hidden')).toBe(true);
    p.moves.advancePhase();
    expect(player().ctx.phase).toBe('resolve_cards');
    for (const id of ids) expect(player().G.v1.characters[id].tokens.paranoia).toBe(ahr ? 2 : 1);
    expect(player().G.v1.characters.doctor.tokens.goodwill).toBe(ahr ? 1 : 0);
    expect(player().G.v1.characters.patient.tokens.despair).toBe(ahr ? 1 : 0);
    expect(player().G.board.usedOncePerLoopCards.filter(id => id.endsWith(extra.unease)).sort())
      .toEqual(ahr ? protagonistDecks.map(id => `${id}:${extra.unease}`) : []);
    mm.moves.declareLoopLoss();
    if (master().ctx.phase === 'loop_end_check') {
      mm.moves.confirmLoopResult();
      if (master().ctx.phase === 'loop_end_check') mm.moves.advancePhase();
    }
    expect(player().ctx.phase).toBe('time_spiral');
    mm.moves.advancePhase();
    expectHands(1);
    const reconnect = make('1');reconnect.start();
    try { expect(reconnect.getState()?.G).toEqual(player().G); } finally { reconnect.stop(); }
  } finally { mm.stop();p.stop(); }
});
