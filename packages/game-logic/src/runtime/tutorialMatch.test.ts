import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { getPlayableHand } from '../action-cards/cardRegistry';
import { TragedyLooper } from '../game';
import { getActionDeckIdsForSeat } from '../playerConfig';

it.each([
  ['survive', false], ['key_person', false], ['protagonists', false],
  ['key_person_pass', false], ['rumor_btx', false],
  ['survive', true], ['key_person', true],
] as const)('takes two local clients through a tutorial match (%s, auto: %s)', (scenario, automatic) => {
  const multiplayer = Local();
  const mastermind = Client({ game: TragedyLooper, multiplayer, matchID: `${scenario}-${automatic}`, playerID: '0', numPlayers: 2 });
  let protagonist = Client({ game: TragedyLooper, multiplayer, matchID: `${scenario}-${automatic}`, playerID: '1', numPlayers: 2 });
  mastermind.start();
  protagonist.start();
  try {
    const state = () => mastermind.getState()!;
    const mm = mastermind.moves;
    let player = protagonist.moves;
    mm.selectScript(scenario === 'rumor_btx' ? 'traditional_ensemble_murder' : 'first_steps_sample');
    expect(state().ctx.phase).toBe('lobby_wait');
    if (automatic) mm.updateSetting('autoResolve', true);
    expect(protagonist.getState()!.G.v1.settings.autoResolve).toBe(automatic);
    player.toggleReady();
    mm.startGame();
    expect(state().G.v1.settings.playerCount).toBe(2);

    const attack = scenario === 'key_person_pass' ? 'key_person' : scenario;
    const pass = scenario === 'key_person_pass';
    const locations = ['city', 'school', 'hospital'];
    const playThree = (client: typeof mastermind, seat: string) => {
      const { G } = client.getState()!;
      const hand = getPlayableHand(G.seatHands[seat], G.board.usedOncePerLoopCards, seat);
      if (seat === '0' && G.day <= 3) {
        const card = scenario === 'survive'
          ? G.day === 1 ? 'mastermind_move_vertical' : 'mastermind_unease_plus_1'
          : G.day === 1 ? 'mastermind_intrigue_plus_2' : 'mastermind_intrigue_plus_1';
        const target = attack === 'key_person' ? 'girl_student' : 'boy_student';
        expect(hand).toContain(card);
        client.moves.playCard(card, 'character', target);
        hand.splice(hand.indexOf(card), 1);
        hand.slice(0, 2).forEach((id, index) => client.moves.playCard(id, 'location', locations[index]));
      } else if (seat === '0') {
        hand.slice(0, 3).forEach((card, index) => client.moves.playCard(card, 'location', locations[index]));
      } else {
        const limited = 'protagonist_forbid_movement';
        if (scenario === 'survive' && G.day === 2) {
          expect(G.board.usedOncePerLoopCards).toContain(`1:${limited}`);
          expect(G.board.usedOncePerLoopCards).not.toContain(`2:${limited}`);
          expect(G.board.usedOncePerLoopCards).not.toContain(`3:${limited}`);
          expect(G.seatHands['1']).not.toContain(limited);
          expect(G.seatHands['2']).toContain(limited);
          expect(G.seatHands['3']).toContain(limited);
          client.moves.playCard(limited, 'location', 'shrine', '1');
          expect(client.getState()!.G.v1.playedCards.filter(card => card.playedBySeat === seat)).toHaveLength(0);
        }
        getActionDeckIdsForSeat(G, seat).forEach((deckId, index) => {
          const useLimited = scenario === 'survive'
            && ((G.day === 1 && deckId === '1') || (G.day === 2 && deckId !== '1'));
          const card = useLimited ? limited
            : getPlayableHand(G.seatHands[deckId], G.board.usedOncePerLoopCards, deckId)[0];
          client.moves.playCard(card, 'location', locations[index], deckId);
          if (scenario === 'survive' && G.day === 1 && deckId === '1') {
            client.moves.playCard('protagonist_unease_plus_1', 'location', 'shrine', deckId);
            expect(client.getState()!.G.v1.playedCards.filter(card => card.playedBySeat === seat)).toHaveLength(1);
          }
        });
        expect(client.getState()!.G.v1.playedCards.filter(card => card.playedBySeat === seat)
          .map(card => card.playedFromDeck)).toEqual(['1', '2', '3']);
      }
      expect(client.getState()!.G.v1.playedCards.filter(card => card.playedBySeat === seat)).toHaveLength(3);
      client.moves.advancePhase();
    };

    const incidentDays: number[] = [];
    let nightLosses = 0;
    let passedNightChoices = 0;
    let rumorUses = 0;
    match: for (let step = 0; step < 140 && state().ctx.phase !== 'match_end'; ++step) {
      const { ctx, G, _stateID } = state();
      switch (ctx.phase) {
        case 'mastermind_plan': playThree(mastermind, '0'); break;
        case 'protagonist_plan': playThree(protagonist, '1'); break;
        case 'day_end': {
          if (automatic && scenario === 'survive' && G.day === 1) {
            expect(Object.values(G.v1.characters).every(character => character.tokens.paranoia === 0)).toBe(true);
            expect(G.v1.loopState.triggeredIncidents).not.toContain(1);
            const resolution = protagonist.getState()!.G.v1.timeline.facts.find(fact =>
              fact.source.id === 'settleAutomaticIncident' && fact.gameTime.day === 1);
            expect(resolution?.payload).toMatchObject({ outcome: 'incident_not_triggered' });
          }
          if (automatic && scenario === 'survive' && G.day === 3) {
            expect(incidentDays).toEqual([]);
            expect(state().G.v1.loopState.triggeredIncidents).toContain(3);
            expect(Object.values(G.v1.characters).every(character => character.alive)).toBe(true);
            const before = protagonist.getState()!.G;
            expect(before.v1.pendingInteractions.some(item => item.kind === 'incident_resolution')).toBe(false);
            const resolution = before.v1.timeline.facts.find(fact =>
              fact.source.id === 'settleAutomaticIncident' && fact.gameTime.day === 3);
            expect(resolution?.payload).toMatchObject({ outcome: 'incident_triggered' });
            protagonist.stop();
            protagonist = Client({ game: TragedyLooper, multiplayer, matchID: `${scenario}-${automatic}`, playerID: '1', numPlayers: 2 });
            protagonist.start();
            player = protagonist.moves;
            expect(protagonist.getState()!.ctx.phase).toBe('day_end');
            expect(protagonist.getState()!.G).toEqual(before);
            expect(protagonist.getState()!.G.v1.incidentCulprits).toEqual({});
          }
          const nightChoice = G.v1.pendingAbilities.find(ability => ability.ruleId === `killer_day_end_${attack}`);
          expect(protagonist.getState()!.G.v1.pendingAbilities).toEqual([]);
          expect(protagonist.getState()!.G.v1.pendingInteractions.some(item => item.kind === 'mastermind_ability')).toBe(false);
          if (nightChoice) {
            expect(nightChoice.mandatory).toBe(false);
            if (pass) {
              const logBefore = protagonist.getState()!.log.length;
              passedNightChoices++;
              mm.advancePhase();
              expect(state().G.v1.characters.girl_student.alive).toBe(true);
              expect(protagonist.getState()!.log.slice(logBefore)
                .filter(entry => entry.action.type === 'MAKE_MOVE').map(entry => entry.action.payload.type))
                .toEqual(['advancePhase']);
              break;
            }
            expect(G.day).toBe(attack === 'key_person' ? 1 : 3);
            mm.confirmAbility(nightChoice.id);
            const lossPhase = G.loopIndex + 1 === G.maxLoops ? 'match_end' : 'time_spiral';
            expect(state().ctx.phase).toBe(automatic ? lossPhase : 'loop_end_check');
            const playerState = protagonist.getState()!;
            expect(JSON.stringify(playerState.log)).not.toContain(nightChoice.id);
            const publicFacts = playerState.G.v1.timeline.facts;
            expect(JSON.stringify(publicFacts)).not.toMatch(/killer_day_end_|杀手 boy_student|关键人物 girl_student/);
            const publicConfirmationFacts = publicFacts.filter(fact => fact.source.id === 'confirmAbility');
            expect(publicConfirmationFacts.every(fact => fact.actor?.characterId == null)).toBe(true);
            nightLosses++;
            break;
          }
          mm.advancePhase();
          if (scenario === 'survive' && G.day === 4) {
            expect(state().ctx.phase).toBe(automatic ? 'match_end' : 'loop_end_check');
          }
          break;
        }
        case 'mastermind_abilities': {
          if (G.v1.abilityPhase === 'done') {
            mm.advancePhase();
            break;
          }
          const ruleId = scenario === 'rumor_btx' ? 'btx_unsettling_rumor_once_per_loop' : 'an_unsettling_rumor_once_per_loop';
          const choice = G.v1.pendingAbilities.find(ability => ability.ruleId === ruleId);
          if (scenario === 'rumor_btx' || (scenario === 'survive' && G.day === 2) || (scenario === 'key_person' && G.day === 1)) {
            expect(choice?.mandatory).toBe(false);
            expect(choice?.targetSlots).toMatchObject([{ slotId: 'target', kind: 'location', eligibleLocationIds: expect.arrayContaining(locations) }]);
            expect(protagonist.getState()!.G.v1.pendingAbilities).toEqual([]);
            const before = G.v1.locations.shrine.tokens.intrigue ?? 0;
            mm.confirmAbility(choice!.id);
            mm.confirmAbility(choice!.id, { target: 'girl_student' });
            expect(state()._stateID).toBe(_stateID);
            expect(state().G.v1.loopState.abilityUsage[ruleId]).toBeUndefined();

            mm.confirmAbility(choice!.id, { target: 'shrine' });
            expect(state().G.v1.locations.shrine.tokens.intrigue).toBe(before + 1);
            expect(state().G.v1.loopState.abilityUsage[ruleId].usedThisLoop).toBe(true);
            const publicState = protagonist.getState()!;
            expect(publicState.G.v1.locations.shrine.tokens.intrigue).toBe(before + 1);
            expect(publicState.G.v1.loopState.abilityUsage).toEqual({});
            expect(JSON.stringify([publicState.log, publicState.G.v1.timeline.facts])).not.toMatch(/unsettling_rumor|流言四起/);
            mm.confirmAbility(choice!.id, { target: 'shrine' });
            expect(state().G.v1.locations.shrine.tokens.intrigue).toBe(before + 1);
            rumorUses++;
            if (scenario === 'rumor_btx') break match;
          } else if (scenario === 'survive') {
            expect(!!choice).toBe(G.day === 1);
            if (choice) {
              mm.skipAbility(choice.id);
              expect(state().G.v1.loopState.abilityUsage[ruleId]).toBeUndefined();
            }
          }
          const next = state();
          if (next.ctx.phase === 'mastermind_abilities') {
            if (next.G.v1.pendingAbilities.length) mm.finishAbilities();
            else mm.advancePhase();
          }
          break;
        }
        case 'goodwill_window':
          if (automatic) expect(G.v1.goodwillInteraction.phase, 'empty Goodwill needs no click').toBe('leader_choosing');
          if (G.v1.goodwillInteraction.phase === 'leader_choosing') player.skipAllAbilities();
          else player.advancePhase();
          break;
        case 'incidents': {
          const incidents = G.v1.pendingInteractions.filter(interaction => interaction.kind === 'incident_resolution');
          for (const incident of incidents) {
            expect(protagonist.getState()!.G.v1.incidentCulprits).toEqual({});
            if (scenario === 'survive' && incident.incidentId === 'murder') {
              expect(incident.targetSlots[0]?.eligibleCharacterIds).toEqual([]);
              expect(automatic).toBe(false);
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
    if (scenario === 'rumor_btx') {
      expect(rumorUses).toBe(1);
      return;
    }
    expect(state().ctx.phase).toBe('match_end');
    expect(rumorUses).toBe(scenario === 'survive' ? 1 : scenario === 'key_person' ? 3 : 0);
    if (scenario === 'survive' || pass) {
      if (pass) expect(passedNightChoices).toBe(4);
      expect(incidentDays).toEqual(automatic ? [] : [1, 3]);
      expect(state().G.day).toBe(4);
      expect(protagonist.getState()!.G.v1.winner).toBe('protagonist');
      if (automatic) {
        const visibleResult = (client: typeof protagonist) => {
          const { G, ctx } = client.getState()!;
          return {
            phase: ctx.phase, winner: G.v1.winner, day: G.day, log: G.publicLog,
            finalAnnouncements: G.v1.eventLogs.filter(event =>
              (event.payload as { resultType?: string }).resultType === 'game_victory'),
          };
        };
        const result = visibleResult(protagonist);
        expect(result.finalAnnouncements).toHaveLength(1);
        expect(result.log.filter(line => line === '═══ 🏆 主角团获胜！═══')).toHaveLength(1);
        expect(visibleResult(mastermind)).toEqual(result);

        protagonist.stop();
        protagonist = Client({ game: TragedyLooper, multiplayer, matchID: `${scenario}-${automatic}`, playerID: '1', numPlayers: 2 });
        protagonist.start();
        expect(visibleResult(protagonist)).toEqual(result);
      }
    } else {
      expect(nightLosses).toBe(3);
      expect(protagonist.getState()!.G.v1.winner).toBe('mastermind');
    }
  } finally {
    protagonist.stop();
    mastermind.stop();
  }
}, 20000);
