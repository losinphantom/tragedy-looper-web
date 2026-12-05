import { canUseShrineMaidenThreeGoodwill } from '../../moduleInteractionBuilders';
import { addToken, getToken } from '../../../utils/tokenHelpers';
import {
  goodwillTargets,
  noGoodwillTargets,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { getGoodwillRoleRevealTarget, recordRevealedRole } from '../../../revealTracker';
import { getEffectiveRoleId } from '../../ahrEffectiveRoles';
import { markWorldShiftThisDay } from '../../ahrWorldShift';
import { isOncePerLoopCharacterGoodwillAbility } from './shared';

export const mikoGoodwillHandlers: GoodwillHandlerRegistry = {
  miko_gw3: ({ G, charId }) => {
    if (!canUseShrineMaidenThreeGoodwill(G, charId)) return noGoodwillTargets();

    const shrine = G.v1.locations['shrine'];
    if (shrine && getToken(shrine, 'intrigue') > 0) {
      addToken(shrine, 'intrigue', -1);
      G.publicLog.push(`📋 ${charId}（巫女）使用友好能力：神社 -1 密谋`);
    }

    return noGoodwillTargets();
  },
  miko_gw5: ({ G, charId, abilityId, selectedTargets, roleClaimId }) => {
    const target = getGoodwillRoleRevealTarget(G, { characterId: charId, abilityId, selectedTargets });
    if (!target) return noGoodwillTargets();

    const role = getEffectiveRoleId(G, target) ?? (G.scriptOpen?.tragedySetId === 'midnight_zone' ? 'person' : undefined);
    if (!role) return noGoodwillTargets();

    const declared = recordRevealedRole(G, target, role, roleClaimId);
    G.publicLog.push(`📋 ${charId}（巫女）使用友好能力：${target} 身份公开为 ${declared}`);
    if (isOncePerLoopCharacterGoodwillAbility(charId, 'miko_gw5')) {
      markWorldShiftThisDay(G, `goodwill:${charId}.miko_gw5`);
    }
    return goodwillTargets(target);
  },
};
