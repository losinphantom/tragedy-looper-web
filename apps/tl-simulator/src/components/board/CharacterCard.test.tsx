import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { CharacterState } from '@tragedy/game-logic';
import { CharacterCard } from './CharacterCard';

function renderCounters(tokens: Partial<CharacterState['tokens']> = {}, isCardPlayMode = false) {
  const noop = vi.fn();
  return renderToStaticMarkup(
    <CharacterCard
      charId="doctor"
      char={{ alive: true, locationId: 'hospital', tokens: { paranoia: 0, goodwill: 0, intrigue: 0, hope: 0, despair: 0, guard: 0, ...tokens } }}
      cardW={112} cardH={160} tokenBarH={20} nameFs={12} tokenFs={12}
      playedCards={[]} isMastermind={false} isCardPlayMode={isCardPlayMode}
      onClickCard={noop}
      onViewChar={noop} onModifyToken={noop}
    />,
  );
}

it('shows public Hope and Despair counts without putting zero counters on ordinary characters', () => {
  const plain = renderCounters({ goodwill: 1 });
  expect(plain).not.toMatch(/希望|绝望/);
  const hopeOnly = renderCounters({ hope: 1 });
  expect(hopeOnly).toContain('希望');
  expect(hopeOnly).not.toContain('绝望');
  const both = renderCounters({ hope: 2, despair: 3 });
  expect(both).toMatch(/希望\s*2/);
  expect(both).toMatch(/绝望\s*3/);
});

it('offers portrait inspection except when the portrait is a card-placement surface', () => {
  expect(renderCounters()).toContain('aria-label="查看医生"');
  expect(renderCounters({}, true)).not.toContain('aria-label="查看医生"');
});
