import { addToken, getToken } from '../../../utils/tokenHelpers';
import {
  goodwillTargets,
  noGoodwillTargets,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { getStudentGoodwillTargetIds } from '../../moduleInteractionBuilders';

export const boyStudentGoodwillHandlers: GoodwillHandlerRegistry = {
  boy_student_gw1: ({ G, charId, selectedTargets }) => {
    const candidates = getStudentGoodwillTargetIds(G, charId);
    const target = selectedTargets
      ? selectedTargets.target
      : candidates.find(id => getToken(G.v1.characters[id], 'paranoia') > 0) ?? candidates[0];
    if (!target || !candidates.includes(target)) return noGoodwillTargets();

    if (getToken(G.v1.characters[target], 'paranoia') > 0) {
      addToken(G.v1.characters[target], 'paranoia', -1);
      G.publicLog.push(`📋 ${charId} 使用友好能力：${target} -1 不安`);
    } else {
      G.publicLog.push(`📋 ${charId} 使用友好能力：${target} 没有不安可移除`);
    }
    return goodwillTargets(target);
  },
};
