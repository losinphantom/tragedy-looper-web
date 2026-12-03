import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildIncidentInstanceKey } from '../scriptLoader';
import { configureExForSet } from '../rules/incidentEx';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

it.each(['self', 'neighbor', 'marionette'] as const)('resolves the selected Police Guard target (%s)', (scenario) => {
  const marionette = scenario === 'marionette';
  const target = scenario === 'neighbor' ? 'girl_student' : 'police_officer';
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'goodwill_window' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = marionette ? 'another_horizon_revised' : 'first_steps';
      G.scriptOpen = {
        tragedySetId, loops: 2, daysPerLoop: 4, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: [],
        contentPackageStatus: 'compliant', contentPackageReasonCodes: [],
      };
      configureExForSet(G, tragedySetId);
      G.day = 1;
      G.daysPerLoop = 4;
      G.maxLoops = 2;
      G.v1.settings.playerCount = 2;
      G.v1.characters = {
        police_officer: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), goodwill: 5 } },
        girl_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
        boy_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), paranoia: 3 } },
        doctor: { alive: true, locationId: 'hospital', tokens: createEmptyTokenBag() },
      };
      if (marionette) {
        G.v1.hiddenRoles = { police_officer: 'marionette' };
      } else {
        G.v1.scheduledIncidents = [{ day: 1, incidentId: 'murder' }];
        G.v1.incidentCulprits = { [buildIncidentInstanceKey(1, 'murder')]: 'boy_student' };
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
  const G = () => leader.getState()!.G;
  try {
    const choice = G().v1.goodwillInteraction.eligibleAbilities.find(ability => ability.abilityId === 'police_gw5');
    expect(choice?.targetSlots?.[0].eligibleCharacterIds).toEqual(['police_officer', 'girl_student', 'boy_student']);
    const before = leader.getState()!._stateID;
    leader.moves.declareAbility('police_officer', 'police_gw5', { target: 'doctor' });
    expect(leader.getState()!._stateID).toBe(before);
    leader.moves.declareAbility('police_officer', 'police_gw5', { target });
    expect(director.getState()!.G.v1.goodwillInteraction.currentDeclaration?.selectedTargets).toEqual({ target });
    director.moves.resolveAbility(true);

    if (marionette) {
      expect(G().v1.characters.police_officer.alive).toBe(true);
      expect(G().v1.characters.police_officer.tokens.guard).toBe(0);
      expect(director.getState()!.G.v1.loopState.abilityUsage.__ahr_world_shift_today?.usedToday).toBe(true);
    } else {
      expect(G().v1.characters[target].tokens.guard).toBe(1);
      expect(director.getState()!.G.v1.characters[target].tokens.guard).toBe(1);
      const other = scenario === 'self' ? 'girl_student' : 'police_officer';
      expect(G().v1.characters[other].tokens.guard).toBe(0);
    }
    if (G().v1.goodwillInteraction.phase === 'leader_choosing') leader.moves.skipAllAbilities();
    leader.moves.advancePhase();
    expect(leader.getState()!.ctx.phase).toBe('incidents');
    if (!marionette) {
      const incident = director.getState()!.G.v1.pendingInteractions.find(item => item.kind === 'incident_resolution');
      expect(incident?.incidentId).toBe('murder');
      director.moves.resolveIncident(incident!.sourceId!, true, { target: 'police_officer' });
      expect(G().v1.characters.police_officer.alive).toBe(scenario === 'self');
      expect(G().v1.characters.police_officer.tokens.guard).toBe(0);
      expect(G().v1.characters.girl_student.tokens.guard).toBe(scenario === 'neighbor' ? 1 : 0);
    } else {
      director.moves.confirmIncidentsComplete();
      expect(leader.getState()!.ctx.phase).toBe('day_end');
      expect(G().v1.ex.gauge).toBe(1);
      expect(G().v1.characters.police_officer.alive).toBe(true);
    }
  } finally {
    leader.stop();
    director.stop();
  }
});
