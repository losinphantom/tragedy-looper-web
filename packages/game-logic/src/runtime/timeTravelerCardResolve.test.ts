import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildMastermindDeck, buildProtagonistDeck } from '../data/cardService';
import { buildActiveRules } from '../scriptLoader';
import { configureExForSet } from '../rules/incidentEx';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const ability = 'wm_time_traveler_last_day_loss:doctor';

function playCards(autoResolve: boolean, role: 'doctor' | 'nurse' | null, split: boolean, forbid = true) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'mastermind_plan' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = 'weird_mythology';
      G.scriptOpen = {
        tragedySetId, loops: 3, daysPerLoop: 4, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: [],
      };
      G.day = G.daysPerLoop = 4;
      G.maxLoops = 3;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = autoResolve;
      G.v1.leader = '1';
      G.seatHands = { '0': buildMastermindDeck(), '1': buildProtagonistDeck(),
        '2': buildProtagonistDeck(), '3': buildProtagonistDeck() };
      G.v1.characters = {
        doctor: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), goodwill: 2 } },
        nurse: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), goodwill: 2 } },
      };
      G.v1.locations = Object.fromEntries(['hospital', 'city', 'school', 'shrine']
        .map(id => [id, { tokens: createEmptyTokenBag() }]));
      G.v1.hiddenRoles = { doctor: role === 'doctor' ? 'time_traveler' : 'person',
        nurse: role === 'nurse' ? 'time_traveler' : 'person' };
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, ['great_race_of_yith'], G.v1.hiddenRoles, []);
      configureExForSet(G, tragedySetId);
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = makeClient('0');
  const leader = makeClient('1');
  const reconnect = makeClient('1');
  director.start();
  leader.start();
  const state = () => leader.getState()!;

  director.moves.playCard(forbid ? 'mastermind_forbid_goodwill' : 'mastermind_unease_plus_1', 'character', 'doctor');
  director.moves.playCard('mastermind_intrigue_plus_1', 'location', 'city');
  director.moves.playCard('mastermind_intrigue_plus_2', 'location', 'shrine');
  director.moves.advancePhase();
  expect(state().ctx.phase).toBe('protagonist_plan');
  leader.moves.playCard('protagonist_goodwill_plus_1', 'character', split ? 'nurse' : 'doctor', '1');
  leader.moves.playCard('protagonist_unease_plus_1', 'location', 'city', '2');
  leader.moves.playCard('protagonist_unease_plus_1', 'location', 'shrine', '3');
  leader.moves.advancePhase();
  expect(state().ctx.phase).toBe('resolve_cards');

  return {
    director, leader, reconnect, state,
    stop: () => { director.stop(); leader.stop(); reconnect.stop(); },
  };
}

function snapshot(client: ReturnType<typeof playCards>['leader']) {
  const { G, ctx, log, _stateID } = client.getState()!;
  return JSON.parse(JSON.stringify({ G, ctx, log, _stateID },
    (key, value) => /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value));
}

it.each([false, true])('applies mandatory immunity before the last-day loss check (automatic mode: %s)', auto => {
  const traveler = playCards(auto, 'doctor', false);
  const ordinary = playCards(auto, null, false);
  try {
    expect(traveler.state().G.v1.characters.doctor.tokens.goodwill).toBe(3);
    expect(ordinary.state().G.v1.characters.doctor.tokens.goodwill).toBe(2);
    expect(traveler.state().G.publicLog.join('\n')).not.toMatch(/时间旅者|无视该禁止效果|自动结算.*card_resolve/);
    traveler.director.moves.advancePhase();
    expect(traveler.state().ctx.phase).toBe('mastermind_abilities');
    traveler.director.moves.advancePhase();
    expect(traveler.state().ctx.phase).toBe('goodwill_window');
    if (traveler.state().G.v1.goodwillInteraction.phase === 'leader_choosing') {
      traveler.leader.moves.skipAllAbilities();
    }
    traveler.leader.moves.advancePhase();
    if (!auto) traveler.director.moves.confirmIncidentsComplete();
    expect(traveler.state().ctx.phase).toBe('day_end');
    expect(traveler.director.getState()!.G.v1.pendingAbilities.some(item => item.id === ability)).toBe(false);
    traveler.director.moves.advancePhase();
    expect(traveler.state().G.v1.winner).toBe('protagonist');
  } finally {
    traveler.stop();
    ordinary.stop();
  }
});

it.each([
  { auto: false, forbid: true },
  { auto: true, forbid: true },
  { auto: true, forbid: false },
])('does not leak the rule when no Goodwill card could be blocked (auto $auto, forbid $forbid)', ({ auto, forbid }) => {
  const a = playCards(auto, 'doctor', true, forbid);
  const b = playCards(auto, null, true, forbid);
  try {
    expect(snapshot(a.leader)).toEqual(snapshot(b.leader));
    for (const room of [a, b]) {
      const live = snapshot(room.leader);
      room.leader.stop();
      room.reconnect.start();
      expect(snapshot(room.reconnect)).toEqual(live);
    }
    expect(snapshot(a.reconnect)).toEqual(snapshot(b.reconnect));
  } finally {
    a.stop();
    b.stop();
  }
});
