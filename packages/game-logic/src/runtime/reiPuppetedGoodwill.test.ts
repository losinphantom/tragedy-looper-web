import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { describe, expect, it } from 'vitest';
import { buildMastermindDeck, buildProtagonistDeck } from '../action-cards/cardRegistry';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

function openMatch(dark: boolean, role: 'marionette' | 'person', hope: boolean, despair = false, ordinaryEmotion = 2, hopeDuringMastermind = false) {
  const setId = 'another_horizon_revised';
  const doctorTokens = {
    [dark ? 'paranoia' : 'goodwill']: ordinaryEmotion,
    hope: Number(hope),
    despair: Number(despair),
  };
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'mastermind_plan' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const incidents = [{ day: 1, incidentId: 'murder' }];
      G.scriptOpen = {
        tragedySetId: setId, loops: 2, daysPerLoop: 3, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: incidents,
      };
      configureExForSet(G, setId);
      G.v1.ex.gauge = Number(dark);
      G.day = 1;
      G.maxLoops = 2;
      G.daysPerLoop = 3;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = true;
      G.v1.leader = '1';
      G.v1.hiddenRoles = { boy_student: 'person', girl_student: 'person', doctor: role, patient: 'person' };
      G.v1.characters = {
        boy_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), paranoia: 0 } },
        girl_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
        doctor: { alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), ...doctorTokens } },
        patient: { alive: true, locationId: 'hospital', tokens: createEmptyTokenBag() },
      };
      if (hopeDuringMastermind) {
        G.v1.hiddenRoles.higher_being = 'brain';
        G.v1.characters.higher_being = {
          alive: true, locationId: 'hospital', tokens: { ...createEmptyTokenBag(), goodwill: 1 },
        };
        G.v1.mastermind.tokens.paranoia = 1;
      }
      for (const id of ['school', 'hospital', 'city', 'shrine']) G.v1.locations[id] = { tokens: createEmptyTokenBag() };
      G.v1.scheduledIncidents = incidents;
      G.v1.incidentCulprits = { '1_murder': 'boy_student' };
      G.v1.activeRuleDefinitions = buildActiveRules(setId, [], G.v1.hiddenRoles, incidents);
      G.seatHands = Object.fromEntries(['0', '1', '2', '3'].map(id => [
        id, (id === '0' ? buildMastermindDeck : buildProtagonistDeck)({ tenthAnniversary: true }),
      ]));
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = makeClient('0');
  const leader = makeClient('1');
  director.start();
  leader.start();
  const master = () => director.getState()!;
  const publicState = () => leader.getState()!;
  director.moves.playCard('mastermind_unease_plus_1', 'character', 'girl_student');
  director.moves.playCard('mastermind_intrigue_plus_1', 'location', 'city');
  director.moves.playCard('mastermind_forbid_goodwill', 'character', 'patient');
  director.moves.advancePhase();
  leader.moves.playCard('protagonist_unease_plus_1', 'character', 'girl_student', '1');
  leader.moves.playCard('protagonist_unease_plus_1', 'location', 'city', '2');
  leader.moves.playCard('protagonist_unease_plus_1', 'location', 'shrine', '3');
  leader.moves.advancePhase();
  expect(master().ctx.phase).toBe('resolve_cards');
  director.moves.advancePhase();
  expect(master().ctx.phase).toBe('mastermind_abilities');
  const doctorChoices = () => master().G.v1.pendingAbilities.filter(a => a.abilityId === 'doctor_gw2');
  return { director, leader, master, publicState, makeClient, doctorChoices,
    stop: () => { director.stop(); leader.stop(); } };
}

