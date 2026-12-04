import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { killCharacter } from '../rules/shared/killCharacter';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

function openMatch({
  role, gauge = 2, guard = 0, whispers = true, auto = false,
}: { role: string; gauge?: number; guard?: number; whispers?: boolean; auto?: boolean }) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'incidents' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = 'weird_mythology';
      const incidentSchedule = [{ day: 2, incidentId: 'serial_murder' }];
      G.scriptOpen = {
        tragedySetId, loops: 3, daysPerLoop: 4, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule,
      };
      G.day = 2;
      G.daysPerLoop = 4;
      G.maxLoops = 3;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = auto;
      G.v1.characters = {
        doctor: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), paranoia: 5 } },
        patient: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), guard } },
        office_worker: { alive: true, locationId: 'city', tokens: createEmptyTokenBag() },
      };
      G.v1.activePlots = whispers ? ['whisper_of_the_abyss'] : [];
      G.v1.hiddenRoles = { patient: role };
      G.v1.scheduledIncidents = incidentSchedule;
      G.v1.incidentCulprits = { '2_serial_murder': 'doctor' };
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, G.v1.activePlots, G.v1.hiddenRoles, incidentSchedule);
      configureExForSet(G, tragedySetId);
      G.v1.ex.gauge = gauge;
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
  return {
    director, leader, reconnect, state,
    settle: () => {
      expect(state().ctx.phase).toBe('incidents');
      director.moves.resolveIncident('2_serial_murder', true, { target: 'patient' });
    },
    stop: () => { director.stop(); leader.stop(); reconnect.stop(); },
  };
}

function publicView(client: ReturnType<typeof openMatch>['leader']) {
  const { G, ctx, log } = client.getState()!;
  return JSON.parse(JSON.stringify({ G, ctx, log },
    (key, value) => /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value));
}

it.each([2, 3])('reveals a killed Deep One and awards exactly one Ex from %i', gauge => {
  const room = openMatch({ role: 'deep_one', gauge, auto: gauge === 3 });
  try {
    room.settle();
    const { G, ctx } = room.state();
    expect(ctx.phase).toBe('incidents');
    expect(G.v1.characters.patient.alive).toBe(false);
    expect(G.v1.ex).toMatchObject({ gauge: gauge + 1, changedThisLoop: true });
    expect(G.v1.loopState.revealedRoles).toEqual({ patient: 'deep_one' });

    const full = structuredClone(room.director.getState()!.G);
    expect(killCharacter({ G: full, timing: 'incident_resolve' }, 'patient')).toBe(false);
    expect(full.v1.ex.gauge).toBe(gauge + 1);
    expect(full.v1.loopState.revealedRoles).toEqual({ patient: 'deep_one' });

    room.director.moves.confirmIncidentsComplete();
    expect(room.state().ctx.phase).toBe('day_end');
    room.director.moves.advancePhase();
    expect(room.state().ctx.phase).toBe(gauge === 3 ? 'loop_end_check' : 'day_start');
    expect(room.state().G.day).toBe(gauge === 3 ? 2 : 3);
    const live = publicView(room.leader);
    room.leader.stop();
    room.reconnect.start();
    expect(publicView(room.reconnect)).toEqual(live);
  } finally {
    room.stop();
  }
});

it.each(['deep_one', 'paranoiac'])('a Guard prevents %s and its death effect', role => {
  const room = openMatch({ role, gauge: 3, guard: 1 });
  try {
    room.settle();
    const { G, ctx } = room.state();
    expect(ctx.phase).toBe('incidents');
    expect(G.v1.characters.patient.alive).toBe(true);
    expect(G.v1.characters.patient.tokens.guard).toBe(0);
    expect(G.v1.ex).toMatchObject({ gauge: 3, changedThisLoop: false });
    expect(G.v1.loopState.revealedRoles).toEqual({});
    room.director.moves.confirmIncidentsComplete();
    room.director.moves.advancePhase();
    expect(room.state().ctx.phase).toBe('day_start');
    expect(room.state().G.day).toBe(3);
  } finally {
    room.stop();
  }
});

it.each([false, true])('Whispers borrows the immediate loss without disclosing or changing the role (auto: %s)', auto => {
  const borrowed = openMatch({ role: 'paranoiac', auto, gauge: 0 });
  const key = openMatch({ role: 'key_person', auto, gauge: 0 });
  const ordinary = openMatch({ role: 'paranoiac', whispers: false, auto, gauge: 0 });
  try {
    borrowed.settle();
    key.settle();
    ordinary.settle();
    for (const room of [borrowed, key]) {
      const { G, ctx } = room.state();
      expect(ctx.phase).toBe('loop_end_check');
      expect(G.day).toBe(2);
      expect(G.loopIndex).toBe(1);
      expect(G.v1.winner).toBeUndefined();
      expect(G.v1.loopState.revealedRoles).toEqual({});
      expect(G.publicLog).toContain('⛔ 你们失败了，轮回立即结束');
      const live = publicView(room.leader);
      expect(JSON.stringify(live)).not.toMatch(/偏执狂|paranoiac|whisper_of_the_abyss|key_person|关键人物/);
      room.leader.stop();
      room.reconnect.start();
      expect(publicView(room.reconnect)).toEqual(live);
    }
    expect(publicView(borrowed.reconnect)).toEqual(publicView(key.reconnect));
    const privateG = borrowed.director.getState()!.G;
    expect(privateG.v1.hiddenRoles.patient).toBe('paranoiac');
    expect(privateG.fullLog.join('\n')).toContain('偏执狂');
    expect(ordinary.state().G.v1.characters.patient.alive).toBe(false);
    expect(ordinary.state().ctx.phase).toBe('incidents');
    ordinary.director.moves.confirmIncidentsComplete();
    ordinary.director.moves.advancePhase();
    expect(ordinary.state().G.day).toBe(3);
  } finally {
    borrowed.stop();
    key.stop();
    ordinary.stop();
  }
});
