import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { getCultistCardResolveChoices } from '../rules/cultistCardResolve';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

type SettlementCase = {
  target: string;
  targetType: 'character' | 'location';
  inScope: boolean;
  moveCultist?: boolean;
};

function resolve({ target, targetType, moveCultist }: SettlementCase, hasCultist: boolean, activate: boolean) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'resolve_cards' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      G.day = 1;
      G.scriptOpen = { tragedySetId: 'first_steps' } as typeof G.scriptOpen;
      G.v1.locations = Object.fromEntries(['hospital', 'city', 'school', 'shrine']
        .map(id => [id, { id, tokens: createEmptyTokenBag() }]));
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = true;
      G.v1.characters = {
        boy_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
        girl_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
        doctor: { alive: true, locationId: 'hospital', tokens: createEmptyTokenBag() },
      };
      G.v1.hiddenRoles = { boy_student: hasCultist ? 'cultist' : 'person' };
      if (hasCultist) {
        G.v1.activeRuleDefinitions = [{
          ruleId: 'cultist_ignore_forbid_intrigue', timing: 'card_resolve', mandatory: false,
          characterId: 'boy_student', source: 'role:cultist',
        }];
      }
      G.v1.playedCards = [
        { id: 'intrigue', cardTemplateId: 'mastermind_intrigue_plus_1', owner: 'mastermind',
          targetType, targetId: target, faceUp: false, playedBySeat: '0' },
        { id: 'forbid', cardTemplateId: 'protagonist_forbid_intrigue', owner: 'protagonist',
          targetType, targetId: target, faceUp: false, playedBySeat: '1', playedFromDeck: '1' },
      ];
      if (moveCultist) {
        G.v1.playedCards.push({
          id: 'move', cardTemplateId: 'mastermind_move_vertical', owner: 'mastermind',
          targetType: 'character', targetId: 'boy_student', faceUp: false, playedBySeat: '0',
        });
      }
      return G;
    },
  };
  const multiplayer = Local();
  const matchID = [target, !!moveCultist, hasCultist, activate].join('-');
  const director = Client({ game, multiplayer, matchID, playerID: '0', numPlayers: 2 });
  const protagonist = Client({ game, multiplayer, matchID, playerID: '1', numPlayers: 2 });
  director.start();
  protagonist.start();
  try {
    const snapshot = () => {
      const { G, ctx, _stateID, log } = protagonist.getState()!;
      return JSON.parse(JSON.stringify({ G, ctx, _stateID, log },
        (key, value) => /^(recordedAt|elapsedMs|epochMs)$/u.test(key) ? undefined : value));
    };
    const before = snapshot();
    expect(before.ctx.phase).toBe('resolve_cards');
    expect(before.G.v1.playedCards.length).toBeGreaterThanOrEqual(2);
    expect(before.G.v1.playedCards.every((card: { faceUp: boolean }) => card.faceUp)).toBe(true);
    expect(getCultistCardResolveChoices(director.getState()!.G)).toEqual(hasCultist ? ['boy_student'] : []);
    expect(getCultistCardResolveChoices(protagonist.getState()!.G)).toEqual([]);
    director.moves.advancePhase(activate ? ['boy_student'] : []);

    const settled = snapshot();
    expect(settled.G.v1.playedCards).toEqual([]);
    expect(settled.G.v1.cardResolveImmunities).toEqual([]);
    expect(settled.log).toContainEqual(expect.objectContaining({
      action: expect.objectContaining({
        type: 'MAKE_MOVE', payload: expect.objectContaining({ type: 'advancePhase', args: null }),
      }),
    }));
    expect(JSON.stringify(settled.G.v1.timeline)).not.toContain('cultist_ignore_forbid_intrigue');
    const affected = targetType === 'location'
      ? settled.G.v1.locations[target] : settled.G.v1.characters[target];

    director.moves.advancePhase();
    expect(protagonist.getState()!.ctx.phase).toBe('mastermind_abilities');
    return { before, settled, intrigue: affected.tokens.intrigue };
  } finally {
    protagonist.stop();
    director.stop();
  }
}

it.each<SettlementCase>([
  { target: 'boy_student', targetType: 'character', inScope: true },
  { target: 'girl_student', targetType: 'character', inScope: true },
  { target: 'school', targetType: 'location', inScope: true },
  { target: 'doctor', targetType: 'character', inScope: false },
  { target: 'shrine', targetType: 'location', inScope: true, moveCultist: true },
  { target: 'school', targetType: 'location', inScope: false, moveCultist: true },
])('only bypasses a forbid on $target in the optional ability’s area', (entry) => {
  const used = resolve(entry, true, true);
  const passed = resolve(entry, true, false);
  const absent = resolve(entry, false, false);
  expect(used.intrigue).toBe(entry.inScope ? 1 : 0);
  expect(passed.intrigue).toBe(0);
  expect(absent).toEqual(passed);
  if (!entry.inScope) expect(used).toEqual(passed);
});
