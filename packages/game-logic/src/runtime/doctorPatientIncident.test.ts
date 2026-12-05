import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

it.each([true, false])('applies the Doctor decision to the Patient’s Missing Person destination (allow: %s)', allowed => {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, {
        ...phase, start: id === 'goodwill_window',
        // Reuse real loop reset; omit action planning in the second loop for this fixture.
        ...(id === 'day_start' ? {
          next: 'goodwill_window',
          onBegin: (context: Parameters<NonNullable<typeof phase.onBegin>>[0]) => {
            phase.onBegin?.(context);
            context.G.v1.characters.patient.tokens.paranoia = 2;
          },
        } : {}),
      },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      G.maxLoops = 2;
      G.day = G.daysPerLoop = 1;
      G.v1.leader = '1';
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = true;
      G.v1.scheduledIncidents = [{ day: 1, incidentId: 'missing_person' }];
      G.scriptOpen = {
        tragedySetId: 'first_steps', loops: 2, daysPerLoop: 1, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: G.v1.scheduledIncidents,
      };
      G.v1.characters = {
        doctor: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), goodwill: 3 } },
        patient: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), paranoia: 2 } },
        office_worker: { alive: true, locationId: 'city', tokens: createEmptyTokenBag() },
        boy_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
        girl_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
      };
      G.v1.locations = {
        school: { tokens: { ...createEmptyTokenBag(), intrigue: 1 } },
        hospital: { tokens: createEmptyTokenBag() },
        city: { tokens: createEmptyTokenBag() },
        shrine: { tokens: createEmptyTokenBag() },
      };
      G.v1.hiddenRoles = {
        doctor: 'curmudgeon', patient: 'key_person', office_worker: 'cultist',
        boy_student: 'conspiracy_theorist', girl_student: 'friend',
      };
      G.v1.activePlots = ['a_place_to_protect', 'a_hideous_script'];
      G.v1.incidentCulprits = { '1_missing_person': 'patient' };
      G.v1.activeRuleDefinitions = buildActiveRules('first_steps', G.v1.activePlots, G.v1.hiddenRoles, G.v1.scheduledIncidents);
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = makeClient('0');
  let leader = makeClient('1');
  director.start();
  leader.start();
  const mm = () => director.getState()!;
  const view = () => leader.getState()!;
  const options = () => mm().G.v1.pendingIncidents[0]?.targetSlots[0]?.eligibleLocationIds;
  const playIncident = (location: string) => director.moves.resolveIncident('1_missing_person', true, { location });
  const assertSchoolRejected = () => {
    const before = mm()._stateID;
    playIncident('school');
    expect(mm()._stateID).toBe(before);
  };
  const reconnect = () => {
    const before = view();
    leader.stop();
    leader = makeClient('1');
    leader.start();
    expect(view().G).toEqual(before.G);
    expect(view().ctx.phase).toBe(before.ctx.phase);
  };

  try {
    expect(view().G.v1.goodwillInteraction.eligibleAbilities.map(a => a.abilityId)).toContain('doctor_gw3');
    leader.moves.declareAbility('doctor', 'doctor_gw3');
    expect(mm().G.v1.goodwillInteraction.phase).toBe('mastermind_resolving');
    director.moves.resolveAbility(allowed);
    leader.moves.skipAllAbilities();
    leader.moves.advancePhase();
    expect(view().ctx.phase).toBe('incidents');
    expect(view().G.v1.incidentCulprits).toEqual({});
    reconnect();

    if (!allowed) {
      expect(options()).toEqual(['hospital']);
      assertSchoolRejected();
      playIncident('hospital');
      expect(view().G.v1.characters.patient.locationId).toBe('hospital');
      expect(view().G.v1.locations.hospital.tokens.intrigue).toBe(1);
      expect(view().G.v1.locations.school.tokens.intrigue).toBe(1);
      return;
    }

    expect(options()).toEqual(expect.arrayContaining(['school', 'city', 'shrine', 'hospital']));
    playIncident('school');
    expect(view().G.v1.characters.patient.locationId).toBe('school');
    expect(view().G.v1.locations.school.tokens.intrigue).toBe(2);
    for (const id of ['hospital', 'city', 'shrine']) {
      expect(view().G.v1.locations[id].tokens.intrigue).toBe(0);
    }
    reconnect();
    director.moves.confirmIncidentsComplete();
    expect(view().ctx.phase).toBe('day_end');
    director.moves.advancePhase();
    expect(view().ctx.phase).toBe('time_spiral');
    expect(view().G.loopIndex).toBe(1);

    director.moves.advancePhase();
    expect(view().ctx.phase).toBe('day_start');
    expect(view().G.v1.characters.patient.locationId).toBe('hospital');
    expect(view().G.v1.locations.school.tokens.intrigue).toBe(0);
    director.moves.advancePhase();
    expect(view().ctx.phase).toBe('incidents');
    expect(options()).toEqual(['hospital']);
    assertSchoolRejected();
  } finally {
    leader.stop();
    director.stop();
  }
});
