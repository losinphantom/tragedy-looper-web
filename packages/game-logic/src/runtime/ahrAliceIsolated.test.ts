import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildMastermindDeck, buildProtagonistDeck } from '../data/cardService';
import { buildActiveRules } from '../scriptLoader';
import { configureExForSet } from '../rules/incidentEx';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const usage = '__ahr_alice_goodwill_hope';

function playTwoDays({ role, ex, neighbor }: { role: string; ex: number; neighbor: boolean }) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'goodwill_window' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = 'another_horizon_revised';
      const incidents = ex === 0 ? [{ day: 1, incidentId: 'dimension_shift' }] : [];
      G.scriptOpen = { tragedySetId, loops: 2, daysPerLoop: 3, specialRules: [], scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: incidents };
      configureExForSet(G, tragedySetId);
      G.v1.ex.gauge = ex;
      G.day = 1;
      G.daysPerLoop = 3;
      G.maxLoops = 2;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = true;
      G.v1.leader = '1';
      G.v1.characters = {
        shrine_maiden: { alive: true, locationId: 'shrine', tokens: { ...createEmptyTokenBag(), goodwill: 3 } },
        girl_student: { alive: true, locationId: neighbor ? 'shrine' : 'school', tokens: createEmptyTokenBag() },
        doctor: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), paranoia: 4 } },
      };
      for (const place of ['school', 'city', 'hospital', 'shrine']) G.v1.locations[place] = { tokens: createEmptyTokenBag() };
      G.v1.locations.shrine.tokens.intrigue = 2;
      G.v1.hiddenRoles = { shrine_maiden: role };
      G.v1.scheduledIncidents = incidents;
      G.v1.incidentCulprits = ex === 0 ? { '1_dimension_shift': 'doctor' } : {};
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, [], G.v1.hiddenRoles, incidents);
      G.seatHands = { '0': buildMastermindDeck(), '1': buildProtagonistDeck(), '2': buildProtagonistDeck(), '3': buildProtagonistDeck() };
      for (const deck of ['1', '2', '3']) G.seatHands[deck].push('protagonist_unease_plus_2');
      return G;
    },
  };
  const transport = Local();
  const make = (playerID: string) => Client({ game, multiplayer: transport, matchID: 'alice', playerID, numPlayers: 2 });
  const mm = make('0'), p = make('1');
  mm.start(); p.start();
  const view = () => p.getState()!;
  const used = () => !!mm.getState()!.G.v1.loopState.abilityUsage[usage]?.usedThisLoop;
  const day = () => {
    expect(view().ctx.phase).toBe('goodwill_window');
    expect(view().G.v1.goodwillInteraction.eligibleAbilities.some(a => a.abilityId === 'miko_gw3')).toBe(true);
    p.moves.declareAbility('shrine_maiden', 'miko_gw3');
    mm.moves.resolveAbility(true);
  };
  try {
    day();
    expect(view().G.v1.locations.shrine.tokens.intrigue).toBe(1);
    const first = view().G;
    const firstUsed = used();
    p.moves.advancePhase();
    if (ex === 0) {
      expect(view().ctx.phase).toBe('incidents');
      mm.moves.resolveIncident('1_dimension_shift', true);
      mm.moves.confirmIncidentsComplete();
    }
    expect(view().ctx.phase).toBe('day_end');
    expect(view().G.v1.ex.gauge).toBe(ex || 1);
    mm.moves.advancePhase();
    mm.moves.advancePhase();
    expect(view().ctx.phase).toBe('mastermind_plan');
    mm.moves.playCard('mastermind_unease_plus_1', 'character', 'shrine_maiden', '0');
    mm.moves.playCard('mastermind_intrigue_plus_1', 'location', 'city', '0');
    mm.moves.playCard('mastermind_move_horizontal', 'location', 'hospital', '0');
    mm.moves.advancePhase();
    p.moves.playCard('protagonist_move_vertical', neighbor ? 'location' : 'character', neighbor ? 'school' : 'girl_student', '1');
    p.moves.playCard(ex === 0 ? 'protagonist_unease_plus_2' : 'protagonist_unease_plus_1', 'character', 'shrine_maiden', '2');
    p.moves.playCard('protagonist_goodwill_plus_1', 'location', 'hospital', '3');
    p.moves.advancePhase();
    mm.moves.advancePhase();
    mm.moves.advancePhase();
    day();
    expect(view().G.v1.locations.shrine.tokens.intrigue).toBe(0);
    expect(view().G.v1.characters.girl_student.locationId).toBe('shrine');
    const second = view().G;
    expect(second.v1.loopState.abilityUsage[usage]).toBeUndefined();
    const reconnect = make('1'); reconnect.start();
    try {
      expect(reconnect.getState()!.G).toEqual(view().G);
      expect(reconnect.getState()!.log).toEqual(view().log);
      mm.moves.declareLoopLoss();
      mm.moves.confirmLoopResult();
      if (mm.getState()!.ctx.phase === 'loop_end_check') mm.moves.advancePhase();
      expect(mm.getState()!.ctx.phase).toBe('time_spiral');
      mm.moves.advancePhase();
      expect(mm.getState()!.G.loopIndex).toBe(1);
      expect(used()).toBe(false);
    } finally { reconnect.stop(); }
    return { first, firstUsed, second };
  } finally { p.stop(); mm.stop(); }
}

it('spends the hidden Alice follow-up while alone at Ex 2 and exposes no clue', () => {
  const alice = playTwoDays({ role: 'alice', ex: 2, neighbor: false });
  const other = playTwoDays({ role: 'person', ex: 2, neighbor: false });
  expect(alice.firstUsed).toBe(true);
  expect(alice.first).toEqual(other.first);
  expect(alice.second).toEqual(other.second);
  expect(alice.second.v1.characters.girl_student.tokens.hope).toBe(0);
});

it('does not spend Alice at Ex 0; a later eligible use gives Hope', () => {
  const result = playTwoDays({ role: 'alice', ex: 0, neighbor: false });
  expect(result.firstUsed).toBe(false);
  expect(result.second.v1.characters.girl_student.tokens.hope).toBe(1);
});

it('gives only one Hope even when a neighbor is there both days', () => {
  const result = playTwoDays({ role: 'alice', ex: 2, neighbor: true });
  expect(result.firstUsed).toBe(true);
  expect(result.first.v1.characters.girl_student.tokens.hope).toBe(1);
  expect(result.second.v1.characters.girl_student.tokens.hope).toBe(1);
});
