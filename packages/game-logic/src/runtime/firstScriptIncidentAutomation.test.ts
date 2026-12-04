import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it } from 'vitest';
import { TragedyLooper } from '../game';
import { buildActiveRules } from '../scriptLoader';
import { createEmptyTokenBag } from '../utils/tokenHelpers';

// Incident-phase snapshots from the original Z-Man First Script walkthrough,
// not the repository's custom tutorial and not a full scenario import.
function openMatch(day: number, culpritParanoia: number, autoResolve = true, alternateCulprit = false) {
  const game = {
    ...TragedyLooper,
    phases: Object.fromEntries(Object.entries(TragedyLooper.phases!).map(([id, phase]) => [
      id, { ...phase, start: id === 'goodwill_window' },
    ])),
    setup: (...args: Parameters<NonNullable<typeof TragedyLooper.setup>>) => {
      const G = TragedyLooper.setup!(...args);
      const tragedySetId = 'first_steps';
      G.scriptOpen = { tragedySetId } as NonNullable<typeof G.scriptOpen>;
      G.maxLoops = 3;
      G.daysPerLoop = 4;
      G.day = day;
      G.v1.settings.playerCount = 2;
      G.v1.leader = '1';
      G.v1.settings.autoResolve = autoResolve;
      G.v1.characters = {
        girl_student: { locationId: day === 2 ? 'city' : 'school', alive: true, tokens: { ...createEmptyTokenBag(), paranoia: culpritParanoia } },
        office_worker: { locationId: 'city', alive: true, tokens: { ...createEmptyTokenBag(), paranoia: 2 } },
        police_officer: { locationId: 'city', alive: true, tokens: createEmptyTokenBag() },
        boy_student: { locationId: 'school', alive: true, tokens: createEmptyTokenBag() },
      };
      G.v1.locations.school = { tokens: createEmptyTokenBag() };
      G.v1.locations.city = { tokens: createEmptyTokenBag() };
      G.v1.scheduledIncidents = [{ day: 2, incidentId: 'murder' }, { day: 3, incidentId: 'suicide' }];
      G.v1.incidentCulprits = { '2_murder': 'office_worker', '3_suicide': alternateCulprit ? 'boy_student' : 'girl_student' };
      G.v1.hiddenRoles = { girl_student: 'key_person' };
      G.v1.activeRuleDefinitions = buildActiveRules(tragedySetId, [], G.v1.hiddenRoles, G.v1.scheduledIncidents);
      return G;
    },
  };
  const multiplayer = Local();
  const makeClient = (playerID: string) => Client({ game, multiplayer, playerID, numPlayers: 2 });
  const director = makeClient('0');
  const player = makeClient('1');
  const reconnect = makeClient('1');
  director.start();
  player.start();
  if (!autoResolve) {
    expect(player.getState()!.ctx.phase).toBe('goodwill_window');
    player.moves.advancePhase();
  } else {
    expect(player.getState()!.ctx.phase).not.toBe('goodwill_window');
  }
  return {
    director, player, reconnect,
    close() { director.stop(); player.stop(); reconnect.stop(); },
  };
}

it.each([2, 3])('automatically settles Day 3 with %i Paranoia without a director move', paranoia => {
  const { director, player, reconnect, close } = openMatch(3, paranoia);
  try {
    const triggered = paranoia === 3;
    const state = player.getState()!;
    expect(state.ctx.phase).toBe(triggered ? 'loop_end_check' : 'day_end');
    expect(state.G.v1.characters.girl_student.alive).toBe(!triggered);
    expect(state.G.v1.pendingInteractions.some(item => item.kind === 'incident_resolution')).toBe(false);
    const result = state.G.v1.timeline.facts.filter(fact =>
      fact.payload.family === 'resolution' &&
        (fact.payload.outcome === 'incident_triggered' || fact.payload.outcome === 'incident_not_triggered'));
    expect(result).toHaveLength(1);
    expect(result[0].payload).toMatchObject({ outcome: triggered ? 'incident_triggered' : 'incident_not_triggered' });
    expect(result[0].actor).toBeNull();
    expect(state.G.v1.hiddenRoles).toEqual({});
    expect(state.G.v1.incidentCulprits).toEqual({});
    expect(state.log?.some(entry => (entry.action.payload as { type?: string }).type === 'resolveIncident')).toBeFalsy();
    expect(director.getState()!.G.v1.loopState.incidentHistory).toHaveLength(triggered ? 1 : 0);
    player.stop();
    reconnect.start();
    const resumed = reconnect.getState()!;
    expect(resumed.ctx.phase).toBe(state.ctx.phase);
    expect(resumed.G.v1.timeline.facts).toEqual(state.G.v1.timeline.facts);
  } finally {
    close();
  }
});

it('returns the same protagonist view for the same board and non-occurrence with different hidden culprits', () => {
  const a = openMatch(3, 2);
  const b = openMatch(3, 2, true, true);
  try {
    expect(a.player.getState()!.ctx.phase).toBe('day_end');
    expect(a.player.getState()!.G).toEqual(b.player.getState()!.G);
  } finally {
    a.close();
    b.close();
  }
});

it('keeps manual mode and Day 2 Murder choices intact', () => {
  const manual = openMatch(3, 3, false);
  const murder = openMatch(2, 0);
  try {
    expect(manual.player.getState()!.ctx.phase).toBe('incidents');
    expect(manual.player.getState()!.G.v1.characters.girl_student.alive).toBe(true);
    manual.director.moves.resolveIncident('3_suicide', true);
    expect(manual.player.getState()!.ctx.phase).toBe('loop_end_check');
    expect(murder.player.getState()!.ctx.phase).toBe('incidents');
    const pending = murder.director.getState()!.G.v1.pendingIncidents[0];
    expect(pending.targetSlots[0].eligibleCharacterIds).toEqual(expect.arrayContaining(['girl_student', 'police_officer']));
    murder.director.moves.resolveIncident('2_murder', true, { target: 'police_officer' });
    expect(murder.player.getState()!.G.v1.characters.police_officer.alive).toBe(false);
    expect(murder.player.getState()!.G.v1.characters.girl_student.alive).toBe(true);
  } finally {
    manual.close();
    murder.close();
  }
});
