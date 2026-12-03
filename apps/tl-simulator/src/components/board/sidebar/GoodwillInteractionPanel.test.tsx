import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { GoodwillInteractionPanel } from './GoodwillInteractionPanel';

it('shows the post-reveal Ex choice only to the Leader', () => {
  const noop = () => {};
  const render = (isLeader: boolean, isMastermind: boolean) => renderToStaticMarkup(
    <GoodwillInteractionPanel
      panel={{
        visible: true, actorSeat: '1', phase: 'spellcaster_choice',
        eligibleAbilities: [], currentDeclaration: null,
      }}
      isLeader={isLeader}
      isMastermind={isMastermind}
      gwTargets={{}}
      setGwTargets={noop}
      interactionMoves={{
        declareAbility: noop, resolveAbility: noop, chooseSpellcasterEx: noop,
        confirmLoopResult: noop, resolveIncident: noop, chooseButterflyToken: noop,
      }}
    />,
  );
  expect(render(true, false)).toContain('>增加 1</button>');
  expect(render(true, false)).toContain('>不增加</button>');
  for (const observer of [render(false, false), render(false, true)]) {
    expect(observer).toContain('等待队长');
    expect(observer).not.toContain('<button');
  }
});
