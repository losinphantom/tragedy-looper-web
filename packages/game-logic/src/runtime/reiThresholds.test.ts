import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { describe, expect, it } from 'vitest';
import { buildMastermindDeck, buildProtagonistDeck } from '../action-cards/cardRegistry';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

function openMatch(dark: boolean, route: 'mixed' | 'plain' | 'below' | 'refused') {
  const setId = 'another_horizon_revised';
  const [incidentEmotion, abilityEmotion] = dark ? ['goodwill', 'paranoia'] as const : ['paranoia', 'goodwill'] as const;
  const boyTokens = route === 'plain'
    ? { [incidentEmotion]: 2 }
    : route === 'below'
      ? { [incidentEmotion]: 1, [abilityEmotion]: 2 }
      : { [incidentEmotion]: 1, [dark ? 'hope' : 'despair']: 1 };
  const doctorTokens = route === 'plain'
    ? { [abilityEmotion]: 2 }
    : route === 'below'
      ? { [abilityEmotion]: 1, [incidentEmotion]: 2 }
      : route === 'refused'
        ? { paranoia: 1, despair: 1 }
        : dark
          ? { paranoia: 1, despair: 1, hope: 1 }
          : { goodwill: 1, hope: 1 };
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'mastermind_plan' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const incidents = [{ day: 1, incidentId: 'murder' }];
      G.scriptOpen = {
        tragedySetId: setId, loops: 2, daysPerLoop: 3, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: incidents,
      };
      configureExForSet(G, setId);
      G.v1.ex.gauge = Number(dark);
      G.day = 1;
      G.maxLoops = 2;
      G.daysPerLoop = 3;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = true;
      G.v1.leader = '1';
      G.v1.hiddenRoles = { boy_student: 'person', girl_student: 'person', doctor: 'person', patient: 'person' };
      G.v1.characters = {
        boy_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), ...boyTokens } },
        girl_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
        doctor: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), ...doctorTokens } },
        patient: { alive: true, locationId: 'hospital', tokens: createEmptyTokenBag() },
      };
      for (const id of ['school', 'hospital', 'city', 'shrine']) G.v1.locations[id] = { tokens: createEmptyTokenBag() };
      G.v1.scheduledIncidents = incidents;
      G.v1.incidentCulprits = { '1_murder': 'boy_student' };
      G.v1.activeRuleDefinitions = buildActiveRules(setId, [], G.v1.hiddenRoles, incidents);
      G.seatHands = Object.fromEntries(['0', '1', '2', '3'].map(id => [
        id, (id === '0' ? buildMastermindDeck : buildProtagonistDeck)({ tenthAnniversary: true }),
      ]));
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = makeClient('0');
  const leader = makeClient('1');
  director.start();
  leader.start();
  const master = () => director.getState()!;
  const publicState = () => leader.getState()!;
  return { director, leader, master, publicState, makeClient };
}

describe.each([false, true])('Rei normal play: Dark World = %s', dark => {
  it.each(dark ? ['mixed', 'plain', 'below', 'refused'] as const : ['mixed', 'plain', 'below'] as const)(
    'uses the correct counters for Goodwill and a scheduled Murder (%s)', route => {
      const { director, leader, master, publicState, makeClient } = openMatch(dark, route);
      const reconnect = makeClient('1');
      try {
        director.moves.playCard('mastermind_unease_plus_1', 'character', 'girl_student');
        director.moves.playCard('mastermind_intrigue_plus_1', 'location', 'city');
        director.moves.playCard('mastermind_forbid_goodwill', 'character', 'patient');
        director.moves.advancePhase();
        leader.moves.playCard('protagonist_unease_plus_1', 'character', 'girl_student', '1');
        leader.moves.playCard('protagonist_unease_plus_1', 'location', 'city', '2');
        leader.moves.playCard('protagonist_unease_plus_1', 'location', 'shrine', '3');
        leader.moves.advancePhase();
        expect(master().ctx.phase).toBe('resolve_cards');
        director.moves.advancePhase();
        expect(master().ctx.phase).toBe('mastermind_abilities');
        director.moves.advancePhase();
        expect(master().ctx.phase).toBe('goodwill_window');

        const doctor = publicState().G.v1.goodwillInteraction.eligibleAbilities.find(a => a.abilityId === 'doctor_gw2');
        expect.soft(Boolean(doctor)).toBe(route !== 'below');
        if (doctor) {
          leader.moves.declareAbility('doctor', 'doctor_gw2', { target: 'patient', mode: 'place' });
          const before = master()._stateID;
          const allowed = route !== 'refused';
          director.moves.resolveAbility(!allowed);
          expect(master()._stateID).toBe(before);
          director.moves.resolveAbility(allowed);
          expect(publicState().G.v1.characters.patient.tokens.paranoia).toBe(allowed ? 1 : 0);
        }
        if (master().ctx.phase === 'goodwill_window') {
          if (master().G.v1.goodwillInteraction.phase === 'leader_choosing') leader.moves.skipAllAbilities();
          if (master().ctx.phase === 'goodwill_window') leader.moves.advancePhase();
        }
        expect(master().ctx.phase).toBe('incidents');
        const shouldTrigger = route !== 'below';
        const unsettled = master()._stateID;
        director.moves.resolveIncident('1_murder', !shouldTrigger, shouldTrigger ? undefined : { target: 'girl_student' });
        expect(master()._stateID).toBe(unsettled);
        director.moves.resolveIncident('1_murder', shouldTrigger, shouldTrigger ? { target: 'girl_student' } : undefined);
        expect(master()._stateID).toBeGreaterThan(unsettled);
        expect(publicState().G.v1.characters.girl_student.alive).toBe(!shouldTrigger);
        expect(publicState().G.v1.incidentCulprits).toEqual({});
        expect(JSON.stringify(publicState().log)).not.toContain('"culpritId":"boy_student"');
        const before = publicState();
        leader.stop();
        reconnect.start();
        expect(reconnect.getState()!.G).toEqual(before.G);
        expect(reconnect.getState()!.log).toEqual(before.log);
      } finally {
        director.stop();
        leader.stop();
        reconnect.stop();
      }
    },
  );
});
