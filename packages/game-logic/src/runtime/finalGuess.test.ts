import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { getCharacterById } from '@tragedy/domain';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { canSkipToFinalGuess } from '../finalGuessPolicy';
import { createEmptyTokenBag } from '../utils/tokenHelpers';
import { configureExForSet } from '../rules/incidentEx';

it.each([
  ['basic_tragedy', 'time_spiral', 0, false],
  ['basic_tragedy', 'protagonist_plan', 1, false],
  ['basic_tragedy', 'time_spiral', 4, false],
  ['basic_tragedy', 'time_spiral', 1, true],
  ['first_steps', 'time_spiral', 1, false],
  ['last_liar', 'time_spiral', 1, false],
] as const)('checks early-guess eligibility (%s %s %s)', (setId, phase, loopIndex, expected) => {
  const G = TragedyLooper.setup!({} as never);
  G.scriptOpen = { tragedySetId: setId } as NonNullable<typeof G.scriptOpen>;
  G.loopIndex = loopIndex;
  G.maxLoops = 4;
  expect(canSkipToFinalGuess(G, phase)).toBe(expected);
});

it.each([
  { numPlayers: 2, maxLoops: 4, tragedySetId: 'basic_tragedy', secondGuess: 'person' },
  { numPlayers: 3, maxLoops: 4, tragedySetId: 'basic_tragedy', secondGuess: 'key_person' },
  { numPlayers: 2, maxLoops: 1, tragedySetId: 'weird_mythology', secondGuess: 'person' },
  { numPlayers: 2, maxLoops: 4, tragedySetId: 'weird_mythology', secondGuess: 'person' },
] as const)('resolves final guess across Local clients (%j)', ({ numPlayers, maxLoops, tragedySetId, secondGuess }) => {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'day_end' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      G.day = G.daysPerLoop = 1;
      G.maxLoops = maxLoops;
      G.scriptOpen = { tragedySetId } as NonNullable<typeof G.scriptOpen>;
      G.v1.settings.playerCount = numPlayers;
      configureExForSet(G, tragedySetId);
      if (G.v1.ex.enabled) {
        G.v1.ex.gauge = 3;
        G.v1.ex.changedThisLoop = true;
      }
      G.v1.characters.doctor = { alive: false, locationId: 'school', tokens: { ...createEmptyTokenBag(), intrigue: 2 } };
      G.v1.characters.boy_student = { alive: true, locationId: 'hospital', tokens: createEmptyTokenBag() };
      G.v1.locations.school = { tokens: { ...createEmptyTokenBag(), intrigue: 1 } };
      G.v1.castDefinitions = [
        { characterId: 'doctor', roleId: 'person' },
        { characterId: 'boy_student', roleId: 'person' },
      ];
      G.v1.loopLost = true;
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers, matchID: 'final-guess' });
  const director = makeClient('0');
  const player = makeClient('1');
  const partner = numPlayers === 3 ? makeClient('2') : undefined;
  const reconnect = makeClient('1');
  director.start();
  player.start();
  partner?.start();
  try {
    const state = () => player.getState()!;
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('loop_end_check');
    const ruling = director.getState()!.G.v1.pendingInteractions.find(item => item.kind === 'loop_result_resolution')!;
    const outcome = maxLoops === 1 ? 'final_guess' : 'next_loop';
    director.moves.confirmLoopResult(ruling.failureReasons[0]!.id, outcome);
    director.moves.advancePhase();
    if (maxLoops > 1) {
      expect(state().ctx.phase).toBe('time_spiral');
      if (tragedySetId === 'weird_mythology') expect(state().G.v1.ex.gauge).toBe(3);
      if (partner) {
        player.moves.skipToFinalGuess(true);
        expect(state().ctx.phase).toBe('time_spiral');
        expect(partner.getState()!.G.v1.finalGuessApprovals).toEqual(['1']);
        player.moves.skipToFinalGuess(false);
        partner.moves.skipToFinalGuess(true);
        expect(state().G.v1.finalGuessApprovals).toEqual(['2']);
        expect(state().ctx.phase).toBe('time_spiral');
      }
      player.moves.skipToFinalGuess(true);
    }
    expect(state().ctx.phase).toBe('final_guess');
    expect(state().G.loopIndex).toBe(1);
    expect(state().G.v1.finalGuessApprovals).toBeUndefined();
    expect(state().G.v1.ex.gauge).toBe(0);
    expect(state().G.v1.locations.school.tokens.intrigue).toBe(0);
    expect(state().G.v1.characters.doctor).toMatchObject({
      alive: true, locationId: getCharacterById('doctor')!.startingLocations[0], tokens: createEmptyTokenBag(),
    });
    player.moves.submitGuess('doctor', 'person');
    expect(state().ctx.phase).toBe('final_guess');
    expect(director.getState()!.G.v1.finalGuess?.guesses).toEqual([{ charId: 'doctor', guessedRole: 'person', correct: true }]);

    player.stop();
    reconnect.start();
    expect(reconnect.getState()!.G.v1.finalGuess?.guesses).toHaveLength(1);
    (partner ?? reconnect).moves.submitGuess('boy_student', secondGuess);
    expect(reconnect.getState()!.ctx.phase).toBe('match_end');
    expect(reconnect.getState()!.G.v1.winner).toBe(secondGuess === 'person' ? 'protagonist' : 'mastermind');
  } finally {
    player.stop();
    partner?.stop();
    reconnect.stop();
    director.stop();
  }
});

it('uses indistinguishable live and reconnect forms for single and dual roles in Rei', () => {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'final_guess' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      G.scriptOpen = { tragedySetId: 'another_horizon_revised' } as NonNullable<typeof G.scriptOpen>;
      G.v1.characters.doctor = { alive: true, locationId: 'hospital', tokens: createEmptyTokenBag() };
      G.v1.characters.boy_student = { alive: true, locationId: 'school', tokens: createEmptyTokenBag() };
      G.v1.castDefinitions = [
        { characterId: 'doctor', roleId: 'person' },
        { characterId: 'boy_student', roleId: 'person', backRoleId: 'key_person' },
      ];
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2, matchID: 'rei-paired' });
  const director = makeClient('0');
  const player = makeClient('1');
  const reconnect = makeClient('1');
  director.start();
  player.start();
  try {
    const expected = [{ charId: 'doctor', requiresDualGuess: true }, { charId: 'boy_student', requiresDualGuess: true }];
    expect(player.getState()!.G.v1.finalGuess?.targets).toEqual(expected);
    player.moves.submitGuess('doctor', 'person');
    player.moves.submitGuess('boy_student', 'person');
    expect(player.getState()!.G.v1.finalGuess?.guesses).toEqual([]);
    player.moves.submitGuess('doctor', { frontRoleId: 'person', backRoleId: 'person' });
    player.stop();
    reconnect.start();
    expect(reconnect.getState()!.G.v1.finalGuess?.targets).toEqual(expected);
    expect(reconnect.getState()!.G.v1.finalGuess?.guesses[0]).toMatchObject({ charId: 'doctor', correct: true });
    reconnect.moves.submitGuess('boy_student', { frontRoleId: 'person', backRoleId: 'key_person' });
    expect(director.getState()!.G.v1.winner).toBe('protagonist');
  } finally {
    player.stop();
    reconnect.stop();
    director.stop();
  }
});
