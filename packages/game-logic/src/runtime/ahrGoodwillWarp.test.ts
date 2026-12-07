import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { buildProtagonistDeck } from '../data/cardService';
import { TragedyLooper } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { configureExForSet } from '../rules/incidentEx';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

export function goodwillWarpGame(scenario: string): typeof TragedyLooper {
  const puppet = scenario === 'puppet' || scenario === 'puppet-pass';
  const firstPhase = puppet ? 'mastermind_abilities' : 'goodwill_window';
  return {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === firstPhase },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = scenario === 'base' ? 'basic_tragedy' : 'another_horizon_revised';
      G.scriptOpen = {
        tragedySetId, loops: 2, daysPerLoop: 4, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: [],
        contentPackageStatus: 'compliant', contentPackageReasonCodes: [],
      };
      configureExForSet(G, tragedySetId);
      G.day = 1;
      G.daysPerLoop = 4;
      G.maxLoops = 2;
      G.v1.settings.playerCount = 2;
      const at = (locationId: string, goodwill = 0, paranoia = 0) =>
        ({ alive: true, locationId, tokens: { ...createEmptyTokenBag(), goodwill, paranoia } });
      G.v1.characters = {
        soldier: at('city', 5),
        police_officer: at('city', 5),
        girl_student: at('city'),
        doctor: at('city', 2),
        boy_student: at('school'),
        ...(puppet ? { class_rep: at('school', 2) } : {}),
      };
      if (scenario === 'dark') {
        G.v1.ex.gauge = 1;
        G.v1.characters.police_officer.tokens.goodwill = 0;
        G.v1.characters.police_officer.tokens.paranoia = 5;
      }
      if (scenario === 'refuse') G.v1.hiddenRoles.soldier = 'marionette';
      if (puppet) {
        const card = 'protagonist_forbid_movement';
        G.board.usedOncePerLoopCards = ['1:' + card];
        G.seatHands['1'] = buildProtagonistDeck().filter(id => id !== card);
        G.v1.activePlots = ['puppet_strings'];
        G.v1.hiddenRoles.class_rep = 'obsessive';
        G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, G.v1.activePlots, G.v1.hiddenRoles, []);
      }
      return G;
    },
  };
}

it.each(['soldier-target', 'soldier-immunity', 'police', 'two', 'dark', 'puppet',
  'puppet-pass', 'refuse', 'repeatable', 'base'])('settles a Goodwill Warp only at Day End (%s)', scenario => {
  const game = goodwillWarpGame(scenario);
  const multiplayer = Local();
  const clients = ['0', '1'].map(playerID =>
    Client({ game, multiplayer, matchID: scenario, playerID, numPlayers: 2 }));
  const [mm, p] = clients;
  clients.forEach(client => client.start());
  const state = () => p.getState()!;
  const hidden = () => mm.getState()!.G;
  const use = (charId: string, abilityId: string, targets?: Record<string, string>, allow = true) => {
    p.moves.declareAbility(charId, abilityId, targets);
    expect(hidden().v1.goodwillInteraction.currentDeclaration?.abilityId).toBe(abilityId);
    mm.moves.resolveAbility(allow);
  };
  try {
    if (scenario === 'puppet' || scenario === 'puppet-pass') {
      const option = hidden().v1.pendingAbilities.find(a => a.abilityId === 'class_rep_gw2')!;
      expect(option).toBeDefined();
      const cardKey = '1:protagonist_forbid_movement';
      if (scenario === 'puppet') {
        const version = state()._stateID;
        mm.moves.confirmAbility(option.id, { card: '2:protagonist_forbid_movement' });
        expect(state()._stateID).toBe(version);
        mm.moves.confirmAbility(option.id, { card: cardKey });
        expect(state().G.board.usedOncePerLoopCards).not.toContain(cardKey);
      }
      mm.moves.advancePhase();
    }
    if (['soldier-target', 'two', 'refuse', 'base'].includes(scenario)) {
      const version = state()._stateID;
      p.moves.declareAbility('soldier', 'soldier_gw2', { target: 'boy_student' });
      expect(state()._stateID).toBe(version);
      use('soldier', 'soldier_gw2', { target: 'girl_student' }, scenario !== 'refuse');
      expect(state().G.v1.characters.girl_student.tokens.paranoia).toBe(scenario === 'refuse' ? 0 : 2);
    }
    if (scenario === 'soldier-immunity') {
      use('soldier', 'soldier_gw5');
      expect(hidden().v1.loopState.abilityUsage.__protagonist_immunity?.usedThisLoop).toBe(true);
    }
    if (['police', 'two', 'dark'].includes(scenario)) {
      use('police_officer', 'police_gw5', { target: 'girl_student' });
      expect(state().G.v1.characters.girl_student.tokens.guard).toBe(1);
    }
    if (scenario === 'repeatable') {
      use('doctor', 'doctor_gw2', { target: 'girl_student', mode: 'place' });
      expect(state().G.v1.characters.girl_student.tokens.paranoia).toBe(1);
    }
    const start = scenario === 'dark' ? 1 : 0;
    expect(state().G.v1.ex.gauge).toBe(start);
    expect(state().G.v1.loopState.abilityUsage.__ahr_world_shift_today).toBeUndefined();
    expect(state().G.publicLog.join(' ')).not.toContain('世界移动使 Ex');
    if (state().G.v1.goodwillInteraction.phase === 'leader_choosing') p.moves.skipAllAbilities();
    p.moves.advancePhase();
    if (state().ctx.phase === 'incidents') mm.moves.confirmIncidentsComplete();
    expect(state().ctx.phase).toBe('day_end');
    const moved = !['puppet-pass', 'refuse', 'repeatable', 'base'].includes(scenario);
    expect(state().G.v1.ex.gauge).toBe(start + Number(moved));
    expect(state().G.publicLog.filter(item => item.includes('世界移动使 Ex'))).toHaveLength(Number(moved));
  } finally {
    clients.forEach(client => client.stop());
  }
});
