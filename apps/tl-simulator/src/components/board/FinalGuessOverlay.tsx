import React, { useState, useMemo } from 'react';
import { getCharLabel, getCharImageSrc } from './boardHelpers';
import { TableReview } from './TableReview';
import type { TableReviewDay } from './tableReview';
import { getModuleData } from '@tragedy/domain';
import type { CharacterState, FinalGuessRecord, FinalGuessTarget } from '@tragedy/game-logic';

type FinalGuessDraft = {
  roleId?: string;
  frontRoleId?: string;
  backRoleId?: string;
};

function isDualGuessRecord(guess: FinalGuessRecord): guess is Extract<FinalGuessRecord, { guessedFrontRoleId: string }> {
  return 'guessedFrontRoleId' in guess;
}

interface FinalGuessOverlayProps {
  characters: Record<string, CharacterState>;
  tragedySetId: string;
  targets?: FinalGuessTarget[];
  guesses: FinalGuessRecord[];
  reviewDays: TableReviewDay[];
  completed: boolean;
  winner?: 'mastermind' | 'protagonist' | 'betrayer_A' | 'betrayer_B' | 'betrayer_C';
  canSubmit: boolean;
  onSubmitGuess: (
    charId: string,
    guess: string | { frontRoleId: string; backRoleId: string }
  ) => void;
}

