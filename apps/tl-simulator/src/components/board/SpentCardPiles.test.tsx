import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { SpentCardPiles } from './SpentCardPiles';

const forbid = 'protagonist_forbid_movement';
const render = (locks: string[]) => decodeURIComponent(renderToStaticMarkup(<SpentCardPiles locks={locks} onPreview={() => {}} />));

it('lays out the same action card independently in each physical deck', () => {
  const html = render([`3:${forbid}`, `1:${forbid}`, '0:mastermind_intrigue_plus_2']);
  expect(html).toContain('主人公蓝移动禁止.png');
  expect(html).toContain('主人公橙移动禁止.png');
  expect(html).toContain('脚本家阴谋放置二.png');
  expect(html).not.toContain('主人公绿移动禁止.png');
});

it('loses only the recovered copy and hides cleared or non-limited piles', () => {
  const html = render([`1:${forbid}`, '2:protagonist_unease_plus_1']);
  expect(html).toContain('主人公橙移动禁止.png');
  expect(html).not.toContain('主人公蓝移动禁止.png');
  expect(html).not.toContain('主人公绿');
  expect(render([])).toBe('');
});
