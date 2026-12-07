import {
  goodwillTargets,
  goodwillNotUsed,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { addToken, getToken } from '../../../utils/tokenHelpers';
import { recordDeathSnapshots } from '../../deathSnapshots';
import { hasImmortalityByRole } from './shared';
import { getLocalAliveOthers, resolveTarget } from './local';

export const alienGoodwillHandlers: GoodwillHandlerRegistry = {
  alien_gw4: ({ G, charId, selectedTargets }) => {
    const self = G.v1.characters[charId];
    if (!self || !self.alive) return goodwillNotUsed();

    const candidates = getLocalAliveOthers(G, charId);
    const target = resolveTarget('target', candidates, selectedTargets);
    if (!target) return goodwillNotUsed();

    if (hasImmortalityByRole(G, target)) {
      G.publicLog.push(`🛡️ ${target} 因不死特性免疫死亡`);
      G.fullLog.push(`[友好能力] 异界人 ${charId} 对 ${target} 的击杀被不死特性免疫`);
      return goodwillTargets(target);
    }

    recordDeathSnapshots(G, target);
    G.v1.characters[target].alive = false;
    if (G.v1.hiddenRoles?.[target] === 'magician') {
      addToken(G.v1.characters[target], 'paranoia', -getToken(G.v1.characters[target], 'paranoia'));
      G.fullLog.push(`[友好能力] 魔术师 ${target} 死亡时移除了所有不安`);
    }
    G.publicLog.push(`💀 ${charId}（异界人）使用友好能力：${target} 死亡`);
    G.fullLog.push(`[友好能力] 异界人 ${charId} 杀死了 ${target}`);
    return goodwillTargets(target);
  },
  alien_gw5: ({ G, charId, selectedTargets }) => {
    const self = G.v1.characters[charId];
    if (!self || !self.alive) return goodwillNotUsed();

    // 同区尸体列表
    const corpses = Object.entries(G.v1.characters)
      .filter(([id, ch]) => id !== charId && ch.locationId === self.locationId && !ch.alive)
      .map(([id]) => id);
    const corpseId = resolveTarget('target', corpses, selectedTargets);
    if (!corpseId) return goodwillNotUsed();

    G.v1.characters[corpseId].alive = true;
    G.publicLog.push(`✨ ${charId}（异界人）使用友好能力：${corpseId} 复活`);
    G.fullLog.push(`[友好能力] 异界人 ${charId} 复活了 ${corpseId}`);
    return goodwillTargets(corpseId);
  },
};
