import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { buildActiveRules, loadScript } from '../scriptLoader';

const ruleId = 'wm_spreading_rumors_intrigue';
const abilityId = `${ruleId}:global`;

function openMatch(autoResolve: boolean) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'mastermind_abilities' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      // Shortened fixture for the Masterbook route, not the full published scenario.
      const script = loadScript({
        title: 'School Intrigue regression',
        tragedySetId: 'weird_mythology',
        loops: 3, daysPerLoop: 3, specialRules: [],
        mainPlotId: 'giant_time_bomb_y', subplotIds: ['spreading_rumors'],
        cast: [
          { characterId: 'girl_student', roleId: 'witch' },
          { characterId: 'doctor', roleId: 'deep_one' },
          { characterId: 'boy_student', roleId: 'conspiracy_theorist' },
          { characterId: 'police_officer', roleId: null },
        ],
        incidents: [{ day: 2, incidentId: 'missing_person', culpritCharacterId: 'police_officer' }],
      });
      G.scriptOpen = script.scriptOpen;
      G.scriptSecret = script.scriptSecret;
      G.day = 2;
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
      G.v1.characters.police_officer.tokens.paranoia = 3;
      configureExForSet(G, script.scriptOpen.tragedySetId);
      return G;
    },
  };
  const transport = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer: transport, playerID, numPlayers: 2 });
  const director = makeClient('0');
  const leader = makeClient('1');
  const reconnect = makeClient('1');
  director.start();
  leader.start();
  const state = () => leader.getState()!;
  const hidden = () => director.getState()!;
  const rumor = () => hidden().G.v1.pendingAbilities.find(item => item.id === abilityId);
  const finishAbilities = () => {
    if (hidden().G.v1.pendingAbilities.length > 0) director.moves.finishAbilities();
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('goodwill_window');
    if (state().G.v1.goodwillInteraction.phase === 'leader_choosing') leader.moves.skipAllAbilities();
    leader.moves.advancePhase();
  };
  const playDay = () => {
    expect(state().ctx.phase).toBe('day_start');
    director.moves.advancePhase();
    director.moves.playCard('mastermind_unease_plus_1', 'character', 'boy_student');
    director.moves.playCard('mastermind_intrigue_plus_1', 'location', 'city');
    director.moves.playCard('mastermind_intrigue_plus_2', 'location', 'shrine');
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('protagonist_plan');
    leader.moves.playCard('protagonist_goodwill_plus_1', 'character', 'doctor', '1');
    leader.moves.playCard('protagonist_unease_plus_1', 'location', 'city', '2');
    leader.moves.playCard('protagonist_unease_plus_1', 'location', 'shrine', '3');
    leader.moves.advancePhase();
    expect(state().ctx.phase).toBe('resolve_cards');
    director.moves.advancePhase();
    expect(state().ctx.phase).toBe('mastermind_abilities');
  };
  return {
    director, leader, reconnect, state, hidden, rumor, finishAbilities, playDay,
    stop: () => { director.stop(); leader.stop(); reconnect.stop(); },
  };
}

function publicView(client: ReturnType<typeof openMatch>['leader']) {
  const { G, ctx, log } = client.getState()!;
  return JSON.parse(JSON.stringify({ G, ctx, log },
    (key, value) => /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value));
}

it.each([
  { apply: true, auto: false }, { apply: true, auto: true },
  { apply: false, auto: false }, { apply: false, auto: true },
])('settles the School threshold after Missing Person (use: $apply, auto: $auto)', ({ apply, auto }) => {
  const room = openMatch(auto);
  try {
    expect(room.rumor()?.targetSlots).toEqual([expect.objectContaining({
      slotId: 'target', kind: 'location',
      eligibleLocationIds: expect.arrayContaining(['hospital', 'city', 'school', 'shrine']),
    })]);
    // Declining on Day 2 does not spend the once-per-loop use.
    room.finishAbilities();
    expect(room.state().ctx.phase).toBe('incidents');
    room.director.moves.resolveIncident('2_missing_person', true, { location: 'school' });
    expect(room.state().G.v1.characters.police_officer.locationId).toBe('school');
    expect(room.state().G.v1.locations.school.tokens.intrigue).toBe(1);
    room.director.moves.confirmIncidentsComplete();
    room.director.moves.advancePhase();
    expect(room.state().G.day).toBe(3);
    room.playDay();
    expect(room.rumor()).toBeDefined();
    const before = room.hidden()._stateID;
    for (const selection of [undefined, { target: 'police_officer' }, { target: 'remote' }]) {
      room.director.moves.confirmAbility(abilityId, selection);
      expect(room.hidden()._stateID).toBe(before);
    }
    if (apply) {
      room.director.moves.confirmAbility(abilityId, { target: 'school' });
      expect(room.hidden().G.v1.loopState.abilityUsage[ruleId]?.usedThisLoop).toBe(true);
      expect(room.rumor()).toBeUndefined();
      const after = room.hidden()._stateID;
      room.director.moves.confirmAbility(abilityId, { target: 'school' });
      expect(room.hidden()._stateID).toBe(after);
    }
    expect(room.state().G.v1.locations.school.tokens.intrigue).toBe(apply ? 2 : 1);
    room.finishAbilities();
    if (!auto) room.director.moves.confirmIncidentsComplete();
    expect(room.state().ctx.phase).toBe('day_end');
    room.director.moves.advancePhase();
    expect(room.state().ctx.phase).toBe('loop_end_check');
    expect(room.state().G.v1.winner).toBe(apply ? undefined : 'protagonist');
    expect(room.state().G.loopIndex).toBe(apply ? 1 : 0);
    const live = publicView(room.leader);
    expect(JSON.stringify(live)).not.toMatch(/wm_spreading_rumors_intrigue|流言四起/);
    room.leader.stop();
    room.reconnect.start();
    expect(publicView(room.reconnect)).toEqual(live);
    if (!apply) return;

    room.director.moves.confirmLoopResult(undefined, 'next_loop');
    room.director.moves.advancePhase();
    room.director.moves.advancePhase();
    expect(room.reconnect.getState()!.G.day).toBe(1);
    expect(room.hidden().G.v1.locations.school.tokens.intrigue).toBe(0);
    expect(room.hidden().G.v1.loopState.abilityUsage[ruleId]).toBeUndefined();
  } finally {
    room.stop();
  }
});

it('does not offer a second placement on a later day in the same loop', () => {
  const room = openMatch(false);
  try {
    room.director.moves.confirmAbility(abilityId, { target: 'city' });
    expect(room.state().G.v1.locations.city.tokens.intrigue).toBe(1);
    room.finishAbilities();
    room.director.moves.resolveIncident('2_missing_person', true, { location: 'school' });
    room.director.moves.confirmIncidentsComplete();
    room.director.moves.advancePhase();
    expect(room.state().G.day).toBe(3);
    room.playDay();
    expect(room.rumor()).toBeUndefined();
    expect(room.state().G.v1.locations.school.tokens.intrigue).toBe(1);
  } finally {
    room.stop();
  }
});
