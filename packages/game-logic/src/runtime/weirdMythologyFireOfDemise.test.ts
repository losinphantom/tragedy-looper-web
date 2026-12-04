import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { buildActiveRules, loadScript } from '../scriptLoader';

function openMatch(autoResolve: boolean, firstTrigger: boolean) {
  const incidentId = 'extinction_fire';
  const incidentKey = `1_${incidentId}`;
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'time_spiral' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      // Shortened fixture: the scenario's outcome logic is exercised, not a full official script.
      const script = loadScript({
        title: 'Fire of Demise regression', tragedySetId: 'weird_mythology',
        loops: 3, daysPerLoop: 1, specialRules: [],
        mainPlotId: 'chorus_of_the_outer_gods', subplotIds: [],
        cast: [
          { characterId: 'doctor', roleId: null },
          { characterId: 'patient', roleId: null },
          { characterId: 'boy_student', roleId: 'immortal' },
        ],
        incidents: [{ day: 1, incidentId, culpritCharacterId: 'doctor' }],
      });
      G.scriptOpen = script.scriptOpen;
      G.scriptSecret = script.scriptSecret;
      G.day = 0;
      G.maxLoops = script.maxLoops;
      G.daysPerLoop = script.daysPerLoop;
      G.seatHands = script.seatHands;
      G.leaderSeat = G.v1.leader = '1';
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = autoResolve;
      G.v1.characters = script.characters;
      G.v1.locations = script.locations;
      G.v1.scheduledIncidents = script.scheduledIncidents;
      G.v1.hiddenRoles = script.hiddenRoles;
      G.v1.incidentCulprits = script.incidentCulprits;
      G.v1.activePlots = script.activePlots;
      G.v1.loopState = script.loopState;
      G.v1.castDefinitions = script.castDefinitions;
      G.v1.activeRuleDefinitions = buildActiveRules(
        script.scriptOpen.tragedySetId, script.activePlots, script.hiddenRoles, script.scheduledIncidents,
      );
      configureExForSet(G, script.scriptOpen.tragedySetId);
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

  const adjudicate = () => {
    expect(state().ctx.phase).toBe('time_spiral');
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('day_start');
    const triggers = firstTrigger || state().G.loopIndex > 0;
    if (triggers) director.moves.modifyToken('doctor', 'paranoia', 5);
    director.moves.advancePhase();
    director.moves.playCard('mastermind_unease_plus_1', 'character', 'boy_student');
    director.moves.playCard('mastermind_intrigue_plus_1', 'location', 'city');
    director.moves.playCard('mastermind_intrigue_plus_2', 'location', 'school');
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('protagonist_plan');
    leader.moves.playCard('protagonist_goodwill_plus_1', 'character', 'doctor', '1');
    leader.moves.playCard('protagonist_unease_plus_1', 'location', 'city', '2');
    leader.moves.playCard('protagonist_unease_plus_1', 'location', 'school', '3');
    leader.moves.advancePhase();
    expect(state().ctx.phase).toBe('resolve_cards');
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('mastermind_abilities');
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('goodwill_window');
    if (state().G.v1.goodwillInteraction.phase === 'leader_choosing') leader.moves.skipAllAbilities();
    leader.moves.advancePhase();
    expect(state().ctx.phase).toBe('incidents');
    director.moves.resolveIncident(incidentKey, triggers);
  };

  return {
    director, leader, reconnect, state, adjudicate, incidentId,
    nextLoop: () => {
      expect(state().ctx.phase).toBe('loop_end_check');
      director.moves.confirmLoopResult(undefined, 'next_loop');
      director.moves.advancePhase();
    },
    stop: () => { director.stop(); leader.stop(); reconnect.stop(); },
  };
}

function publicView(client: ReturnType<typeof openMatch>['leader']) {
  const { G, ctx, log } = client.getState()!;
  return JSON.parse(JSON.stringify({ G, ctx, log },
    (key, value) => /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value));
}

it.each([false, true])('kills on the first occurrence only, not in the next loop (auto: %s)', auto => {
  const room = openMatch(auto, true);
  try {
    room.adjudicate();
    expect(room.state().ctx.phase).toBe('loop_end_check');
    expect(room.state().G.loopIndex).toBe(1);
    expect(room.state().G.v1.characters.doctor.alive).toBe(false);
    expect(room.state().G.v1.characters.patient.alive).toBe(false);
    expect(room.state().G.v1.characters.boy_student.alive).toBe(true);
    expect(room.state().G.publicLog.join('\n')).not.toContain('所有角色和主人公死亡');
    expect(room.state().G.v1.wmFireOfDemiseOccurred).toBe(false); // No extra private state in the seat view.
    expect(room.state().G.publicLog).toContain('💀 你们死了，轮回立即结束');
    room.nextLoop();

    room.adjudicate();
    expect(room.state().ctx.phase).toBe('incidents');
    expect(Object.values(room.state().G.v1.characters).every(c => c.alive)).toBe(true);
    expect(room.state().G.publicLog).toContain('📋 灭绝之火：非首次发生，无现象');
    const { incidentHistory } = room.director.getState()!.G.v1.loopState;
    expect(incidentHistory.map(entry => entry.incidentId)).toEqual([room.incidentId]);
    room.director.moves.confirmIncidentsComplete();
    room.director.moves.advancePhase();
    expect(room.state().G.v1.winner).toBe('protagonist');

    const live = publicView(room.leader);
    room.leader.stop();
    room.reconnect.start();
    expect(publicView(room.reconnect)).toEqual(live);
  } finally {
    room.stop();
  }
});

it('does not spend the effect on an incident that did not occur', () => {
  const room = openMatch(false, false);
  try {
    room.adjudicate();
    expect(room.state().ctx.phase).toBe('incidents');
    expect(room.director.getState()!.G.v1.loopState.incidentHistory).toEqual([]);
    expect(Object.values(room.state().G.v1.characters).every(c => c.alive)).toBe(true);
    room.director.moves.confirmIncidentsComplete();
    room.director.moves.declareLoopLoss(); // Isolate the natural miss from the cause of the loop loss.
    room.nextLoop();
    room.adjudicate();
    expect(room.state().ctx.phase).toBe('loop_end_check');
    expect(room.state().G.loopIndex).toBe(2);
    expect(room.state().G.v1.characters.doctor.alive).toBe(false);
    expect(room.state().G.publicLog).toContain('💀 你们死了，轮回立即结束');
  } finally {
    room.stop();
  }
});
