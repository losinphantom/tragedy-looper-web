import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

type IncidentOptions = {
  type: 'hospital_incident' | 'murder' | 'increasing_unease' | 'faraway_murder';
  culprit?: 'girl_student' | 'boy_student';
  paranoiaThresholdMet?: boolean;
  boyAtPrintedLimit?: boolean;
  hospitalIntrigue?: number;
  hospitalHasPair?: boolean;
  automatic?: boolean;
  farawayTargets?: 0 | 1 | 2;
  guardPatient?: boolean;
  patientIsKeyPerson?: boolean;
};

function openIncident({
  type, culprit = 'girl_student', paranoiaThresholdMet = true, hospitalIntrigue = 0,
  boyAtPrintedLimit = paranoiaThresholdMet,
  hospitalHasPair = type === 'hospital_incident', automatic = true, farawayTargets = 0,
  guardPatient = false, patientIsKeyPerson = false,
}: IncidentOptions) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'goodwill_window' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = 'first_steps';
      G.scriptOpen = {
        tragedySetId, loops: 3, daysPerLoop: 4, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: [{ day: 2, incidentId: type }],
      };
      G.maxLoops = 3;
      G.daysPerLoop = 4;
      G.day = 2;
      G.v1.settings.playerCount = 2;
      G.v1.leader = '1';
      G.v1.settings.autoResolve = automatic;
      G.v1.characters = {
        girl_student: { locationId: 'school', alive: true, tokens: { ...createEmptyTokenBag(), paranoia: paranoiaThresholdMet ? 3 : 1 } },
        boy_student: { locationId: hospitalHasPair ? 'hospital' : 'shrine', alive: true, tokens: { ...createEmptyTokenBag(), paranoia: boyAtPrintedLimit ? 2 : 1 } },
        patient: {
          locationId: 'hospital', alive: true,
          tokens: { ...createEmptyTokenBag(), intrigue: farawayTargets >= 1 ? 2 : 0, guard: guardPatient ? 1 : 0 },
        },
        office_worker: {
          locationId: 'city', alive: true,
          tokens: { ...createEmptyTokenBag(), intrigue: farawayTargets === 2 ? 3 : 0 },
        },
      };
      G.v1.locations.hospital = { tokens: { ...createEmptyTokenBag(), intrigue: hospitalIntrigue } };
      G.v1.scheduledIncidents = [{ day: 2, incidentId: type }];
      G.v1.incidentCulprits = { [`2_${type}`]: culprit };
      if (type === 'faraway_murder') {
        G.v1.characters.police_officer = {
          locationId: 'city', alive: false, tokens: { ...createEmptyTokenBag(), intrigue: 3 },
        };
        if (patientIsKeyPerson) G.v1.hiddenRoles.patient = 'key_person';
      }
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, [], G.v1.hiddenRoles, G.v1.scheduledIncidents);
      return G;
    },
  };
  const multiplayer = Local();
  const connect = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = connect('0');
  const player = connect('1');
  const reconnect = connect('1');
  director.start();
  player.start();
  const state = () => player.getState()!;
  if (!automatic) {
    expect(state().ctx.phase).toBe('goodwill_window');
    player.moves.advancePhase();
  }
  const resume = () => {
    player.stop();
    reconnect.start();
    return reconnect.getState()!;
  };
  return { director, player, state, resume, close: () => { director.stop(); player.stop(); reconnect.stop(); } };
}

function expectNightAfterRuling(room: ReturnType<typeof openIncident>) {
  const state = room.state();
  expect(state.ctx.phase).toBe('day_end');
  expect(state.G.v1.pendingInteractions).toEqual([]);
  expect(state.G.v1.incidentCulprits).toEqual({});
  expect(room.director.getState()!.G.v1.pendingIncidents).toEqual([]);
  expect(state.log.some(entry => entry.action.payload.type === 'confirmIncidentsComplete')).toBe(false);
  const reconnected = room.resume();
  expect(reconnected.ctx.phase).toBe('day_end');
  expect(reconnected.G).toEqual(state.G);
  expect(reconnected.log).toEqual(state.log);
}

