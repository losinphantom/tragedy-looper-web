import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { configureExForSet } from '../rules/incidentEx';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const makeRoom = (ex: number, intrigue: number, copy = false, twoSlots = false) => {
  const incidents = [{ day: 1, incidentId: 'singularity' }, ...(twoSlots ? [{ day: 1, incidentId: 'singularity' }] : [])];
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === (copy ? 'goodwill_window' : 'incidents') },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = 'another_horizon_revised';
      G.scriptOpen = { tragedySetId, loops: 3, daysPerLoop: 4, specialRules: [], scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: incidents };
      configureExForSet(G, tragedySetId);
      G.v1.ex.gauge = ex;
      G.day = 1;
      G.daysPerLoop = 4;
      G.maxLoops = 3;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = true;
      G.v1.leader = '1';
      G.v1.characters = {
        doctor: { alive: true, locationId: 'city', tokens: { ...createEmptyTokenBag(), paranoia: 4, goodwill: 4 } },
        girl_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), paranoia: 4, goodwill: 4 } },
        ...(copy ? { ai: { alive: true, locationId: 'city', tokens: { ...createEmptyTokenBag(), goodwill: 3 } } } : {}),
      };
      for (const place of ['school', 'hospital', 'shrine', 'city']) G.v1.locations[place] = { tokens: createEmptyTokenBag() };
      G.v1.locations.hospital.tokens.intrigue = intrigue;
      G.v1.locations.city.tokens.intrigue = 1;
      G.v1.hiddenRoles = {};
      G.v1.scheduledIncidents = incidents;
      G.v1.incidentCulprits = { '1_singularity': 'doctor', ...(twoSlots ? { '1_singularity_1': 'girl_student' } : {}) };
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, [], G.v1.hiddenRoles, incidents);
      return G;
    },
  };
  const transport = Local();
  const make = (playerID: string) => Client({ game, multiplayer: transport, matchID: 'singularity', playerID, numPlayers: 2 });
  const mm = make('0'), p = make('1');
  mm.start(); p.start();
  return { mm, p, make, stop: () => { mm.stop();p.stop(); } };
};

it.each([
  { ex: 1, intrigue: 0, lost: false },
  { ex: 1, intrigue: 1, lost: true },
  { ex: 2, intrigue: 0, lost: true },
])('adjudicates a first scheduled occurrence at Ex $ex with $intrigue starting Intrigue', ({ ex, intrigue, lost }) => {
  const { mm,p,stop,make } = makeRoom(ex,intrigue);
  try {
    mm.moves.resolveIncident('1_singularity', true);
    const v = p.getState()!;
    expect(v.ctx.phase).toBe(lost ? 'loop_end_check' : 'incidents');
    expect(v.G.v1.ex.gauge).toBe(ex);
    expect(v.G.publicLog.join('\n')).not.toMatch(/初始区域|奇点：发生世界移动/);
    expect(v.G.v1.ahrSingularityOccurrenceIds).toEqual([]);
    const reconnect = make('1'); reconnect.start();
    try {
      expect(reconnect.getState()!.G).toEqual(v.G);
      expect(reconnect.getState()!.log).toEqual(v.log);
      if (!lost) {
        mm.moves.confirmIncidentsComplete();
        expect(reconnect.getState()!.ctx.phase).toBe('day_end');
        expect(reconnect.getState()!.G.v1.ex.gauge).toBe(ex);
      }
    } finally { reconnect.stop(); }
  } finally { stop(); }
});

it('remembers the same schedule identity, but not another occurrence of the same incident', () => {
  const {mm,p,stop} = makeRoom(1,1,false,true);
  try {
    mm.moves.resolveIncident('1_singularity', true);
    expect(p.getState()!.ctx.phase).toBe('loop_end_check');
    mm.moves.confirmLoopResult();
    if (p.getState()!.ctx.phase === 'loop_end_check') mm.moves.advancePhase();
    expect(p.getState()!.ctx.phase).toBe('time_spiral');
    mm.moves.advancePhase();
    expect(p.getState()!.G.loopIndex).toBe(1);
    expect(p.getState()!.G.v1.ex.gauge).toBe(0);
    mm.moves.advancePhase();
    mm.moves.playCard('mastermind_unease_plus_1', 'character', 'doctor', '0');
    mm.moves.playCard('mastermind_unease_plus_1', 'character', 'girl_student', '0');
    mm.moves.playCard('mastermind_intrigue_plus_1', 'location', 'city', '0');
    mm.moves.advancePhase();
    p.moves.playCard('protagonist_unease_plus_2', 'character', 'doctor', '1');
    p.moves.playCard('protagonist_unease_plus_2', 'character', 'girl_student', '2');
    p.moves.playCard('protagonist_unease_plus_1', 'location', 'school', '3');
    p.moves.advancePhase();
    mm.moves.advancePhase();
    mm.moves.advancePhase();
    p.moves.advancePhase();
    expect(p.getState()!.ctx.phase).toBe('incidents');
    mm.moves.resolveIncident('1_singularity', true);
    expect(p.getState()!.ctx.phase).toBe('incidents');
    expect(p.getState()!.G.v1.ex.gauge).toBe(0);
    expect(mm.getState()!.G.v1.loopState.abilityUsage.__ahr_world_shift_today?.usedToday).toBe(true);
    mm.moves.resolveIncident('1_singularity_1', true);
    expect(p.getState()!.ctx.phase).toBe('loop_end_check');
    expect(p.getState()!.G.v1.ex.gauge).toBe(0);
    expect(mm.getState()!.G.v1.ahrSingularityOccurrenceIds).toEqual(['1_singularity', '1_singularity_1']);
  } finally { stop(); }
});

it('allows A.I. to copy the Light World effect without marking the scheduled incident as triggered', () => {
  const {mm,p,stop} = makeRoom(0,0,true);
  try {
    expect(p.getState()!.G.v1.goodwillInteraction.eligibleAbilities.some(a=>a.abilityId==='ai_gw3')).toBe(true);
    p.moves.declareAbility('ai','ai_gw3',{incidentChoice:'1:0:singularity'});
    mm.moves.resolveAbility(true);
    expect(p.getState()!.ctx.phase).toBe('goodwill_window');
    expect(p.getState()!.G.v1.ex.gauge).toBe(0);
    expect(mm.getState()!.G.v1.loopState.abilityUsage.__ahr_world_shift_today?.usedToday).toBe(true);
    expect(mm.getState()!.G.v1.ahrSingularityOccurrenceIds).toEqual([]);
    if (p.getState()!.G.v1.goodwillInteraction.phase === 'leader_choosing') p.moves.skipAllAbilities();
    p.moves.advancePhase();
    mm.moves.resolveIncident('1_singularity',true);
    expect(p.getState()!.ctx.phase).toBe('loop_end_check');
    expect(p.getState()!.G.v1.ex.gauge).toBe(0);
  } finally { stop(); }
});
