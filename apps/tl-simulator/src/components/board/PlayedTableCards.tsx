import type { PlayedCard } from '@tragedy/game-logic';
import { getCardLabel, getPlayedCardRenderUrl } from './boardHelpers';

export interface TableOutcome {
  targetType: 'character' | 'location';
  targetId: string;
  label: string;
}

export function PlayedTableCards({ cards, flyingCardIds, outcome, onPreview, onRecall }: {
  cards: readonly PlayedCard[];
  flyingCardIds?: Set<string>;
  outcome?: TableOutcome;
  onPreview?: (id: string, deckId?: string) => void;
  onRecall?: (id: string) => void;
}) {
  if (!cards.length && !outcome) return null;
  return (
    <div className="tl-card-group">
      {cards.length > 0 && <div className="tl-laid-cards">
        {cards.map(card => {
          const label = card.faceUp ? getCardLabel(card.cardTemplateId) : '扣牌';
          return (
            <button
              key={card.id}
              type="button"
              data-played-card-id={card.id}
              data-face-up={card.faceUp ? 'true' : 'false'}
              className="tl-laid-card"
              aria-label={label}
              aria-hidden={flyingCardIds?.has(card.id) || undefined}
              aria-disabled={!card.faceUp || undefined}
              tabIndex={card.faceUp ? 0 : -1}
              style={{ opacity: flyingCardIds?.has(card.id) ? 0 : undefined }}
              onClick={event => {
                event.stopPropagation();
                if (card.faceUp) onPreview?.(card.cardTemplateId, card.playedFromDeck ?? card.playedBySeat);
              }}
              onContextMenu={event => {
                if (!onRecall || card.faceUp) return;
                event.preventDefault();
                event.stopPropagation();
                onRecall(card.id);
              }}
            >
              <img src={getPlayedCardRenderUrl(card)} alt="" />
            </button>
          );
        })}
      </div>}
      {outcome && <div data-table-outcome="" className="tl-table-outcome" role="status">{outcome.label}</div>}
    </div>
  );
}
