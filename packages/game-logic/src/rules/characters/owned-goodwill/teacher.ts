import {
  goodwillTargets,
  noGoodwillTargets,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { getGoodwillRoleRevealTarget, recordRevealedRole } from '../../../revealTracker';
import { getEffectiveRoleId } from '../../ahrEffectiveRoles';
import { markWorldShiftThisDay } from '../../ahrWorldShift';
import { isOncePerLoopCharacterGoodwillAbility } from './shared';

export const teacherGoodwillHandlers: GoodwillHandlerRegistry = {
  teacher_gw4: ({ G, charId, abilityId, selectedTargets, roleClaimId }) => {
    const target = getGoodwillRoleRevealTarget(G, { characterId: charId, abilityId, selectedTargets });
    if (!target) {
      return noGoodwillTargets();
    }

    const role = getEffectiveRoleId(G, target);
    if (!role) return noGoodwillTargets();

    const declared = recordRevealedRole(G, target, role, roleClaimId);
    G.publicLog.push(`📋 ${charId}（教师）使用友好能力：${target} 身份公开为 ${declared}`);
    if (isOncePerLoopCharacterGoodwillAbility(charId, 'teacher_gw4')) {
      markWorldShiftThisDay(G, `goodwill:${charId}.teacher_gw4`);
    }
    return goodwillTargets(target);
  },
};
