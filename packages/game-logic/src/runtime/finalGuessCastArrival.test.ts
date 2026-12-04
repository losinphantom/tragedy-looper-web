import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import * as domain from '@tragedy/domain';
import { expect, it, vi } from 'vitest';
import { convertRawScript } from '../../../domain/src/modules/scriptConverter';
import { TragedyLooper } from '../game';
import { getEffectiveRoleId } from '../rules/ahrEffectiveRoles';
import { loadScript } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const godly = 'godly_being';
const sameLoopLaterDay = 'transfer_student';
const nextLoopLaterDay = 'police_officer';
const nextLoop = 'office_worker';

const fixture: domain.ScriptDef = {
  id: 'test-final-guess-cast-arrival',
  title: 'Final Guess arrival regression',
  tragedySetId: 'weird_mythology',
  loops: 5,
  daysPerLoop: 3,
  specialRules: [],
  mainPlotId: 'king_in_yellow',
  subplotIds: ['faceless_god', 'the_resistor'],
  cast: [
    { characterId: 'boy_student', roleId: null },
    { characterId: godly, roleId: 'sacrifice', appearsFromLoop: 5, appearsInFinalGuess: true },
    { characterId: nextLoop, roleId: null, appearsFromLoop: 5 },
    { characterId: nextLoopLaterDay, roleId: null, appearsFromLoop: 5, appearsOnDay: 2 },
    { characterId: sameLoopLaterDay, roleId: null, appearsFromLoop: 4, appearsOnDay: 2 },
  ],
  incidents: [
    { day: 1, incidentId: 'discovery', culpritCharacterId: 'boy_student' },
    { day: 3, incidentId: 'funeral', culpritCharacterId: godly },
  ],
};

it('retains explicit loop and Final Guess authoring without interpreting free-text notes', () => {
  const converted = convertRawScript({
    title: 'Conversion fixture',
    loops: 5,
    cast: [
      { id: 'CH_GODLY_BEING', role: 'person', appearsFromLoop: 5, appearsInFinalGuess: true },
      { id: 'CH_OFFICE_WORKER', role: 'person', notes: 'Starts in loop 5' },
    ],
  }, 'final-guess-arrival-import');
  expect(converted.cast[0]).toMatchObject({ characterId: godly, appearsFromLoop: 5, appearsInFinalGuess: true });
  expect(converted.cast[1]).not.toHaveProperty('appearsFromLoop');
  expect(converted.cast[1]).not.toHaveProperty('appearsInFinalGuess');
  const loaded = loadScript(converted);
  expect(loaded.castDefinitions[0]).toMatchObject({ characterId: godly, appearsFromLoop: 5, appearsInFinalGuess: true });
  expect(loaded.scriptSecret.cast[0]).toMatchObject({ characterId: godly, appearsFromLoop: 5, appearsInFinalGuess: true });
  expect(loaded.characters).not.toHaveProperty(godly);
  expect(loaded.characters[nextLoop].alive).toBe(true);
  for (const invalid of [0, -1, 2.5]) {
    expect(loadScript({
      ...fixture,
      cast: [{ characterId: godly, roleId: null, appearsFromLoop: invalid }],
    }).contentPackageCompliance.reasons[0].reasonCode).toBe('invalid_cast_appearance_loop');
  }
});