function expectAutomaticOutcome(room: ReturnType<typeof openIncident>, occurred: boolean) {
  const state = room.state();
  const facts = state.G.v1.timeline.facts.filter(fact => fact.type === 'incident_resolved');
  expect(facts).toHaveLength(1);
  expect(facts[0].actor).toBeNull();
  expect(facts[0].payload).toMatchObject({ outcome: occurred ? 'incident_triggered' : 'incident_not_triggered' });
  expect(state.G.v1.loopState.triggeredIncidents).toEqual(occurred ? [2] : []);
  expect(room.director.getState()!.G.v1.loopState.incidentHistory).toHaveLength(occurred ? 1 : 0);
  expect(state.G.v1.pendingInteractions.some(item => item.kind === 'incident_resolution')).toBe(false);
  expect(room.director.getState()!.G.v1.pendingIncidents).toEqual([]);
  expect(state.G.v1.incidentCulprits).toEqual({});
  expect(state.G.v1.loopState.incidentHistory.every(entry => entry.culpritId === '')).toBe(true);
  expect(state.log?.some(entry => (entry.action.payload as { type?: string }).type === 'resolveIncident')).toBeFalsy();
  return state;
}

// Simplified snapshots of the published no-choice rule, not imported copies of Prevailing Secrecy.
it.each([
  [false, 2], [true, 0], [true, 1], [true, 2],
] as const)('settles the Hospital Incident with no confirmation (trigger: %s, intrigue: %s)', (paranoiaThresholdMet, hospitalIntrigue) => {
  const room = openIncident({ type: 'hospital_incident', paranoiaThresholdMet, hospitalIntrigue });
  try {
    const state = expectAutomaticOutcome(room, paranoiaThresholdMet);
    const deaths = paranoiaThresholdMet && hospitalIntrigue > 0;
    expect(state.ctx.phase).toBe(deaths && hospitalIntrigue === 2 ? 'time_spiral' : 'day_end');
    expect(state.G.v1.characters.patient.alive).toBe(!deaths);
    expect(state.G.v1.characters.boy_student.alive).toBe(!deaths);
    expect(state.G.v1.characters.girl_student.alive).toBe(true);
    expect(state.G.v1.characters.office_worker.alive).toBe(true);
    const resumed = room.resume();
    expect(resumed.ctx.phase).toBe(state.ctx.phase);
    expect(resumed.G).toEqual(state.G);
  } finally { room.close(); }
});

it.each(['hospital_incident', 'murder'] as const)('publishes the same %s result for different hidden culprits', type => {
  const opts = { type, hospitalIntrigue: 1 };
  const a = openIncident({ ...opts, culprit: 'girl_student' });
  const b = openIncident({ ...opts, culprit: 'boy_student' });
  try {
    const beforeA = expectAutomaticOutcome(a, true);
    const beforeB = expectAutomaticOutcome(b, true);
    expect(beforeA.G).toEqual(beforeB.G);
    expect(a.resume().G).toEqual(b.resume().G);
  } finally { a.close(); b.close(); }
});

it('settles a no-victim Murder from public topology even if the incident did not occur', () => {
  const room = openIncident({ type: 'murder', paranoiaThresholdMet: false });
  try {
    const state = expectAutomaticOutcome(room, false);
    expect(state.ctx.phase).toBe('day_end');
    expect(Object.values(state.G.v1.characters).every(c => c.alive)).toBe(true);
  } finally { room.close(); }
});

it('keeps the same wait if anyone could choose a victim, even if the actual culprit is alone', () => {
  const a = openIncident({ type: 'murder', culprit: 'girl_student', hospitalHasPair: true });
  const b = openIncident({ type: 'murder', culprit: 'boy_student', hospitalHasPair: true });
  try {
    expect(a.state().ctx.phase).toBe('incidents');
    expect(b.state().ctx.phase).toBe('incidents');
    expect(a.state().G).toEqual(b.state().G);
    const before = b.director.getState()!._stateID;
    b.director.moves.resolveIncident('2_murder', true);
    expect(b.director.getState()!._stateID).toBe(before);
    b.director.moves.resolveIncident('2_murder', true, { target: 'patient' });
    expect(b.state().G.v1.characters.patient.alive).toBe(false);
    a.director.moves.resolveIncident('2_murder', true);
    expect(a.state().G.v1.characters.patient.alive).toBe(true);
  } finally { a.close(); b.close(); }
});

