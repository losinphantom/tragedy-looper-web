import { useState } from 'react';
import { getCharLabel } from './boardHelpers';

export function SpellOfSympathyControls({
  canChoose, targetIds, onChoose,
}: {
  canChoose: boolean;
  targetIds: string[];
  onChoose: (targetId: string | null) => void;
}) {
  const [targetId, setTargetId] = useState('');
  if (!canChoose) {
    return <div role="status" className="border-t border-slate-700 bg-slate-950 px-4 py-3 text-center text-base">
      感应咒文：等待队长
    </div>;
  }
  return (
    <form aria-label="感应咒文"
      className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-700 bg-slate-950 px-4 py-3 text-base"
      onSubmit={event => {
        event.preventDefault();
        if (targetIds.includes(targetId)) onChoose(targetId);
      }}>
      <strong>感应咒文</strong>
      <select aria-label="选择角色" value={targetId} onChange={event => setTargetId(event.target.value)}
        className="min-h-11 rounded border border-slate-500 bg-slate-900 px-3">
        <option value="">选择角色</option>
        {targetIds.map(id => <option key={id} value={id}>{getCharLabel(id)}</option>)}
      </select>
      <button type="submit" disabled={!targetIds.includes(targetId)}
        className="min-h-11 rounded border border-loop-500 px-3 font-semibold disabled:opacity-50">放置 2 友好</button>
      <button type="button" onClick={() => onChoose(null)}
        className="min-h-11 rounded border border-slate-500 px-3">跳过</button>
    </form>
  );
}
