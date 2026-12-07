import {
  noGoodwillTargets,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { recordRevealedRole } from '../../../revealTracker';
import { getEffectiveRoleId } from '../../ahrEffectiveRoles';

export const officeWorkerGoodwillHandlers: GoodwillHandlerRegistry = {
  office_worker_gw3: ({ G, charId, roleClaimId }) => {
    const role = getEffectiveRoleId(G, charId) ?? (G.scriptOpen?.tragedySetId === 'midnight_zone' ? 'person' : undefined);
    if (role) {
      const declared = recordRevealedRole(G, charId, role, roleClaimId);
      G.publicLog.push(`📋 ${charId}（职员）的身份被公开：${declared}`);
    }
    return noGoodwillTargets();
  },
};