function openMatch(eligible: boolean, gameId: string, omitFutureIncident = false) {
  const authored = {
    ...fixture,
    incidents: omitFutureIncident ? fixture.incidents.slice(0, 1) : fixture.incidents,
    cast: fixture.cast.map(entry => entry.characterId === godly
      ? { ...entry, appearsInFinalGuess: eligible } : entry),
  };
  const getScript = domain.getScriptById;
  const lookup = vi.spyOn(domain, 'getScriptById').mockImplementation(id => id === authored.id
    ? {
      id,
      def: authored,
      moduleId: 'weird-mythology',
      registrationPath: 'manual-transitional-entry',
      workflowStatus: 'manual-only-transitional',
    } : getScript(id));
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game: TragedyLooper, multiplayer, playerID, numPlayers: 2, matchID: gameId });
  const director = makeClient('0');
  const leader = makeClient('1');
  const reconnect = makeClient('1');
  director.start();
  leader.start();
  const state = () => leader.getState()!;
  const phase = () => state().ctx.phase;
  const absentBeforeGuess = () => {
    const { G } = state();
    for (const character of [godly, nextLoop, nextLoopLaterDay, sameLoopLaterDay]) {
      expect(G.v1.characters).not.toHaveProperty(character);
    }
    expect(G.v1.castDefinitions).toEqual([]);
    expect(G.scriptSecret).toBeNull();
    expect(/sacrifice|appearsInFinalGuess|appearsFromLoop|已注册.*活跃规则/.test(JSON.stringify(G))).toBe(false);
    expect(getEffectiveRoleId(director.getState()!.G, godly)).toBeUndefined();
  };
  const selectAndStart = () => {
    expect(phase()).toBe('script_select');
    director.moves.selectScript(fixture.id);
    expect(phase()).toBe('lobby_wait');
    absentBeforeGuess();
    leader.moves.toggleReady();
    director.moves.startGame();
    expect(phase()).toBe('time_spiral');
    absentBeforeGuess();
    // Compress the first three loops with the existing sandbox ruling.
    // Loop four goes through normal cards, the incident, night, and Madness.
    for (let loop = 1; loop <= 3; loop += 1) {
      director.moves.advancePhase();
      expect(phase()).toBe('day_start');
      absentBeforeGuess();
      director.moves.advancePhase();
      expect(phase()).toBe('mastermind_plan');
      director.moves.declareLoopLoss();
      expect(phase()).toBe('loop_end_check');
      expect(state().G.loopIndex).toBe(loop);
      director.moves.confirmLoopResult(undefined, 'next_loop');
      director.moves.advancePhase();
      expect(phase()).toBe('time_spiral');
      absentBeforeGuess();
    }
    director.moves.advancePhase();
    expect(phase()).toBe('day_start');
    absentBeforeGuess();
  };

  const resolveDiscovery = () => {
    director.moves.setExState({ gauge: 3 });
    director.moves.modifyToken('boy_student', 'paranoia', 2);
    director.moves.advancePhase();
    expect(phase()).toBe('mastermind_plan');
    const before = director.getState()!._stateID;
    director.moves.playCard('mastermind_intrigue_plus_1', 'character', godly);
    expect(director.getState()!._stateID).toBe(before);
    director.moves.playCard('mastermind_intrigue_plus_1', 'location', 'city');
    director.moves.playCard('mastermind_intrigue_plus_2', 'location', 'shrine');
    director.moves.playCard('mastermind_unease_plus_1', 'location', 'hospital');
    director.moves.advancePhase();
    expect(phase()).toBe('protagonist_plan');
    for (const [i, loc] of ['city', 'shrine', 'hospital'].entries()) {
      leader.moves.playCard('protagonist_unease_plus_1', 'location', loc, String(i + 1));
    }
    leader.moves.advancePhase();
    expect(phase()).toBe('resolve_cards');
    director.moves.advancePhase();
    expect(phase()).toBe('mastermind_abilities');
    director.moves.advancePhase();
    expect(phase()).toBe('goodwill_window');
    leader.moves.advancePhase();
    expect(phase()).toBe('incidents');
    director.moves.resolveIncident('1_discovery', true);
    director.moves.confirmIncidentsComplete();
    expect(phase()).toBe('day_end');
    expect(state().G.v1.ex.gauge).toBe(4);
    absentBeforeGuess();
    director.moves.advancePhase();
    expect(phase()).toBe('loop_end_check');
    expect(state().G.loopIndex).toBe(4);
    absentBeforeGuess();
    director.moves.confirmLoopResult(undefined, 'final_guess');
    expect(state().G.maxLoops).toBe(4);
    director.moves.advancePhase();
    expect(phase()).toBe('final_guess');
  };
  return {
    director, leader, reconnect, state, selectAndStart, resolveDiscovery,
    stop: () => { director.stop(); leader.stop(); reconnect.stop(); lookup.mockRestore(); },
  };
}

