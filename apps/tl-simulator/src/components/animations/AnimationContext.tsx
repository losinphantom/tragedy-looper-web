import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { buildAnimationHistoryProjection, type LegacyEventLogEntry } from '@tragedy/game-logic';
import type { TragedyGameState } from '../../game/game';
import type { AnimationEvent } from './animationEvents';

// ── 不可变状态更新 helpers（消除深层 spread 嵌套）────────────────────

function updateCharToken(G: TragedyGameState, charId: string, token: string, delta: number): TragedyGameState {
  const ch = G.v1.characters[charId];
  if (!ch) return G;
  return {
    ...G,
    v1: {
      ...G.v1,
      characters: {
        ...G.v1.characters,
        [charId]: { ...ch, tokens: { ...ch.tokens, [token]: Math.max(0, (ch.tokens as any)[token] + delta) } },
      },
    },
  };
}

function updateLocToken(G: TragedyGameState, locId: string, token: string, delta: number): TragedyGameState {
  const loc = G.v1.locations[locId];
  if (!loc) return G;
  return {
    ...G,
    v1: {
      ...G.v1,
      locations: {
        ...G.v1.locations,
        [locId]: { ...loc, tokens: { ...loc.tokens, [token]: Math.max(0, (loc.tokens as any)[token] + delta) } },
      },
    },
  };
}

function updateCharLocation(G: TragedyGameState, charId: string, locationId: string): TragedyGameState {
  const ch = G.v1.characters[charId];
  if (!ch) return G;
  return {
    ...G,
    v1: {
      ...G.v1,
      characters: {
        ...G.v1.characters,
        [charId]: { ...ch, locationId },
      },
    },
  };
}

type AnimationFeedEntry = LegacyEventLogEntry;
type OverlayPlayedCard = TragedyGameState['v1']['playedCards'][number];

export function buildAnimationFeedFromGameState(G: TragedyGameState): AnimationFeedEntry[] {
  return buildAnimationHistoryProjection(G.v1.timeline?.facts || []);
}

function isOverlayPlayedCardArray(value: unknown): value is OverlayPlayedCard[] {
  return Array.isArray(value);
}

export function getOverlayCardsFromPayload(payload: any): OverlayPlayedCard[] {
  if (isOverlayPlayedCardArray(payload?.overlayCards) && payload.overlayCards.length > 0) {
    return payload.overlayCards;
  }
  if (isOverlayPlayedCardArray(payload?.cards) && payload.cards.length > 0) {
    return payload.cards;
  }
  return [];
}

export function attachOverlayCardsToPayload(
  payload: any,
  revealedCardsByTarget: Map<string, OverlayPlayedCard[]>,
): any {
  const overlayCards = getOverlayCardsFromPayload(payload);
  if (overlayCards.length > 0) {
    if (payload?.overlayCards === overlayCards) return payload;
    return { ...payload, overlayCards };
  }

  const targetKey = typeof payload?.targetKey === 'string'
    ? payload.targetKey
    : (payload?.targetType && payload?.targetId ? `${payload.targetType}:${payload.targetId}` : null);
  if (!targetKey) return payload;

  const cachedCards = revealedCardsByTarget.get(targetKey);
  if (!cachedCards || cachedCards.length === 0) return payload;
  return { ...payload, overlayCards: cachedCards };
}

// ── Types ─────────────────────────────────────────────────────────────

interface AnimationContextValue {
  // true = Board should render intermediate state; false = render G directly
  isAnimating: boolean;
  displayedG: TragedyGameState;
  // Add an animation to the queue
  pushAnimation: (event: Omit<AnimationEvent, 'id'>) => void;
  // The currently playing animation
  currentAnimation: AnimationEvent | null;
  // Pending animations waiting behind the current one
  queuedAnimations: AnimationEvent[];
}

const AnimationContext = createContext<AnimationContextValue | null>(null);

// A short look at the revealed board before playing the first target outcome.
const REVEALED_BOARD_DWELL_MS = 500;
const CARD_EFFECT_DWELL_MS = 650;
const CARD_MOVE_CUE_MS = 280;
const CARD_MOVE_TRAVEL_MS = 520;

export function revealSettlementCards(
  playedCards: OverlayPlayedCard[],
  cardIds: readonly string[],
  faces: readonly OverlayPlayedCard[],
): OverlayPlayedCard[] {
  const listed = new Set(cardIds);
  const faceById = new Map(faces.map(card => [card.id, card]));
  return playedCards.map(card => listed.has(card.id)
    ? { ...card, ...faceById.get(card.id), faceUp: true }
    : card);
}

export function shouldSeedDisplayedSnapshotFromPreviousState(args: {
  isAnimating: boolean;
  queuedAnimations: number;
  hasCurrentAnimation: boolean;
}): boolean {
  return !args.isAnimating
    && args.queuedAnimations === 0
    && !args.hasCurrentAnimation;
}

