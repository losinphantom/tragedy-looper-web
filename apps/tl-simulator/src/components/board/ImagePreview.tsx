import { useEffect, useRef, type ReactNode } from 'react';

export function ImagePreview({ kind, label, imageUrl, onClose, children }: {
  kind: 'card' | 'portrait';
  label: string;
  imageUrl?: string;
  onClose: () => void;
  children?: ReactNode;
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
  return (
    <dialog ref={ref} data-card-preview={kind === 'card' ? '' : undefined}
      data-character-preview={kind === 'portrait' ? '' : undefined}
      className={`tl-review tl-card-preview ${kind === 'portrait' ? 'tl-portrait-preview' : ''}`} aria-label={label}
      onCancel={event => { event.preventDefault(); dismiss(); }}
      onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
      <div className="tl-review-head">
        <h2>{label}</h2>
        <button type="button" onClick={dismiss}>关闭</button>
      </div>
      <div className="tl-review-preview">
        <img src={imageUrl} alt={label} />
      </div>
      {children}
    </dialog>
  );
}
