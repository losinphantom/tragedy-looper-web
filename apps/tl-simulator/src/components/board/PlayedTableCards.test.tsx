import { renderToStaticMarkup } from 'react-dom/server';
import type { PlayedCard } from '@tragedy/game-logic';
import { expect, it } from 'vitest';
import { PlayedTableCards } from './PlayedTableCards';

const movement: PlayedCard = {
  id: 'mm-card', owner: 'mastermind', playedBySeat: '0',
  cardTemplateId: 'mastermind_move_vertical', faceUp: false,
  targetType: 'character', targetId: 'girl_student',
};
const forbid: PlayedCard = {
  id: 'leader-card', owner: 'protagonist', playedBySeat: '1',
  cardTemplateId: 'protagonist_forbid_movement', faceUp: false,
  targetType: 'character', targetId: 'girl_student',
};

it('renders only the deck back, even when the local seat knows the closed face', () => {
  const known = renderToStaticMarkup(<PlayedTableCards cards={[movement]} />);
  const unknown = renderToStaticMarkup(<PlayedTableCards cards={[{ ...movement, cardTemplateId: 'hidden' }]} />);
  expect(known).toBe(unknown);
  expect(known).toContain('aria-label="扣牌"');
  expect(known).not.toContain('移动');
});

it('renders both revealed cards independently and announces the target result once', () => {
  const html = renderToStaticMarkup(
    <PlayedTableCards
      cards={[movement, forbid].map(card => ({ ...card, faceUp: true }))}
      outcome={{ targetType: 'character', targetId: 'girl_student', label: '移动被阻止' }}
    />,
  );
  expect(html.match(/data-face-up="true"/g)).toHaveLength(2);
  expect(html).toContain('data-played-card-id="mm-card"');
  expect(html).toContain('data-played-card-id="leader-card"');
  expect(html.match(/移动被阻止/g)).toHaveLength(1);
});
