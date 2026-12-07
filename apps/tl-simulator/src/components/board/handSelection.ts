export interface HandEntry {
  deckId: string;
  cardTemplateId: string;
  key: string;
  idx: number;
}

export function getHandEntries(seatHands: Record<string, string[]>, deckIds: readonly string[]): HandEntry[] {
  let idx = 0;
  return deckIds.flatMap(deckId => {
    const copies = new Map<string, number>();
    return (seatHands[deckId] ?? []).map(cardTemplateId => {
      // Repeated Mastermind templates are interchangeable to the rules but need distinct UI keys.
      const copy = copies.get(cardTemplateId) ?? 0;
      copies.set(cardTemplateId, copy + 1);
      return { deckId, cardTemplateId, key: `${deckId}:${cardTemplateId}:${copy}`, idx: idx++ };
    });
  });
}
