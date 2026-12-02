import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

function playNight(hasPrivateChoice: boolean) {
  const matchID = hasPrivateChoice ? 'night-choice' : 'night-no-choice';
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'day_end' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      G.day = 1;
      G.daysPerLoop = 4;
      G.v1.settings.playerCount = 2;
      G.v1.characters = {
        boy_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
        girl_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), intrigue: 2 } },
      };
      G.v1.hiddenRoles = { boy_student: hasPrivateChoice ? 'killer' : 'person', girl_student: 'key_person' };
      if (hasPrivateChoice) {
        G.v1.activeRuleDefinitions = [{
          ruleId: 'killer_day_end_key_person', timing: 'day_end', mandatory: false,
          characterId: 'boy_student', source: 'role:killer',
        }];
      }
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, matchID, playerID, numPlayers: 2 });
  const reader = makeClient('1');
  const director = makeClient('0');
  director.start();
  reader.start();

  const snapshot = (client: typeof reader) => {
    const state = client.getState()!;
    // Absolute timestamps are not stable when independent matches run.
    return JSON.parse(JSON.stringify({
      G: state.G, ctx: state.ctx, stateID: state._stateID, log: state.log,
    }, (key, value) => /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value));
  };

  try {
    expect(reader.getState()!.ctx.phase).toBe('day_end');
    const choices = director.getState()!.G.v1.pendingAbilities;
    expect(choices).toHaveLength(hasPrivateChoice ? 1 : 0);
    const during = snapshot(reader);
    const before = reader.getState()!.log.length;
    director.moves.advancePhase();
    expect(reader.getState()!.ctx.phase).toBe('day_start');
    expect(reader.getState()!.log.slice(before)
      .filter(entry => entry.action.type === 'MAKE_MOVE').map(entry => entry.action.payload.type))
      .toEqual(['advancePhase']);
    const live = snapshot(reader);
    reader.stop();
    const reconnect = makeClient('1');
    reconnect.start();
    try {
      return { during, live, reconnected: snapshot(reconnect) };
    } finally {
      reconnect.stop();
    }
  } finally {
    reader.stop();
    director.stop();
  }
}

it('does not reveal whether a passed night had a private optional choice, live or on reconnect', () => {
  const noChoice = playNight(false);
  const passed = playNight(true);
  expect(passed).toEqual(noChoice);
  expect(passed.live).toEqual(passed.reconnected);
});
