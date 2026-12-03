import { addToken } from '../../../utils/tokenHelpers';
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

    addToken(G.v1.characters[target], 'intrigue', -1);
    addToken(G.v1.characters[target], 'goodwill', 1);
    G.publicLog.push(`📋 ${charId}（转校生）使用友好能力：${target} -1密谋 +1友好`);
    return goodwillTargets(target);
  },
};
