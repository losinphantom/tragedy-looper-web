import { getPlotsByKind } from '@tragedy/domain';
import type { TragedyGameState } from '../game';

export function getInformerSubplotCatalog(G: TragedyGameState) {
  return getPlotsByKind(G.scriptOpen?.tragedySetId ?? '', 'subplot')
    .map(plot => ({ id: plot.id, label: plot.label['zh-CN'] }));
}

export function getInformerAnswerChoices(G: TragedyGameState, declaredPlotId: string | undefined) {
  // Only the authored subplot slots qualify. Neither version of the main plot is an answer.
  const activeSubplots = G.scriptSecret?.subplotIds ?? [];
  return getInformerSubplotCatalog(G).filter(plot =>
    plot.id !== declaredPlotId && activeSubplots.includes(plot.id) && G.v1.activePlots.includes(plot.id));
}
