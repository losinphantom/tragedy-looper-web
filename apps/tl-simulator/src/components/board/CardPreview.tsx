import { useEffect, useRef } from 'react';
import { getCardImageUrl, getCardLabel } from './boardHelpers';

export function CardPreview({ cardId, deckId, onClose }: {
  cardId: string;
  deckId?: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const dialog = ref.current!;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  const dismiss = () => {
    ref.current?.close();
    opener.current?.focus({ preventScroll: true });
    onClose();
  };
  const label = getCardLabel(cardId);
  return (
    <dialog ref={ref} data-card-preview="" className="tl-review tl-card-preview" aria-label={label}
      onCancel={event => { event.preventDefault(); dismiss(); }}
      onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
      <div className="tl-review-head">
        <h2>{label}</h2>
        <button type="button" onClick={dismiss}>关闭</button>
      </div>
      <div className="tl-review-preview">
        <img src={getCardImageUrl(cardId, deckId)} alt={label} />
      </div>
    </dialog>
  );
}
