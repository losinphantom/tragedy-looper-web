import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import * as domain from '@tragedy/domain';
import { expect, it, vi } from 'vitest';
import { convertRawScript } from '../../../domain/src/modules/scriptConverter';
import { TragedyLooper } from '../game';
import { buildActiveRules, loadScript } from '../scriptLoader';
import { executeGoodwillAbility } from '../engine/goodwillResolver';

const hospital = 'hospital_incident';
const fake = 'forged_incident';
const fixture = (disguised: boolean, alias = hospital, extra = false): domain.ScriptDef => ({
  id: disguised ? 'private-fake-incident-regression' : 'private-ordinary-incident-regression',
  title: 'Midnight Zone incident regression',
  tragedySetId: 'midnight_zone',
  loops: 2,
  daysPerLoop: 3,
  specialRules: [],
  mainPlotId: 'the_sealed_item_mz',
  subplotIds: [],
  cast: [
    { characterId: 'boy_student', roleId: null },
    { characterId: 'doctor', roleId: null },
    { characterId: 'ai', roleId: 'brain' },
  ],
  incidents: [
    ...(extra ? [{ day: 1, incidentId: hospital, culpritCharacterId: 'doctor' }] : []),
    disguised
      ? { day: 1, incidentId: fake, publicIncidentId: alias, culpritCharacterId: 'boy_student' }
      : { day: 1, incidentId: hospital, culpritCharacterId: 'boy_student' },
  ],
});

function open(disguised: boolean, options: {
  school?: number; hospital?: number; city?: number; paranoia?: number; lobby?: boolean; extra?: boolean; alias?: string;
} = {}) {
  const script = fixture(disguised, options.alias, options.extra);
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === (options.lobby ? 'script_select' : 'incidents') },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      if (options.lobby) return G;
      const loaded = loadScript(script);
      G.day = 1;
      G.daysPerLoop = loaded.daysPerLoop;
      G.maxLoops = loaded.maxLoops;
      G.v1.settings.autoResolve = false;
      G.scriptOpen = loaded.scriptOpen;
      G.scriptSecret = loaded.scriptSecret;
      G.v1.scheduledIncidents = loaded.scheduledIncidents;
      G.v1.incidentCulprits = loaded.incidentCulprits;
      G.v1.locations = loaded.locations;
      G.v1.characters = loaded.characters;
      G.v1.hiddenRoles = loaded.hiddenRoles;
      G.v1.activePlots = loaded.activePlots;
      G.v1.activeRuleDefinitions = buildActiveRules(script.tragedySetId, loaded.activePlots, loaded.hiddenRoles, loaded.scheduledIncidents);
      G.v1.locations.school.tokens.intrigue = options.school ?? 0;
      G.v1.locations.hospital.tokens.intrigue = options.hospital ?? 0;
      G.v1.locations.city.tokens.intrigue = options.city ?? 0;
      // Start in the School, but now be in the City.
      G.v1.characters.boy_student.locationId = 'city';
      G.v1.characters.boy_student.tokens.paranoia = options.paranoia ?? 2;
      return G;
    },
  };
  const multiplayer = Local();
  const connect = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = connect('0');
  let leader = connect('1');
  director.start();
  leader.start();

  if (options.lobby) {
    const original = domain.getScriptById;
    const lookup = vi.spyOn(domain, 'getScriptById').mockImplementation(id => id === script.id
      ? { id, def: script, moduleId: 'midnight-zone', registrationPath: 'manual-transitional-entry', workflowStatus: 'manual-only-transitional' }
      : original(id));
    try {
      director.moves.selectScript(script.id);
      expect(director.getState()!.ctx.phase).toBe('lobby_wait');
    } finally { lookup.mockRestore(); }
  }
  return {
    director,
    state: () => leader.getState()!,
    snapshot: () => {
      const { G, ctx, _stateID, log } = leader.getState()!;
      return JSON.parse(JSON.stringify({ G, ctx, _stateID, log }, (key, value) =>
        /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value,
      ));
    },
    reconnect: () => {
      leader.stop();
      leader = connect('1');
      leader.start();
    },
    stop: () => { director.stop(); leader.stop(); },
  };
}

it('imports printed names from either source field without collapsing same-day Fake Incidents', () => {
  const scripted = convertRawScript({
    module: 'MOD_MIDNIGHT_ZONE',
    incidents: [
      { day: 1, incident: 'INC_FAKE_INCIDENT', culprit: 'CH_BOY_STUDENT' },
      { day: 1, incident: 'INC_FORGED_INCIDENT', publicIncident: 'INC_UPROAR', culprit: 'CH_DOCTOR' },
    ],
    scheduledEvents: [{ day: 1, event: 'INC_FORGED_INCIDENT', publicIncident: 'INC_HOSPITAL_INCIDENT' }],
  }, 'imported-fake-incident');
  const loaded = loadScript(scripted);
  expect(loaded.scriptOpen.incidentSchedule).toEqual([
    { day: 1, incidentId: hospital }, { day: 1, incidentId: 'riot' },
  ]);
  expect(loaded.scheduledIncidents.map(incident => incident.incidentId)).toEqual([fake, fake]);
  expect(loaded.incidentCulprits).toEqual({ ['1_' + fake]: 'boy_student', ['1_' + fake + '_1']: 'doctor' });
  const noDisguise = fixture(true);
  delete noDisguise.incidents[0].publicIncidentId;
  expect(loadScript(noDisguise).scriptOpen.incidentSchedule).toEqual([{ day: 1, incidentId: fake }]);
});

