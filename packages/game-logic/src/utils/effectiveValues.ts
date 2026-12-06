/** Rei counter totals. Hope supersedes Despair only for Goodwill Refusal. */
import { getToken, type TokenBag } from './tokenHelpers';

export type TokenContainer = { tokens: TokenBag } | undefined | null;

export function getEffectiveGoodwill(c: TokenContainer): number {
  return c ? getToken(c, 'goodwill') + getToken(c, 'hope') : 0;
}

export function getEffectiveParanoia(c: TokenContainer): number {
  return c ? getToken(c, 'paranoia') + getToken(c, 'despair') : 0;
}

export function getEffectiveIntrigue(c: TokenContainer): number {
  return c ? Math.max(0, getToken(c, 'intrigue') + getToken(c, 'despair') - getToken(c, 'hope')) : 0;
}

/**
 * 判断角色是否被"无视友好"特性覆盖。
 * - 绝望 > 0 且无希望 → 强制赋予"无视友好"
 * - 希望 > 0 → 强制消除"无视友好"（即使角色原本有该特性）
 * - 都没有 → 返回 null，表示不产生覆盖效果，由原始角色特性决定
 */
export function getHopeOverrideIgnoreGoodwill(c: TokenContainer): boolean | null {
  if (!c) return null;
  const hope = getToken(c, 'hope');
  const despair = getToken(c, 'despair');

  if (hope > 0) return false;   // 希望消除"无视友好"
  if (despair > 0) return true;  // 绝望赋予"无视友好"
  return null;                   // 无覆盖效果
}

/**
 * 统一取值包装器：读取角色身上的有效指示物值。
 *
 * 对 paranoia/goodwill/intrigue 自动计入希望/绝望修正。
 * 仅用于规则要求读取有效计数时；直接移动或移除标记仍操作原始枚数。
 */
export function getCharVal(c: TokenContainer, field: 'paranoia' | 'goodwill' | 'intrigue'): number {
  switch (field) {
    case 'paranoia': return getEffectiveParanoia(c);
    case 'goodwill': return getEffectiveGoodwill(c);
    case 'intrigue': return getEffectiveIntrigue(c);
  }
}
