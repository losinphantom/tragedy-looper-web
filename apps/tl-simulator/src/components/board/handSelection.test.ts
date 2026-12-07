import { describe, expect, it } from 'vitest';
import { getHandEntries } from './handSelection';

const goodwill = 'protagonist_goodwill_plus_1';
const unease = 'protagonist_unease_minus_1';

describe('hand card identity', () => {
  it('keeps the selected blue card distinct when a green card returns ahead of it', () => {
    const seatHands = { '2': [unease], '3': [unease, goodwill] };
    const entries = () => getHandEntries(seatHands, ['2', '3']);
    const selected = entries()[2];
    seatHands['2'].push(goodwill);
    expect(entries()[selected.idx].cardTemplateId).toBe(unease);
    expect(entries().find(entry => entry.key === selected.key)).toEqual({ ...selected, idx: 3 });
    expect(entries().find(entry => entry.deckId === '2' && entry.cardTemplateId === goodwill)?.key)
      .not.toBe(selected.key);
    seatHands['3'].pop();
    expect(entries().find(entry => entry.key === selected.key)).toBeUndefined();
  });

  it('uses distinct button keys for identical Mastermind cards', () => {
    const card = 'mastermind_unease_plus_1';
    const entries = getHandEntries({ '0': [card, card] }, ['0']);
    expect(entries.map(entry => entry.cardTemplateId)).toEqual([card, card]);
    expect(new Set(entries.map(entry => entry.key)).size).toBe(2);
  });
});
