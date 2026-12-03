import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import type { ScriptDef } from '@tragedy/domain';
import { convertRawScript } from '../../../domain/src/modules/scriptConverter';
import { TragedyLooper } from '../game';
import { buildActiveRules, loadScript } from '../scriptLoader';
import { getEffectiveRoleId } from '../rules/ahrEffectiveRoles';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const transfer = 'transfer_student';
const script: ScriptDef = {
  title: 'Arrival test',
  tragedySetId: 'basic_tragedy',
  loops: 2,
  daysPerLoop: 3,
  specialRules: [],
  mainPlotId: 'murder_plan',
  subplotIds: ['the_hidden_freak', 'an_unsettling_rumor'],
  cast: [
    { characterId: 'girl_student', roleId: 'key_person' },
    { characterId: transfer, roleId: 'friend', appearsOnDay: 2 },
  ],
  incidents: [{ day: 1, incidentId: 'murder', culpritCharacterId: transfer }],
};

it('retains the authored schedule as secret setup data, and rejects an impossible day', () => {
  const loaded = loadScript(script);
  expect(loaded.characters).not.toHaveProperty(transfer);
  expect(loaded.scriptOpen).not.toHaveProperty('cast');
  expect(loaded.scriptSecret.cast.at(-1)?.appearsOnDay).toBe(2);
  expect(loaded.castDefinitions.at(-1)?.appearsOnDay).toBe(2);
  for (const invalidDay of [0, 4, 1.5]) {
    const invalid = loadScript({
      ...script,
      cast: script.cast.map(c => c.characterId === transfer ? { ...c, appearsOnDay: invalidDay } : c),
    });
    expect(invalid.contentPackageCompliance.status).toBe('invalid');
    expect(invalid.contentPackageCompliance.reasons[0].reasonCode).toBe('invalid_cast_appearance_day');
  }
  const old = loadScript({
    ...script,
    cast: script.cast.map(({ characterId, roleId }) => ({ characterId, roleId })),
  });
  expect(old.characters[transfer].alive).toBe(true);
});

it('imports an explicit day without inferring a date from old free-text notes', () => {
  const converted = convertRawScript({
    title: 'Import test',
    cast: [{ id: 'CH_TRANSFER_STUDENT', role: 'person', appearsOnDay: 2 },
      { id: 'CH_BOY_STUDENT', role: 'person', notes: 'Day 2' }],
  }, 'arrival-import-test');
  expect(converted.cast[0]).toMatchObject({ characterId: transfer, appearsOnDay: 2 });
  expect(converted.cast[1]).not.toHaveProperty('appearsOnDay');
});

it('enters on the authored morning each loop, with no earlier targeting, incident, or role disclosure', () => {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'loop_setup' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const loaded = loadScript(script);
      G.scriptOpen = loaded.scriptOpen;
      G.scriptSecret = loaded.scriptSecret;
      G.daysPerLoop = loaded.daysPerLoop;
      G.maxLoops = loaded.maxLoops;
      G.seatHands = loaded.seatHands;
      G.v1.settings.playerCount = 2;
      G.v1.characters = loaded.characters;
      G.v1.locations = loaded.locations;
      G.v1.hiddenRoles = loaded.hiddenRoles;
      G.v1.castDefinitions = loaded.castDefinitions;
      G.v1.scheduledIncidents = loaded.scheduledIncidents;
      G.v1.incidentCulprits = loaded.incidentCulprits;
      G.v1.revealedRoleMemory = { [transfer]: 'friend' };
      G.v1.activeRuleDefinitions = buildActiveRules(script.tragedySetId, loaded.activePlots, loaded.hiddenRoles, loaded.scheduledIncidents);
      return G;
    },
  };
  const multiplayer = Local();
  const [director, leader] = ['0', '1'].map(playerID =>
    Client({ game, multiplayer, matchID: 'cast-arrival', playerID, numPlayers: 2 }));
  director.start();
  leader.start();
  const state = () => director.getState()!;
  const publicG = () => leader.getState()!.G;
  const phase = () => state().ctx.phase;
  const locations = ['city', 'shrine', 'hospital'];

  function advanceOneDay() {
    expect(phase()).toBe('day_start');
    expect(publicG().v1.characters).not.toHaveProperty(transfer);
    expect(publicG().v1.castDefinitions).toEqual([]);
    expect(publicG().scriptSecret).toBeNull();
    expect(getEffectiveRoleId(state().G, transfer)).toBeUndefined();
    director.moves.advancePhase();
    expect(phase()).toBe('mastermind_plan');
    const before = state()._stateID;
    director.moves.playCard('mastermind_unease_plus_1', 'character', transfer);
    expect(state()._stateID).toBe(before);
    director.moves.playCard('mastermind_unease_plus_1', 'location', 'city');
    director.moves.playCard('mastermind_unease_plus_1', 'location', 'shrine');
    director.moves.playCard('mastermind_intrigue_plus_1', 'location', 'hospital');
    director.moves.advancePhase();
    expect(phase()).toBe('protagonist_plan');
    locations.forEach((location, i) => leader.moves.playCard('protagonist_unease_plus_1', 'location', location, String(i + 1)));
    leader.moves.advancePhase();
    expect(phase()).toBe('resolve_cards');
    director.moves.advancePhase();
    expect(phase()).toBe('mastermind_abilities');
    expect(state().G.v1.pendingAbilities.every(a => a.characterId !== transfer)).toBe(true);
    director.moves.finishAbilities();
    if (phase() === 'mastermind_abilities') director.moves.advancePhase();
    expect(phase()).toBe('goodwill_window');
    leader.moves.advancePhase();
    expect(phase()).toBe('incidents');
    const beforeIncident = state()._stateID;
    director.moves.resolveIncident('1_murder', true);
    expect(state()._stateID).toBe(beforeIncident);
    director.moves.resolveIncident('1_murder', false);
    director.moves.confirmIncidentsComplete();
    expect(phase()).toBe('day_end');
    director.moves.advancePhase();
    expect(phase()).toBe('day_start');
    expect(publicG().day).toBe(2);
    expect(publicG().v1.characters[transfer]).toMatchObject({
      alive: true, locationId: 'school', tokens: createEmptyTokenBag(),
    });
    expect(publicG().v1.hiddenRoles).toEqual({});
    expect(publicG().v1.loopState.revealedRoles).not.toHaveProperty(transfer);
    expect(getEffectiveRoleId(state().G, transfer)).toBe('friend');
  }

  try {
    for (const loop of [0, 1]) {
      expect(state().G.loopIndex).toBe(loop);
      expect(state().G.day).toBe(1);
      advanceOneDay();
      if (loop === 1) break;
      director.moves.advancePhase();
      expect(phase()).toBe('mastermind_plan');
      director.moves.playCard('mastermind_intrigue_plus_1', 'character', transfer);
      expect(state().G.v1.playedCards[0]?.targetId).toBe(transfer);
      director.moves.modifyToken(transfer, 'intrigue', 2);
      expect(publicG().v1.characters[transfer].tokens.intrigue).toBe(2);
      director.moves.declareLoopLoss();
      expect(phase()).toBe('loop_end_check');
      director.moves.confirmLoopResult(undefined, 'next_loop');
      if (phase() === 'loop_end_check') director.moves.advancePhase();
      expect(phase()).toBe('time_spiral');
      director.moves.advancePhase();
    }
  } finally {
    director.stop();
    leader.stop();
  }
});
