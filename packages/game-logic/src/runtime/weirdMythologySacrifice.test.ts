import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import type { ScriptDef } from '@tragedy/domain';
import { expect, it } from 'vitest';
import { autoResolve } from '../engine/autoResolve';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { buildActiveRules, getScriptValidationIssues, loadScript } from '../scriptLoader';

const sacrificeRuleId = 'wm_sacrifice_mass_kill';
const abilityId = `${sacrificeRuleId}:doctor`;
const validationIssue = 'wm_sacrifice_must_be_culprit';

function kingInYellow(sacrifice = 'doctor', culprit = sacrifice): ScriptDef {
  return {
    title: 'King in Yellow test fixture',
    tragedySetId: 'weird_mythology',
    loops: 3,
    daysPerLoop: 4,
    specialRules: [],
    mainPlotId: 'king_in_yellow',
    subplotIds: ['spreading_rumors', 'witnessing_fear'],
    cast: [
      { characterId: 'doctor', roleId: sacrifice === 'doctor' ? 'sacrifice' : null },
      { characterId: 'police_officer', roleId: sacrifice === 'police_officer' ? 'sacrifice' : null },
      { characterId: 'office_worker', roleId: 'cultist' },
      { characterId: 'boy_student', roleId: 'conspiracy_theorist' },
      { characterId: 'girl_student', roleId: 'conspiracy_theorist' },
      { characterId: 'shrine_maiden', roleId: 'witness' },
    ],
    incidents: [{ day: 3, incidentId: 'missing_person', culpritCharacterId: culprit }],
  };
}

// Start from a legal Day 2 board, then enter day end through the normal incidents phase.
function openNight(automatic: boolean, sacrifice?: string, intrigue = 2, paranoia = 2) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'incidents' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const script = loadScript(kingInYellow(sacrifice));
      G.scriptOpen = script.scriptOpen;
      G.scriptSecret = script.scriptSecret;
      G.day = 2;
      G.maxLoops = script.maxLoops;
      G.daysPerLoop = script.daysPerLoop;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = automatic;
      G.v1.characters = script.characters;
      G.v1.locations = script.locations;
      G.v1.scheduledIncidents = script.scheduledIncidents;
      G.v1.hiddenRoles = script.hiddenRoles;
      G.v1.incidentCulprits = script.incidentCulprits;
      G.v1.activePlots = script.activePlots;
      G.v1.castDefinitions = script.castDefinitions;
      Object.assign(G.v1.characters.doctor.tokens, { intrigue, paranoia });
      const set = script.scriptOpen.tragedySetId;
      G.v1.activeRuleDefinitions = buildActiveRules(
        set, script.activePlots, script.hiddenRoles, script.scheduledIncidents, {}, script.manifestResourceScope,
      );
      configureExForSet(G, set);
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
  if (!automatic) director.moves.confirmIncidentsComplete();
  expect(leader.getState()!.ctx.phase).toBe('day_end');
  return {
    director, leader, reconnect,
    state: () => director.getState()!,
    stop: () => { director.stop(); leader.stop(); reconnect.stop(); },
  };
}

function publicSnapshot(client: ReturnType<typeof openNight>['leader']) {
  const state = client.getState()!;
  return JSON.parse(JSON.stringify({
    G: state.G, phase: state.ctx.phase, id: state._stateID, log: state.log,
  }, (key, value) => /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value));
}

