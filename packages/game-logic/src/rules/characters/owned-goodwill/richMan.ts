import {
  noGoodwillTargets,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { getGoodwillRoleRevealTarget, recordRevealedRole } from '../../../revealTracker';
import { markWorldShiftThisDay } from '../../ahrWorldShift';
import { isOncePerLoopCharacterGoodwillAbility } from './shared';
import { getEffectiveRoleId } from '../../ahrEffectiveRoles';

export const richManGoodwillHandlers: GoodwillHandlerRegistry = {
  rich_man_gw4: ({ G, charId, abilityId, selectedTargets, roleClaimId }) => {
    if (!G.v1.characters[charId]?.alive) return noGoodwillTargets();
    const targetId = getGoodwillRoleRevealTarget(G, { characterId: charId, abilityId, selectedTargets });

    if (targetId) {
      const role = getEffectiveRoleId(G, targetId) ?? G.v1.hiddenRoles[targetId];
      if (role) {
        const declared = recordRevealedRole(G, targetId, role, roleClaimId);
        G.publicLog.push(`📋 ${charId}（大人物）使用友好能力：${targetId} 身份公开为 ${declared}`);
      }
    } else {
      G.publicLog.push(`📋 ${charId}（大人物）使用友好能力：领地中无可公开身份的角色`);
    }

    if (isOncePerLoopCharacterGoodwillAbility(charId, 'rich_man_gw4')) {
      markWorldShiftThisDay(G, `goodwill:${charId}.rich_man_gw4`);
    }
    return noGoodwillTargets();
  },
};