it('presents the same lobby state and reconnect as the actual advertised event', () => {
  const ordinary = open(false, { lobby: true });
  const masked = open(true, { lobby: true });
  try {
    expect(masked.snapshot()).toEqual(ordinary.snapshot());
    expect(JSON.stringify(masked.snapshot())).not.toMatch(/private-(fake|ordinary)-incident-regression/u);
    expect(masked.state().G.scriptOpen?.incidentSchedule).toEqual([{ day: 1, incidentId: hospital }]);
    expect(masked.director.getState()!.G.scriptSecret?.incidents[0].incidentId).toBe(fake);
    masked.reconnect();
    expect(masked.snapshot()).toEqual(ordinary.snapshot());
  } finally { ordinary.stop(); masked.stop(); }
});

it.each([true, false])('keeps state and logs equal before and after equivalent public results (%s)', triggered => {
  const options = { paranoia: triggered ? 2 : 1 };
  const ordinary = open(false, options);
  const masked = open(true, options);
  try {
    expect(masked.snapshot()).toEqual(ordinary.snapshot());
    expect(masked.state().G.v1.activeInteractionId).toBe('incident:1_' + hospital);
    masked.reconnect();
    expect(masked.snapshot()).toEqual(ordinary.snapshot());

    masked.director.moves.resolveIncident('1_' + fake, triggered);
    ordinary.director.moves.resolveIncident('1_' + hospital, triggered);
    expect(masked.snapshot()).toEqual(ordinary.snapshot());
    expect(JSON.stringify(masked.snapshot())).not.toContain(fake);
    if (triggered) {
      expect(masked.director.getState()!.G.v1.loopState.incidentHistory[0]).toMatchObject({ incidentId: fake });
      expect(masked.state().G.v1.loopState.incidentHistory[0]).toMatchObject({ incidentId: hospital, culpritId: '' });
    }
    masked.reconnect();
    expect(masked.snapshot()).toEqual(ordinary.snapshot());
  } finally { ordinary.stop(); masked.stop(); }
});

it('settles by the culprit’s starting location and distinguishes two same-day entries with one printed name', () => {
  const options = { school: 2, extra: true };
  const ordinary = open(false, options);
  const masked = open(true, options);
  try {
    expect(masked.snapshot()).toEqual(ordinary.snapshot());
    masked.director.moves.resolveIncident('1_' + hospital, false);
    ordinary.director.moves.resolveIncident('1_' + hospital, false);
    expect(masked.snapshot()).toEqual(ordinary.snapshot());
    expect(masked.state().G.v1.activeInteractionId).toBe('incident:1_' + hospital + '_1');

    ordinary.director.moves.resolveIncident('1_' + hospital + '_1', true);
    masked.director.moves.resolveIncident('1_' + fake, true);
    expect(masked.state().ctx.phase).toBe('loop_end_check');
    expect(ordinary.state().ctx.phase).toBe('incidents');
    expect(masked.director.getState()!.G.fullLog.join('\n')).toMatch(/伪造事件.*初始区域\(school\)/u);
    expect(masked.state().G.v1.loopState.incidentHistory).toMatchObject([{
      incidentId: hospital, occurrenceId: '1_' + hospital + '_1', culpritId: '',
    }]);
    expect(masked.state().G.v1.characters.doctor.alive).toBe(true);
    expect(JSON.stringify(masked.snapshot())).not.toMatch(/forged_incident|伪造事件/u);
    const resolved = masked.snapshot();
    masked.reconnect();
    expect(masked.snapshot()).toEqual(resolved);
  } finally { ordinary.stop(); masked.stop(); }
});

it.each([hospital, 'faraway_murder'])('A.I. borrows the printed effect only if Midnight Zone defines it (%s)', alias => {
  const room = open(true, { alias, hospital: 1, city: 2 });
  try {
    const G = structuredClone(room.director.getState()!.G);
    executeGoodwillAbility(G, 'ai', 'ai_gw3', { incidentChoice: `1:0:${alias}` });
    expect(G.v1.characters.doctor.alive).toBe(alias !== hospital);
    expect(G.v1.protagonistKilled).toBe(false);
    expect(G.v1.loopState.incidentHistory).toEqual([]);
    expect(G.publicLog.join('\n')).not.toContain(fake);
  } finally { room.stop(); }
});
