import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

function openMatch(ex = 1, day = 1, autoResolve = false) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === (day === 1 ? 'time_spiral' : 'day_start') },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = 'weird_mythology';
      G.scriptOpen = {
        tragedySetId, loops: 3, daysPerLoop: 4, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: [],
      };
      G.loopIndex = 1;
      G.day = day - 1;
      G.maxLoops = 3;
      G.daysPerLoop = 4;
      G.v1.settings.playerCount = 3;
      G.v1.settings.autoResolve = autoResolve;
      G.v1.leader = '1';
      G.v1.hiddenRoles = { doctor: 'cultist' };
      G.v1.characters = {
        doctor: { alive: true, locationId: 'hospital', tokens: createEmptyTokenBag() },
        boy_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
      };
      G.v1.locations = {
        hospital: { tokens: createEmptyTokenBag() },
        school: { tokens: createEmptyTokenBag() },
      };
      configureExForSet(G, tragedySetId);
      G.v1.ex.gauge = ex;
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 3 });
  const director = makeClient('0');
  const leader = makeClient('1');
  const other = makeClient('2');
  const reconnect = makeClient('1');
  [director, leader, other].forEach(client => client.start());
  if (day === 1) director.moves.advancePhase();
  const pending = () => leader.getState()!.G.v1.pendingInteractions.find(item => item.kind === 'spell_of_sympathy');
  return {
    director, leader, other, reconnect, pending,
    stop: () => [director, leader, other, reconnect].forEach(client => client.stop()),
  };
}

it.each([false, true])('waits for the Leader and gives Goodwill to their exact target (automatic: %s)', auto => {
  const { director, leader, other, reconnect, pending, stop } = openMatch(1, 1, auto);
  try {
    const state = () => other.getState()!;
    expect(state().G.v1.ex.gauge).toBe(1);
    expect(state().G.v1.characters.doctor.tokens.goodwill).toBe(0);
    expect(state().G.v1.characters.boy_student.tokens.goodwill).toBe(0);
    expect(pending()).toMatchObject({ actorSeat: '1', blocking: true, phase: 'day_start' });
    expect(state().G.v1.hiddenRoles).toEqual({});
    expect(state().G.v1.pendingInteractions).toEqual(leader.getState()!.G.v1.pendingInteractions);
    const id = pending()!.id;
    const before = director.getState()!._stateID;
    director.moves.advancePhase();
    director.moves.chooseSpellOfSympathy(id, 'doctor');
    other.moves.chooseSpellOfSympathy(id, null);
    leader.moves.chooseSpellOfSympathy(id, 'girl_student');
    leader.moves.chooseSpellOfSympathy('old-loop', 'doctor');
    leader.moves.chooseSpellOfSympathy(id);
    expect(director.getState()!._stateID).toBe(before);
    expect(state().ctx.phase).toBe('day_start');

    leader.stop();
    reconnect.start();
    expect(reconnect.getState()!.G.v1.pendingInteractions).toEqual(state().G.v1.pendingInteractions);
    reconnect.moves.chooseSpellOfSympathy(id, 'boy_student');
    expect(state().G.v1.characters.boy_student.tokens.goodwill).toBe(2);
    expect(state().G.v1.characters.doctor.tokens.goodwill).toBe(0);
    expect(state().G.v1.pendingInteractions).toEqual([]);
    const after = director.getState()!._stateID;
    reconnect.moves.chooseSpellOfSympathy(id, 'doctor');
    expect(director.getState()!._stateID).toBe(after);
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('mastermind_plan');
  } finally {
    stop();
  }
});

it('allows the Leader to pass and continue without adding any counters', () => {
  const { director, leader, pending, stop } = openMatch();
  try {
    leader.moves.chooseSpellOfSympathy(pending()!.id, null);
    expect(pending()).toBeUndefined();
    expect(Object.values(leader.getState()!.G.v1.characters).every(c => c.tokens.goodwill === 0)).toBe(true);
    director.moves.advancePhase();
    expect(leader.getState()!.ctx.phase).toBe('mastermind_plan');
  } finally {
    stop();
  }
});

it.each([{ ex: 0, day: 1 }, { ex: 1, day: 2 }])('offers no choice at Ex $ex on Day $day', ({ ex, day }) => {
  const { director, leader, pending, stop } = openMatch(ex, day);
  try {
    expect(pending()).toBeUndefined();
    expect(Object.values(leader.getState()!.G.v1.characters).every(c => c.tokens.goodwill === 0)).toBe(true);
    director.moves.advancePhase();
    expect(leader.getState()!.ctx.phase).toBe('mastermind_plan');
  } finally {
    stop();
  }
});

it('follows the actual Leader and refuses a target that is no longer alive', () => {
  const { director, leader, other, pending, stop } = openMatch();
  try {
    const id = pending()!.id;
    director.moves.setLeader('2');
    director.moves.killCharacter('doctor');
    expect(pending()?.actorSeat).toBe('2');
    const before = director.getState()!._stateID;
    leader.moves.chooseSpellOfSympathy(id, 'boy_student');
    other.moves.chooseSpellOfSympathy(id, 'doctor');
    expect(director.getState()!._stateID).toBe(before);
    other.moves.chooseSpellOfSympathy(id, 'boy_student');
    expect(leader.getState()!.G.v1.characters.boy_student.tokens.goodwill).toBe(2);
    expect(pending()).toBeUndefined();
  } finally {
    stop();
  }
});
