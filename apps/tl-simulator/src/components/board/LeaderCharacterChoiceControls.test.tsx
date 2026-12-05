import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { LeaderCharacterChoiceControls } from './LeaderCharacterChoiceControls';

it('shows a character picker and explicit pass to the Leader, without preselecting a recipient', () => {
  const output = renderToStaticMarkup(
    <LeaderCharacterChoiceControls title="感应咒文" confirmLabel="放置 2 友好" canChoose onPass={() => {}} targetIds={['doctor', 'boy_student']} onChoose={() => {}} />,
  );
  expect(output).toContain('aria-label="选择角色"');
  expect(output).toContain('<option value="" selected="">选择角色</option>');
  expect(output).toContain('<option value="boy_student">');
  expect(output).toMatch(/<button[^>]*disabled=""[^>]*>放置 2 友好<\/button>/);
  expect(output).toContain('>跳过</button>');
});

it('shows no input or pass action to other seats', () => {
  const output = renderToStaticMarkup(
    <LeaderCharacterChoiceControls title="感应咒文" confirmLabel="放置 2 友好" canChoose={false} targetIds={['doctor']} onChoose={() => {}} />,
  );
  expect(output).toContain('等待队长');
  expect(output).not.toMatch(/<(select|button)/);
});


it('requires a target and does not offer pass for Light of Hope', () => {
  const output = renderToStaticMarkup(
    <LeaderCharacterChoiceControls title="希望之光" confirmLabel="放置 1 希望" canChoose
      targetIds={['doctor']} onChoose={() => {}} />,
  );
  expect(output).toContain('>放置 1 希望</button>');
  expect(output).not.toContain('跳过');
});

it('lets the Leader pick either a location or a character for Breakthrough', () => {
  const markup = renderToStaticMarkup(
    <LeaderCharacterChoiceControls title="破局" confirmLabel="移除密谋" canChoose
      targetIds={['doctor']} locationIds={['shrine']} onChoose={() => {}} />,
  );
  expect(markup).toContain('aria-label="选择角色或版图"');
  expect(markup).toContain('value="doctor"');
  expect(markup).toContain('value="shrine"');
  expect(markup).not.toContain('跳过');
});
