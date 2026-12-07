import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { FinalGuessOverlay } from './FinalGuessOverlay';

it('offers public record access during a guess and on the completed result', () => {
  const render = (completed: boolean, evidence: boolean) => renderToStaticMarkup(
    <FinalGuessOverlay
      characters={{}}
      tragedySetId="basic_tragedy"
      guesses={[]}
      reviewDays={evidence ? [{ key: '0:1', loop: 0, day: 1, reveals: [] }] : []}
      completed={completed}
      canSubmit
      onSubmitGuess={vi.fn()}
    />,
  );
  expect(render(false, true)).toMatch(/aria-haspopup="dialog"[^>]*>翻牌记录<\/button>/);
  expect(render(true, true)).toMatch(/aria-haspopup="dialog"[^>]*>翻牌记录<\/button>/);
  expect(render(false, false)).not.toContain('翻牌记录');
});
