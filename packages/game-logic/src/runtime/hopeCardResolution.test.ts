import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildMastermindDeck, buildProtagonistDeck } from '../action-cards/cardRegistry';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const hope = 'protagonist_hope_plus_1';
const ordinary = 'protagonist_unease_plus_1';

it.each(['different-seats', 'same-seat-separate-decks', 'single-play'] as const)(
  'resolves the full day of Hope cards and returns or consumes the physical cards (%s)',
  scenario => {
    const multiple = scenario !== 'single-play';
    const fromSharedDeck = scenario === 'same-seat-separate-decks';
    const game = {
      ...TragedyLooper,
      phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
        id, { ...phase, start: id === 'mastermind_plan' },
      ])),
      setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
        const G = TragedyLooper.setup!(...args);
        G.scriptOpen = { tragedySetId: 'another_horizon_revised' } as NonNullable<typeof G.scriptOpen>;
        G.day = 1;
        G.daysPerLoop = 3;
        G.maxLoops = 3;
        G.v1.settings.playerCount = 3;
        G.v1.characters.doctor = { locationId: 'hospital', alive: true, tokens: createEmptyTokenBag() };
        G.v1.characters.boy_student = { locationId: 'school', alive: true, tokens: createEmptyTokenBag() };
        G.v1.characters.girl_student = { locationId: 'school', alive: true, tokens: createEmptyTokenBag() };
        G.v1.locations.city = { tokens: createEmptyTokenBag() };
        G.v1.locations.shrine = { tokens: createEmptyTokenBag() };
        G.seatHands = {
          '0': buildMastermindDeck({ tenthAnniversary: true }),
          '1': buildProtagonistDeck({ tenthAnniversary: true }),
          '2': buildProtagonistDeck({ tenthAnniversary: true }),
          '3': buildProtagonistDeck({ tenthAnniversary: true }),
        };
        return G;
      },
    };
    const multiplayer = Local();
    const clients = ['0', '1', '2'].map(playerID => Client({
      game, multiplayer, playerID, numPlayers: 3, matchID: scenario,
    }));
    const [director, leader, partner] = clients;
    const publicState = () => leader.getState()!;
    clients.forEach(client => client.start());
    try {
      director.moves.playCard('mastermind_forbid_goodwill', 'character', 'doctor');
      director.moves.playCard('mastermind_intrigue_plus_1', 'location', 'city');
      director.moves.playCard('mastermind_intrigue_plus_2', 'location', 'shrine');
      director.moves.advancePhase();
      expect(publicState().ctx.phase).toBe('protagonist_plan');
      leader.moves.playCard(hope, 'character', 'doctor', '1');
      leader.moves.playCard(fromSharedDeck ? hope : ordinary, 'character', 'boy_student', '3');
      partner.moves.playCard(scenario === 'different-seats' ? hope : ordinary, 'character', 'girl_student', '2');
      const expectedDecks = scenario === 'different-seats' ? ['1', '2'] : fromSharedDeck ? ['1', '3'] : ['1'];
      const played = [leader, partner].flatMap(client => client.getState()!.G.v1.playedCards);
      expect(played.filter(c => c.cardTemplateId === hope).map(c => c.playedFromDeck)).toEqual(expectedDecks);
      const before = { ...leader.getState()!.G.seatHands, ...partner.getState()!.G.seatHands };
      for (const id of expectedDecks) expect(before[id]).not.toContain(hope);
      expect(publicState().G.v1.characters.doctor.tokens.hope).toBe(0);

      leader.moves.advancePhase();
      partner.moves.advancePhase();
      expect(publicState().ctx.phase).toBe('resolve_cards');
      const { G } = publicState();
      const unblocked = G.v1.characters[fromSharedDeck ? 'boy_student' : 'girl_student'];
      expect(G.v1.characters.doctor.tokens).toMatchObject({ hope: multiple ? 0 : 1, goodwill: 0 });
      expect(unblocked.tokens).toMatchObject({ hope: 0, goodwill: multiple ? 1 : 0 });
      expect(G.v1.playedCards).toHaveLength(0);
      const after = { ...leader.getState()!.G.seatHands, ...partner.getState()!.G.seatHands };
      for (const id of ['1', '2', '3']) {
        expect(after[id].filter(card => card === hope)).toHaveLength(multiple ? 1 : 0);
      }
    } finally {
      clients.forEach(client => client.stop());
    }
  },
);
