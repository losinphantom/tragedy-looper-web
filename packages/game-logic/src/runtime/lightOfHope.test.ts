import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const sourceId = '1_light_of_hope';

function openMatch({ goodwill, hope, culprit = 'ai', dead = false, extraIncident = false, autoResolve = false }: {
  goodwill: number;
  hope: number;
  culprit?: 'ai' | 'boy_student';
  dead?: boolean;
  extraIncident?: boolean;
  autoResolve?: boolean;
}) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'incidents' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = 'last_liar';
      G.scriptOpen = {
        tragedySetId, loops: 3, daysPerLoop: 4, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: [],
      };
      G.day = 1;
      G.maxLoops = 3;
      G.daysPerLoop = 4;
      G.v1.settings.playerCount = 3;
      G.v1.settings.autoResolve = autoResolve;
      G.v1.leader = '1';
      G.v1.hiddenRoles = { ai: 'watcher', boy_student: 'brain' };
      G.v1.characters = {
        ai: { alive: !dead, locationId: 'city', tokens: { ...createEmptyTokenBag(), goodwill, hope } },
        boy_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), goodwill: 1, hope: 1 } },
        doctor: { alive: true, locationId: 'hospital', tokens: createEmptyTokenBag() },
        girl_student: { alive: false, locationId: 'school', tokens: createEmptyTokenBag() },
      };
      for (const id of ['city', 'hospital', 'school']) G.v1.locations[id] = { tokens: createEmptyTokenBag() };
      G.v1.scheduledIncidents = [{ day: 1, incidentId: 'light_of_hope' }];
      G.v1.incidentCulprits = { [sourceId]: culprit };
      if (extraIncident) {
        G.v1.scheduledIncidents.push({ day: 1, incidentId: 'murder' });
        G.v1.incidentCulprits['1_murder'] = 'doctor';
      }
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, [], G.v1.hiddenRoles, G.v1.scheduledIncidents);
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
  const state = () => other.getState()!;
  const pending = () => state().G.v1.pendingInteractions.find(item => item.kind === 'light_of_hope_choice');
  return {
    director, leader, other, reconnect, pending, state,
    stop: () => [director, leader, other, reconnect].forEach(client => client.stop()),
  };
}

it.each([
  { goodwill: 3, hope: 1, dead: false },
  { goodwill: 3, hope: 0, dead: false },
  { goodwill: 4, hope: 0, dead: true },
])('does not trigger for A.I. at $goodwill Goodwill plus $hope Hope (corpse: $dead)', args => {
  const { director, pending, state, stop } = openMatch(args);
  try {
    const before = director.getState()!._stateID;
    director.moves.resolveIncident(sourceId, true);
    expect(director.getState()!._stateID).toBe(before);
    director.moves.resolveIncident(sourceId, false);
    expect(state().G.publicLog.join('\n')).toContain('事件未发生');
    expect(pending()).toBeUndefined();
    expect(director.getState()!.G.v1.loopState.incidentHistory).toHaveLength(0);
  } finally {
    stop();
  }
});

it.each([false, true])('announces the occurrence, then waits for the Leader to place one Hope (auto: %s)', autoResolve => {
  const { director, leader, other, reconnect, pending, state, stop } = openMatch({ goodwill: 4, hope: 0, extraIncident: true, autoResolve });
  try {
    const before = director.getState()!._stateID;
    director.moves.resolveIncident(sourceId, true, { target: 'doctor' });
    expect(director.getState()!._stateID).toBe(before);
    director.moves.resolveIncident(sourceId, true);
    expect(state().G.publicLog.join('\n')).toContain('事件发生了');
    expect(pending()).toMatchObject({ actorSeat: '1', blocking: true, phase: 'incidents' });
    expect(state().G.v1.characters.doctor.tokens.hope).toBe(0);
    expect(state().G.v1.incidentCulprits).toEqual({});
    expect(state().G.v1.loopState.incidentHistory[0].culpritId).toBe('');
    const id = pending()!.id;
    const awaiting = director.getState()!._stateID;
    director.moves.confirmIncidentsComplete();
    director.moves.advancePhase();
    director.moves.resolveIncident('1_murder', false);
    director.moves.chooseLightOfHopeTarget(id, 'doctor');
    other.moves.chooseLightOfHopeTarget(id, 'doctor');
    leader.moves.chooseLightOfHopeTarget(id, 'girl_student');
    expect(director.getState()!._stateID).toBe(awaiting);

    leader.stop();
    reconnect.start();
    expect(reconnect.getState()!.G.v1.pendingInteractions).toEqual(state().G.v1.pendingInteractions);
    reconnect.moves.chooseLightOfHopeTarget(id, 'doctor');
    expect(state().G.v1.characters.doctor.tokens.hope).toBe(1);
    expect(state().G.v1.timeline.facts.find(fact =>
      fact.source.id === 'chooseLightOfHopeTarget')?.payload).toMatchObject({
      outcome: 'light_of_hope_applied',
      changes: [{ targetId: 'doctor', field: 'hope', delta: 1 }],
    });
    expect(state().G.v1.characters.ai.tokens.hope).toBe(0);
    expect(pending()).toBeUndefined();
    const settled = director.getState()!._stateID;
    reconnect.moves.chooseLightOfHopeTarget(id, 'boy_student');
    expect(director.getState()!._stateID).toBe(settled);
    expect(director.getState()!.G.v1.loopState.incidentHistory).toHaveLength(1);
    director.moves.resolveIncident('1_murder', false);
    director.moves.confirmIncidentsComplete();
    expect(state().ctx.phase).toBe('day_end');
  } finally {
    stop();
  }
});

it('does not reveal the hidden culprit, and still counts Hope for the ordinary culprit', () => {
  const a = openMatch({ goodwill: 4, hope: 0 });
  const b = openMatch({ goodwill: 4, hope: 0, culprit: 'boy_student' });
  try {
    for (const match of [a, b]) {
      match.director.moves.resolveIncident(sourceId, true);
      expect(match.pending()).toBeDefined();
    }
    expect(a.state().G).toEqual(b.state().G);
    expect(a.state().log).toEqual(b.state().log);
    for (const match of [a, b]) {
      match.leader.moves.chooseLightOfHopeTarget(match.pending()!.id, 'doctor');
    }
    expect(a.state().G).toEqual(b.state().G);
    expect(a.state().log).toEqual(b.state().log);
  } finally {
    a.stop();
    b.stop();
  }
});
