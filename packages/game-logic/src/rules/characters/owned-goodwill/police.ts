import {
  noGoodwillTargets,
  goodwillTargets,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { getPublicIncidentHistory } from '../../../runtime/incidentSchedule';
import { addToken } from '../../../utils/tokenHelpers';
import { markWorldShiftThisDay } from '../../ahrWorldShift';
import { getPoliceGuardTargetIds } from '../../moduleInteractionBuilders';
import { resolveTarget } from './local';
import { isOncePerLoopCharacterGoodwillAbility } from './shared';

export const policeGoodwillHandlers: GoodwillHandlerRegistry = {
  police_gw4: ({ G, charId, selectedTargets }) => {
    const validIncidents = getPublicIncidentHistory(G)
      .filter(inc => inc.loop === G.loopIndex && !inc.wasImmune);

    if (validIncidents.length > 0) {
      // FAQ 对齐：队长可选择公开哪个事件
      const incidentIds = validIncidents.map(inc => inc.occurrenceId ?? `${inc.day}_${inc.incidentId}`);
      const selectedEvent = resolveTarget('event', incidentIds, selectedTargets);
      const inc = validIncidents.find(i => (i.occurrenceId ?? `${i.day}_${i.incidentId}`) === selectedEvent) ?? validIncidents[0];
      const revealedIncidentCulprits = G.v1.loopState.revealedIncidentCulprits
        || (G.v1.loopState.revealedIncidentCulprits = {});
      const key = inc.occurrenceId ?? `${inc.day}_${inc.incidentId}`;
      revealedIncidentCulprits[key] = inc.culpritId;
      G.publicLog.push(`📋 ${charId}（刑警）使用友好能力：公开第${inc.day}天事件当事人 ${inc.culpritId}（${inc.incidentId}）`);
    } else {
      G.publicLog.push(`📋 ${charId}（刑警）使用友好能力：无可公开的已发生事件当事人`);
    }

    if (isOncePerLoopCharacterGoodwillAbility(charId, 'police_gw4')) {
      markWorldShiftThisDay(G, `goodwill:${charId}.police_gw4`);
    }
    return noGoodwillTargets();
  },
  police_gw5: ({ G, charId, selectedTargets }) => {
    const candidates = getPoliceGuardTargetIds(G, charId);
    const selected = selectedTargets?.target;
    // Direct legacy sandbox resolution can omit a target; keep its neighbor-first default.
    const guardTargetId = selected ?? candidates.find(id => id !== charId) ?? candidates[0];
    if (!guardTargetId || !candidates.includes(guardTargetId)) return noGoodwillTargets();

    addToken(G.v1.characters[guardTargetId], 'guard', 1);
    G.publicLog.push(`🛡️ ${charId}（刑警）使用友好能力：为 ${guardTargetId} 放置护卫指示物`);
    G.fullLog.push(`[友好能力] 刑警 ${charId} → ${guardTargetId} +1 guard`);
    return goodwillTargets(guardTargetId);
  },
};
