import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

function startMatch(atShrine: boolean, role: string, intrigue: number, withStudent = false) {
  const tragedySetId = 'weird_mythology';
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
      G.v1.ex.gauge = 2;
      G.day = 1;
      G.v1.settings.playerCount = 3;
      G.v1.hiddenRoles = { shrine_maiden: role };
      G.v1.characters = {
        shrine_maiden: {
          alive: true, locationId: atShrine ? 'shrine' : 'hospital',
          tokens: { ...createEmptyTokenBag(), goodwill: 3 },
        },
        ...(withStudent ? {
          boy_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), goodwill: 2 } },
          girl_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
        } : {}),
      };
      G.v1.locations.shrine = { tokens: { ...createEmptyTokenBag(), intrigue } };
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, matchID: 'spellcaster', playerID, numPlayers: 3 });
  const director = makeClient('0');
  const leader = makeClient('1');
  const observer = makeClient('2');
  const clients = [director, leader, observer];
  clients.forEach(client => client.start());
  return { director, leader, observer, makeClient, stop: () => clients.forEach(client => client.stop()) };
}

const publicRulesView = (client: ReturnType<typeof startMatch>['leader']) => {
  const state = client.getState()!;
  return {
    interaction: state.G.v1.goodwillInteraction,
    queue: state.G.v1.pendingInteractions,
    reveals: state.G.v1.loopState.revealedRoles,
    ex: state.G.v1.ex,
    timeline: state.G.v1.timeline,
    log: state.log,
  };
};

it('rejects Hospital declarations without revealing the role or changing public state', () => {
  const actual = startMatch(false, 'spellcaster', 1);
  const control = startMatch(false, 'person', 1);
  try {
    expect(actual.leader.getState()!.G.v1.goodwillInteraction.eligibleAbilities).toEqual([]);
    const before = actual.director.getState()!._stateID;
    actual.leader.moves.declareAbility('shrine_maiden', 'miko_gw3');
    actual.director.moves.resolveAbility(true);
    expect(actual.director.getState()!._stateID).toBe(before);
    expect(actual.director.getState()!.G.v1.locations.shrine.tokens.intrigue).toBe(1);
    expect(publicRulesView(actual.leader)).toEqual(publicRulesView(control.leader));
    expect(publicRulesView(actual.observer)).toEqual(publicRulesView(control.observer));
  } finally {
    actual.stop();
    control.stop();
  }
});

it.each([
  { increase: false, intrigue: 0, withStudent: false },
  { increase: true, intrigue: 0, withStudent: true },
  { increase: true, intrigue: 1, withStudent: false },
])('reveals after legal use and waits for the Leader ($increase, $intrigue)', ({ increase, intrigue, withStudent }) => {
  const room = startMatch(true, 'spellcaster', intrigue, withStudent);
  const control = startMatch(true, 'person', intrigue, withStudent);
  const { director, leader, observer } = room;
  const reconnected = room.makeClient('1');
  const G = () => director.getState()!.G;
  try {
    leader.moves.chooseSpellcasterEx(true);
    leader.moves.declareAbility('shrine_maiden', 'miko_gw3');
    control.leader.moves.declareAbility('shrine_maiden', 'miko_gw3');
    expect(publicRulesView(leader)).toEqual(publicRulesView(control.leader));
    expect(publicRulesView(observer)).toEqual(publicRulesView(control.observer));
    expect(G().v1.ex.gauge).toBe(2);

    director.moves.resolveAbility(true);
    control.director.moves.resolveAbility(true);
    expect(control.leader.getState()!.G.v1.goodwillInteraction.phase)
      .toBe(withStudent ? 'leader_choosing' : 'done');
    expect(control.leader.getState()!.G.v1.loopState.revealedRoles).toEqual({});
    expect(G().v1.locations.shrine.tokens.intrigue).toBe(0);
    reconnected.start();
    for (const client of [director, leader, observer, reconnected]) {
      const view = client.getState()!.G;
      expect(view.v1.loopState.revealedRoles.shrine_maiden).toBe('spellcaster');
      expect(view.v1.goodwillInteraction.phase).toBe('spellcaster_choice');
      expect(view.v1.pendingInteractions).toMatchObject([{ kind: 'goodwill', actorSeat: '1' }]);
      expect(view.v1.ex.gauge).toBe(2);
    }

    const waiting = director.getState()!._stateID;
    director.moves.chooseSpellcasterEx(true);
    observer.moves.chooseSpellcasterEx(true);
    leader.moves.chooseSpellcasterEx(undefined);
    leader.moves.skipAllAbilities();
    leader.moves.advancePhase();
    director.moves.advancePhase();
    expect(director.getState()!._stateID).toBe(waiting);
    leader.moves.chooseSpellcasterEx(increase);
    for (const client of [director, leader, observer]) {
      const view = client.getState()!.G;
      expect(view.v1.ex.gauge).toBe(increase ? 3 : 2);
      expect(view.v1.ex.changedThisLoop).toBe(increase);
      expect(view.v1.goodwillInteraction.phase).toBe(withStudent ? 'leader_choosing' : 'done');
    }
    const finished = director.getState()!._stateID;
    leader.moves.chooseSpellcasterEx(true);
    expect(director.getState()!._stateID).toBe(finished);
    if (withStudent) {
      leader.moves.declareAbility('boy_student', 'boy_student_gw1', { target: 'girl_student' });
      director.moves.resolveAbility(true);
      expect(G().v1.goodwillInteraction.phase).toBe('done');
      expect(G().v1.ex.gauge).toBe(3);
    }
  } finally {
    reconnected.stop();
    room.stop();
    control.stop();
  }
});
