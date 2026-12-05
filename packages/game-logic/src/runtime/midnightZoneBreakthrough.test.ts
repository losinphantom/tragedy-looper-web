import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const sourceId = '1_breaking_the_board';
function openBreakthrough({
  culprit = 'boy_student', districtIntrigue = 2, doctorIntrigue = 2, trigger = true,
  extra = false, automatic = true,
}: {
  culprit?: 'boy_student' | 'girl_student';
  districtIntrigue?: number;
  doctorIntrigue?: number;
  trigger?: boolean;
  extra?: boolean;
  automatic?: boolean;
} = {}) {
  const tragedySetId = 'midnight_zone';
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'incidents' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      G.day = G.daysPerLoop = 1;
      G.maxLoops = 2;
      G.v1.settings.autoResolve = automatic;
      G.v1.settings.playerCount = 3;
      G.v1.leader = '1';
      G.v1.scheduledIncidents = [{ day: 1, incidentId: 'breaking_the_board' }];
      G.v1.incidentCulprits = { [sourceId]: culprit };
      if (extra) {
        G.v1.scheduledIncidents.push({ day: 1, incidentId: 'suicide' });
        G.v1.incidentCulprits['1_suicide'] = 'doctor';
      }
      G.scriptOpen = {
        tragedySetId, loops: 2, daysPerLoop: 1, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: G.v1.scheduledIncidents,
      };
      G.v1.characters = {
        doctor: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), intrigue: doctorIntrigue } },
        boy_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), paranoia: trigger ? 2 : 1 } },
        girl_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), paranoia: 3 } },
        office_worker: { alive: false, locationId: 'city', tokens: { ...createEmptyTokenBag(), intrigue: 2 } },
      };
      for (const id of ['school', 'city', 'hospital', 'shrine']) {
        G.v1.locations[id] = { tokens: { ...createEmptyTokenBag(), intrigue: id === 'shrine' ? districtIntrigue : 0 } };
      }
      G.v1.activePlots = ['the_sealed_item_mz'];
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, G.v1.activePlots, G.v1.hiddenRoles, G.v1.scheduledIncidents);
      return G;
    },
  };

  const multiplayer = Local();
  const connect = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 3 });
  const director = connect('0');
  const leader = connect('1');
  const other = connect('2');
  const reconnect = connect('1');
  [director, leader, other].forEach(client => client.start());
  const state = () => other.getState()!;
  const pending = () => state().G.v1.pendingInteractions.find(i => i.kind === 'breakthrough_choice');
  const snapshot = (client: typeof other = other) => {
    const { G, ctx, _stateID, log } = client.getState()!;
    return JSON.parse(JSON.stringify({ G, ctx, _stateID, log }, (key, value) =>
      /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value,
    ));
  };
  return {
    director, leader, other, reconnect, state, pending, snapshot,
    stop: () => [director, leader, other, reconnect].forEach(client => client.stop()),
  };
}

