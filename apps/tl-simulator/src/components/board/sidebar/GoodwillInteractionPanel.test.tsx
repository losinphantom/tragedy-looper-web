import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { GoodwillInteractionPanel } from './GoodwillInteractionPanel';
import { getGoodwillDeclarationTargets } from './sidebarInteractionHelpers';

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


it('requires currently eligible Goodwill targets and keeps targetless abilities usable', () => {
  const slots = [
    { slotId: 'target', label: '选择角色', kind: 'character', eligibleCharacterIds: ['boy_student'] },
    { slotId: 'mode', label: '选择效果', kind: 'choice', eligibleChoices: [{ id: 'remove', label: '移除' }] },
  ];
  expect(getGoodwillDeclarationTargets(slots, { target: 'girl_student', mode: 'remove' })).toBeNull();
  expect(getGoodwillDeclarationTargets(slots, { target: 'boy_student' })).toBeNull();
  expect(getGoodwillDeclarationTargets(slots, { target: 'boy_student', mode: 'remove' }))
    .toEqual({ target: 'boy_student', mode: 'remove' });
  expect(getGoodwillDeclarationTargets([], {})).toEqual({});
});

it('uses current target-dependent options and submits only the active branch', () => {
  const slots = [
    { slotId: 'target', label: '选择角色', kind: 'character', eligibleCharacterIds: ['boy_student', 'girl_student'] },
    { slotId: 'location', label: '目的地', kind: 'location',
      eligibleLocationIdsByTarget: { boy_student: ['school'], girl_student: ['hospital'] } },
    { slotId: 'girl_student::location', label: '附加目的地', kind: 'location', eligibleLocationIds: ['shrine'] },
  ];
  const stale = { target: 'boy_student', location: 'hospital', 'girl_student::location': 'shrine' };
  expect(getGoodwillDeclarationTargets(slots, stale)).toBeNull();
  expect(getGoodwillDeclarationTargets(slots, { ...stale, location: 'school' }))
    .toEqual({ target: 'boy_student', location: 'school' });
});