it('leaves manual Hospital Incident settlement alone', () => {
  const room = openIncident({ type: 'hospital_incident', hospitalIntrigue: 1, automatic: false });
  try {
    expect(room.state().ctx.phase).toBe('incidents');
    expect(room.state().G.v1.characters.patient.alive).toBe(true);
    room.director.moves.resolveIncident('2_hospital_incident', true);
    expect(room.state().G.v1.characters.patient.alive).toBe(false);
    expect(room.state().ctx.phase).toBe('incidents');
  } finally { room.close(); }
});

it('skips a definite Increasing Unease miss equally for different secret culprits', () => {
  const opts = { type: 'increasing_unease', paranoiaThresholdMet: false } as const;
  const a = openIncident({ ...opts, culprit: 'girl_student' });
  const b = openIncident({ ...opts, culprit: 'boy_student' });
  try {
    const beforeA = expectAutomaticOutcome(a, false);
    const beforeB = expectAutomaticOutcome(b, false);
    expect(beforeA.ctx.phase).toBe('day_end');
    expect(beforeA.ctx.phase).toBe(beforeB.ctx.phase);
    expect(beforeA.G).toEqual(beforeB.G);
    expect(a.resume().G).toEqual(b.resume().G);
  } finally { a.close(); b.close(); }
});

it('keeps the same wait at the lowest printed limit and requires distinct targets if triggered', () => {
  const opts = { type: 'increasing_unease', paranoiaThresholdMet: false, boyAtPrintedLimit: true } as const;
  const misses = openIncident({ ...opts, culprit: 'girl_student' });
  const occurs = openIncident({ ...opts, culprit: 'boy_student' });
  try {
    expect(misses.state().ctx.phase).toBe('incidents');
    expect(occurs.state().ctx.phase).toBe('incidents');
    expect(misses.state().G).toEqual(occurs.state().G);

    const id = '2_increasing_unease';
    const before = occurs.director.getState()!._stateID;
    occurs.director.moves.resolveIncident(id, true);
    occurs.director.moves.resolveIncident(id, true, { paranoiaTarget: 'patient', intrigueTarget: 'patient' });
    expect(occurs.director.getState()!._stateID).toBe(before);

    occurs.director.moves.resolveIncident(id, true, { paranoiaTarget: 'patient', intrigueTarget: 'office_worker' });
    expect(occurs.state().G.v1.characters.patient.tokens.paranoia).toBe(2);
    expect(occurs.state().G.v1.characters.patient.tokens.intrigue).toBe(0);
    expect(occurs.state().G.v1.characters.office_worker.tokens.intrigue).toBe(1);
    expect(occurs.state().G.v1.loopState.triggeredIncidents).toEqual([2]);

    misses.director.moves.resolveIncident(id, false);
    expect(misses.state().G.v1.loopState.triggeredIncidents).toEqual([]);
    expect(misses.state().G.v1.characters.patient.tokens.paranoia).toBe(0);
    expectNightAfterRuling(misses);
    expectNightAfterRuling(occurs);
  } finally { misses.close(); occurs.close(); }
});

it('retains the manual Increasing Unease checkpoint below all limits', () => {
  const room = openIncident({ type: 'increasing_unease', paranoiaThresholdMet: false, automatic: false });
  try {
    expect(room.state().ctx.phase).toBe('incidents');
    room.director.moves.resolveIncident('2_increasing_unease', false);
    expect(room.state().ctx.phase).toBe('incidents');
    room.director.moves.confirmIncidentsComplete();
    expect(room.state().ctx.phase).toBe('day_end');
  } finally { room.close(); }
});

