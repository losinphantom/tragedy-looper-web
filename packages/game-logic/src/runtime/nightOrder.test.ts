import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const forcedId = 'serial_killer_day_end_kill:boy_student';
const optionalId = 'killer_day_end_protagonists:office_worker';

it.each(['killer-alone', 'two-neighbors', 'killer-elsewhere'] as const)(
  'resolves mandatory night work before optional actions (%s)',
  (scenario) => {
    const secondNeighborAlive = scenario !== 'killer-alone';
    const killerElsewhere = scenario === 'killer-elsewhere';
    const game = {
      ...TragedyLooper,
      phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
        id, { ...phase, start: id === 'day_end' },
      ])),
      setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
        const G = TragedyLooper.setup!(...args);
        G.day = 1;
        G.daysPerLoop = 4;
        G.v1.settings.playerCount = 2;
        G.v1.characters = {
          boy_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
          office_worker: { alive: true, locationId: killerElsewhere ? 'city' : 'school', tokens: { ...createEmptyTokenBag(), intrigue: 4 } },
          police_officer: { alive: secondNeighborAlive, locationId: 'school', tokens: createEmptyTokenBag() },
        };
        G.v1.hiddenRoles = { boy_student: 'serial_killer', office_worker: 'killer', police_officer: 'person' };
        G.v1.activeRuleDefinitions = [
          { ruleId: 'serial_killer_day_end_kill', timing: 'day_end', mandatory: true,
            characterId: 'boy_student', source: 'role:serial_killer' },
          { ruleId: 'killer_day_end_protagonists', timing: 'day_end', mandatory: false,
            characterId: 'office_worker', source: 'role:killer' },
        ];
        return G;
      },
    };

    const multiplayer = Local();
    const makeClient = (playerID: string) => Client({
      game, multiplayer, numPlayers: 2, matchID: scenario, playerID,
    });
    const director = makeClient('0');
    const protagonist = makeClient('1');
    director.start();
    protagonist.start();
    const mm = () => director.getState()!;
    const view = () => protagonist.getState()!;
    const queue = () => mm().G.v1.pendingAbilities.map(ability => ability.id);
    try {
      expect(view().ctx.phase).toBe('day_end');
      expect(view().G.v1.pendingAbilities).toEqual([]);
      if (scenario === 'two-neighbors') {
        expect(queue()).toEqual([optionalId]);
        expect(view().G.v1.characters.office_worker.alive).toBe(true);
        director.moves.confirmAbility(optionalId);
        expect(view().ctx.phase).toBe('loop_end_check');
        return;
      }

      const before = mm()._stateID;
      director.moves.confirmAbility(optionalId);
      expect(mm()._stateID).toBe(before);
      expect(queue()).toEqual([forcedId]);
      director.moves.advancePhase();
      expect(mm()._stateID).toBe(before);
      director.moves.confirmAbility(forcedId);
      expect(view().ctx.phase).toBe('day_end');
      const victim = killerElsewhere ? 'police_officer' : 'office_worker';
      expect(view().G.v1.characters[victim].alive).toBe(false);
      expect(queue()).toEqual(killerElsewhere ? [optionalId] : []);
      if (!killerElsewhere) {
        const afterDeath = mm()._stateID;
        director.moves.confirmAbility(optionalId);
        expect(mm()._stateID).toBe(afterDeath);
      }
      const publicState = view();
      expect(publicState.G.v1.eventLogs.some(e => e.type === 'resolve_effect')).toBe(true);
      expect(JSON.stringify([publicState.G.publicLog, publicState.G.v1.timeline.facts, publicState.log]))
        .not.toMatch(/serial_killer|杀人狂|killer_day_end/);
      director.moves.advancePhase();
      expect(view().ctx.phase).toBe('day_start');
      expect(view().G.day).toBe(2);
    } finally {
      protagonist.stop();
      director.stop();
    }
  },
);