describe.each([false, true])('Rei Puppeted Goodwill: Dark World = %s', dark => {
  it.each([1, 2])('Hope disables both Mastermind permissions without barring the Leader (%i ordinary counters)', ordinary => {
    const match = openMatch(dark, 'marionette', true, dark && ordinary === 1, ordinary);
    const { director, leader, master, publicState } = match;
    try {
      expect(match.doctorChoices()).toEqual([]);
      const before = master()._stateID;
      for (const source of ['ahr_puppetized_goodwill_ability', 'ahr_mastermind_goodwill_ability']) {
        director.moves.confirmAbility(`${source}:doctor:doctor_gw2`, { target: 'patient', mode: 'place' });
      }
      expect(master()._stateID).toBe(before);
      director.moves.advancePhase();
      expect(master().ctx.phase).toBe('goodwill_window');
      expect(publicState().G.v1.goodwillInteraction.eligibleAbilities.some(a => a.abilityId === 'doctor_gw2')).toBe(true);
      leader.moves.declareAbility('doctor', 'doctor_gw2', { target: 'patient', mode: 'place' });
      const declared = master()._stateID;
      director.moves.resolveAbility(false);
      expect(master()._stateID).toBe(declared);
      director.moves.resolveAbility(true);
      expect(publicState().G.v1.characters.patient.tokens.paranoia).toBe(1);
    } finally { match.stop(); }
  });

  it('publishes the printed ability and target only if the Puppeted option is actually used', () => {
    const match = openMatch(dark, 'marionette', false);
    const reconnect = match.makeClient('1');
    try {
      const choice = match.doctorChoices().find(a => a.ruleId === 'ahr_puppetized_goodwill_ability');
      expect(choice).toBeDefined();
      expect(match.publicState().G.v1.pendingAbilities).toEqual([]);
      match.director.moves.confirmAbility(choice!.id, { target: 'patient', mode: 'place' });
      const state = match.publicState();
      expect(state.G.v1.characters.patient.tokens.paranoia).toBe(1);
      expect(state.G.v1.timeline.facts).toContainEqual(expect.objectContaining({
        type: 'ability_declared',
        actor: expect.objectContaining({ role: 'mastermind', characterId: 'doctor' }),
        payload: expect.objectContaining({ abilityId: 'doctor_gw2', selectedTargets: { target: 'patient', mode: 'place' } }),
      }));
      expect(state.G.publicLog.join('\n')).toContain('剧作家使用 医生');
      expect(JSON.stringify([state.G, state.log])).not.toMatch(/ahr_puppetized_goodwill_ability|marionette/);
      match.leader.stop();
      reconnect.start();
      expect(reconnect.getState()!.G).toEqual(state.G);
      expect(reconnect.getState()!.log).toEqual(state.log);
    } finally { reconnect.stop(); match.stop(); }
  });

  it('passing a private choice and having no choice project the same phase, board, and log', () => {
    const available = openMatch(dark, 'marionette', false);
    const absent = openMatch(dark, 'person', false);
    try {
      expect(available.doctorChoices().length).toBeGreaterThan(0);
      expect(absent.doctorChoices()).toEqual([]);
      expect(available.publicState().G).toEqual(absent.publicState().G);
      expect(available.publicState().log).toEqual(absent.publicState().log);
      const beforePass = available.master()._stateID;
      available.director.moves.skipAbility(available.doctorChoices()[0].id);
      available.director.moves.finishAbilities();
      expect(available.master()._stateID).toBe(beforePass);
      const views = [available, absent].map(match => {
        match.director.moves.advancePhase();
        expect(match.master().ctx.phase).toBe('goodwill_window');
        const before = match.publicState();
        const reconnect = match.makeClient('1');
        match.leader.stop();
        try {
          reconnect.start();
          expect(reconnect.getState()!.G).toEqual(before.G);
          expect(reconnect.getState()!.log).toEqual(before.log);
        } finally { reconnect.stop(); }
        return { G: before.G, log: before.log };
      });
      expect(views[0]).toEqual(views[1]);
    } finally { available.stop(); absent.stop(); }
  });

  it('withdraws a queued permission if Hope is placed during the Mastermind phase', () => {
    const match = openMatch(dark, 'marionette', false, false, 2, true);
    try {
      const choices = match.doctorChoices();
      expect(choices.length).toBeGreaterThan(0);
      const denizen = match.master().G.v1.pendingAbilities.find(a => a.abilityId === 'higher_being_gw2');
      expect(denizen).toBeDefined();
      match.director.moves.confirmAbility(denizen!.id, { target: 'doctor', token: 'hope' });
      expect(match.publicState().G.v1.characters.doctor.tokens.hope).toBe(1);
      expect(match.doctorChoices()).toEqual([]);
      const current = match.master()._stateID;
      match.director.moves.confirmAbility(choices[0].id, { target: 'patient', mode: 'place' });
      expect(match.master()._stateID).toBe(current);
    } finally { match.stop(); }
  });

  it('Despair alone grants the printed Doctor permission even with a Person role', () => {
    const match = openMatch(dark, 'person', false, true);
    try {
      expect(match.doctorChoices()).toMatchObject([{ ruleId: 'ahr_mastermind_goodwill_ability' }]);
    } finally { match.stop(); }
  });
});

describe.each([false, true])('Rei overlapping Doctor permissions: Dark World = %s', dark => {
  it.each([false, true])('resolves just one Mastermind use (printed first = %s)', printedFirst => {
    const match = openMatch(dark, 'marionette', false);
    try {
      const choices = match.doctorChoices();
      const printed = choices.find(a => a.ruleId === 'ahr_mastermind_goodwill_ability')!;
      const puppeted = choices.find(a => a.ruleId === 'ahr_puppetized_goodwill_ability')!;
      expect(printed).toBeDefined();
      expect(puppeted).toBeDefined();
      const [first, alternate] = printedFirst ? [printed, puppeted] : [puppeted, printed];

      match.director.moves.confirmAbility(first.id, { target: 'doctor', mode: 'place' });
      expect(match.doctorChoices()).toEqual(choices);
      match.director.moves.confirmAbility(first.id, { target: 'patient', mode: 'place' });
      const afterFirst = match.publicState();
      expect(afterFirst.G.v1.characters.patient.tokens.paranoia).toBe(1);

      match.director.moves.confirmAbility(alternate.id, { target: 'patient', mode: 'place' });
      expect(match.publicState()._stateID).toBe(afterFirst._stateID);
      expect(match.publicState().G).toEqual(afterFirst.G);
      expect(match.publicState().log).toEqual(afterFirst.log);
      expect(match.doctorChoices()).toEqual([]);
      expect(match.master().G.v1.pendingInteractions).not.toContainEqual(expect.objectContaining({ sourceId: alternate.id }));

      match.director.moves.advancePhase();
      expect(match.master().ctx.phase).toBe('goodwill_window');
      expect(match.publicState().G.v1.goodwillInteraction.eligibleAbilities.some(a => a.abilityId === 'doctor_gw2'))
        .toBe(printedFirst);
    } finally { match.stop(); }
  });
});
