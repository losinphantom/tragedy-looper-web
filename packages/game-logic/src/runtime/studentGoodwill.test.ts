import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildIncidentInstanceKey } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

it.each([
  ['boy_student', false], ['girl_student', false], ['zero', false], ['no-peer', false],
  ['girl_student', true], ['no-peer', true],
] as const)(
  'only applies the student Goodwill ability to another student in the same area (%s, auto: %s)',
  (scenario, automatic) => {
    const actor = scenario === 'girl_student' ? 'girl_student' : 'boy_student';
    const target = actor === 'girl_student' ? 'boy_student' : 'girl_student';
    const noPeer = scenario === 'no-peer';
    const initial = scenario === 'zero' ? 0 : 1;
    const game = {
      ...TragedyLooper,
      phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
        id, { ...phase, start: id === 'goodwill_window' },
      ])),
      setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
        const G = TragedyLooper.setup!(...args);
        G.scriptOpen = {
          tragedySetId: 'first_steps', loops: 2, daysPerLoop: 4, specialRules: [],
          scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: [],
          contentPackageStatus: 'compliant', contentPackageReasonCodes: [],
        };
        G.day = 1;
        G.daysPerLoop = 4;
        G.v1.settings.playerCount = 2;
        G.v1.settings.autoResolve = automatic;
        G.v1.characters = {
          [actor]: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), goodwill: 2, paranoia: 1 } },
          office_worker: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), paranoia: 2 } },
          [target]: { alive: true, locationId: noPeer ? 'school' : 'hospital',
            tokens: { ...createEmptyTokenBag(), paranoia: initial } },
        };
        G.v1.scheduledIncidents = [{ day: 1, incidentId: 'murder' }];
        G.v1.incidentCulprits = { [buildIncidentInstanceKey(1, 'murder')]: 'office_worker' };
        return G;
      },
    };
    const multiplayer = Local();
    const makeClient = (playerID: string) => Client({ game, multiplayer, matchID: scenario, playerID, numPlayers: 2 });
    const director = makeClient('0');
    const leader = makeClient('1');
    director.start();
    leader.start();
    const state = () => leader.getState()!;
    try {
      const abilityId = 'boy_student_gw1';
      const option = state().G.v1.goodwillInteraction.eligibleAbilities.find(ability => ability.abilityId === abilityId);
      if (noPeer) {
        expect(option).toBeUndefined();
        expect(state().ctx.phase).toBe(automatic ? 'incidents' : 'goodwill_window');
      } else {
        expect(state().ctx.phase).toBe('goodwill_window');
        expect(option?.targetSlots?.[0].eligibleCharacterIds).toEqual([target]);
        const before = state()._stateID;
        leader.moves.declareAbility(actor, abilityId, { target: 'office_worker' });
        leader.moves.declareAbility(actor, abilityId, { target: actor });
        expect(state()._stateID).toBe(before);
        leader.moves.declareAbility(actor, abilityId, { target });
        expect(director.getState()!.G.v1.goodwillInteraction.currentDeclaration?.selectedTargets).toEqual({ target });
        director.moves.resolveAbility(true);
        for (const client of [director, leader]) {
          const { G } = client.getState()!;
          expect(G.v1.characters[target].tokens.paranoia).toBe(0);
          expect(G.v1.characters[actor].tokens.paranoia).toBe(1);
          expect(G.v1.characters.office_worker.tokens.paranoia).toBe(2);
        }
      }
      if (state().G.v1.goodwillInteraction.phase === 'leader_choosing') leader.moves.skipAllAbilities();
      if (state().ctx.phase === 'goodwill_window') leader.moves.advancePhase();
      const incident = director.getState()!.G.v1.pendingInteractions.find(item => item.kind === 'incident_resolution');
      expect(incident).toMatchObject({ incidentId: 'murder', culpritId: 'office_worker' });
      director.moves.resolveIncident(incident!.sourceId!, true, { target: actor });
      expect(state().G.v1.loopState.triggeredIncidents).toContain(1);
      expect(state().G.v1.characters[actor].alive).toBe(false);
    } finally {
      leader.stop();
      director.stop();
    }
  },
);