function playAutomaticNight(scenario: 'corpse' | 'surviving-choice' | 'key-person' | 'guard' | 'absent' | 'crowded') {
  const killerElsewhere = scenario === 'surviving-choice' || scenario === 'key-person';
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'day_end' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      G.scriptOpen = {
        tragedySetId: 'first_steps', loops: 3, daysPerLoop: 4, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: [],
      };
      G.day = 1;
      G.daysPerLoop = 4;
      G.maxLoops = 3;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = true;
      G.v1.characters = {
        boy_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
        office_worker: {
          alive: true, locationId: killerElsewhere ? 'city' : 'school',
          tokens: { ...createEmptyTokenBag(), guard: scenario === 'guard' ? 1 : 0, intrigue: 4 },
        },
        police_officer: {
          alive: !['corpse', 'guard'].includes(scenario), locationId: 'school', tokens: createEmptyTokenBag(),
        },
      };
      G.v1.hiddenRoles = {
        boy_student: scenario === 'absent' ? 'person' : 'serial_killer',
        office_worker: 'killer',
        police_officer: scenario === 'key-person' ? 'key_person' : 'person',
      };
      G.v1.activeRuleDefinitions = buildActiveRules('first_steps', [], G.v1.hiddenRoles, []);
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, matchID: scenario, playerID, numPlayers: 2 });
  const director = makeClient('0');
  const protagonist = makeClient('1');
  director.start();
  protagonist.start();

  const snapshot = (client: typeof protagonist) => {
    const { G, ctx, _stateID, log } = client.getState()!;
    return JSON.parse(JSON.stringify({ G, ctx, _stateID, log }, (key, value) =>
      /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value,
    ));
  };
  try {
    const during = snapshot(protagonist);
    const choices = director.getState()!.G.v1.pendingAbilities.map(a => a.id);
    expect(during.G.v1.pendingAbilities).toEqual([]);
    expect(JSON.stringify([during.G.publicLog, during.G.v1.timeline.facts, during.log]))
      .not.toMatch(/serial_killer|杀人狂|关键人物|killer_day_end/);
    protagonist.stop();
    const reconnect = makeClient('1');
    reconnect.start();
    try {
      expect(snapshot(reconnect)).toEqual(during);
      if (scenario !== 'key-person') {
        director.moves.advancePhase();
        expect(reconnect.getState()!.ctx.phase).toBe('day_start');
        expect(reconnect.getState()!.G.day).toBe(2);
      }
      return { during, choices, after: snapshot(reconnect) };
    } finally {
      reconnect.stop();
    }
  } finally {
    protagonist.stop();
    director.stop();
  }
}

it.each([
  ['corpse', 'office_worker', []],
  ['surviving-choice', 'police_officer', [optionalId]],
] as const)('automatically resolves the only living neighbor before optional actions (%s)', (scenario, victim, choices) => {
  const { during, choices: actualChoices } = playAutomaticNight(scenario);
  expect(during.ctx.phase).toBe('day_end');
  expect(during.G.v1.characters[victim].alive).toBe(false);
  expect(actualChoices).toEqual(choices);
  expect(during.G.v1.eventLogs).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: 'resolve_effect', payload: expect.objectContaining({ targetId: victim }) }),
  ]));
});

it('automatically ends the loop when the single victim is the Key Person', () => {
  const { during, choices } = playAutomaticNight('key-person');
  expect(during.G.v1.characters.police_officer.alive).toBe(false);
  expect(during.G.publicLog.filter((line: string) => line === '⛔ 你们失败了，轮回立即结束')).toHaveLength(1);
  expect(during.G.loopIndex).toBe(1);
  expect(during.ctx.phase).toBe('loop_end_check');
  expect(choices).toEqual([]);
});

it('does not offer the forced ability again when its single attempt consumes a guard', () => {
  const { during, choices, after } = playAutomaticNight('guard');
  expect(during.G.v1.characters.office_worker).toMatchObject({ alive: true, tokens: { guard: 0 } });
  expect(choices).toEqual([optionalId]);
  expect(after.G.v1.characters.office_worker.alive).toBe(true);
});

it('has identical night and next-day views when the role is absent or has two living neighbors', () => {
  const absent = playAutomaticNight('absent');
  const crowded = playAutomaticNight('crowded');
  expect(crowded).toEqual(absent);
  expect(crowded.choices).toEqual([optionalId]);
});
