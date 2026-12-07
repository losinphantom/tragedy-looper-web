import { getCardImageUrl, getCardLabel } from './boardHelpers';
import { ImagePreview } from './ImagePreview';

export function CardPreview({ cardId, deckId, onClose }: {
  cardId: string;
  deckId?: string;
  onClose: () => void;
}) {
  return <ImagePreview kind="card" label={getCardLabel(cardId)} imageUrl={getCardImageUrl(cardId, deckId)} onClose={onClose} />;
}
