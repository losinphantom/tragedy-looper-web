import { INVALID_MOVE } from 'boardgame.io/core';
import { expect, it, vi } from 'vitest';
import { autoResolveIncidents } from '../engine/autoResolve';
import { TragedyLooper, type TragedyGameState } from '../game';
import { moves } from '../moves';
import { phases } from '../phases';

function prepare(incidentId: string) {
  const G = TragedyLooper.setup!({} as Parameters<NonNullable<typeof TragedyLooper.setup>>[0]);
  G.day = 1;
  G.scriptOpen = { tragedySetId: 'haunted_stage_again' } as TragedyGameState['scriptOpen'];
  G.v1.scheduledIncidents = [{ day: 1, incidentId }];
  G.v1.incidentCulprits = {};
  G.v1.characters = {};
  const args = { G, ctx: { phase: 'incidents' }, events: { endPhase: vi.fn(), setPhase: vi.fn() }, playerID: '0' };
  return { G, args };
}

it.each([
  ['night_of_madness', true],
  ['curse_activation', false],
] as const)('agrees on a culprit-free %s across queue, move, and auto resolver', (incidentId, shouldTrigger) => {
  const { G, args } = prepare(incidentId);
  (phases.incidents.onBegin as Function)(args);
  expect(G.v1.pendingInteractions[0]).toMatchObject({ kind: 'incident_resolution', culpritId: '' });
  expect(G.v1.pendingInteractions[0].description).toContain(shouldTrigger ? '可触发' : '不足');
  const expectedHistory = shouldTrigger ? [1] : [];

  const resolve = moves.resolveIncident as Function;
  const key = `1_${incidentId}`;
  expect(resolve(args, key, !shouldTrigger)).toBe(INVALID_MOVE);
  expect(resolve(args, key, shouldTrigger)).not.toBe(INVALID_MOVE);
  expect(G.v1.loopState.triggeredIncidents).toEqual(expectedHistory);
  expect(G.v1.pendingInteractions).toEqual([]);

  const automatic = prepare(incidentId).G;
  autoResolveIncidents(automatic);
  expect(automatic.v1.loopState.triggeredIncidents).toEqual(expectedHistory);
});
