import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

it.each([0, 1, 2])('resolves Lullaby Goodwill against a Key Person with %i Guard', guard => {
  const tragedySetId = 'another_horizon_revised';
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'goodwill_window' },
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
      G.daysPerLoop = 4;
      G.maxLoops = 2;
      G.v1.settings.playerCount = 2;
      G.v1.hiddenRoles = { doctor: 'lullaby', patient: 'key_person', boy_student: 'person' };
      G.v1.characters = {
        doctor: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), goodwill: 2 } },
        patient: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), guard } },
        boy_student: { alive: true, locationId: 'hospital', tokens: createEmptyTokenBag() },
      };
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, matchID: 'lullaby', playerID, numPlayers: 2 });
  const director = makeClient('0');
  const leader = makeClient('1');
  director.start();
  leader.start();
  try {
    expect(leader.getState()!.ctx.phase).toBe('goodwill_window');
    leader.moves.declareAbility('doctor', 'doctor_gw2', { target: 'patient', mode: 'place' });
    expect(director.getState()!.G.v1.goodwillInteraction.currentDeclaration?.selectedTargets?.target).toBe('patient');
    director.moves.resolveAbility(true);
    for (const client of [leader, director]) {
      const state = client.getState()!;
      expect(state.G.v1.characters.patient).toMatchObject({
        alive: guard > 0,
        tokens: { guard: Math.max(0, guard - 1), paranoia: 1 },
      });
      expect(state.G.v1.characters.boy_student.alive).toBe(true);
      expect(state.G.v1.loopLost).toBe(guard === 0);
    }
    expect(director.getState()!.G.v1.loopState.deathFlagCount ?? 0).toBe(guard === 0 ? 1 : 0);
    leader.stop();
    const reconnect = makeClient('1');
    reconnect.start();
    try {
      expect(reconnect.getState()!.G.v1.characters.patient)
        .toEqual(director.getState()!.G.v1.characters.patient);
    } finally {
      reconnect.stop();
    }
  } finally {
    leader.stop();
    director.stop();
  }
});
