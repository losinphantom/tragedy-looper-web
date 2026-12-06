import { getCard } from '@tragedy/game-logic';
import { getCardImageUrl, getCardLabel, getSeatColorHex } from './boardHelpers';

const DECK_LABELS = [
  ['0', '剧作家'], ['1', '橙色'], ['2', '绿色'], ['3', '蓝色'],
] as const;

export function SpentCardPiles({ locks, onPreview }: {
  locks: readonly string[];
  onPreview: (cardId: string, deckId: string) => void;
}) {
  const heldByDeck = new Map<string, string[]>();
  for (const lock of locks) {
    const [deckId, cardId] = lock.split(':');
    if (!getCard(cardId)?.oncePerLoop) continue;
    const cards = heldByDeck.get(deckId) ?? [];
    cards.push(cardId);
    heldByDeck.set(deckId, cards);
  }

  const decks = DECK_LABELS.filter(([deckId]) => heldByDeck.has(deckId));
  if (!decks.length) return null;

  return (
    <section className="tl-spent-piles" aria-label="本轮已用的限次牌">
      <h2>本轮已用</h2>
      <div className="tl-spent-decks">
        {decks.map(([deckId, label]) => (
          <div role="group" aria-label={label} className="tl-spent-deck" key={deckId} style={{ borderColor: getSeatColorHex(deckId) }}>
            {heldByDeck.get(deckId)?.map(cardId => (
              <button
                key={cardId} type="button"
                aria-label={`${label} · ${getCardLabel(cardId)}`}
                onClick={() => onPreview(cardId, deckId)}
              >
                <img src={getCardImageUrl(cardId, deckId)} alt="" />
              </button>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
