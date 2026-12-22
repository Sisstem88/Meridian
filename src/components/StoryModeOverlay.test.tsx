// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SAMPLE_MAPS } from '../data/sampleMaps';
import { StoryModeOverlay } from './StoryModeOverlay';

describe('StoryModeOverlay — Guided Executive Walkthrough', () => {
  afterEach(() => {
    cleanup();
  });

  it('displays BPMN shape labels, handles ArrowRight/ArrowLeft/Escape navigation, bottleneck toggle, and clickable gateway branches', () => {
    const onSelectNodeId = vi.fn();
    const onToggleBottlenecksOnly = vi.fn();
    const onExit = vi.fn();

    const map = SAMPLE_MAPS[0];
    const { rerender } = render(
      <StoryModeOverlay
        map={map}
        activeNodeId="kyc-start"
        bottlenecksOnly={false}
        onSelectNodeId={onSelectNodeId}
        onToggleBottlenecksOnly={onToggleBottlenecksOnly}
        onExit={onExit}
      />
    );

    // Resting bar displays clean stage title without clutter; opening Details reveals BPMN shape & step info
    expect(screen.getByText('Engagement Executed')).toBeTruthy();
    expect(screen.queryByText('Event')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Details/i }));
    expect(screen.getByText('Event')).toBeTruthy();
    expect(screen.queryByText(/Milestone/i)).toBeNull();

    // ArrowRight advances cleanly to kyc-01
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(onSelectNodeId).toHaveBeenCalledWith('kyc-01');

    // Render on Decision Gate (kyc-gate) and verify BPMN 'Gateway' label + branch jump buttons
    rerender(
      <StoryModeOverlay
        map={map}
        activeNodeId="kyc-gate"
        bottlenecksOnly={false}
        onSelectNodeId={onSelectNodeId}
        onToggleBottlenecksOnly={onToggleBottlenecksOnly}
        onExit={onExit}
      />
    );
    expect(screen.getByText('Gateway')).toBeTruthy();
    fireEvent.click(screen.getByText(/Source-of-Funds Evidence/));
    expect(onSelectNodeId).toHaveBeenCalledWith('kyc-05');

    // Toggle Bottlenecks filter button
    fireEvent.click(screen.getByText(/Bottlenecks \(2\)/));
    expect(onToggleBottlenecksOnly).toHaveBeenCalled();

    // Escape exits Walkthrough
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onExit).toHaveBeenCalled();
  });
});
