import { recordRevealedRole } from '../../revealTracker';
import { getEffectiveRoleId } from '../ahrEffectiveRoles';
import { ensureExState } from '../incidentEx';
import type { ModuleGoodwillResolutionHook } from '../moduleGoodwill';

const applySpellcasterPostGoodwill: ModuleGoodwillResolutionHook = ({ G, charId }) => {
  if (getEffectiveRoleId(G, charId) !== 'spellcaster') return;

  recordRevealedRole(G, charId, 'spellcaster');
  G.publicLog.push(`🔮 ${charId} 的身份被公开（巫师）`);
  if (ensureExState(G).enabled) return 'spellcaster_ex';
};

export const weirdMythologyRoleGoodwillAfterResolveHooks: ModuleGoodwillResolutionHook[] = [
  applySpellcasterPostGoodwill,
];
