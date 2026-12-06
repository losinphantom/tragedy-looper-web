import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { describe, expect, it } from 'vitest';
import { buildMastermindDeck, buildProtagonistDeck } from '../action-cards/cardRegistry';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag, type TokenBag } from '../utils/tokenHelpers';

type IncidentCase = {
  label: string;
  tokens: Partial<TokenBag>;
  triggered: boolean;
  world?: 'light' | 'dark';
  phantasmal?: boolean;
  alive?: boolean;
  extraCard?: boolean;
};

function exerciseScheduledIncident({ tokens, triggered, world, phantasmal, alive = true, extraCard }: IncidentCase) {
  const setId = world ? 'another_horizon_revised' : 'last_liar';
  const incidentId = phantasmal ? 'imaginary_incident' : world ? 'hospital_incident' : 'murder';
  const victimId = world ? 'doctor' : 'office_worker';
  const sourceId = `1_${incidentId}`;
  const incidents = [{ day: 1, incidentId }];
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'mastermind_plan' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      G.scriptOpen = {
        tragedySetId: setId, loops: 2, daysPerLoop: 3, specialRules: [],
        scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: incidents,
      };
      configureExForSet(G, setId);
      G.v1.ex.gauge = Number(world === 'dark');
      G.day = 1;
      G.maxLoops = 2;
      G.daysPerLoop = 3;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = true;
      G.v1.leader = '1';
      G.v1.hiddenRoles = { ai: world ? 'shifter' : 'watcher' };
      G.v1.characters = {
        ai: {
          alive, locationId: 'city', tokens: { ...createEmptyTokenBag(), ...tokens },
          ...(extraCard ? { exCardCount: 1 } : {}),
        },
        office_worker: { alive: true, locationId: 'city', tokens: createEmptyTokenBag() },
        girl_student: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
        doctor: { alive: true, locationId: 'hospital', tokens: createEmptyTokenBag() },
      };
      for (const id of ['school', 'hospital', 'city', 'shrine']) G.v1.locations[id] = { tokens: createEmptyTokenBag() };
      G.v1.locations.hospital.tokens.intrigue = 1;
      G.v1.scheduledIncidents = incidents;
      G.v1.incidentCulprits = { [sourceId]: 'ai' };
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
  const reconnect = makeClient('1');
  director.start();
  leader.start();
  try {
    director.moves.playCard('mastermind_unease_plus_1', 'character', 'girl_student');
    director.moves.playCard('mastermind_intrigue_plus_1', 'location', 'city');
    director.moves.playCard('mastermind_forbid_goodwill', 'character', 'doctor');
    director.moves.advancePhase();
    leader.moves.playCard('protagonist_unease_plus_1', 'character', 'girl_student', '1');
    leader.moves.playCard('protagonist_unease_plus_1', 'location', 'city', '2');
    leader.moves.playCard('protagonist_unease_plus_1', 'location', 'shrine', '3');
    leader.moves.advancePhase();
    expect(director.getState()!.ctx.phase).toBe('resolve_cards');
    director.moves.advancePhase();
    expect(director.getState()!.ctx.phase).toBe('mastermind_abilities');
    director.moves.advancePhase();
    expect(director.getState()!.ctx.phase).toBe('goodwill_window');
    if (leader.getState()!.G.v1.goodwillInteraction.phase === 'leader_choosing') leader.moves.skipAllAbilities();
    leader.moves.advancePhase();
    expect(director.getState()!.ctx.phase).toBe('incidents');

    const selection = incidentId === 'murder' ? { target: victimId } : undefined;
    const unsettled = director.getState()!._stateID;
    director.moves.resolveIncident(sourceId, !triggered, triggered ? undefined : selection);
    expect(director.getState()!._stateID).toBe(unsettled);
    director.moves.resolveIncident(sourceId, triggered, triggered ? selection : undefined);
    expect(director.getState()!._stateID).toBeGreaterThan(unsettled);
    const before = leader.getState()!;
    expect(before.G.v1.characters[victimId].alive).toBe(!triggered);
    expect(before.G.v1.characters.ai.tokens).toEqual({ ...createEmptyTokenBag(), ...tokens });
    expect(before.G.v1.incidentCulprits).toEqual({});
    expect(before.G.v1.hiddenRoles).toEqual({});
    expect(before.G.v1.pendingInteractions.some(item => item.kind === 'incident_resolution')).toBe(false);
    expect(before.G.v1.loopState.incidentHistory.map(item => item.culpritId)).toEqual(triggered ? [''] : []);
    expect(before.G.publicLog.join('\n')).toContain(triggered ? '事件发生了' : '事件未发生');

    leader.stop();
    reconnect.start();
    expect(reconnect.getState()!.G).toEqual(before.G);
    expect(reconnect.getState()!.log).toEqual(before.log);
  } finally {
    director.stop();
    leader.stop();
    reconnect.stop();
  }
}

describe('A.I. as the hidden culprit of a scheduled Rei incident', () => {
  it.each<IncidentCase>([
    { label: 'Observer’s Handbook Q5: 3 Intrigue plus 1 Hope reaches four', tokens: { intrigue: 3, hope: 1 }, triggered: true },
    { label: 'Observer’s Handbook Q6: 2 Paranoia plus 1 Despair does not double-count', tokens: { paranoia: 2, despair: 1 }, triggered: false },
    { label: 'physical Guard and both Hope and Despair each count once', tokens: { guard: 1, goodwill: 1, hope: 1, despair: 1 }, triggered: true },
    { label: 'an Extra card is not a counter', tokens: { paranoia: 3 }, extraCard: true, triggered: false },
    { label: 'an absent culprit cannot trigger', tokens: { paranoia: 4 }, alive: false, triggered: false },
    { label: 'Light World Hospital Incident counts four physical counters', world: 'light', tokens: { intrigue: 3, hope: 1 }, triggered: true },
    { label: 'Dark World Hospital Incident does not count non-Goodwill counters', world: 'dark', tokens: { paranoia: 1, intrigue: 2, hope: 1 }, triggered: false },
    { label: 'Dark World Hospital Incident counts Hope towards Goodwill', world: 'dark', tokens: { goodwill: 3, hope: 1 }, triggered: true },
    { label: 'a printed Intrigue gate does not convert Paranoia counters', world: 'light', phantasmal: true, tokens: { paranoia: 4 }, triggered: false },
  ])('$label', exerciseScheduledIncident);
});
