import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildMastermindDeck, buildProtagonistDeck } from '../data/cardService';
import { configureExForSet } from '../rules/incidentEx';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const limited = 'protagonist_forbid_movement';
const card = (deck: string) => `${deck}:${limited}`;

it.each(['duel', 'three', 'no-card', 'rei'] as const)(
  'recovers only the selected physical limited card (%s)',
  (scenario) => {
    const rei = scenario === 'rei';
    const three = scenario === 'three' || scenario === 'no-card';
    const tragedySetId = rei ? 'another_horizon_revised' : 'basic_tragedy';
    const start = rei ? 'mastermind_abilities' : 'goodwill_window';
    const locks = scenario === 'no-card' ? [card('2')] : ['1', '2', '3'].map(card);
    const game = {
      ...TragedyLooper,
      phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
        id, { ...phase, start: id === start },
      ])),
      setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
        const G = TragedyLooper.setup!(...args);
        G.scriptOpen = {
          tragedySetId, loops: 2, daysPerLoop: 4, specialRules: [],
          scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: [],
        };
        G.day = 1;
        G.daysPerLoop = 4;
        G.v1.settings.playerCount = three ? 3 : 2;
        G.v1.characters.class_rep = {
          alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), goodwill: 2 },
        };
        G.seatHands = {
          '0': buildMastermindDeck(),
          ...Object.fromEntries(['1', '2', '3'].map(deck => [deck, buildProtagonistDeck()])),
        };
        G.board.usedOncePerLoopCards = [...locks];
        for (const lock of locks) {
          const deck = lock[0];
          G.seatHands[deck] = G.seatHands[deck].filter(id => id !== limited);
        }
        if (rei) {
          configureExForSet(G, tragedySetId);
          G.v1.activePlots = ['puppet_strings'];
          G.v1.hiddenRoles = { class_rep: 'obsessive' };
          G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, G.v1.activePlots, G.v1.hiddenRoles, []);
        }
        return G;
      },
    };
    const multiplayer = Local();
    const clients = (three ? ['0', '1', '2'] : ['0', '1']).map(playerID =>
      Client({ game, multiplayer, matchID: scenario, playerID, numPlayers: three ? 3 : 2 }));
    const [director, leader, second] = clients;
    clients.forEach(client => client.start());
    const mm = () => director.getState()!;
    const phase = () => mm().ctx.phase;

    try {
      const ability = rei
        ? mm().G.v1.pendingAbilities.find(a => a.abilityId === 'class_rep_gw2')
        : leader.getState()!.G.v1.goodwillInteraction.eligibleAbilities.find(a => a.abilityId === 'class_rep_gw2');
      if (scenario === 'no-card') {
        expect(ability).toBeUndefined();
        return;
      }
      expect(ability?.targetSlots).toMatchObject([{
        slotId: 'card', kind: 'choice',
        eligibleChoices: (three ? ['1', '3'] : ['1', '2', '3']).map(deck => ({ id: card(deck) })),
      }]);
      const before = mm()._stateID;
      if (rei) {
        const entry = mm().G.v1.pendingAbilities.find(a => a.abilityId === 'class_rep_gw2')!;
        director.moves.confirmAbility(entry.id);
        director.moves.confirmAbility(entry.id, { card: '0:mastermind_intrigue_plus_2' });
        expect(mm()._stateID).toBe(before);
        director.moves.confirmAbility(entry.id, { card: card('3') });
        expect(mm().G.v1.loopState.abilityUsage.__ahr_world_shift_today?.usedToday).toBe(true);
      } else {
        leader.moves.declareAbility('class_rep', 'class_rep_gw2');
        leader.moves.declareAbility('class_rep', 'class_rep_gw2', {
          card: three ? card('2') : '1:protagonist_goodwill_plus_2',
        });
        second?.moves.declareAbility('class_rep', 'class_rep_gw2', { card: card('3') });
        expect(mm()._stateID).toBe(before);
        leader.moves.declareAbility('class_rep', 'class_rep_gw2', { card: card('3') });
        director.moves.resolveAbility(true);
      }
      expect(mm().G.board.usedOncePerLoopCards).toEqual([card('1'), card('2')]);
      expect(mm().G.v1.loopState.abilityUsage.class_rep_class_rep_gw2?.usedThisLoop).toBe(true);
      expect(leader.getState()!.G.seatHands['3']).toContain(limited);
      expect(leader.getState()!.G.seatHands['1']).not.toContain(limited);
      expect((second ?? leader).getState()!.G.seatHands['2']).not.toContain(limited);
      if (rei) return;

      leader.moves.advancePhase();
      expect(phase()).toBe('incidents');
      director.moves.confirmIncidentsComplete();
      expect(phase()).toBe('day_end');
      director.moves.advancePhase();
      expect(phase()).toBe('day_start');
      director.moves.advancePhase();
      expect(phase()).toBe('mastermind_plan');
      mm().G.seatHands['0'].slice(0, 3).forEach((id, i) =>
        director.moves.playCard(id, 'location', ['city', 'school', 'hospital'][i]));
      director.moves.advancePhase();
      expect(phase()).toBe('protagonist_plan');
      const nextLeader = second ?? leader;
      nextLeader.moves.playCard(limited, 'location', 'city', three ? '2' : '1');
      expect(mm().G.v1.playedCards.filter(c => c.owner === 'protagonist')).toHaveLength(0);
      nextLeader.moves.playCard(limited, 'location', 'school', '3');
      expect(nextLeader.getState()!.G.v1.playedCards.filter(c => c.owner === 'protagonist')).toMatchObject([
        { cardTemplateId: limited, playedFromDeck: '3' },
      ]);
      expect(mm().G.v1.loopState.abilityUsage.class_rep_class_rep_gw2?.usedThisLoop).toBe(true);
    } finally {
      clients.forEach(client => client.stop());
    }
  },
);
