import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { IncidentPanel } from './IncidentPanel';
import { buildIncidentSidebarSlotOptions, getIncidentSidebarSelections, getIncidentSidebarSlots, needsIncidentTargetSelection } from './sidebar/sidebarInteractionHelpers';
import { IncidentResolutionPanel } from './sidebar/IncidentResolutionPanel';
import type { IncidentPanelViewModel } from './runtimeInteractionView';

function renderPanels(targets: string[]) {
  const panel: IncidentPanelViewModel = {
    visible: true,
    entries: [{
      id: '1_murder',
      interactionId: 'incident:1_murder',
      day: 1,
      incidentId: 'murder',
      culpritId: 'boy_student',
      description: '',
      targetSlots: [{ slotId: 'target', label: '被害者', kind: 'character', eligibleCharacterIds: targets }],
    }],
  };
  const noop = vi.fn();
  return [
    renderToStaticMarkup(React.createElement(IncidentPanel, { viewModel: panel, isMastermind: true, moves: {} })),
    renderToStaticMarkup(<IncidentResolutionPanel
      incidentPanel={panel}
      butterflyPanel={{ visible: false, interaction: null }}
      isMastermind
      bfToken={null}
      setBfToken={noop}
      interactionMoves={{
        declareAbility: noop, resolveAbility: noop, chooseSpellcasterEx: noop, confirmLoopResult: noop,
        resolveIncident: noop, chooseButterflyToken: noop,
      }}
    />),
  ];
}

it('allows adjudicating a triggered murder with no legal target in both layouts', () => {
  for (const markup of renderPanels([])) {
    expect(markup).toContain('无合法目标');
    expect(markup).toMatch(/<button(?![^>]*\bdisabled=)[^>]*>触发<\/button>/);
  }
});

it('still requires picking a victim when there is a legal target', () => {
  expect(renderPanels(['girl_student'])[1]).toContain('aria-pressed="false"');
  for (const markup of renderPanels(['girl_student'])) {
    expect(markup).toMatch(/<button[^>]*\bdisabled=""[^>]*>触发<\/button>/);
  }
});

it('only offers a different character for the second half of Increasing Unease', () => {
  const slots = ['paranoiaTarget', 'intrigueTarget'].map(slotId => ({
    slotId, label: slotId, kind: 'character', eligibleCharacterIds: ['patient', 'doctor'],
  }));
  const selections = { paranoiaTarget: 'patient' };
  expect(buildIncidentSidebarSlotOptions('increasing_unease', slots[1], selections).map(option => option.id))
    .toEqual(['doctor']);
  expect(needsIncidentTargetSelection('increasing_unease', slots, { ...selections, intrigueTarget: 'patient' })).toBe(true);
  expect(needsIncidentTargetSelection('increasing_unease', slots, { ...selections, intrigueTarget: 'doctor' })).toBe(false);
});


it('only requires and submits the active Conspiracy Activity branch', () => {
  const id = 'conspiracy_activity';
  const slots = [
    { slotId: 'incidentChoice', label: '结算事件', kind: 'choice',
      eligibleChoices: [{ id: 'serial_murder', label: '连续杀人' }, { id: 'missing_person', label: '失踪' }] },
    { slotId: 'target', label: '被害者', kind: 'character', eligibleCharacterIds: ['girl_student'] },
    { slotId: 'location', label: '目的地', kind: 'location', eligibleLocationIds: ['school'] },
  ];
  expect(getIncidentSidebarSlots(id, slots).map(slot => slot.slotId)).toEqual(['incidentChoice']);
  expect(needsIncidentTargetSelection(id, slots)).toBe(true);
  expect(needsIncidentTargetSelection(id, slots, { incidentChoice: 'missing_person' })).toBe(true);
  const choices = { target: 'girl_student', location: 'school' };
  for (const [incidentChoice, required] of [['missing_person', 'location'], ['serial_murder', 'target']]) {
    const selected = { incidentChoice, ...choices };
    expect(getIncidentSidebarSlots(id, slots, selected).map(slot => slot.slotId)).toEqual(['incidentChoice', required]);
    expect(needsIncidentTargetSelection(id, slots, { incidentChoice, [required]: choices[required as keyof typeof choices] })).toBe(false);
    expect(getIncidentSidebarSelections(id, selected)).toEqual({ incidentChoice, [required]: choices[required as keyof typeof choices] });
  }
});
