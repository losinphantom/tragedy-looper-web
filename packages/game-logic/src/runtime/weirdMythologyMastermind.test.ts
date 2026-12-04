import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { buildMastermindDeck, buildProtagonistDeck } from '../data/cardService';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const deep = 'wm_deep_one_intrigue_ability:shrine_maiden';
const low = 'wm_faceless_low_ex_conspiracy:shrine_maiden';
const high = 'wm_faceless_high_ex_deep_one:shrine_maiden';

function match(role: 'deep_one' | 'faceless', auto = false) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'mastermind_abilities' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = 'weird_mythology';
      const incidentSchedule = [{ day: 2, incidentId: 'discovery' }];
      G.scriptOpen = {
        tragedySetId, loops: 3, daysPerLoop: 4, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule,
      };
      G.day = 2;
      G.daysPerLoop = 4;
      G.maxLoops = 3;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = auto;
      G.v1.leader = '1';
      G.seatHands = { '0': buildMastermindDeck(), '1': buildProtagonistDeck(),
        '2': buildProtagonistDeck(), '3': buildProtagonistDeck() };
      G.v1.characters = {
        shrine_maiden: { alive: true, locationId: 'shrine', tokens: createEmptyTokenBag() },
        boy_student: { alive: true, locationId: 'shrine', tokens: createEmptyTokenBag() },
        police_officer: { alive: false, locationId: 'shrine', tokens: createEmptyTokenBag() },
        doctor: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), paranoia: 5 } },
      };
      G.v1.locations = Object.fromEntries(['hospital', 'city', 'school', 'shrine']
        .map(id => [id, { tokens: createEmptyTokenBag() }]));
      G.v1.activePlots = [role === 'faceless' ? 'faceless_god' : 'whisper_of_the_abyss'];
      G.v1.hiddenRoles = { shrine_maiden: role };
      G.v1.scheduledIncidents = incidentSchedule;
      G.v1.incidentCulprits = { '2_discovery': 'doctor' };
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, G.v1.activePlots, G.v1.hiddenRoles, incidentSchedule);
      configureExForSet(G, tragedySetId);
      G.v1.ex.gauge = 1;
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
  const pending = () => director.getState()!.G.v1.pendingAbilities;
  return {
    director, leader, reconnect, state, pending,
    stop: () => { director.stop(); leader.stop(); reconnect.stop(); },
    nextDayThroughDiscovery: () => {
      director.moves.advancePhase();
      expect(state().ctx.phase).toBe('goodwill_window');
      leader.moves.advancePhase();
      expect(state().ctx.phase).toBe('incidents');
      director.moves.resolveIncident('2_discovery', true);
      director.moves.confirmIncidentsComplete();
      expect(state().ctx.phase).toBe('day_end');
      expect(state().G.v1.ex.gauge).toBe(2);
      director.moves.advancePhase();
      expect(state().ctx.phase).toBe('day_start');
      expect(state().G.day).toBe(3);
      director.moves.advancePhase();
      expect(state().ctx.phase).toBe('mastermind_plan');

      director.moves.playCard('mastermind_unease_plus_1', 'character', 'doctor');
      director.moves.playCard('mastermind_intrigue_plus_1', 'location', 'city');
      director.moves.playCard('mastermind_intrigue_plus_2', 'location', 'school');
      director.moves.advancePhase();
      expect(state().ctx.phase).toBe('protagonist_plan');
      leader.moves.playCard('protagonist_goodwill_plus_1', 'character', 'doctor', '1');
      leader.moves.playCard('protagonist_unease_plus_1', 'location', 'city', '2');
      leader.moves.playCard('protagonist_unease_plus_1', 'location', 'school', '3');
      leader.moves.advancePhase();
      expect(state().ctx.phase).toBe('resolve_cards');
      director.moves.advancePhase();
      expect(state().ctx.phase).toBe('mastermind_abilities');
    },
  };
}

function publicView(client: ReturnType<typeof match>['leader']) {
  const { G, ctx, log } = client.getState()!;
  return JSON.parse(JSON.stringify({ G, ctx, log },
    (key, value) => /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value));
}

