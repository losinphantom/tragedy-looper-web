import type { TragedyGameState } from './game';
import { createPublicTimelineVisibility } from './timeline/factVisibility';
import { appendProjectedTimelineFact, buildTimelineCompatibilityMetadata } from './timeline/legacyHistoryProjection';
import { startTimelineFlow } from './timeline/factWriter';

function appendPublicEffectFact({
  G, source, flowId, phase, phaseStep, outcome, summary, compatibility,
}: {
  G: TragedyGameState;
  source: { system: 'move' | 'phase'; id: string };
  flowId: string;
  phase?: string;
  phaseStep: string;
  outcome: string;
  summary: string;
  compatibility: Parameters<typeof buildTimelineCompatibilityMetadata>[0];
}) {
  appendProjectedTimelineFact(G, {
    type: 'state_change',
    flowId,
    source: { ...source, ...(phase ? { phase } : {}) },
    actor: null,
    visibility: createPublicTimelineVisibility(),
    payload: {
      family: 'resolution', type: 'state_change', outcome, summary, changes: [],
      metadata: buildTimelineCompatibilityMetadata(compatibility),
    },
    gameTime: { phase: phase ?? null, phaseStep },
  });
}

// ── 能力结算事后通知辅助 ─────────────────────────────────────────────────────

interface StateSnapshot {
  chars: Record<string, { locationId: string; alive: boolean; tokens: Record<string, number> }>;
  locs: Record<string, { tokens: Record<string, number> }>;
}

export function snapshotGameState(G: TragedyGameState): StateSnapshot {
  const chars: StateSnapshot['chars'] = {};
  for (const [id, ch] of Object.entries(G.v1.characters)) {
    chars[id] = { locationId: ch.locationId, alive: ch.alive, tokens: { ...ch.tokens } };
  }
  const locs: StateSnapshot['locs'] = {};
  for (const [id, loc] of Object.entries(G.v1.locations)) {
    locs[id] = { tokens: { ...loc.tokens } };
  }
  return { chars, locs };
}

export function emitAbilityResolveEffects(
  G: TragedyGameState,
  flowId: string | undefined,
  phase: string | undefined,
  before: StateSnapshot,
  source: { system: 'move' | 'phase'; id: string } = { system: 'move', id: 'confirmAbility' },
): void {
  // Do not allocate a public flow ID when there was no visible effect.
  const getFlowId = () => flowId ??= startTimelineFlow(G);
  for (const [charId, beforeChar] of Object.entries(before.chars)) {
    const afterChar = G.v1.characters[charId];
    if (!afterChar) continue;

    const effects: Array<{ kind: string; counter?: string; delta?: number; reason?: string }> = [];
    const allTokenKeys = new Set([...Object.keys(beforeChar.tokens), ...Object.keys(afterChar.tokens)]);
    for (const token of allTokenKeys) {
      const beforeVal = (beforeChar.tokens[token] as number) ?? 0;
      const afterVal = (afterChar.tokens as Record<string, number>)[token] ?? 0;
      const delta = afterVal - beforeVal;
      if (delta !== 0) {
        effects.push({ kind: 'counter', counter: token, delta });
      }
    }
    if (beforeChar.alive && !afterChar.alive) {
      effects.push({ kind: 'no_effect', reason: '角色死亡' });
    } else if (!beforeChar.alive && afterChar.alive) {
      effects.push({ kind: 'no_effect', reason: '角色复活' });
    }

    if (effects.length > 0) {
      appendPublicEffectFact({
        G, source, flowId: getFlowId(), phase,
        phaseStep: 'ability-resolve-effect',
        outcome: 'ability_effect_applied',
        summary: `能力效果作用于 ${charId}`,
        compatibility: {
          eventLogs: [{ type: 'resolve_effect', payload: { targetType: 'character', targetId: charId, effects } }],
        },
      });
    }

    if (beforeChar.locationId !== afterChar.locationId) {
      appendPublicEffectFact({
        G, source, flowId: getFlowId(), phase,
        phaseStep: 'ability-resolve-move',
        outcome: 'ability_move_applied',
        summary: `${charId}: ${beforeChar.locationId} → ${afterChar.locationId}`,
        compatibility: {
          eventLogs: [{ type: 'resolve_move', payload: { targetType: 'character', targetId: charId, charId, from: beforeChar.locationId, to: afterChar.locationId } }],
        },
      });
    }
  }

  for (const [locId, beforeLoc] of Object.entries(before.locs)) {
    const afterLoc = G.v1.locations[locId];
    if (!afterLoc) continue;
    const effects: Array<{ kind: string; counter?: string; delta?: number; reason?: string }> = [];
    const allTokenKeys = new Set([...Object.keys(beforeLoc.tokens), ...Object.keys(afterLoc.tokens)]);
    for (const token of allTokenKeys) {
      const beforeVal = (beforeLoc.tokens[token] as number) ?? 0;
      const afterVal = (afterLoc.tokens as Record<string, number>)[token] ?? 0;
      const delta = afterVal - beforeVal;
      if (delta !== 0) {
        effects.push({ kind: 'counter', counter: token, delta });
      }
    }
    if (effects.length > 0) {
      appendPublicEffectFact({
        G, source, flowId: getFlowId(), phase,
        phaseStep: 'ability-resolve-effect',
        outcome: 'ability_effect_applied',
        summary: `能力效果作用于地点 ${locId}`,
        compatibility: {
          eventLogs: [{ type: 'resolve_effect', payload: { targetType: 'location', targetId: locId, effects } }],
        },
      });
    }
  }
}
