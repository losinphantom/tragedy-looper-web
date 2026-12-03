import {
  noGoodwillTargets,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { getClassRepRecoverableCards } from '../../moduleInteractionBuilders';
import { getCardLabel } from '../../../data/cardService';
import { markWorldShiftThisDay } from '../../ahrWorldShift';
import { isOncePerLoopCharacterGoodwillAbility } from './shared';


export const classRepGoodwillHandlers: GoodwillHandlerRegistry = {
  class_rep_gw2: ({ G, charId, selectedTargets }) => {
    const picked = getClassRepRecoverableCards(G).find(card => card.lockKey === selectedTargets?.card);
    if (!picked) return noGoodwillTargets();

    const { lockKey, deckId, cardTemplateId } = picked;
    const locks = G.board.usedOncePerLoopCards;
    locks.splice(locks.indexOf(lockKey), 1);
    (G.seatHands[deckId] ??= []).push(cardTemplateId);
    G.publicLog.push(`📋 ${charId}（班长）使用友好能力：回收牌组 ${deckId} 的 ${getCardLabel(cardTemplateId)}`);
    if (isOncePerLoopCharacterGoodwillAbility(charId, 'class_rep_gw2')) {
      markWorldShiftThisDay(G, `goodwill:${charId}.class_rep_gw2`);
    }
    return noGoodwillTargets();
  },
};
