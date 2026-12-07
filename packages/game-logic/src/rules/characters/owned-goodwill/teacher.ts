import {
  goodwillTargets,
  goodwillNotUsed,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { getGoodwillRoleRevealTarget, recordRevealedRole } from '../../../revealTracker';
import { getEffectiveRoleId } from '../../ahrEffectiveRoles';

export const teacherGoodwillHandlers: GoodwillHandlerRegistry = {
  teacher_gw4: ({ G, charId, abilityId, selectedTargets, roleClaimId }) => {
    const target = getGoodwillRoleRevealTarget(G, { characterId: charId, abilityId, selectedTargets });
    if (!target) {
      return goodwillNotUsed();
    }

    const role = getEffectiveRoleId(G, target);
    if (!role) return goodwillNotUsed();

    const declared = recordRevealedRole(G, target, role, roleClaimId);
    G.publicLog.push(`📋 ${charId}（教师）使用友好能力：${target} 身份公开为 ${declared}`);
    return goodwillTargets(target);
  },
};
