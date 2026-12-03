import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

it.each([true, false])('converts Intrigue only on the chosen local character (has target %s)', (withTarget) => {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'goodwill_window' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      G.scriptOpen = {
        tragedySetId: 'basic_tragedy', loops: 2, daysPerLoop: 4, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: [],
      };
      G.day = 1;
      G.v1.settings.playerCount = 2;
      const who = (locationId: string, tokens: Partial<ReturnType<typeof createEmptyTokenBag>>, alive = true) => ({
        alive, locationId, tokens: { ...createEmptyTokenBag(), ...tokens },
      });
      G.v1.characters = {
        transfer_student: who('school', { goodwill: 2, intrigue: 1 }),
        boy_student: who('school', { paranoia: 2 }),
        doctor: who('school', { intrigue: withTarget ? 1 : 0 }),
        girl_student: who('school', { intrigue: withTarget ? 2 : 0, goodwill: 1 }),
        office_worker: who('city', { intrigue: 1 }),
        police_officer: who('school', { intrigue: 1 }, false),
      };
      return G;
    },
  };
  const multiplayer = Local();
  const [director, leader] = ['0', '1'].map(playerID =>
    Client({ game, multiplayer, matchID: 'transfer', playerID, numPlayers: 2 }));
  director.start();
  leader.start();
  const state = () => director.getState()!;
  try {
    const abilityId = 'transfer_student_gw2';
    const option = leader.getState()!.G.v1.goodwillInteraction.eligibleAbilities.find(a => a.abilityId === abilityId);
    if (!withTarget) {
      expect(option).toBeUndefined();
      return;
    }
    expect(option?.targetSlots?.[0].eligibleCharacterIds).toEqual(['doctor', 'girl_student']);
    const before = state()._stateID;
    for (const target of ['boy_student', 'transfer_student', 'office_worker', 'police_officer']) {
      leader.moves.declareAbility('transfer_student', abilityId, { target });
    }
    leader.moves.declareAbility('transfer_student', abilityId, {});
    expect(state()._stateID).toBe(before);

    leader.moves.declareAbility('transfer_student', abilityId, { target: 'girl_student' });
    director.moves.resolveAbility(true);
    for (const client of [director, leader]) {
      const characters = client.getState()!.G.v1.characters;
      expect(characters.girl_student.tokens).toMatchObject({ intrigue: 1, goodwill: 2 });
      expect(characters.boy_student.tokens).toMatchObject({ intrigue: 0, goodwill: 0, paranoia: 2 });
      for (const id of ['doctor', 'office_worker', 'police_officer']) {
        expect(characters[id].tokens).toMatchObject({ intrigue: 1, goodwill: 0 });
      }
      expect(characters.transfer_student.tokens).toMatchObject({ intrigue: 1, goodwill: 2 });
    }
  } finally {
    leader.stop();
    director.stop();
  }
});
