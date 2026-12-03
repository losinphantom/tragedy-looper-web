import {
  goodwillTargets,
  noGoodwillTargets,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { addToken, getToken } from '../../../utils/tokenHelpers';
import { applyCharacterTokenDelta } from '../../ahrState';
import { getDoctorGoodwillTargetIds } from '../../moduleInteractionBuilders';
import { markWorldShiftThisDay } from '../../ahrWorldShift';
import { isOncePerLoopCharacterGoodwillAbility } from './shared';

export const doctorGoodwillHandlers: GoodwillHandlerRegistry = {
  doctor_gw2: ({ G, charId, selectedTargets }) => {
    const candidates = getDoctorGoodwillTargetIds(G, charId);
    let target = selectedTargets?.target;
    let mode = selectedTargets?.mode;
    if (!selectedTargets) {
      // The legacy automatic sandbox entry point declares no choice.
      const anxious = candidates.find(id => getToken(G.v1.characters[id], 'paranoia') > 0);
      target = anxious ?? candidates[0];
      mode = anxious ? 'remove' : 'place';
    }
    if (!target || !candidates.includes(target) || (mode !== 'place' && mode !== 'remove')) {
      return noGoodwillTargets();
    }

    if (mode === 'place') {
      applyCharacterTokenDelta(G, target, 'paranoia', 1);
      G.publicLog.push(`📋 ${charId}（医生）使用友好能力：${target} +1 不安`);
    } else if (getToken(G.v1.characters[target], 'paranoia') > 0) {
      addToken(G.v1.characters[target], 'paranoia', -1);
      G.publicLog.push(`📋 ${charId}（医生）使用友好能力：${target} -1 不安`);
    } else {
      G.publicLog.push(`📋 ${charId}（医生）使用友好能力：${target} 没有不安可移除`);
    }
    if (isOncePerLoopCharacterGoodwillAbility(charId, 'doctor_gw2')) {
      markWorldShiftThisDay(G, `goodwill:${charId}.doctor_gw2`);
    }
    return goodwillTargets(target);
  },
  doctor_gw3: ({ G, charId }) => {
    const markerKey = '__doctor_patient_can_leave_hospital';
    if (!G.v1.loopState.abilityUsage[markerKey]) {
      G.v1.loopState.abilityUsage[markerKey] = { usedToday: false, usedThisLoop: false };
    }
    G.v1.loopState.abilityUsage[markerKey].usedThisLoop = true;
    G.publicLog.push(`📋 ${charId}（医生）使用友好能力：住院患者本轮可移出医院`);
    G.fullLog.push(`[友好能力] 医生 ${charId} 启用住院患者可离院标记`);

    if (isOncePerLoopCharacterGoodwillAbility(charId, 'doctor_gw3')) {
      markWorldShiftThisDay(G, `goodwill:${charId}.doctor_gw3`);
    }
    return noGoodwillTargets();
  },
};
