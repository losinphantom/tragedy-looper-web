import { useEffect, useRef, useState } from 'react';
import { getCardImageUrl, getCardLabel, getCharImageSrc, getCharLabel, getPlaymatImage, LOCATION_LABELS_MAP } from './boardHelpers';
import { PlayedTableCards } from './PlayedTableCards';
import type { TableReviewDay } from './tableReview';

export function TableReview({ days, onClose, returnLabel = '回到桌面' }: {
  days: TableReviewDay[];
  onClose: () => void;
  returnLabel?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [selected, setSelected] = useState(() => days[days.length - 1]?.key);
  const [preview, setPreview] = useState<{ id: string; deck?: string }>();
  const day = days.find(entry => entry.key === selected) ?? days[days.length - 1];
  const loops = [...new Set(days.map(entry => entry.loop))];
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
    <dialog
      ref={ref}
      className="tl-review"
      aria-labelledby="tl-review-title"
      onCancel={event => {
        event.preventDefault();
        if (preview) setPreview(undefined);
        else dismiss();
      }}
    >
      <div className="tl-review-head">
        <h2 id="tl-review-title">翻牌记录</h2>
        <button type="button" onClick={preview ? () => setPreview(undefined) : dismiss}>
          {preview ? '返回记录' : returnLabel}
        </button>
      </div>
      {preview ? (
        <div className="tl-review-preview"><img src={getCardImageUrl(preview.id, preview.deck)} alt={getCardLabel(preview.id)} /></div>
      ) : day && <>
        <div className="tl-review-filters">
          <select aria-label="轮回" value={day.loop} onChange={event => {
            const options = days.filter(entry => entry.loop === Number(event.target.value));
            setSelected((options.find(entry => entry.day === day.day) ?? options[options.length - 1])?.key);
          }}>
            {loops.map(loop => <option key={loop} value={loop}>第 {loop + 1} 轮</option>)}
          </select>
          <select aria-label="天数" value={day.key} onChange={event => setSelected(event.target.value)}>
            {days.filter(entry => entry.loop === day.loop).map(entry =>
              <option key={entry.key} value={entry.key}>第 {entry.day} 天</option>
            )}
          </select>
        </div>
        <div className="tl-review-reveals">
          {day.reveals.map(reveal => (
            <div className="tl-review-targets" key={reveal.key}>
              {reveal.targets.map(target => {
                const isCharacter = target.type === 'character';
                const name = isCharacter ? getCharLabel(target.id) : LOCATION_LABELS_MAP[target.id];
                return (
                  <section className="tl-review-target" aria-label={name} key={target.key}>
                    <div className="tl-review-subject">
                      <img src={isCharacter ? getCharImageSrc(target.id) : getPlaymatImage(target.id)} alt="" />
                      <h3>{name}</h3>
                    </div>
                    <div className="tl-review-result">
                      <PlayedTableCards cards={target.cards} onPreview={(id, deck) => setPreview({ id, deck })} />
                      {target.outcomes.length > 0 && <ul>{target.outcomes.map((outcome, i) => <li key={i}>{outcome}</li>)}</ul>}
                    </div>
                  </section>
                );
              })}
            </div>
          ))}
        </div>
      </>}
    </dialog>
  );
}
