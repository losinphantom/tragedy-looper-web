import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { configureExForSet } from '../rules/incidentEx';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

it.each(['place', 'remove', 'remove-zero', 'borrowed-remove-zero', 'no-target'] as const)(
  'resolves only the Doctor target and mode chosen by the player (%s)',
  (scenario) => {
    const borrowed = scenario === 'borrowed-remove-zero';
    const mode = scenario === 'place' ? 'place' : 'remove';
    const tragedySetId = borrowed ? 'another_horizon_revised' : 'first_steps';
    const start = borrowed ? 'mastermind_abilities' : 'goodwill_window';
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
          contentPackageStatus: 'compliant', contentPackageReasonCodes: [],
        };
        configureExForSet(G, tragedySetId);
        G.day = 1;
        G.v1.settings.playerCount = 2;
        G.v1.characters = {
          doctor: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), goodwill: 2 } },
          patient: { alive: true, locationId: scenario === 'no-target' ? 'city' : 'hospital',
            tokens: { ...createEmptyTokenBag(), paranoia: scenario === 'remove' ? 1 : 0 } },
          boy_student: { alive: true, locationId: scenario === 'no-target' ? 'city' : 'hospital',
            tokens: { ...createEmptyTokenBag(), paranoia: 2 } },
          girl_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
        };
        if (borrowed) {
          G.v1.hiddenRoles = { doctor: 'brain' };
          G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, [], G.v1.hiddenRoles, []);
        }
        return G;
      },
    };
    const multiplayer = Local();
    const makeClient = (playerID: string) => Client({ game, multiplayer, matchID: scenario, playerID, numPlayers: 2 });
    const director = makeClient('0');
    const leader = makeClient('1');
    director.start();
    leader.start();
    const mm = () => director.getState()!;
    const player = () => leader.getState()!;
    try {
      const borrowedChoice = mm().G.v1.pendingAbilities.find(a => a.ruleId === 'ahr_mastermind_goodwill_ability');
      const leaderChoice = player().G.v1.goodwillInteraction.eligibleAbilities.find(a => a.abilityId === 'doctor_gw2');
      if (scenario === 'no-target') {
        expect(leaderChoice).toBeUndefined();
        return;
      }
      const slots = borrowed ? borrowedChoice?.targetSlots : leaderChoice?.targetSlots;
      expect(slots).toMatchObject([
        { slotId: 'target', kind: 'character', eligibleCharacterIds: ['patient', 'boy_student'] },
        { slotId: 'mode', kind: 'choice', eligibleChoices: [{ id: 'place' }, { id: 'remove' }] },
      ]);

      const before = mm()._stateID;
      if (borrowed) {
        expect(player().G.v1.pendingAbilities).toEqual([]);
        director.moves.confirmAbility(borrowedChoice!.id, { target: 'patient' });
        expect(mm()._stateID).toBe(before);
        director.moves.confirmAbility(borrowedChoice!.id, { target: 'patient', mode });
      } else {
        leader.moves.declareAbility('doctor', 'doctor_gw2', { target: 'patient' });
        leader.moves.declareAbility('doctor', 'doctor_gw2', { target: 'girl_student', mode });
        expect(mm()._stateID).toBe(before);
        leader.moves.declareAbility('doctor', 'doctor_gw2', { target: 'patient', mode });
        expect(mm().G.v1.goodwillInteraction.currentDeclaration?.selectedTargets).toEqual({ target: 'patient', mode });
        director.moves.resolveAbility(true);
      }
      expect(mm()._stateID).toBeGreaterThan(before);
      for (const state of [mm(), player()]) {
        expect(state.G.v1.characters.patient.tokens.paranoia).toBe(scenario === 'place' ? 1 : 0);
        expect(state.G.v1.characters.boy_student.tokens.paranoia).toBe(2);
      }
    } finally {
      leader.stop();
      director.stop();
    }
  },
);