it.each([
  [true, 'sacrifice', 'protagonist'],
  [true, 'person', 'mastermind'],
  [false, 'person', 'protagonist'],
] as const)('uses only an explicit Final Guess exception after Madness (%s, %s)',
  (eligible, answer, winner) => {
    const room = openMatch(eligible, `arrival-${eligible}-${answer}`);
    const { leader, reconnect, state } = room;
    try {
      room.selectAndStart();
      room.resolveDiscovery();
      const { G } = state();
      const targets = G.v1.finalGuess!.targets!.map(t => t.charId).sort();
      expect(targets).toEqual(['boy_student', sameLoopLaterDay, ...(eligible ? [godly] : [])].sort());
      if (eligible) expect(G.v1.characters[godly]).toMatchObject({
        alive: true, locationId: 'shrine', tokens: createEmptyTokenBag(),
      });
      else expect(G.v1.characters).not.toHaveProperty(godly);
      expect(G.v1.ex.gauge).toBe(0);
      expect(/sacrifice|appearsInFinalGuess|appearsFromLoop/.test(JSON.stringify(G))).toBe(false);

      leader.moves.submitGuess('boy_student', 'person');
      leader.moves.submitGuess(nextLoopLaterDay, 'person');
      leader.moves.submitGuess(sameLoopLaterDay, 'person');
      if (eligible) {
        expect(state().ctx.phase).toBe('final_guess');
        expect(state().G.v1.winner).toBeUndefined();
        const projectedGuess = state().G.v1.finalGuess;
        leader.stop();
        reconnect.start();
        expect(reconnect.getState()!.G.v1.finalGuess).toEqual(projectedGuess);
        expect(/sacrifice|appearsInFinalGuess|appearsFromLoop/.test(JSON.stringify(reconnect.getState()!.G))).toBe(false);
        reconnect.moves.submitGuess(godly, answer);
        expect(reconnect.getState()!.ctx.phase).toBe('match_end');
        expect(reconnect.getState()!.G.v1.winner).toBe(winner);
      } else {
        expect(state().ctx.phase).toBe('match_end');
        expect(state().G.v1.winner).toBe(winner);
      }
    } finally {
      room.stop();
    }
  });

it('keeps cast-derived playability diagnostics out of the public lobby and reconnect log', () => {
  const room = openMatch(true, 'arrival-lobby-diagnostics', true);
  try {
    room.director.moves.selectScript(fixture.id);
    expect(room.state().ctx.phase).toBe('lobby_wait');
    const diagnostic = /wm_sacrifice_must_be_culprit/;
    expect(room.director.getState()!.G.fullLog.join('\n')).toMatch(diagnostic);
    expect(diagnostic.test(JSON.stringify(room.state()))).toBe(false);
    room.leader.stop();
    room.reconnect.start();
    expect(diagnostic.test(JSON.stringify(room.reconnect.getState()))).toBe(false);
  } finally {
    room.stop();
  }
});

it.each([true, false])('distinguishes entering loop five from skipping it (skip: %s)', skip => {
  const room = openMatch(false, `arrival-fifth-loop-${skip}`);
  try {
    room.selectAndStart();
    room.director.moves.advancePhase();
    room.director.moves.declareLoopLoss();
    expect(room.state().ctx.phase).toBe('loop_end_check');
    room.director.moves.confirmLoopResult(undefined, 'next_loop');
    room.director.moves.advancePhase();
    expect(room.state().ctx.phase).toBe('time_spiral');
    expect(room.state().G.loopIndex).toBe(4);

    if (skip) {
      room.leader.moves.skipToFinalGuess(true);
      expect(room.state().ctx.phase).toBe('final_guess');
      expect(room.state().G.v1.finalGuess?.targets?.map(t => t.charId).sort())
        .toEqual(['boy_student', sameLoopLaterDay].sort());
    } else {
      room.director.moves.advancePhase();
      expect(room.state().ctx.phase).toBe('day_start');
      expect(room.state().G.v1.characters[godly]).toMatchObject({
        alive: true, locationId: 'shrine', tokens: createEmptyTokenBag(),
      });
      expect(room.state().G.v1.characters[nextLoop].alive).toBe(true);
      expect(room.state().G.v1.characters).not.toHaveProperty(nextLoopLaterDay);
      expect(getEffectiveRoleId(room.director.getState()!.G, godly)).toBe('sacrifice');
      expect(room.state().G.v1.hiddenRoles).toEqual({});
    }
  } finally {
    room.stop();
  }
});
