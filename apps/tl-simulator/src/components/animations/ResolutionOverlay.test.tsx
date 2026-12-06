import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ResolutionOverlay } from './ResolutionOverlay';

const mockUseAnimation = vi.fn();

vi.mock('./AnimationContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./AnimationContext')>();
  return {
    ...actual,
    useAnimation: () => mockUseAnimation(),
  };
});

vi.mock('framer-motion', () => {
  const passthrough = ({ children, ...props }: any) => React.createElement('div', props, children);
  return {
    AnimatePresence: ({ children }: any) => React.createElement(React.Fragment, null, children),
    motion: {
      div: passthrough,
    },
  };
});

describe('ResolutionOverlay', () => {
  beforeEach(() => {
    mockUseAnimation.mockReset();
  });

  it.each(['resolve_effect', 'resolve_move'])('does not cover the shared table during %s', (type) => {
    mockUseAnimation.mockReturnValue({
      currentAnimation: {
        id: 'resolve', type,
        payload: {
          targetType: 'character', targetId: 'boy_student', charId: 'boy_student',
          from: 'hospital', to: 'school',
          effects: [{ kind: 'forbidden', reason: '移动被阻止' }],
        },
      },
    });
    expect(renderToStaticMarkup(<ResolutionOverlay />)).toBe('');
  });

  it('keeps official incident announcements separate from action cards', () => {
    mockUseAnimation.mockReturnValue({
      currentAnimation: {
        id: 'incident',
        type: 'incident_announce',
        payload: { incidentName: '杀人事件', outcome: 'not_triggered', description: '杀人事件未发生。' },
      },
    });
    const html = renderToStaticMarkup(<ResolutionOverlay />);
    expect(html).toContain('data-resolution-overlay="announce-modal"');
    expect(html).toContain('杀人事件');
  });
});
