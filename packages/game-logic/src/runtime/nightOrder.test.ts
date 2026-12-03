import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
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
