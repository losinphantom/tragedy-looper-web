import { useState } from 'react';
import { getCharLabel, LOCATION_LABELS_MAP } from './boardHelpers';

export function LeaderCharacterChoiceControls({
  title, confirmLabel, canChoose, targetIds, locationIds = [], onChoose, onPass,
}: {
  title: string;
  confirmLabel: string;
  canChoose: boolean;
  targetIds: string[];
  locationIds?: string[];
  onChoose: (targetId: string) => void;
  onPass?: () => void;
}) {
  const [targetId, setTargetId] = useState('');
  const validSelection = targetIds.includes(targetId) || locationIds.includes(targetId);
  const targetLabel = locationIds.length ? '选择角色或版图' : '选择角色';
  if (!canChoose) {
    return <div role="status" className="border-t border-slate-700 bg-slate-950 px-4 py-3 text-center text-base">
      {title}：等待队长
    </div>;
  }
  return (
    <form aria-label={title}
      className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-700 bg-slate-950 px-4 py-3 text-base"
      onSubmit={event => {
        event.preventDefault();
        if (validSelection) onChoose(targetId);
      }}>
      <strong>{title}</strong>
      <select aria-label={targetLabel} value={targetId} onChange={event => setTargetId(event.target.value)}
        className="min-h-11 rounded border border-slate-500 bg-slate-900 px-3">
        <option value="">{targetLabel}</option>
        {targetIds.map(id => <option key={id} value={id}>{getCharLabel(id)}</option>)}
        {locationIds.map(id => <option key={id} value={id}>{LOCATION_LABELS_MAP[id] || id}</option>)}
      </select>
      <button type="submit" disabled={!validSelection}
        className="min-h-11 rounded border border-loop-500 px-3 font-semibold disabled:opacity-50">{confirmLabel}</button>
      {onPass && <button type="button" onClick={onPass}
        className="min-h-11 rounded border border-slate-500 px-3">跳过</button>}
    </form>
  );
}
