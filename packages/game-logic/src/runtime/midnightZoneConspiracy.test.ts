import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const incidentId = 'conspiracy_activity';
const sourceId = `2_${incidentId}`;

function openConspiracy({
  culprit = 'office_worker', intrigue = 2, paranoia = 0, solitary = false, compulsive = false, otherIntrigue = intrigue,
}: {
  culprit?: 'office_worker' | 'boy_student';
  intrigue?: number;
  paranoia?: number;
  solitary?: boolean;
  compulsive?: boolean;
  otherIntrigue?: number;
} = {}) {
  const tragedySetId = 'midnight_zone';
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'incidents' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      G.day = 2;
      G.daysPerLoop = 4;
      G.maxLoops = 3;
      G.v1.settings.autoResolve = true;
      G.v1.settings.playerCount = 2;
      G.v1.scheduledIncidents = [{ day: 2, incidentId }];
      G.scriptOpen = {
        tragedySetId, loops: 3, daysPerLoop: 4, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: G.v1.scheduledIncidents,
      };
      G.v1.characters = {
        office_worker: { alive: true, locationId: 'city', tokens: { ...createEmptyTokenBag(), intrigue, paranoia } },
        boy_student: {
          alive: true, locationId: solitary ? 'school' : 'city',
          tokens: { ...createEmptyTokenBag(), intrigue: otherIntrigue },
        },
        girl_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
        doctor: { alive: false, locationId: 'city', tokens: createEmptyTokenBag() },
      };
      for (const id of ['school', 'city', 'hospital', 'shrine']) {
        G.v1.locations[id] = { tokens: createEmptyTokenBag() };
      }
      G.v1.incidentCulprits = { [sourceId]: culprit };
      if (compulsive) G.v1.hiddenRoles[culprit] = 'compulsive';
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, [], G.v1.hiddenRoles, G.v1.scheduledIncidents);
      return G;
    },
  };

  const multiplayer = Local();
  const connect = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = connect('0');
  const protagonist = connect('1');
  const reconnected = connect('1');
  director.start();
  protagonist.start();

  const view = () => protagonist.getState()!;
  const readPublic = (client: typeof protagonist) => {
    const { G, ctx, log, _stateID } = client.getState()!;
    return JSON.parse(JSON.stringify({ G, ctx, log, _stateID }, (key, value) =>
      /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value,
    ));
  };

  return {
    director, view, culprit,
    publicView: () => readPublic(protagonist),
    resolve(triggered: boolean, selected?: Record<string, string>) {
      director.moves.resolveIncident(sourceId, triggered, selected);
    },
    resume() {
      protagonist.stop();
      reconnected.start();
      return readPublic(reconnected);
    },
    close() {
      director.stop();
      protagonist.stop();
      reconnected.stop();
    },
  };
}

function expectResolution(room: ReturnType<typeof openConspiracy>, occurred: boolean) {
  const { G } = room.view();
  const occurrences = room.director.getState()!.G.v1.loopState.incidentHistory;
  expect(occurrences).toHaveLength(occurred ? 1 : 0);
  if (occurred) expect(occurrences[0]).toMatchObject({ incidentId, culpritId: room.culprit });
  expect(G.v1.loopState.triggeredIncidents).toEqual(occurred ? [2] : []);
  const resolution = G.v1.timeline.facts.filter(fact => fact.type === 'incident_resolved');
  expect(resolution).toHaveLength(1);
  expect(resolution[0].payload).toMatchObject({ outcome: occurred ? 'incident_triggered' : 'incident_not_triggered' });
}

