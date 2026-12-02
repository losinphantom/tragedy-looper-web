import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { getPlayableHand } from '../action-cards/cardRegistry';
import { TragedyLooper } from '../game';

it('takes two local multiplayer clients from tutorial lobby to the announced winner', () => {
  const multiplayer = Local();
  const mastermind = Client({ game: TragedyLooper, multiplayer, playerID: '0', numPlayers: 2 });
  const protagonist = Client({ game: TragedyLooper, multiplayer, playerID: '1', numPlayers: 2 });
  mastermind.start();
  protagonist.start();
  try {
    const state = () => mastermind.getState()!;
    const mm = mastermind.moves;
    const player = protagonist.moves;
    mm.selectScript('first_steps_sample');
    expect(state().ctx.phase).toBe('lobby_wait');
    player.toggleReady();
    mm.startGame();
    expect(state().G.v1.settings.playerCount).toBe(2);

    const locations = ['city', 'school', 'hospital'];
    const playThree = (client: typeof mastermind, seat: string) => {
      const { G } = client.getState()!;
      const hand = getPlayableHand(G.seatHands[seat], G.board.usedOncePerLoopCards, seat);
      if (seat === '0' && G.day <= 3) {
        const card = G.day === 1 ? 'mastermind_move_vertical' : 'mastermind_unease_plus_1';
        expect(hand).toContain(card);
        client.moves.playCard(card, 'character', 'boy_student');
        hand.splice(hand.indexOf(card), 1);
        hand.slice(0, 2).forEach((id, index) => client.moves.playCard(id, 'location', locations[index]));
      } else {
        hand.slice(0, 3).forEach((card, index) => client.moves.playCard(card, 'location', locations[index]));
      }
      expect(client.getState()!.G.v1.playedCards.filter(card => card.playedBySeat === seat)).toHaveLength(3);
      client.moves.advancePhase();
    };

    const incidentDays: number[] = [];
    for (let step = 0; step < 50 && state().ctx.phase !== 'match_end'; ++step) {
      const { ctx, G, _stateID } = state();
      switch (ctx.phase) {
        case 'mastermind_plan': playThree(mastermind, '0'); break;
        case 'protagonist_plan': playThree(protagonist, '1'); break;
        case 'mastermind_abilities':
        case 'day_end':
          if (G.v1.pendingAbilities.length) mm.finishAbilities();
          else mm.advancePhase();
          break;
        case 'goodwill_window':
          if (G.v1.goodwillInteraction.phase === 'leader_choosing') player.skipAllAbilities();
          else player.advancePhase();
          break;
        case 'incidents': {
          const incidents = G.v1.pendingInteractions.filter(interaction => interaction.kind === 'incident_resolution');
          for (const incident of incidents) {
            expect(protagonist.getState()!.G.v1.incidentCulprits).toEqual({});
            if (incident.incidentId === 'murder') {
              expect(incident.targetSlots[0]?.eligibleCharacterIds).toEqual([]);
              mm.resolveIncident(incident.sourceId!, true);
              expect(state().G.v1.loopState.triggeredIncidents).toContain(3);
              expect(state().G.v1.characters.boy_student.alive).toBe(true);
              expect(Object.values(state().G.v1.characters).every(character => character.alive)).toBe(true);
            } else {
              mm.resolveIncident(incident.sourceId!, false);
            }
            expect(state().G.v1.pendingInteractions).not.toContainEqual(incident);
            incidentDays.push(incident.day);
          }
          mm.confirmIncidentsComplete();
          break;
        }
        case 'loop_end_check':
          if (G.v1.pendingInteractions.some(interaction => interaction.kind === 'loop_result_resolution')) {
            mm.confirmLoopResult();
          } else {
            mm.advancePhase();
          }
          break;
        default: mm.advancePhase();
      }
      expect(state()._stateID, `stuck: ${ctx.phase}, day ${G.day}`).toBeGreaterThan(_stateID);
    }
    expect(incidentDays).toEqual([1, 3]);
    expect(state().ctx.phase).toBe('match_end');
    expect(state().G.day).toBe(4);
    expect(protagonist.getState()!.G.v1.winner).toBe('protagonist');
  } finally {
    protagonist.stop();
    mastermind.stop();
  }
});
