import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { configureExForSet } from '../rules/incidentEx';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

const pendingId = 'ahr_evangelist_world_shift:boy_student';
const makeRoom = (autoResolve: boolean, role: string, guard = 0, twoIncidents = false, despair = 0) => {
  const incidents = [{ day: 1, incidentId: 'last_will' }, ...(twoIncidents ? [{ day: 1, incidentId: 'dimension_warp' }] : [])];
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'incidents' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = 'another_horizon_revised';
      G.scriptOpen = { tragedySetId, loops: 2, daysPerLoop: 3, specialRules: [], scriptSpecialRules: [], moduleSpecialRules: [], incidentSchedule: incidents };
      configureExForSet(G, tragedySetId);
      G.day = 1;
      G.daysPerLoop = 3;
      G.maxLoops = 2;
      G.v1.settings.playerCount = 2;
      G.v1.settings.autoResolve = autoResolve;
      G.v1.leader = '1';
      G.v1.characters = {
        boy_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), paranoia: 5, guard } },
        girl_student: { alive: true, locationId: 'school', tokens: { ...createEmptyTokenBag(), despair } },
        class_rep: { alive: true, locationId: 'school', tokens: createEmptyTokenBag() },
        doctor: { alive: true, locationId: 'hospital', tokens: createEmptyTokenBag() },
      };
      G.v1.hiddenRoles = { boy_student: role };
      G.v1.scheduledIncidents = incidents;
      G.v1.incidentCulprits = { '1_last_will': 'boy_student', ...(twoIncidents ? { '1_dimension_warp': 'doctor' } : {}) };
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, [], G.v1.hiddenRoles, incidents);
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, matchID: 'last-will', playerID, numPlayers: 2 });
  const mm = makeClient('0'), p = makeClient('1');
  mm.start();
  p.start();
  return { mm, p, makeClient, stop: () => { mm.stop(); p.stop(); } };
};

it.each([
  { autoResolve: true, choice: 'no_shift', guard: 0, twoIncidents: false },
  { autoResolve: true, choice: 'shift', guard: 0, twoIncidents: true },
  { autoResolve: false, choice: 'no_shift', guard: 0, twoIncidents: false },
  { autoResolve: false, choice: 'shift', guard: 0, twoIncidents: true },
  { autoResolve: true, choice: 'no_shift', guard: 1, twoIncidents: false },
])('settles Last Will and the private Gossip ruling: $autoResolve $choice guard=$guard', ({
  autoResolve, choice, guard, twoIncidents,
}) => {
  const room = makeRoom(autoResolve, 'evangelist', guard, twoIncidents);
  const { mm, p } = room;
  const d = () => mm.getState()!;
  const v = () => p.getState()!;
  try {
    mm.moves.resolveIncident('1_last_will', true);
    expect(v().ctx.phase).toBe('incidents');
    expect(v().G.v1.characters.boy_student.alive).toBe(Boolean(guard));
    expect(v().G.v1.characters.boy_student.tokens.guard).toBe(0);
    expect(d().G.v1.loopState.lastWillHopeNextLoop).toBe(true);
    expect(v().G.v1.pendingAbilities).toEqual([]);
    expect(v().G.v1.pendingInteractions.some(i => i.kind === 'mastermind_ability')).toBe(false);
    expect(v().G.v1.characters.girl_student.tokens.despair).toBe(0);
    if (guard) {
      expect(d().G.v1.pendingAbilities).toEqual([]);
    } else {
      expect(d().G.v1.pendingAbilities).toEqual([
        expect.objectContaining({ id: pendingId, mandatory: true, targetSlots: [
          expect.objectContaining({ slotId: 'target', eligibleCharacterIds: ['class_rep', 'girl_student'] }),
          expect.objectContaining({ slotId: 'worldShiftChoice' }),
        ] }),
      ]);
      const before = d()._stateID;
      mm.moves.advancePhase();
      mm.moves.confirmIncidentsComplete();
      mm.moves.skipAbility(pendingId);
      mm.moves.confirmAbility(pendingId, { target: 'doctor', worldShiftChoice: choice });
      if (twoIncidents) mm.moves.resolveIncident('1_dimension_warp', false);
      expect(d()._stateID).toBe(before);
      mm.moves.confirmAbility(pendingId, { target: 'girl_student', worldShiftChoice: choice });
      expect(v().G.v1.characters.girl_student.tokens.despair).toBe(1);
      expect(v().G.v1.characters.class_rep.tokens.despair).toBe(0);
      expect(v().G.v1.ex.gauge).toBe(0);
      expect(v().G.publicLog.join('\n')).not.toMatch(/布道者|世界线保持不变|世界线发生了波动/);
      if (twoIncidents) {
        expect(d().G.v1.pendingIncidents.map(i => i.id)).toEqual(['1_dimension_warp']);
        mm.moves.resolveIncident('1_dimension_warp', false);
      }
    }
    const reconnect = room.makeClient('1'); reconnect.start();
    try {
      expect(reconnect.getState()!.G).toEqual(v().G);
      expect(reconnect.getState()!.log).toEqual(v().log);
      mm.moves.confirmIncidentsComplete();
      expect(reconnect.getState()!.ctx.phase).toBe('day_end');
      expect(reconnect.getState()!.G.v1.ex.gauge).toBe(!guard && choice === 'shift' ? 1 : 0);
    } finally { reconnect.stop(); }
  } finally { room.stop(); }
});