it.each(['shrine', 'boy_student'])('Deep One explicitly places Intrigue on %s', target => {
  const room = match('deep_one');
  try {
    expect(room.pending()).toEqual([expect.objectContaining({
      id: deep, mandatory: false, targetSlots: [expect.objectContaining({
        slotId: 'target', kind: 'character_or_location',
        eligibleCharacterIds: ['shrine_maiden', 'boy_student'], eligibleLocationIds: ['shrine'],
      })],
    })]);
    const before = room.director.getState()!._stateID;
    for (const selection of [undefined, { location: 'city' }, { target: 'city' },
      { target: 'doctor' }, { target: 'police_officer' }]) {
      room.director.moves.confirmAbility(deep, selection);
      expect(room.director.getState()!._stateID).toBe(before);
    }
    room.leader.moves.confirmAbility(deep, { target });
    expect(room.director.getState()!._stateID).toBe(before);
    room.director.moves.confirmAbility(deep, { target });
    const { G } = room.state();
    expect(G.v1.locations.shrine.tokens.intrigue).toBe(target === 'shrine' ? 1 : 0);
    expect(G.v1.characters.boy_student.tokens.intrigue).toBe(target === 'boy_student' ? 1 : 0);
    expect(G.v1.characters.shrine_maiden.tokens.intrigue).toBe(0);
    expect(room.pending()).toEqual([]);
    const view = publicView(room.leader);
    expect(JSON.stringify(view)).not.toMatch(/深潜者|deep_one/);
    room.leader.stop();
    room.reconnect.start();
    expect(publicView(room.reconnect)).toEqual(view);
  } finally {
    room.stop();
  }
});

it('does not consume an option if the target moves and allows declining without placement', () => {
  const room = match('deep_one', true);
  try {
    expect(room.pending()).toHaveLength(1);
    room.director.moves.moveCharacter('boy_student', 'city');
    expect(room.state().G.v1.characters.boy_student.locationId).toBe('city');
    const before = room.director.getState()!._stateID;
    room.director.moves.confirmAbility(deep, { target: 'boy_student' });
    expect(room.director.getState()!._stateID).toBe(before);
    room.director.moves.finishAbilities();
    expect(room.pending()).toEqual([]);
    room.director.moves.advancePhase();
    expect(room.state().ctx.phase).toBe('goodwill_window');
    expect(room.state().G.v1.characters.boy_student.tokens.intrigue).toBe(0);
    expect(room.state().G.v1.locations.shrine.tokens.intrigue).toBe(0);
  } finally {
    room.stop();
  }
});

it.each([false, true])('Faceless switches optional actions after Discovery (auto: %s)', auto => {
  const room = match('faceless', auto);
  try {
    expect(room.pending()).toEqual([expect.objectContaining({
      id: low, mandatory: false, targetSlots: [expect.objectContaining({
        slotId: 'target', kind: 'character', eligibleCharacterIds: ['shrine_maiden', 'boy_student'],
      })],
    })]);
    const before = room.director.getState()!._stateID;
    room.director.moves.confirmAbility(low, { target: 'shrine' });
    room.director.moves.confirmAbility(low, { target: 'police_officer' });
    expect(room.director.getState()!._stateID).toBe(before);
    room.director.moves.confirmAbility(low, { target: 'boy_student' });
    expect(room.state().G.v1.characters.boy_student.tokens.paranoia).toBe(1);
    expect(room.state().G.v1.characters.shrine_maiden.tokens.paranoia).toBe(0);

    room.nextDayThroughDiscovery();
    expect(room.pending()).toEqual([expect.objectContaining({
      id: high, mandatory: false, targetSlots: [expect.objectContaining({
        slotId: 'target', kind: 'character_or_location',
        eligibleCharacterIds: ['shrine_maiden', 'boy_student'], eligibleLocationIds: ['shrine'],
      })],
    })]);
    room.director.moves.confirmAbility(high, { target: 'shrine' });
    expect(room.state().G.v1.locations.shrine.tokens.intrigue).toBe(1);
    expect(room.state().G.v1.characters.boy_student.tokens.paranoia).toBe(1);
    expect(room.director.getState()!.G.v1.hiddenRoles.shrine_maiden).toBe('faceless');
    const view = publicView(room.leader);
    expect(JSON.stringify(view)).not.toMatch(/无面者|faceless|深潜者|deep_one/);
    room.leader.stop();
    room.reconnect.start();
    expect(publicView(room.reconnect)).toEqual(view);
  } finally {
    room.stop();
  }
});
