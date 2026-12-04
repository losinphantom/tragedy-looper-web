import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

function openMatch(role: string, autoResolve: boolean, initialEx = 3) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'goodwill_window' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = 'weird_mythology';
      G.scriptOpen = {
        tragedySetId, loops: 3, daysPerLoop: 4, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: [],
      };
      G.day = 2;
      G.maxLoops = 3;
      G.daysPerLoop = 4;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = autoResolve;
      G.v1.leader = '1';
      G.v1.hiddenRoles = { boy_student: role, girl_student: 'key_person' };
      G.v1.characters = {
        boy_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), goodwill: 2 } },
        girl_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), paranoia: 1 } },
      };
      G.v1.locations.school = { tokens: createEmptyTokenBag() };
      configureExForSet(G, tragedySetId);
      G.v1.ex.gauge = initialEx;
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
  const state = () => leader.getState()!;
  const advanceToEndOfDay = () => {
    leader.moves.advancePhase();
    if (!autoResolve) {
      expect(state().ctx.phase).toBe('incidents');
      director.moves.confirmIncidentsComplete();
    }
    expect(state().ctx.phase).toBe('day_end');
    expect(state().G.day).toBe(2);
    director.moves.advancePhase();
  };
  return {
    director, leader, reconnect, state, advanceToEndOfDay,
    declare: () => leader.moves.declareAbility('boy_student', 'boy_student_gw1', { target: 'girl_student' }),
    stop: () => { director.stop(); leader.stop(); reconnect.stop(); },
  };
}

it.each([
  { role: 'cultist', autoResolve: false },
  { role: 'deep_one', autoResolve: true },
])('increments Ex on refusal and consumes the remaining loops after night ($role)', ({ role, autoResolve }) => {
  const match = openMatch(role, autoResolve);
  const { director, leader, reconnect, state } = match;
  try {
    match.declare();
    expect(state().G.v1.ex.gauge).toBe(3);
    const beforeRefusal = director.getState()!._stateID;
    director.moves.resolveAbility();
    expect(director.getState()!._stateID).toBe(beforeRefusal);
    director.moves.resolveAbility(false);
    expect(state().G.v1.ex.gauge).toBe(4);
    expect(state().ctx.phase).toBe('goodwill_window');
    expect(state().G.v1.characters.girl_student.tokens.paranoia).toBe(1);
    const once = director.getState()!._stateID;
    director.moves.resolveAbility(false);
    expect(director.getState()!._stateID).toBe(once);
    expect(state().G.v1.ex.gauge).toBe(4);
    expect(state().G.v1.hiddenRoles).toEqual({});

    match.advanceToEndOfDay();
    expect(state().ctx.phase).toBe('loop_end_check');
    expect(state().G.day).toBe(2);
    expect(state().G.loopIndex).toBe(1);
    expect(state().G.publicLog).toContain('💀 你们死了，轮回立即结束');
    director.moves.confirmLoopResult(undefined, 'next_loop');
    expect(state().G.maxLoops).toBe(3);
    director.moves.confirmLoopResult(undefined, 'final_guess');
    expect(state().G.maxLoops).toBe(1);
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('final_guess');
    expect(state().G.v1.winner).toBeUndefined();
    leader.stop();
    reconnect.start();
    expect(reconnect.getState()!.ctx.phase).toBe('final_guess');
  } finally {
    match.stop();
  }
});

it('routes to loop settlement when the gauge is already 4 on a non-final day', () => {
  const match = openMatch('key_person', false, 4);
  try {
    match.leader.moves.skipAllAbilities();
    match.advanceToEndOfDay();
    expect(match.state().ctx.phase).toBe('loop_end_check');
    expect(match.state().G.day).toBe(2);
  } finally {
    match.stop();
  }
});

it('does not charge Ex for an illegal refusal or an allowed ability, and continues to day 3', () => {
  const match = openMatch('key_person', false);
  try {
    match.declare();
    const before = match.director.getState()!._stateID;
    match.director.moves.resolveAbility(false);
    expect(match.director.getState()!._stateID).toBe(before);
    expect(match.state().G.v1.ex.gauge).toBe(3);
    match.director.moves.resolveAbility(true);
    expect(match.state().G.v1.characters.girl_student.tokens.paranoia).toBe(0);
    expect(match.state().G.v1.ex.gauge).toBe(3);
    match.advanceToEndOfDay();
    expect(match.state().ctx.phase).toBe('day_start');
    expect(match.state().G.day).toBe(3);
  } finally {
    match.stop();
  }
});

it('lets an optional refuser allow the ability without increasing Ex', () => {
  const match = openMatch('deep_one', true);
  try {
    match.declare();
    match.director.moves.resolveAbility(true);
    expect(match.state().G.v1.characters.girl_student.tokens.paranoia).toBe(0);
    expect(match.state().G.v1.ex.gauge).toBe(3);
    match.advanceToEndOfDay();
    expect(match.state().G.day).toBe(3);
    expect(match.state().ctx.phase).toBe('day_start');
  } finally {
    match.stop();
  }
});