it.each([false, true])('offers Sacrifice only to the Mastermind on a non-final day (auto: %s)', automatic => {
  const room = openNight(automatic);
  const { director, leader, reconnect } = room;
  try {
    expect(room.state().G.v1.pendingAbilities).toEqual([
      expect.objectContaining({ id: abilityId, mandatory: false, targetSlots: [] }),
    ]);
    expect(leader.getState()!.G.v1.pendingAbilities).toEqual([]);
    const sandbox = structuredClone(room.state().G);
    expect(autoResolve(sandbox, 'day_end').pendingInputs).toContainEqual(
      expect.objectContaining({ ruleId: sacrificeRuleId }),
    );
    expect(sandbox.v1.loopLost).toBe(false);

    const before = room.state()._stateID;
    leader.moves.confirmAbility(abilityId);
    expect(room.state()._stateID).toBe(before);
    director.moves.confirmAbility(abilityId);

    const view = leader.getState()!;
    expect(view.ctx.phase).toBe('loop_end_check');
    expect(view.G.day).toBe(2);
    expect(view.G.loopIndex).toBe(1);
    expect(view.G.v1.characters.doctor.alive).toBe(true); // Unkillable.
    expect(Object.entries(view.G.v1.characters).filter(([, c]) => c.alive).map(([id]) => id)).toEqual(['doctor']);
    expect(view.G.publicLog).toContain('💀 你们死了，轮回立即结束');
    expect(view.G.v1.winner).toBeUndefined();
    expect(room.state().G.fullLog.join('\n')).toContain('祭品');
    const live = publicSnapshot(leader);
    expect(JSON.stringify(live)).not.toMatch(/祭品|sacrifice/i);
    leader.stop();
    reconnect.start();
    expect(publicSnapshot(reconnect)).toEqual(live);
  } finally {
    room.stop();
  }
});

it.each([false, true])('pass and no option have identical protagonist views (auto: %s)', automatic => {
  const eligible = openNight(automatic);
  const ineligible = openNight(automatic, 'police_officer');
  try {
    expect(eligible.state().G.v1.pendingAbilities).toHaveLength(1);
    expect(ineligible.state().G.v1.pendingAbilities).toEqual([]);
    expect(publicSnapshot(eligible.leader)).toEqual(publicSnapshot(ineligible.leader));
    for (const room of [eligible, ineligible]) {
      room.director.moves.advancePhase();
      expect(room.leader.getState()!.G.day).toBe(3);
      expect(room.state().G.v1.loopLost).toBe(false);
      expect(Object.values(room.leader.getState()!.G.v1.characters).every(c => c.alive)).toBe(true);
      const live = publicSnapshot(room.leader);
      room.leader.stop();
      room.reconnect.start();
      expect(publicSnapshot(room.reconnect)).toEqual(live);
    }
    expect(publicSnapshot(eligible.reconnect)).toEqual(publicSnapshot(ineligible.reconnect));
  } finally {
    eligible.stop();
    ineligible.stop();
  }
});

it.each([[1, 2], [2, 1]])('requires both thresholds (Intrigue %i, Paranoia %i)', (intrigue, paranoia) => {
  const room = openNight(true, 'doctor', intrigue, paranoia);
  try {
    expect(room.state().G.v1.pendingAbilities).toEqual([]);
    const before = room.state()._stateID;
    room.director.moves.confirmAbility(abilityId);
    expect(room.state()._stateID).toBe(before);
  } finally {
    room.stop();
  }
});

it('revalidates a queued choice if the tokens change before confirmation', () => {
  const room = openNight(false);
  try {
    expect(room.state().G.v1.pendingAbilities.map(item => item.id)).toContain(abilityId);
    room.director.moves.modifyToken('doctor', 'paranoia', -1);
    expect(room.state().G.v1.characters.doctor.tokens.paranoia).toBe(1);
    const before = room.state()._stateID;
    room.director.moves.confirmAbility(abilityId);
    expect(room.state()._stateID).toBe(before);
    room.director.moves.advancePhase();
    expect(room.leader.getState()!.G.day).toBe(3);
  } finally {
    room.stop();
  }
});

it('flags a Sacrifice that is not named as a culprit during script validation', () => {
  expect(getScriptValidationIssues(kingInYellow('doctor', 'police_officer'))).toContain(validationIssue);
  expect(getScriptValidationIssues(kingInYellow('doctor'))).not.toContain(validationIssue);
});
