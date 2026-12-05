import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

function settleMissingPerson(
  tragedySetId: 'first_steps' | 'basic_tragedy',
  culpritId: 'girl_student' | 'boy_student',
  destination: 'school' | 'city',
) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'incidents' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      G.day = 2;
      G.daysPerLoop = 4;
      G.maxLoops = 2;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = true;
      G.v1.scheduledIncidents = [{ day: G.day, incidentId: 'missing_person' }];
      G.scriptOpen = {
        tragedySetId, loops: G.maxLoops, daysPerLoop: G.daysPerLoop, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: G.v1.scheduledIncidents,
      };
      G.v1.characters = {
        girl_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), paranoia: 3 } },
        boy_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), paranoia: 2 } },
      };
      for (const id of ['school', 'city', 'hospital', 'shrine']) {
        G.v1.locations[id] = { tokens: createEmptyTokenBag() };
      }
      G.v1.incidentCulprits = { '2_missing_person': culpritId };
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, [], {}, G.v1.scheduledIncidents);
      return G;
    },
  };
  const multiplayer = Local();
  const connect = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = connect('0');
  const protagonist = connect('1');
  const reconnect = connect('1');
  director.start();
  protagonist.start();

  const snapshot = (client: typeof protagonist) => {
    const { G, ctx, _stateID, log } = client.getState()!;
    return JSON.parse(JSON.stringify({ G, ctx, _stateID, log }, (key, value) =>
      /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value,
    ));
  };
  try {
    const before = snapshot(protagonist);
    expect(before.ctx.phase).toBe('incidents');
    director.moves.resolveIncident('2_missing_person', true, { location: destination });
    expect(protagonist.getState()!.G.v1.locations[destination].tokens.intrigue).toBe(1);
    expect(protagonist.getState()!.G.v1.locations[destination === 'school' ? 'city' : 'school'].tokens.intrigue).toBe(0);
    expect(protagonist.getState()!.G.v1.characters[culpritId].locationId).toBe(destination);
    const actor = director.getState()!.G.v1.loopState.incidentHistory;
    expect(actor).toMatchObject([{ incidentId: 'missing_person', culpritId }]);
    expect(protagonist.getState()!.G.v1.loopState.incidentHistory)
      .toMatchObject([{ incidentId: 'missing_person', culpritId: '' }]);
    const incident = protagonist.getState()!.G.v1.eventLogs.find(event => event.type === 'incident');
    expect(incident?.payload).toMatchObject({ outcome: 'triggered', targetId: destination });

    const resolved = snapshot(protagonist);
    director.moves.confirmIncidentsComplete();
    const after = snapshot(protagonist);
    expect(after.ctx.phase).toBe('day_end');
    protagonist.stop();
    reconnect.start();
    expect(snapshot(reconnect)).toEqual(after);
    return { before, resolved, after };
  } finally {
    director.stop();
    protagonist.stop();
    reconnect.stop();
  }
}

it.each(['first_steps', 'basic_tragedy'] as const)(
  'publishes only the location effect when a Missing Person culprit stays put (%s)',
  setId => {
    const girl = settleMissingPerson(setId, 'girl_student', 'school');
    const boy = settleMissingPerson(setId, 'boy_student', 'school');
    expect(girl).toEqual(boy);
    expect(girl.after.G.publicLog).toContain('🔮 学校 获得 1 密谋');
    expect((girl.after.G.publicLog as string[]).some(line => line.includes('被移动到'))).toBe(false);
  },
);

it('still announces observed movement when Missing Person changes location', () => {
  const moved = settleMissingPerson('first_steps', 'girl_student', 'city');
  expect(moved.after.G.publicLog).toContain('📍 女学生 被移动到 都市');
  expect(moved.after.G.publicLog).toContain('🔮 都市 获得 1 密谋');
});
