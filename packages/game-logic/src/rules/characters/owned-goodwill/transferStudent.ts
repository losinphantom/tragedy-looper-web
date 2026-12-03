import { addToken, getToken } from '../../../utils/tokenHelpers';
import {
  goodwillTargets,
  noGoodwillTargets,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { getTransferStudentGoodwillTargetIds } from '../../moduleInteractionBuilders';

export const transferStudentGoodwillHandlers: GoodwillHandlerRegistry = {
  transfer_student_gw2: ({ G, charId, selectedTargets }) => {
    const candidates = getTransferStudentGoodwillTargetIds(G, charId);
    // Only the noninteractive sandbox calls this without a choice.
    const target = selectedTargets ? selectedTargets.target : candidates[0];
    if (!target || !candidates.includes(target)) return noGoodwillTargets();

    const character = G.v1.characters[target];
    if (getToken(character, 'intrigue') > 0) {
      addToken(character, 'intrigue', -1);
      addToken(character, 'goodwill', 1);
      G.publicLog.push(`📋 ${charId}（转校生）使用友好能力：${target} -1密谋 +1友好`);
    } else {
      G.publicLog.push(`📋 ${charId}（转校生）使用友好能力：${target} 没有密谋可转换`);
    }
    return goodwillTargets(target);
  },
};