it.each(['shrine', 'doctor'])('lets only the active Leader remove Intrigue and determine the loop result (%s)', target => {
  const match = openBreakthrough({ extra: true, automatic: target === 'shrine' });
  const { director, leader, other, reconnect, state, pending, snapshot } = match;
  try {
    const before = director.getState()!._stateID;
    director.moves.resolveIncident(sourceId, true, { target: 'shrine' });
    expect(director.getState()!._stateID).toBe(before);
    director.moves.resolveIncident(sourceId, true);
    expect(pending()).toMatchObject({
      actorSeat: '1', blocking: true, phase: 'incidents', locationIds: expect.arrayContaining(['shrine']),
      targetIds: expect.arrayContaining(['doctor']),
    });
    expect(pending()?.targetIds).not.toContain('office_worker');
    expect(state().G.v1.incidentCulprits).toEqual({});
    expect(state().G.v1.loopState.incidentHistory).toMatchObject([{ incidentId: 'breaking_the_board', culpritId: '' }]);
    expect(state().G.v1.locations.shrine.tokens.intrigue).toBe(2);
    expect(state().G.v1.characters.doctor.tokens.intrigue).toBe(2);
    const id = pending()!.id;
    const awaiting = director.getState()!._stateID;
    director.moves.advancePhase();
    director.moves.confirmIncidentsComplete();
    director.moves.resolveIncident('1_suicide', false);
    director.moves.chooseBreakthroughTarget(id, 'shrine');
    other.moves.chooseBreakthroughTarget(id, 'shrine');
    leader.moves.chooseBreakthroughTarget(id, 'office_worker');
    leader.moves.chooseBreakthroughTarget('wrong-id', 'shrine');
    expect(director.getState()!._stateID).toBe(awaiting);

    const beforeReconnect = snapshot(leader);
    leader.stop();
    reconnect.start();
    expect(snapshot(reconnect)).toEqual(beforeReconnect);
    reconnect.moves.chooseBreakthroughTarget(id, target);
    expect(state().G.v1.locations.shrine.tokens.intrigue).toBe(target === 'shrine' ? 0 : 2);
    expect(state().G.v1.characters.doctor.tokens.intrigue).toBe(target === 'doctor' ? 0 : 2);
    expect(pending()).toBeUndefined();
    const settled = director.getState()!._stateID;
    reconnect.moves.chooseBreakthroughTarget(id, target);
    expect(director.getState()!._stateID).toBe(settled);
    expect(director.getState()!.G.v1.loopState.incidentHistory).toHaveLength(1);
    expect(director.getState()!.G.fullLog.filter(line => line.includes('[incident_resolve] mz_incident_breaking_the_board'))).toHaveLength(1);
    const effects = state().G.v1.timeline.facts.filter(fact => fact.source.id === 'chooseBreakthroughTarget');
    expect(effects).toHaveLength(1);
    expect(effects[0].payload).toMatchObject({ changes: [{ targetId: target, field: 'intrigue', delta: -2 }] });

    director.moves.resolveIncident('1_suicide', false);
    director.moves.confirmIncidentsComplete();
    expect(state().ctx.phase).toBe('day_end');
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('loop_end_check');
    expect(state().G.v1.winner).toBe(target === 'shrine' ? 'protagonist' : undefined);
    expect(state().G.loopIndex).toBe(target === 'shrine' ? 0 : 1);
  } finally { match.stop(); }
});

it('hands off a pending Breakthrough when the Leader changes and removes only what is present', () => {
  const match = openBreakthrough({ doctorIntrigue: 1 });
  const { director, leader, other, state, pending } = match;
  try {
    director.moves.resolveIncident(sourceId, true);
    const id = pending()!.id;
    director.moves.setLeader('2');
    expect(pending()?.actorSeat).toBe('2');
    const before = director.getState()!._stateID;
    leader.moves.chooseBreakthroughTarget(id, 'doctor');
    expect(director.getState()!._stateID).toBe(before);
    other.moves.chooseBreakthroughTarget(id, 'doctor');
    expect(state().G.v1.characters.doctor.tokens.intrigue).toBe(0);
    expect(state().G.v1.timeline.facts.find(fact => fact.source.id === 'chooseBreakthroughTarget')?.payload)
      .toMatchObject({ changes: [{ targetId: 'doctor', delta: -1 }] });
  } finally { match.stop(); }
});

it('does not open a Leader choice on a miss and leaves the board untouched', () => {
  const match = openBreakthrough({ trigger: false });
  try {
    const before = match.director.getState()!._stateID;
    match.director.moves.resolveIncident(sourceId, true);
    expect(match.director.getState()!._stateID).toBe(before);
    match.director.moves.resolveIncident(sourceId, false);
    expect(match.pending()).toBeUndefined();
    expect(match.state().G.v1.loopState.incidentHistory).toEqual([]);
    expect(match.state().G.v1.locations.shrine.tokens.intrigue).toBe(2);
  } finally { match.stop(); }
});

it('publishes identical live views for different secret culprits, including a choice with zero Intrigue', () => {
  const a = openBreakthrough({ culprit: 'boy_student' });
  const b = openBreakthrough({ culprit: 'girl_student' });
  try {
    expect(a.snapshot()).toEqual(b.snapshot());
    for (const room of [a, b]) room.director.moves.resolveIncident(sourceId, true);
    expect(a.snapshot()).toEqual(b.snapshot());
    for (const room of [a, b]) room.leader.moves.chooseBreakthroughTarget(room.pending()!.id, 'city');
    expect(a.snapshot()).toEqual(b.snapshot());
    expect(a.pending()).toBeUndefined();
    expect(a.state().G.v1.locations.city.tokens.intrigue).toBe(0);
  } finally { a.stop(); b.stop(); }
});
