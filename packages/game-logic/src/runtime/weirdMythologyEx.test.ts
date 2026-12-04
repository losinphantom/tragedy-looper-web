import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { autoResolveIncidents } from '../engine/autoResolve';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

function openMatch({
  tragedySetId = 'weird_mythology', plot = 'king_in_yellow', incidentId,
  day = 4, gauge = 0, auto = false, shrine = 0, marked = 0, corpses = 0,
}: {
  tragedySetId?: string; plot?: string; incidentId?: string; day?: number;
  gauge?: number; auto?: boolean; shrine?: number; marked?: number; corpses?: number;
}) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === (incidentId ? 'incidents' : 'day_end') },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const incidentSchedule = incidentId ? [{ day, incidentId }] : [];
      G.scriptOpen = {
        tragedySetId, loops: 3, daysPerLoop: 4, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule,
      };
      G.day = day;
      G.maxLoops = 3;
      G.daysPerLoop = 4;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = auto;
      G.v1.characters = Object.fromEntries(
        ['doctor', 'patient', 'office_worker', 'police_officer', 'boy_student', 'girl_student'].map((id, i) => [
          id,
          {
            alive: i < 6 - corpses,
            locationId: i < 2 ? 'hospital' : i < 4 ? 'city' : 'school',
            tokens: { ...createEmptyTokenBag(), intrigue: i < marked ? 1 : 0, paranoia: i === 0 ? 5 : 0 },
          },
        ]),
      );
      G.v1.locations.shrine = { tokens: { ...createEmptyTokenBag(), intrigue: shrine } };
      G.v1.activePlots = plot ? [plot] : [];
      G.v1.scheduledIncidents = incidentSchedule;
      G.v1.incidentCulprits = incidentId ? { [`${day}_${incidentId}`]: 'doctor' } : {};
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, G.v1.activePlots, G.v1.hiddenRoles, incidentSchedule);
      configureExForSet(G, tragedySetId);
      G.v1.ex.gauge = gauge;
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = makeClient('0');
  const player = makeClient('1');
  const reconnect = makeClient('1');
  director.start();
  player.start();
  return {
    director, player, reconnect,
    state: () => player.getState()!,
    privateState: () => director.getState()!,
    stop: () => { director.stop(); player.stop(); reconnect.stop(); },
    settleIncident: (targets?: Record<string, string>) => {
      expect(player.getState()!.ctx.phase).toBe('incidents');
      const pending = director.getState()!.G.v1.pendingIncidents[0];
      director.moves.resolveIncident(pending.id, true, targets);
      expect(director.getState()!.G.v1.pendingIncidents).toEqual([]);
      director.moves.confirmIncidentsComplete();
      expect(player.getState()!.ctx.phase).toBe('day_end');
    },
  };
}

it.each([false, true])('Insane Murder kills without giving King in Yellow a false loss (auto: %s)', auto => {
  const match = openMatch({ incidentId: 'serial_murder', auto });
  try {
    match.settleIncident({ target: 'patient' });
    const s = match.state();
    expect(s.G.v1.characters.patient.alive).toBe(false);
    expect(s.G.v1.ex).toMatchObject({ gauge: 0, changedThisLoop: false });
    match.director.moves.advancePhase();
    expect(match.state().ctx.phase).toBe('loop_end_check');
    expect(match.state().G.v1.winner).toBe('protagonist');
  } finally {
    match.stop();
  }
});

it.each([2, 3])('Discovery advances Ex once from %i and applies Madness only at 4', gauge => {
  const match = openMatch({ incidentId: 'discovery', day: 2, gauge, auto: gauge === 3 });
  try {
    const sandbox = structuredClone(match.privateState().G);
    autoResolveIncidents(sandbox);
    expect(sandbox.v1.ex.gauge).toBe(gauge + 1);

    match.settleIncident();
    expect(match.state().G.v1.ex).toMatchObject({ gauge: gauge + 1, changedThisLoop: true });
    match.director.moves.advancePhase();
    expect(match.state().ctx.phase).toBe(gauge === 3 ? 'loop_end_check' : 'day_start');
    expect(match.state().G.day).toBe(gauge === 3 ? 2 : 3);
    expect(match.state().G.loopIndex).toBe(gauge === 3 ? 1 : 0);
  } finally {
    match.stop();
  }
});

it('lets a genuine Discovery increase satisfy the King in Yellow on the final day', () => {
  const match = openMatch({ incidentId: 'discovery' });
  try {
    match.settleIncident();
    expect(match.state().G.v1.ex).toMatchObject({ gauge: 1, changedThisLoop: true });
    match.director.moves.advancePhase();
    expect(match.state().ctx.phase).toBe('loop_end_check');
    expect(match.state().G.loopIndex).toBe(1);
    expect(match.state().G.v1.winner).toBeUndefined();
    expect(match.state().G.publicLog).not.toContain('💀 你们死了，轮回立即结束');
  } finally {
    match.stop();
  }
});

it('retains the normal Mystery Circle incident Ex increase', () => {
  const match = openMatch({ tragedySetId: 'mystery_circle', plot: '', incidentId: 'serial_murder' });
  try {
    match.settleIncident({ target: 'patient' });
    expect(match.state().G.v1.characters.patient.alive).toBe(false);
    expect(match.state().G.v1.ex).toMatchObject({ gauge: 1, changedThisLoop: true });
  } finally {
    match.stop();
  }
});

it.each([
  { plot: 'chorus_of_the_outer_gods', marked: 4, loses: false, auto: false },
  { plot: 'chorus_of_the_outer_gods', marked: 5, loses: true, auto: true },
  { plot: 'chorus_of_the_outer_gods', marked: 6, corpses: 2, loses: false, auto: true },
  { plot: 'gospel_of_dagon', gauge: 0, loses: true, auto: false },
  { plot: 'gospel_of_dagon', gauge: 2, shrine: 1, loses: false, auto: false },
  { plot: 'gospel_of_dagon', gauge: 2, shrine: 2, loses: true, auto: true },
  { plot: 'bloody_ritual_y', gauge: 0, loses: true, auto: true },
  { plot: 'bloody_ritual_y', gauge: 2, corpses: 1, loses: false, auto: true },
  { plot: 'bloody_ritual_y', gauge: 2, corpses: 2, loses: true, auto: false },
])('adjudicates $plot at the end of the loop (case %#)', ({ loses, ...scenario }) => {
  const match = openMatch(scenario);
  try {
    match.director.moves.advancePhase();
    expect(match.state().ctx.phase).toBe('loop_end_check');
    expect(match.state().G.v1.winner).toBe(loses ? undefined : 'protagonist');
    expect(match.state().G.loopIndex).toBe(loses ? 1 : 0);
    if (!loses) return;
    const ruleId = `wm_${scenario.plot}_loop_end_loss`;
    const ruling = match.privateState().G.v1.pendingInteractions.find(item => item.kind === 'loop_result_resolution');
    expect(ruling?.failureReasons.some(reason => reason.id.startsWith(ruleId))).toBe(true);
    const readPublic = (client: typeof match.player) => {
      const { G, log } = client.getState()!;
      return [G.publicLog, G.v1.pendingInteractions, G.v1.timeline.facts, log];
    };
    const live = readPublic(match.player);
    expect(JSON.stringify(live)).not.toContain(ruleId);
    match.player.stop();
    match.reconnect.start();
    expect(readPublic(match.reconnect)).toEqual(live);
  } finally {
    match.stop();
  }
});
