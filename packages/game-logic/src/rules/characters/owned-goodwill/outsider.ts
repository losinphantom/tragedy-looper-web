import {
  noGoodwillTargets,
  goodwillNotUsed,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { recordRevealedRole } from '../../../revealTracker';
import { getEffectiveRoleId } from '../../ahrEffectiveRoles';

export const outsiderGoodwillHandlers: GoodwillHandlerRegistry = {
  outsider_gw3: ({ G, charId, roleClaimId }) => {
    if ((G.loopIndex ?? 0) < 1) {
      G.publicLog.push(`📋 ${charId}（局外人）第1轮回无法使用此能力`);
      return goodwillNotUsed();
    }

    const role = getEffectiveRoleId(G, charId);
    if (role) {
      const declared = recordRevealedRole(G, charId, role, roleClaimId);
      G.publicLog.push(`📋 ${charId}（局外人）的身份被公开：${declared}`);
    }
    return noGoodwillTargets();
  },
};
