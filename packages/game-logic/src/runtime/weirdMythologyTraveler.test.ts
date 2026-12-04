import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { autoResolve } from '../engine/autoResolve';
import { configureExForSet } from '../rules/incidentEx';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const abilityId = 'wm_time_traveler_last_day_loss:doctor';

function openNight(autoResolve: boolean, day: number, goodwill: number, role = 'time_traveler') {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'incidents' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = 'weird_mythology';
      G.scriptOpen = {
        tragedySetId, loops: 3, daysPerLoop: 4, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: [],
      };
      G.day = day;
      G.maxLoops = 3;
      G.daysPerLoop = 4;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = autoResolve;
      G.v1.characters = {
        doctor: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), goodwill } },
      };
      G.v1.locations.hospital = { tokens: createEmptyTokenBag() };
      G.v1.hiddenRoles = { doctor: role };
      G.v1.activePlots = ['great_race_of_yith'];
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, G.v1.activePlots, G.v1.hiddenRoles, []);
      configureExForSet(G, tragedySetId);
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = makeClient('0');
  const leader = makeClient('1');
  const reconnect = makeClient('1');
  director.start();
  leader.start();
  if (!autoResolve) director.moves.confirmIncidentsComplete();
  expect(leader.getState()!.ctx.phase).toBe('day_end');
  return {
    director, leader, reconnect,
    privateState: () => director.getState()!,
    stop: () => { director.stop(); leader.stop(); reconnect.stop(); },
  };
}

function publicSnapshot(client: ReturnType<typeof openNight>['leader']) {
  const state = client.getState()!;
  return JSON.parse(JSON.stringify({
    G: state.G, phase: state.ctx.phase, id: state._stateID, log: state.log,
  }, (key, value) => /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value));
}

it.each([false, true])('offers genuine last-day loss only to the Mastermind (auto: %s)', automatic => {
  const { director, leader, reconnect, privateState, stop } = openNight(automatic, 4, 2);
  try {
    expect(privateState().G.v1.pendingAbilities).toEqual([
      expect.objectContaining({ id: abilityId, mandatory: false, targetSlots: [] }),
    ]);
    const sandbox = structuredClone(privateState().G);
    expect(autoResolve(sandbox, 'day_end').pendingInputs).toEqual([
      expect.objectContaining({ ruleId: 'wm_time_traveler_last_day_loss' }),
    ]);
    expect(sandbox.v1.loopLost).toBe(false);
    const before = privateState()._stateID;
    leader.moves.confirmAbility(abilityId);
    expect(privateState()._stateID).toBe(before);
    expect(leader.getState()!.G.v1.pendingAbilities).toEqual([]);
    director.moves.confirmAbility(abilityId);
    expect(leader.getState()!.ctx.phase).toBe('loop_end_check');
    expect(leader.getState()!.G.loopIndex).toBe(1);
    expect(leader.getState()!.G.v1.winner).toBeUndefined();
    expect(privateState().G.fullLog.join('\n')).toContain('时间旅者');
    const live = publicSnapshot(leader);
    expect(JSON.stringify(live)).not.toMatch(/时间旅者|time_traveler/);
    leader.stop();
    reconnect.start();
    expect(publicSnapshot(reconnect)).toEqual(live);
  } finally {
    stop();
  }
});

it.each([false, true])('passing is indistinguishable from an ineligible identity (auto: %s)', automatic => {
  const eligible = openNight(automatic, 4, 2);
  const ineligible = openNight(automatic, 4, 2, 'person');
  try {
    expect(eligible.privateState().G.v1.pendingAbilities).toHaveLength(1);
    expect(ineligible.privateState().G.v1.pendingAbilities).toEqual([]);
    expect(publicSnapshot(eligible.leader)).toEqual(publicSnapshot(ineligible.leader));
    for (const room of [eligible, ineligible]) {
      room.director.moves.advancePhase();
      expect(room.leader.getState()!.ctx.phase).toBe('loop_end_check');
      expect(room.leader.getState()!.G.v1.winner).toBe('protagonist');
      const live = publicSnapshot(room.leader);
      room.leader.stop();
      room.reconnect.start();
      expect(publicSnapshot(room.reconnect)).toEqual(live);
    }
    expect(publicSnapshot(eligible.reconnect)).toEqual(publicSnapshot(ineligible.reconnect));
  } finally {
    eligible.stop();
    ineligible.stop();
  }
});

it.each([{ day: 3, goodwill: 2 }, { day: 4, goodwill: 3 }])(
  'has no private option on day $day with $goodwill Goodwill', ({ day, goodwill }) => {
    const room = openNight(true, day, goodwill);
    try {
      const before = room.privateState()._stateID;
      expect(room.privateState().G.v1.pendingAbilities).toEqual([]);
      room.director.moves.confirmAbility(abilityId);
      expect(room.privateState()._stateID).toBe(before);
    } finally {
      room.stop();
    }
  },
);

it('revalidates Goodwill at confirmation before accepting a previously queued move', () => {
  const room = openNight(false, 4, 2);
  try {
    expect(room.privateState().G.v1.pendingAbilities).toHaveLength(1);
    room.director.moves.modifyToken('doctor', 'goodwill', 1);
    expect(room.privateState().G.v1.characters.doctor.tokens.goodwill).toBe(3);
    const before = room.privateState()._stateID;
    room.director.moves.confirmAbility(abilityId);
    expect(room.privateState()._stateID).toBe(before);
    room.director.moves.advancePhase();
    expect(room.leader.getState()!.G.v1.winner).toBe('protagonist');
  } finally {
    room.stop();
  }
});