it.each([
  { farawayTargets: 0, paranoiaThresholdMet: true },
  { farawayTargets: 1, paranoiaThresholdMet: false },
  { farawayTargets: 1, paranoiaThresholdMet: true },
  { farawayTargets: 1, paranoiaThresholdMet: true, guardPatient: true },
  { farawayTargets: 1, paranoiaThresholdMet: true, patientIsKeyPerson: true },
] as const)('automatically resolves a fixed Faraway Murder result (%j)', options => {
  const a = openIncident({ ...options, type: 'faraway_murder', culprit: 'girl_student' });
  const b = openIncident({ ...options, type: 'faraway_murder', culprit: 'boy_student' });
  try {
    const occurred = options.paranoiaThresholdMet;
    const guarded = 'guardPatient' in options;
    const dies = occurred && options.farawayTargets > 0 && !guarded;
    const first = expectAutomaticOutcome(a, occurred);
    const second = expectAutomaticOutcome(b, occurred);
    expect(first.ctx.phase).toBe('patientIsKeyPerson' in options ? 'time_spiral' : 'day_end');
    expect(first.G.v1.characters.patient.alive).toBe(!dies);
    expect(first.G.v1.characters.patient.tokens.guard).toBe(0);
    expect(first.G.v1.characters.office_worker.alive).toBe(true);
    expect(first.G.v1.characters.police_officer.alive).toBe(false);
    const notice = first.G.v1.eventLogs.find(e => e.type === 'incident');
    expect(notice?.payload).toMatchObject({ outcome: occurred ? 'triggered' : 'not_triggered' });
    if (occurred && options.farawayTargets === 1) {
      expect(notice?.payload).toMatchObject({ targetId: 'patient' });
    } else {
      expect(notice?.payload).not.toHaveProperty('targetId');
    }
    expect(second.G).toEqual(first.G);
    expect(a.resume().G).toEqual(first.G);
    expect(b.resume().G).toEqual(first.G);
  } finally { a.close(); b.close(); }
});

it('keeps the same Faraway Murder wait when choosing between two regions, even if the secret trigger missed', () => {
  const opts = { type: 'faraway_murder', farawayTargets: 2, paranoiaThresholdMet: false, boyAtPrintedLimit: true } as const;
  const misses = openIncident({ ...opts, culprit: 'girl_student' });
  const occurs = openIncident({ ...opts, culprit: 'boy_student' });
  try {
    expect(misses.state().ctx.phase).toBe('incidents');
    expect(occurs.state().ctx.phase).toBe('incidents');
    expect(misses.state().G).toEqual(occurs.state().G);
    expect(occurs.director.getState()!.G.v1.pendingIncidents[0].targetSlots[0].eligibleCharacterIds)
      .toEqual(['patient', 'office_worker']);

    const id = '2_faraway_murder';
    const before = occurs.director.getState()!._stateID;
    occurs.director.moves.resolveIncident(id, true);
    occurs.director.moves.resolveIncident(id, true, { target: 'police_officer' });
    expect(occurs.director.getState()!._stateID).toBe(before);
    occurs.director.moves.resolveIncident(id, true, { target: 'office_worker' });
    expect(occurs.state().G.v1.characters.patient.alive).toBe(true);
    expect(occurs.state().G.v1.characters.office_worker.alive).toBe(false);
    misses.director.moves.resolveIncident(id, false);
    expect(misses.state().G.v1.characters.office_worker.alive).toBe(true);
    expectNightAfterRuling(misses);
    expectNightAfterRuling(occurs);
  } finally { misses.close(); occurs.close(); }
});

it('leaves the sandbox Faraway Murder ruling manual with a single target', () => {
  const room = openIncident({ type: 'faraway_murder', farawayTargets: 1, automatic: false });
  try {
    expect(room.state().ctx.phase).toBe('incidents');
    expect(room.state().G.v1.characters.patient.alive).toBe(true);
    room.director.moves.resolveIncident('2_faraway_murder', true, { target: 'patient' });
    expect(room.state().G.v1.characters.patient.alive).toBe(false);
    expect(room.state().ctx.phase).toBe('incidents');
  } finally { room.close(); }
});