it('uses Intrigue instead of Paranoia without making private trigger status visible in the wait', () => {
  const opts = { intrigue: 1, paranoia: 2, otherIntrigue: 2 };
  const misses = openConspiracy({ ...opts, culprit: 'office_worker' });
  const occurs = openConspiracy({ ...opts, culprit: 'boy_student' });
  try {
    expect(misses.view().ctx.phase).toBe('incidents');
    expect(occurs.view().ctx.phase).toBe('incidents');
    expect(misses.publicView()).toEqual(occurs.publicView());
    const before = misses.director.getState()!._stateID;
    misses.resolve(true, { incidentChoice: 'missing_person', location: 'city' });
    expect(misses.director.getState()!._stateID).toBe(before);
    misses.resolve(false);
    expectResolution(misses, false);
    occurs.resolve(true, { incidentChoice: 'missing_person', location: 'city' });
    expectResolution(occurs, true);
    expect(occurs.view().G.v1.locations.city.tokens.intrigue).toBe(1);
  } finally { misses.close(); occurs.close(); }
});

it('validates just the selected Missing Person branch and the culprit’s legal destination', () => {
  const room = openConspiracy();
  try {
    const before = room.director.getState()!._stateID;
    room.resolve(false);
    room.resolve(true, { location: 'hospital' });
    room.resolve(true, { incidentChoice: 'missing_person' });
    room.resolve(true, { incidentChoice: 'missing_person', location: 'school' });
    room.resolve(true, { incidentChoice: 'missing_person', location: 'hospital', target: 'boy_student' });
    expect(room.director.getState()!._stateID).toBe(before);
    room.resolve(true, { incidentChoice: 'missing_person', location: 'hospital' });
    expectResolution(room, true);
    const { G } = room.view();
    expect(G.v1.characters.office_worker.locationId).toBe('hospital');
    expect(G.v1.characters.boy_student.alive).toBe(true);
    expect(G.v1.locations.hospital.tokens.intrigue).toBe(1);
    expect(G.v1.locations.city.tokens.intrigue).toBe(0);
    const live = room.publicView();
    expect(room.resume()).toEqual(live);
  } finally { room.close(); }
});

it('validates just the selected Serial Murder branch and only kills another living local character', () => {
  const room = openConspiracy();
  try {
    const before = room.director.getState()!._stateID;
    for (const target of ['office_worker', 'doctor', 'girl_student']) {
      room.resolve(true, { incidentChoice: 'serial_murder', target });
    }
    room.resolve(true, { incidentChoice: 'serial_murder' });
    expect(room.director.getState()!._stateID).toBe(before);
    room.resolve(true, { incidentChoice: 'serial_murder', target: 'boy_student' });
    expectResolution(room, true);
    const { G } = room.view();
    expect(G.v1.characters.boy_student.alive).toBe(false);
    expect(G.v1.characters.office_worker.alive).toBe(true);
    expect(G.v1.locations.city.tokens.intrigue).toBe(0);
  } finally { room.close(); }
});

it('still allows the Serial Murder branch with no victim and honors the Compulsive override', () => {
  const room = openConspiracy({ intrigue: 0, compulsive: true, solitary: true });
  try {
    room.resolve(true, { incidentChoice: 'serial_murder' });
    expectResolution(room, true);
    expect(room.view().G.v1.characters.office_worker.alive).toBe(true);
    expect(room.view().G.v1.characters.boy_student.alive).toBe(true);
    expect(room.view().G.v1.characters.girl_student.alive).toBe(true);
  } finally { room.close(); }
});

it('does not reveal a stationary culprit during the Missing Person branch, including reconnect', () => {
  const a = openConspiracy({ culprit: 'office_worker' });
  const b = openConspiracy({ culprit: 'boy_student' });
  try {
    for (const room of [a, b]) {
      room.resolve(true, { incidentChoice: 'missing_person', location: 'city' });
      expectResolution(room, true);
      expect(room.view().G.publicLog.some(line => line.includes('被移动到'))).toBe(false);
      expect(room.view().G.v1.locations.city.tokens.intrigue).toBe(1);
    }
    expect(a.publicView()).toEqual(b.publicView());
    expect(a.resume()).toEqual(b.resume());
  } finally { a.close(); b.close(); }
});
