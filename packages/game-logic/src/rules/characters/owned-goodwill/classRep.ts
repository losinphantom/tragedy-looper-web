import {
  noGoodwillTargets,
  goodwillNotUsed,
  type GoodwillHandlerRegistry,
} from '../../../engine/goodwill/types';
import { getClassRepRecoverableCards } from '../../moduleInteractionBuilders';
import { getCardLabel } from '../../../data/cardService';


export const classRepGoodwillHandlers: GoodwillHandlerRegistry = {
  class_rep_gw2: ({ G, charId, selectedTargets }) => {
    const picked = getClassRepRecoverableCards(G).find(card => card.lockKey === selectedTargets?.card);
    if (!picked) return goodwillNotUsed();

    const { lockKey, deckId, cardTemplateId } = picked;
    const locks = G.board.usedOncePerLoopCards;
    locks.splice(locks.indexOf(lockKey), 1);
    (G.seatHands[deckId] ??= []).push(cardTemplateId);
    G.publicLog.push(`📋 ${charId}（班长）使用友好能力：回收牌组 ${deckId} 的 ${getCardLabel(cardTemplateId)}`);
    return noGoodwillTargets();
  },
};
