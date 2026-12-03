import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

it.each(['school-one', 'school-two', 'friend-alive', 'friend-dead'] as const)(
  'resolves mandatory loop boundary rules in default mode (%s)',
  (scenario) => {
    const friend = scenario.startsWith('friend');
    const loses = scenario === 'school-two' || scenario === 'friend-dead';
    const game = {
      ...TragedyLooper,
      phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
        id, { ...phase, start: id === 'day_end' },
      ])),
      setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
        const G = TragedyLooper.setup!(...args);
        G.day = G.daysPerLoop = 4;
        G.maxLoops = 2;
        G.v1.settings.playerCount = 2;
        G.v1.locations.school = { tokens: { ...createEmptyTokenBag(), intrigue: scenario === 'school-two' ? 2 : 1 } };
        G.v1.characters.girl_student = {
          alive: true, locationId: 'school', tokens: createEmptyTokenBag(),
        };
        G.v1.hiddenRoles.girl_student = 'key_person';
        if (friend) {
          G.v1.characters.boy_student = {
            alive: scenario === 'friend-alive', locationId: 'school', tokens: createEmptyTokenBag(),
          };
          G.v1.hiddenRoles.boy_student = 'friend';
        }
        G.v1.activePlots = friend ? ['a_hideous_script'] : ['a_place_to_protect'];
        G.v1.activeRuleDefinitions = buildActiveRules('first_steps', G.v1.activePlots, G.v1.hiddenRoles, []);
        return G;
      },
    };
    const multiplayer = Local();
    const makeClient = (playerID: string) => Client({ game, multiplayer, matchID: scenario, playerID, numPlayers: 2 });
    const director = makeClient('0');
    const player = makeClient('1');
    director.start();
    player.start();
    try {
      const publicState = () => player.getState()!;
      expect(publicState().G.v1.settings.autoResolve).toBe(false);
      expect(publicState().ctx.phase).toBe('day_end');
      director.moves.advancePhase();
      expect(publicState().ctx.phase).toBe('loop_end_check');
      expect(publicState().G.v1.winner).toBe(loses ? undefined : 'protagonist');
      expect(publicState().G.loopIndex).toBe(loses ? 1 : 0);
      expect(publicState().G.v1.loopState.revealedRoles).toEqual(scenario === 'friend-dead'
        ? { boy_student: 'friend' } : {});
      if (!loses) return;

      const ruling = director.getState()!.G.v1.pendingInteractions.find(item => item.kind === 'loop_result_resolution');
      const ruleId = friend ? 'friend_dead_reveal_loss' : 'a_place_to_protect_loop_end_loss';
      expect(ruling?.failureReasons.some(reason => reason.id.startsWith(ruleId))).toBe(true);
      const reasonId = ruling!.failureReasons.find(reason => reason.id.startsWith(ruleId))!.id;
      const assertPrivateCause = () => {
        const { G, log } = publicState();
        expect(JSON.stringify([G.publicLog, G.v1.pendingInteractions, G.v1.timeline.facts, log])).not.toContain(ruleId);
        if (!friend) expect(JSON.stringify([G.publicLog, G.v1.pendingInteractions, G.v1.timeline.facts, log])).not.toContain('学校密谋');
      };
      assertPrivateCause();
      director.moves.confirmLoopResult(reasonId, 'next_loop');
      assertPrivateCause();
      director.moves.advancePhase();
      expect(publicState().ctx.phase).toBe('time_spiral');
      director.moves.advancePhase();
      expect(publicState().G.day).toBe(1);
      expect(publicState().G.v1.locations.school.tokens.intrigue).toBe(0);
      if (friend) {
        expect(publicState().G.v1.characters.boy_student.alive).toBe(true);
        expect(publicState().G.v1.characters.boy_student.tokens.goodwill).toBe(1);
        expect(director.getState()!.G.v1.characters.boy_student.tokens.goodwill).toBe(1);
      }
      assertPrivateCause();
    } finally {
      player.stop();
      director.stop();
    }
  },
);
