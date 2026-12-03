import { getTragedySetById } from '@tragedy/domain';
import type { TragedyGameState } from './game';

export function canSkipToFinalGuess(G: TragedyGameState, phase?: string | null): boolean {
  const setId = G.scriptOpen?.tragedySetId;
  // Last Liar explicitly forbids skipping, even though it has a Final Guess.
  return phase === 'time_spiral' && !G.v1.winner && G.loopIndex > 0
    && G.loopIndex < G.maxLoops && setId !== 'last_liar'
    && !!getTragedySetById(setId ?? '')?.supportsFinalGuess;
}

export function usesPairedFinalGuesses(G: TragedyGameState): boolean {
  // The input shape is set-wide so it cannot disclose which character has a Dual Role.
  return G.scriptOpen?.tragedySetId === 'another_horizon_revised';
}
