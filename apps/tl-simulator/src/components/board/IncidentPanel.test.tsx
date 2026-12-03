import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { IncidentPanel } from './IncidentPanel';
import { buildIncidentSidebarSlotOptions, needsIncidentTargetSelection } from './sidebar/sidebarInteractionHelpers';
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
      incTargets={{}}
      setIncTargets={noop}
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
