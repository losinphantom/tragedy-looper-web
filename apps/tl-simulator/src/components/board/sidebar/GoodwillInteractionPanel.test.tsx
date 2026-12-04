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

it('renders Informer answer buttons for the Mastermind, not the protagonists', () => {
  const noop = () => {};
  const render = (isMastermind: boolean) => renderToStaticMarkup(
    <GoodwillInteractionPanel
      panel={{
        visible: true, actorSeat: '0', phase: 'mastermind_resolving',
        eligibleAbilities: [],
        currentDeclaration: {
          characterId: 'informer', abilityId: 'informant_gw5', selectedTargets: { rule: 'spreading_rumors' },
        },
        informerAnswers: [{ id: 'whisper_of_the_abyss', label: '深渊之都的私语' }],
      }}
      isLeader={!isMastermind}
      isMastermind={isMastermind}
      gwTargets={{}}
      setGwTargets={noop}
      interactionMoves={{
        declareAbility: noop, resolveAbility: noop, chooseSpellcasterEx: noop,
        confirmLoopResult: noop, resolveIncident: noop, chooseButterflyToken: noop,
      }}
    />,
  );
  expect(render(true)).toContain('公开深渊之都的私语');
  expect(render(true)).not.toContain('>允许</button>');
  expect(render(false)).not.toContain('深渊之都的私语');
});
