import { describe, expect, it } from 'vitest';
import type { Ctx } from 'boardgame.io';
import { TragedyLooper } from '../game';
import { createEmptyTokenBag } from '../utils/tokenHelpers';
import { getLegalCardPlacementTargets } from './cardValidator';

function setup() {
  const G = TragedyLooper.setup!({} as Parameters<NonNullable<typeof TragedyLooper.setup>>[0]);
  G.v1.settings.playerCount = 3;
  G.v1.leader = '1';
  G.seatHands = {
    '0': ['mastermind_unease_plus_1'],
    '1': ['protagonist_goodwill_plus_1'],
    '2': ['protagonist_goodwill_plus_1'],
    '3': ['protagonist_goodwill_plus_1'],
  };
  G.v1.characters = Object.fromEntries(['girl_student', 'doctor', 'patient', 'boy_student'].map(id => [
    id,
    { alive: id !== 'boy_student', locationId: 'school', tokens: createEmptyTokenBag() },
  ]));
  for (const id of ['city', 'school']) G.v1.locations[id] = { tokens: createEmptyTokenBag() };
  return G;
}

describe('card placement targets from a seat view', () => {
  const protagonistCard = { cardTemplateId: 'protagonist_goodwill_plus_1', deckId: '2' };
  const mastermindCard = { cardTemplateId: 'mastermind_unease_plus_1', deckId: '0' };

  it('excludes same-side occupancy from a shared deck but permits counterplay and location bluffs', () => {
    const G = setup();
    const ctx = { phase: 'protagonist_plan' } as Ctx;
    G.v1.playedCards = [
      { id: '1', owner: 'protagonist', playedBySeat: '1', playedFromDeck: '3', cardTemplateId: 'protagonist_move_vertical', targetType: 'character', targetId: 'girl_student', faceUp: false },
      { id: '2', owner: 'protagonist', playedBySeat: '1', playedFromDeck: '1', cardTemplateId: 'protagonist_unease_plus_1', targetType: 'location', targetId: 'school', faceUp: false },
      { id: '3', owner: 'mastermind', playedBySeat: '0', cardTemplateId: 'mastermind_intrigue_plus_1', targetType: 'character', targetId: 'doctor', faceUp: false },
      { id: '4', owner: 'mastermind', playedBySeat: '0', cardTemplateId: 'mastermind_move_vertical', targetType: 'location', targetId: 'city', faceUp: false },
    ];
    const view = TragedyLooper.playerView!({ G, ctx, playerID: '2' });
    expect(view.v1.playedCards.map(card => card.cardTemplateId)).toEqual(Array(4).fill('hidden'));
    const eligible = getLegalCardPlacementTargets(view, '2', ctx.phase, protagonistCard);
    expect(eligible.characters).toEqual(new Set(['doctor', 'patient']));
    expect(eligible.locations.has('school')).toBe(false);
    expect(eligible.locations.has('city')).toBe(true);
  });

  it('applies private target immunities for the Mastermind only', () => {
    const G = setup();
    G.v1.hiddenRoles = { patient: 'werewolf', doctor: 'prophet' };
    const protagonistCtx = { phase: 'protagonist_plan' } as Ctx;
    const protagonist = TragedyLooper.playerView!({ G, ctx: protagonistCtx, playerID: '2' });
    expect(protagonist.v1.hiddenRoles).toEqual({});
    expect(getLegalCardPlacementTargets(protagonist, '2', protagonistCtx.phase, protagonistCard).characters)
      .toEqual(new Set(['girl_student', 'doctor', 'patient']));

    const mastermindCtx = { phase: 'mastermind_plan' } as Ctx;
    const mastermind = TragedyLooper.playerView!({ G, ctx: mastermindCtx, playerID: '0' });
    expect(getLegalCardPlacementTargets(mastermind, '0', mastermindCtx.phase, mastermindCard).characters)
      .toEqual(new Set(['girl_student']));
  });

  it('does not offer a card target outside the current ordered seat or when the deck is spent', () => {
    const G = setup();
    G.v1.settings.leaderMode = true;
    G.v1.leaderTurnOrder = ['1', '2'];
    G.v1.leaderTurnIndex = 0;
    const targets = () => getLegalCardPlacementTargets(G, '2', 'protagonist_plan', protagonistCard);
    expect(targets()).toEqual({ characters: new Set(), locations: new Set() });
    G.v1.leaderTurnIndex = 1;
    expect(targets().locations.has('city')).toBe(true);
    G.v1.playedCards.push({
      id: '1', owner: 'protagonist', playedBySeat: '2', playedFromDeck: '2', cardTemplateId: 'protagonist_move_vertical',
      targetType: 'location', targetId: 'school', faceUp: false,
    });
    expect(targets()).toEqual({ characters: new Set(), locations: new Set() });
  });

  it('honors public Ex restrictions and the Mastermind-only daily limit', () => {
    const G = setup();
    G.v1.ex.enabled = true;
    G.v1.characters.patient.exCardCount = 1;
    expect(getLegalCardPlacementTargets(G, '2', 'protagonist_plan', protagonistCard).characters.has('patient')).toBe(false);
    expect(getLegalCardPlacementTargets(G, '0', 'mastermind_plan', mastermindCard).characters.has('patient')).toBe(true);

    G.v1.loopState.abilityUsage['__secret_key_card_limit'] = { usedToday: true, usedThisLoop: false };
    G.v1.playedCards.push({
      id: '1', owner: 'mastermind', playedBySeat: '0', cardTemplateId: 'mastermind_move_vertical',
      targetType: 'location', targetId: 'school', faceUp: false,
    });
    expect(getLegalCardPlacementTargets(G, '0', 'mastermind_plan', mastermindCard))
      .toEqual({ characters: new Set(), locations: new Set() });
    expect(getLegalCardPlacementTargets(G, '2', 'protagonist_plan', protagonistCard).locations.has('school')).toBe(true);
  });
});
