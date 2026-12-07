import {
  goodwillTargets,
  goodwillNotUsed,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { recordRevealedRole } from '../../../revealTracker';
import { addToken } from '../../../utils/tokenHelpers';
import { getEffectiveRoleId } from '../../ahrEffectiveRoles';
import { getLocalAliveOthers, resolveTarget } from './local';

export const tempWorkerGoodwillHandlers: GoodwillHandlerRegistry = {
  temp_worker_question_gw2: ({ G, charId, selectedTargets, roleClaimId }) => {
    const role = getEffectiveRoleId(G, charId);
    if (role) {
      const declared = recordRevealedRole(G, charId, role, roleClaimId);
      G.publicLog.push(`📋 ${charId}（临时工？）身份公开为 ${declared}`);
    }

    const self = G.v1.characters[charId];
    if (!self || !self.alive) return goodwillNotUsed();

    const allAtLoc = getLocalAliveOthers(G, charId);
    if (allAtLoc.length === 0) return goodwillNotUsed();

    const target = resolveTarget('target', allAtLoc, selectedTargets) ?? allAtLoc[0];
    addToken(G.v1.characters[target], 'goodwill', 2);
    G.publicLog.push(`📋 ${charId}（临时工？）使用友好能力：${target} +2 友好`);
    return goodwillTargets(target);
  },
};
