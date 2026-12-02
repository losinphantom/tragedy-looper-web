import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';

it.each([
  { leaderMode: false, seats: ['1', '2'], shared: '3' },
  { leaderMode: true, seats: ['1', '3'], shared: '2' },
])('plays and passes three physical decks in three-player mode ($leaderMode)', ({ leaderMode, seats, shared }) => {
  const multiplayer = Local();
  const clients = ['0', ...seats].map(playerID => Client({
    game: TragedyLooper, multiplayer, matchID: `three-${leaderMode}`, numPlayers: 4, playerID,
  }));
  const [director, first, second] = clients;
  const [firstDeck, secondDeck] = seats;
  const directorState = () => director.getState()!;
  const phase = () => directorState().ctx.phase;
  const limited = 'protagonist_goodwill_plus_2';
  const reusable = 'protagonist_unease_plus_1';
  clients.forEach(client => client.start());

  const enterProtagonistPlanning = () => {
    expect(phase()).toBe('day_start');
    director.moves.advancePhase();
    expect(phase()).toBe('mastermind_plan');
    const cards = directorState().G.seatHands['0'].slice(0, 3);
    cards.forEach((id, index) => director.moves.playCard(id, 'location', ['city', 'school', 'hospital'][index]));
    director.moves.advancePhase();
    expect(phase()).toBe('protagonist_plan');
  };

  try {
    director.moves.selectScript('first_steps_sample');
    if (leaderMode) director.moves.updateSetting('leaderMode', true);
    first.moves.toggleReady();
    second.moves.toggleReady();
    director.moves.startGame();
    expect(directorState().G.v1.settings.playerCount).toBe(3);
    director.moves.advancePhase();
    enterProtagonistPlanning();

    expect(Object.keys(first.getState()!.G.seatHands).sort()).toEqual([firstDeck, shared].sort());
    expect(Object.keys(second.getState()!.G.seatHands)).toEqual([secondDeck]);
    expect(Object.keys(directorState().G.seatHands)).toEqual(['0']);

    first.moves.playCard(reusable, 'location', 'city', firstDeck);
    const played = () => directorState().G.v1.playedCards.filter(card => card.owner === 'protagonist');
    expect(played().map(card => card.playedFromDeck)).toEqual([firstDeck]);
    first.moves.playCard(limited, 'location', 'school', firstDeck);
    first.moves.playCard(limited, 'location', 'school', secondDeck);
    expect(played()).toHaveLength(1);
    first.moves.advancePhase();
    expect(first.getState()!.G.v1.readyPlayers[firstDeck]).toBeFalsy();

    first.moves.playCard(limited, 'location', 'school', shared);
    const recalledId = played().find(card => card.playedFromDeck === shared)!.id;
    first.moves.recallCard(recalledId);
    expect(first.getState()!.G.seatHands[shared]).toContain(limited);
    first.moves.playCard(limited, 'location', 'school', shared);
    expect(played().map(card => card.playedFromDeck)).toEqual([firstDeck, shared]);
    expect(JSON.stringify(second.getState()!.log)).not.toContain(limited);
    first.moves.advancePhase();
    expect(phase()).toBe('protagonist_plan');
    const confirmedSharedCard = played().find(card => card.playedFromDeck === shared)!;
    first.moves.recallCard(confirmedSharedCard.id);
    if (leaderMode) {
      expect(played()).toContainEqual(confirmedSharedCard);
    } else {
      expect(first.getState()!.G.v1.readyPlayers[firstDeck]).toBe(false);
      first.moves.playCard(limited, 'location', 'school', shared);
      first.moves.advancePhase();
    }
    second.moves.playCard(reusable, 'location', 'shrine', secondDeck);
    second.moves.advancePhase();
    expect(phase()).toBe('resolve_cards');
    expect(directorState().G.board.usedOncePerLoopCards).toContain(`${shared}:${limited}`);

    director.moves.advancePhase();
    expect(phase()).toBe('mastermind_abilities');
    director.moves.finishAbilities();
    director.moves.advancePhase();
    expect(phase()).toBe('goodwill_window');
    first.moves.advancePhase();
    expect(phase()).toBe('incidents');
    director.moves.resolveIncident('1_increasing_unease', false);
    director.moves.confirmIncidentsComplete();
    expect(phase()).toBe('day_end');
    expect(directorState().G.v1.leader).toBe(secondDeck);
    director.moves.advancePhase();
    enterProtagonistPlanning();

    expect(first.getState()!.G.seatHands).not.toHaveProperty(shared);
    expect(second.getState()!.G.seatHands[shared]).not.toContain(limited);
    expect(second.getState()!.G.seatHands[secondDeck]).toContain(limited);
    expect(first.getState()!.G.seatHands[firstDeck]).toContain(limited);
    second.moves.playCard(limited, 'location', 'city', shared);
    expect(played()).toHaveLength(0);
    second.moves.playCard(limited, 'location', 'city', secondDeck);
    second.moves.playCard(reusable, 'location', 'school', shared);
    second.moves.advancePhase();
    first.moves.playCard(limited, 'location', 'shrine', firstDeck);
    first.moves.advancePhase();
    expect(phase()).toBe('resolve_cards');
  } finally {
    clients.forEach(client => client.stop());
  }
});
