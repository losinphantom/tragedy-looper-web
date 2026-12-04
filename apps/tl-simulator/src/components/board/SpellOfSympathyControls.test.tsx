import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { SpellOfSympathyControls } from './SpellOfSympathyControls';

it('shows a character picker and explicit pass to the Leader, without preselecting a recipient', () => {
  const output = renderToStaticMarkup(
    <SpellOfSympathyControls canChoose targetIds={['doctor', 'boy_student']} onChoose={() => {}} />,
  );
  expect(output).toContain('aria-label="选择角色"');
  expect(output).toContain('<option value="" selected="">选择角色</option>');
  expect(output).toContain('<option value="boy_student">');
  expect(output).toMatch(/<button[^>]*disabled=""[^>]*>放置 2 友好<\/button>/);
  expect(output).toContain('>跳过</button>');
});

it('shows no input or pass action to other seats', () => {
  const output = renderToStaticMarkup(
    <SpellOfSympathyControls canChoose={false} targetIds={['doctor']} onChoose={() => {}} />,
  );
  expect(output).toContain('等待队长');
  expect(output).not.toMatch(/<(select|button)/);
});
