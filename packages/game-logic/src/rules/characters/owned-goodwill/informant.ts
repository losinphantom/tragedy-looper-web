import {
  noGoodwillTargets,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { getInformerAnswerChoices, getInformerSubplotCatalog } from '../../informerGoodwill';

export const informantGoodwillHandlers: GoodwillHandlerRegistry = {
  informant_gw5: ({ G, selectedTargets }) => {
    const declared = selectedTargets?.rule;
    const answer = selectedTargets?.answer;
    if (getInformerSubplotCatalog(G).some(plot => plot.id === declared)
      && getInformerAnswerChoices(G, declared).some(plot => plot.id === answer)
      && answer && !G.v1.loopState.revealedRules.includes(answer)) {
      G.v1.loopState.revealedRules.push(answer);
    }
    return noGoodwillTargets();
  },
};
