import {
  noGoodwillTargets,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { recordRevealedRole } from '../../../revealTracker';
import { getEffectiveRoleId } from '../../ahrEffectiveRoles';
import { markWorldShiftThisDay } from '../../ahrWorldShift';
import { isOncePerLoopCharacterGoodwillAbility } from './shared';

export const officeWorkerGoodwillHandlers: GoodwillHandlerRegistry = {
  office_worker_gw3: ({ G, charId, roleClaimId }) => {
    const role = getEffectiveRoleId(G, charId) ?? (G.scriptOpen?.tragedySetId === 'midnight_zone' ? 'person' : undefined);
    if (role) {
      const declared = recordRevealedRole(G, charId, role, roleClaimId);
      G.publicLog.push(`📋 ${charId}（职员）的身份被公开：${declared}`);
    }
    if (isOncePerLoopCharacterGoodwillAbility(charId, 'office_worker_gw3')) {
      markWorldShiftThisDay(G, `goodwill:${charId}.office_worker_gw3`);
    }
    return noGoodwillTargets();
  },
};