export function shouldRenderAnimatedSnapshot(args: {
  isAnimating: boolean;
  queuedAnimations: number;
  hasCurrentAnimation: boolean;
  previousEventLogCount: number;
  nextEventLogCount: number;
}): boolean {
  return args.isAnimating
    || args.queuedAnimations > 0
    || args.hasCurrentAnimation
    || args.nextEventLogCount > args.previousEventLogCount;
}

// ── Provider ──────────────────────────────────────────────────────────

export const AnimationProvider: React.FC<{
  children: React.ReactNode;
  currentG: TragedyGameState;
}> = ({ children, currentG }) => {
  // The active animation is the head of the same list that receives new work.
  const [playback, setPlayback] = useState<AnimationEvent[]>([]);
  const [displayedG, setDisplayedG] = useState<TragedyGameState>(currentG);
  const currentAnimation = playback[0] ?? null;
  const queuedAnimations = playback.slice(1);
  const isAnimating = currentAnimation !== null;
  const prevGRef = useRef<TragedyGameState>(currentG);
  const revealedCardsByTargetRef = useRef<Map<string, OverlayPlayedCard[]>>(new Map());

  useEffect(() => {
    if (!currentAnimation) return;
    currentAnimation.onStart?.();
    const timer = setTimeout(() => {
      currentAnimation.onComplete?.();
      // Remove just the completed head from the latest list. New entries may
      // have been appended while it ran, and must play before showing live G.
      setPlayback(frames => frames.slice(1));
    }, currentAnimation.durationMs);
    return () => clearTimeout(timer);
  }, [currentAnimation]);

  // Diff engine (Detect changes between prevG and currentG)
  useEffect(() => {
    const prevG = prevGRef.current;
    const previousAnimationFeed = buildAnimationFeedFromGameState(prevG);
    const nextAnimationFeed = buildAnimationFeedFromGameState(currentG);
    const prevLen = previousAnimationFeed.length;
    const currLen = nextAnimationFeed.length;

    if (currLen > prevLen) {
      if (shouldSeedDisplayedSnapshotFromPreviousState({
        isAnimating,
        queuedAnimations: queuedAnimations.length,
        hasCurrentAnimation: currentAnimation != null,
      })) {
        // Fresh event logs are usually emitted after game logic already advanced
        // currentG (for example, resolve_cards clears playedCards immediately).
        // Rewind the rendered snapshot first so queued animations can reveal the
        // intermediate transition instead of skipping straight to the final state.
        setDisplayedG(prevG);
      }

      const newEvents = nextAnimationFeed.slice(prevLen);
      newEvents.forEach(e => {
        if (e.type === 'stat_change') {
          pushAnimation({
            type: 'stat_change',
            durationMs: 1200,
            payload: e.payload,
            onComplete: () => {
              setDisplayedG(curr => {
                const targetType = e.payload.targetType || 'character';
                if (targetType === 'character') {
                  return updateCharToken(curr, e.payload.targetId, e.payload.stat, e.payload.delta);
                } else {
                  return updateLocToken(curr, e.payload.targetId, e.payload.stat, e.payload.delta);
                }
              });
            }
          });
        }
        else if (e.type === 'move') {
          pushAnimation({
            type: 'char_move',
            durationMs: 800,
            payload: e.payload,
            onComplete: () => {
              setDisplayedG(curr => updateCharLocation(curr, e.payload.charId, e.payload.to));
            }
          });
        }
        else if (e.type === 'card_flip') {
          pushAnimation({
            type: 'card_flip',
            durationMs: 1500,
            payload: e.payload,
            onComplete: () => {
              const cardIds = new Set((e.payload.cardIds || []) as string[]);
              setDisplayedG(curr => ({
                ...curr,
                v1: {
                  ...curr.v1,
                  playedCards: curr.v1.playedCards.map(c =>
                    cardIds.size === 0 || cardIds.has(c.id) ? { ...c, faceUp: true } : c
                  )
                }
              }));
            }
          });
        }
        // ── 全局翻牌 ──
        else if (e.type === 'resolve_flip_all') {
          const cardIds = (e.payload.cardIds || []) as string[];
          const cards = (e.payload.cards || []) as OverlayPlayedCard[];
          // Cache public faces when ingesting the event, before building the
          // associated outcomes that may arrive in the same server update.
          revealedCardsByTargetRef.current.clear();
          for (const card of cards) {
            const targetKey = `${card.targetType}:${card.targetId}`;
            const grouped = revealedCardsByTargetRef.current.get(targetKey) ?? [];
            revealedCardsByTargetRef.current.set(targetKey, [...grouped, card]);
          }
          pushAnimation({
            type: 'resolve_flip_all',
            durationMs: REVEALED_BOARD_DWELL_MS,
            payload: e.payload,
            onStart: () => {
              setDisplayedG(curr => ({
                ...curr,
                v1: {
                  ...curr.v1,
                  playedCards: revealSettlementCards(curr.v1.playedCards, cardIds, cards),
                },
              }));
            },
          });
        }
        // ── 桌面就地结算 ──
        else if (e.type === 'resolve_effect') {
          const payload = attachOverlayCardsToPayload(e.payload, revealedCardsByTargetRef.current);
          pushAnimation({
            type: 'resolve_effect',
            durationMs: CARD_EFFECT_DWELL_MS,
            payload,
            onComplete: () => {
              // 应用数值效果
              const COUNTER_MAP: Record<string, string> = {
                unease: 'paranoia', unease_plus: 'paranoia', unease_minus: 'paranoia',
                intrigue: 'intrigue', intrigue_plus: 'intrigue',
                goodwill: 'goodwill', goodwill_plus: 'goodwill',
                hope: 'hope', despair: 'despair',
              };
              setDisplayedG(curr => {
                let next = curr;
                for (const eff of (payload.effects || [])) {
                  if (eff.kind === 'counter' && eff.delta !== 0) {
                    const { targetId, targetType } = payload;
                    const field = COUNTER_MAP[eff.counter] || COUNTER_MAP[eff.counter?.replace(/_plus$|_minus$/, '')];
                    if (field && targetType === 'character') {
                      next = updateCharToken(next, targetId, field, eff.delta);
                    } else if (field && targetType === 'location') {
                      next = updateLocToken(next, targetId, field, eff.delta);
                    }
                  }
                }
                return next;
              });
            }
          });
        }
        else if (e.type === 'resolve_move') {
          const payload = attachOverlayCardsToPayload(e.payload, revealedCardsByTargetRef.current);
          // Briefly cue the destination before the piece moves.
          pushAnimation({
            type: 'resolve_move',
            durationMs: CARD_MOVE_CUE_MS,
            payload,
          });
          // Move the piece on the board, then update its position.
          pushAnimation({
            type: 'char_move',
            durationMs: CARD_MOVE_TRAVEL_MS,
            payload,
            onComplete: () => {
              setDisplayedG(curr => updateCharLocation(curr, payload.charId, payload.to));
            }
          });
        }
        // ── 全局收牌 ──
        else if (e.type === 'resolve_dismiss_all') {
          revealedCardsByTargetRef.current.clear();
          pushAnimation({
            type: 'resolve_dismiss_all',
            durationMs: 0,
            payload: e.payload,
            onComplete: () => {
              const cardIds = new Set((e.payload.cardIds || []) as string[]);
              setDisplayedG(curr => ({
                ...curr,
                v1: {
                  ...curr.v1,
                  playedCards: curr.v1.playedCards.filter(c => !cardIds.has(c.id))
                }
              }));
            }
          });
        }
        else if (e.type === 'incident') {
          pushAnimation({
            type: 'incident_announce',
            durationMs: 2500,
            payload: e.payload,
          });
        }
        else if (e.type === 'ability_trigger') {
          pushAnimation({
            type: 'ability_announce',
            durationMs: e.payload?.resultType === 'goodwill' ? 3200 : 2500,
            payload: e.payload,
          });
        }
        else if (e.type === 'result') {
          pushAnimation({
            type: 'result_announce',
            durationMs: e.payload?.resultType === 'game_victory' || e.payload?.resultType === 'game_defeat' ? 3600 : 3200,
            payload: e.payload,
          });
        }
      });
    } else if (currLen < prevLen || prevG.loopIndex !== currentG.loopIndex) {
      // Loop reset or hard state reload
      setDisplayedG(currentG);
    } else if (!isAnimating) {
      // Safe to sync UI state
      setDisplayedG(currentG);
    }

    prevGRef.current = currentG;
  }, [currentG]);

  const pushAnimation = (event: Omit<AnimationEvent, 'id'>) => {
    const frame = { ...event, id: Math.random().toString(36).slice(2, 11) };
    setPlayback(frames => [...frames, frame]);
  };

  const previousEventLogCount = buildAnimationFeedFromGameState(prevGRef.current).length;
  const nextEventLogCount = buildAnimationFeedFromGameState(currentG).length;
  const shouldUseDisplayedSnapshot = shouldRenderAnimatedSnapshot({
    isAnimating,
    queuedAnimations: queuedAnimations.length,
    hasCurrentAnimation: currentAnimation != null,
    previousEventLogCount,
    nextEventLogCount,
  });

  return (
    <AnimationContext.Provider value={{
      isAnimating,
      displayedG: shouldUseDisplayedSnapshot ? displayedG : currentG,
      pushAnimation,
      currentAnimation,
      queuedAnimations,
    }}>
      {children}
    </AnimationContext.Provider>
  );
};

export const useAnimation = () => {
  const context = useContext(AnimationContext);
  if (!context) throw new Error('useAnimation must be used within AnimationProvider');
  return context;
};
