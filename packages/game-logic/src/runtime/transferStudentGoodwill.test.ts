import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

it.each(['convert', 'zero-with-alternative', 'all-zero-wizard', 'no-local-peer'] as const)(
  'uses the Transfer Student on the named peer (%s)', (scenario) => {
    const withIntrigue = scenario === 'convert' || scenario === 'zero-with-alternative';
    const noPeer = scenario === 'no-local-peer';
    const wizard = scenario === 'all-zero-wizard';
    const tragedySetId = wizard ? 'weird_mythology' : 'basic_tragedy';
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
        };
        configureExForSet(G, tragedySetId);
        if (wizard) G.v1.hiddenRoles = { transfer_student: 'spellcaster' };
        G.day = 1;
        G.v1.settings.playerCount = 2;
        const who = (locationId: string, tokens: Partial<ReturnType<typeof createEmptyTokenBag>>, alive = true) => ({
          alive, locationId, tokens: { ...createEmptyTokenBag(), ...tokens },
        });
        const peerLocation = noPeer ? 'city' : 'school';
        G.v1.characters = {
          transfer_student: who('school', { goodwill: 2, intrigue: 1 }),
          boy_student: who(peerLocation, { paranoia: 2 }),
          doctor: who(peerLocation, { intrigue: withIntrigue ? 1 : 0 }),
          girl_student: who(peerLocation, { intrigue: withIntrigue ? 2 : 0, goodwill: 1 }),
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
      if (noPeer) {
        expect(option).toBeUndefined();
        const before = state()._stateID;
        leader.moves.declareAbility('transfer_student', abilityId, { target: 'boy_student' });
        expect(state()._stateID).toBe(before);
        return;
      }
      expect(option?.targetSlots?.[0].eligibleCharacterIds).toEqual(['boy_student', 'doctor', 'girl_student']);
      const before = state()._stateID;
      for (const target of ['transfer_student', 'office_worker', 'police_officer']) {
        leader.moves.declareAbility('transfer_student', abilityId, { target });
      }
      leader.moves.declareAbility('transfer_student', abilityId, {});
      expect(state()._stateID).toBe(before);

      const converts = scenario === 'convert';
      const target = converts ? 'girl_student' : 'boy_student';
      leader.moves.declareAbility('transfer_student', abilityId, { target });
      expect(state().G.v1.goodwillInteraction.currentDeclaration?.selectedTargets).toEqual({ target });
      director.moves.resolveAbility(true);
      expect(state().G.v1.loopState.abilityUsage[`transfer_student_${abilityId}`]?.usedToday).toBe(true);
      for (const client of [director, leader]) {
        const { characters, ex, goodwillInteraction, loopState } = client.getState()!.G.v1;
        expect(characters.girl_student.tokens).toMatchObject({
          intrigue: converts ? 1 : withIntrigue ? 2 : 0,
          goodwill: converts ? 2 : 1,
        });
        expect(characters.boy_student.tokens).toMatchObject({ intrigue: 0, goodwill: 0, paranoia: 2 });
        expect(characters.doctor.tokens).toMatchObject({ intrigue: withIntrigue ? 1 : 0, goodwill: 0 });
        for (const id of ['office_worker', 'police_officer']) {
          expect(characters[id].tokens).toMatchObject({ intrigue: 1, goodwill: 0 });
        }
        expect(characters.transfer_student.tokens).toMatchObject({ intrigue: 1, goodwill: 2 });
        expect(goodwillInteraction.phase).toBe(wizard ? 'spellcaster_choice' : 'done');
        if (wizard) {
          expect(loopState.revealedRoles.transfer_student).toBe('spellcaster');
          expect(ex.gauge).toBe(0);
        }
      }
      if (wizard) {
        leader.moves.chooseSpellcasterEx(false);
        expect(state().G.v1.goodwillInteraction.phase).toBe('done');
      }
    } finally {
      leader.stop();
      director.stop();
    }
  },
);