export const FinalGuessOverlay: React.FC<FinalGuessOverlayProps> = ({
  characters, tragedySetId, targets = [], guesses, reviewDays, completed, winner, canSubmit, onSubmitGuess,
}) => {
  const [reviewOpen, setReviewOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, FinalGuessDraft>>({});
  const availableRoles = useMemo(() => {
    const moduleData = getModuleData(tragedySetId);
    if (!moduleData) return [];
    const roles = Object.values(moduleData.roles) as Array<{ id: string; label: Record<string, string> }>;
    const result = [{ id: 'person', label: '平民' }];
    for (const r of roles) {
      result.push({ id: r.id, label: r.label['zh-CN'] || r.id });
    }
    return result;
  }, [tragedySetId]);

  const charEntries = targets.flatMap(({ charId }) => characters[charId] ? [[charId, characters[charId]] as const] : []);
  const targetMap = new Map(targets.map(target => [target.charId, target]));
  const updateDraft = (charId: string, partial: FinalGuessDraft) => {
    setDraft(prev => ({
      ...prev,
      [charId]: {
        ...prev[charId],
        ...partial,
      },
    }));
  };

  return (
    <div data-final-guess="" className="fixed inset-0 z-[200] bg-black/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-300">
      <div className="w-full max-w-5xl max-h-full flex flex-col bg-obsidian-900 border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 p-3 sm:p-6 border-b border-white/10 bg-gradient-to-r from-obsidian-900 via-purple-900/20 to-obsidian-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-2xl font-black tracking-widest text-center">
              <span className="bg-gradient-to-r from-purple-400 via-pink-400 to-purple-400 bg-clip-text text-transparent">
                🎯 最终猜测
              </span>
            </h2>
            {reviewDays.length > 0 && (
              <button type="button" className="tl-review-open" aria-haspopup="dialog"
                onClick={event => {
                  event.currentTarget.focus({ preventScroll: true });
                  setReviewOpen(true);
                }}>
                翻牌记录
              </button>
            )}
          </div>
          <p className="text-slate-400 text-sm mt-2">
            {completed
              ? '最终猜测已结束。'
              : canSubmit
                ? tragedySetId === 'another_horizon_revised'
                  ? '逐个猜测。若认为表里身份相同，两栏选同一个身份。'
                  : '选一名角色提交身份，看到判定后再猜下一名。'
                : '等待主角团逐个猜测角色身份…'}
          </p>
        </div>

        {/* Character List */}
        <div className="p-3 sm:p-6 min-h-0 max-h-[60vh] overflow-y-auto custom-scrollbar">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {charEntries.map(([charId, char]) => {
              const guess = guesses.find(g => g.charId === charId);
              const isGuessed = !!guess;
              const charLabel = getCharLabel(charId);
              const target = targetMap.get(charId);
              const draftEntry = draft[charId] || {};
              const draftRole = draftEntry.roleId || '';
              const draftFrontRole = draftEntry.frontRoleId || '';
              const draftBackRole = draftEntry.backRoleId || '';

              return (
                <div
                  key={charId}
                  data-guess-character={charId}
                  className={`flex items-center gap-3 rounded-xl border p-3 transition-all ${
                    isGuessed
                      ? guess.correct
                        ? 'border-emerald-500/60 bg-emerald-900/10'
                        : 'border-blood-500/60 bg-blood-900/10'
                      : (target?.requiresDualGuess
                        ? !!draftFrontRole && !!draftBackRole
                        : !!draftRole)
                        ? 'border-loop-400/40 bg-loop-900/5'
                        : 'border-white/10 bg-obsidian-800/50'
                  }`}
                >
                  {/* Avatar */}
                  <div className="w-14 h-14 rounded-lg overflow-hidden flex-shrink-0 border border-white/10">
                    <img
                      src={getCharImageSrc(charId)}
                      alt={charId}
                      className={`w-full h-full object-cover object-top ${!char.alive ? 'grayscale opacity-50' : ''}`}
                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                    />
                  </div>

                  {/* Name */}
                  <div className="flex-shrink-0 w-14 sm:w-20">
                    <span className="text-sm font-bold text-white block truncate">{charLabel}</span>
                    {!char.alive && <span className="text-[10px] text-blood-500">已死亡</span>}
                  </div>

                  {/* Role Selection / Result */}
                  <div className="flex-1 min-w-0">
                    {isGuessed ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-sm font-bold ${guess.correct ? 'text-emerald-400' : 'text-blood-400'}`}>
                          {guess.correct ? '✅' : '❌'}
                        </span>
                        {isDualGuessRecord(guess) ? (
                          <>
                            <span className="text-sm text-slate-300">
                              表：{availableRoles.find(r => r.id === guess.guessedFrontRoleId)?.label || guess.guessedFrontRoleId}
                            </span>
                            <span className="text-sm text-slate-300">
                              里：{availableRoles.find(r => r.id === guess.guessedBackRoleId)?.label || guess.guessedBackRoleId}
                            </span>
                          </>
                        ) : (
                          <span className="text-sm text-slate-300">
                            {availableRoles.find(r => r.id === guess.guessedRole)?.label || guess.guessedRole}
                          </span>
                        )}
                      </div>
                    ) : target?.requiresDualGuess ? (
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={draftFrontRole}
                          onChange={(e) => updateDraft(charId, { frontRoleId: e.target.value })}
                          disabled={!canSubmit || completed}
                          className="w-full px-3 py-1.5 bg-black/40 border border-white/10 rounded-lg text-white text-sm appearance-none cursor-pointer focus:outline-none focus:border-loop-500/50 disabled:opacity-30"
                        >
                          <option value="">表世界身份…</option>
                          {availableRoles.map(r => (
                            <option key={`front:${r.id}`} value={r.id}>{r.label}</option>
                          ))}
                        </select>
                        <select
                          value={draftBackRole}
                          onChange={(e) => updateDraft(charId, { backRoleId: e.target.value })}
                          disabled={!canSubmit || completed}
                          className="w-full px-3 py-1.5 bg-black/40 border border-white/10 rounded-lg text-white text-sm appearance-none cursor-pointer focus:outline-none focus:border-loop-500/50 disabled:opacity-30"
                        >
                          <option value="">里世界身份…</option>
                          {availableRoles.map(r => (
                            <option key={`back:${r.id}`} value={r.id}>{r.label}</option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <select
                        value={draftRole}
                        onChange={(e) => updateDraft(charId, { roleId: e.target.value })}
                        disabled={!canSubmit || completed}
                        className="w-full px-3 py-1.5 bg-black/40 border border-white/10 rounded-lg text-white text-sm appearance-none cursor-pointer focus:outline-none focus:border-loop-500/50 disabled:opacity-30"
                      >
                        <option value="">选择身份…</option>
                        {availableRoles.map(r => (
                          <option key={r.id} value={r.id}>{r.label}</option>
                        ))}
                      </select>
                    )}
                    {!isGuessed && !completed && canSubmit && (
                      <button type="button"
                        className="mt-2 rounded bg-purple-700 px-3 py-1 text-sm text-white disabled:opacity-30"
                        disabled={target?.requiresDualGuess ? !draftFrontRole || !draftBackRole : !draftRole}
                        onClick={() => {
                          onSubmitGuess(charId, target?.requiresDualGuess
                            ? { frontRoleId: draftFrontRole, backRoleId: draftBackRole }
                            : draftRole);
                          updateDraft(charId, { roleId: '', frontRoleId: '', backRoleId: '' });
                        }}>
                        确认猜测
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Result banner */}
        {completed && (
          <div className={`shrink-0 p-4 text-center font-black text-lg tracking-widest ${
            winner === 'protagonist'
              ? 'bg-emerald-900/30 text-emerald-300 border-t border-emerald-500/30'
              : 'bg-blood-900/30 text-blood-300 border-t border-blood-500/30'
          }`}>
            {winner === 'protagonist' ? '🏆 主角团获胜！'
              : winner === 'mastermind' ? '🎭 剧作家获胜！'
              : winner ? `背叛者 ${winner.slice(-1)} 获胜！` : '最终猜测已结束。'}
          </div>
        )}
      </div>
      {reviewOpen && (
        <TableReview days={reviewDays} returnLabel={completed ? '返回结果' : '返回推理'}
          onClose={() => setReviewOpen(false)} />
      )}
    </div>
  );
};
