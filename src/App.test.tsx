// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SAMPLE_MAPS } from './data/sampleMaps';
import { App } from './App';

if (typeof window !== 'undefined' && !window.PointerEvent) {
  // jsdom lacks native PointerEvent constructor; MouseEvent carries clientX/clientY/button cleanly
  (window as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = window.MouseEvent;
}

describe('Meridian Item 1 — Drag Undo & Dynamic World Bounds Integration', () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 56,
        right: 1280,
        bottom: 800,
        width: 1280,
        height: 744,
        x: 0,
        y: 56,
        toJSON: () => ({}),
      }) as DOMRect;
  });

  afterEach(() => {
    cleanup();
  });

  it('renders FlowEdgeLayer SVG with non-zero bounds and restores exact pre-drag coordinates on Undo', () => {
    const { container } = render(<App />);

    // Confirm FlowEdgeLayer SVG has non-zero bounds (prevents Chromium culling)
    const edgeSvg = container.querySelector('svg[viewBox="-2400 -1800 4800 5200"]');
    expect(edgeSvg).not.toBeNull();
    expect(edgeSvg?.getAttribute('width')).toBe('4800');
    expect(edgeSvg?.getAttribute('height')).toBe('5200');

    // Confirm floating top-right Connect/Snap/Undo pill and interfering centre header/shortcut pills were removed
    expect(screen.queryByTitle('Connect Mode: click two shapes to wire a connection')).toBeNull();
    expect(screen.queryByTitle('Undo (Ctrl+Z)')).toBeNull();
    expect(screen.queryByText('← External')).toBeNull();
    expect(screen.queryByText('Del Delete')).toBeNull();

    // Confirm far-edge vertical architectural watermarks & Meridian balance corridor render cleanly
    const extWatermark = screen.getByTestId('watermark-external');
    const intWatermark = screen.getByTestId('watermark-internal');
    expect(extWatermark.textContent).toBe('External');
    expect(intWatermark.textContent).toBe('Internal');
    expect(intWatermark.style.right).toBe('20px');

    expect(screen.queryByTestId('meridian-spine-corridor')).toBeNull();
    expect(screen.queryByTestId('territory-internal')).toBeNull();

    const balanceLine = screen.getByTestId('meridian-balance-line');
    expect(balanceLine.style.width).toBe('2px');

    const extTerritory = screen.getByTestId('territory-external');
    expect(extTerritory.style.left).toBe('-2400px');
    expect(extTerritory.style.width).toBe('2400px');
    expect(extTerritory.style.backgroundColor).toContain('0.28');

    // Pick first non-terminal stage node with data-node-id
    const targetNodeId =
      SAMPLE_MAPS[0].nodes.find((n) => n.shape !== 'terminal')?.id ?? SAMPLE_MAPS[0].nodes[0].id;
    const nodeEl = container.querySelector(`[data-node-id="${targetNodeId}"]`) as HTMLElement;
    expect(nodeEl).not.toBeNull();
    const initialTransform = nodeEl.style.transform;

    // Click without dragging -> Ctrl+Z should leave coordinates unchanged
    fireEvent(
      nodeEl,
      new PointerEvent('pointerdown', { bubbles: true, clientX: 400, clientY: 300, button: 0 })
    );
    fireEvent(
      window,
      new PointerEvent('pointerup', { bubbles: true, clientX: 400, clientY: 300, button: 0 })
    );
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(nodeEl.style.transform).toBe(initialTransform);

    // Drag horizontally across the Meridian axis by +260px client X
    fireEvent(
      nodeEl,
      new PointerEvent('pointerdown', { bubbles: true, clientX: 400, clientY: 300, button: 0 })
    );
    fireEvent(
      window,
      new PointerEvent('pointermove', { bubbles: true, clientX: 660, clientY: 300, button: 0 })
    );
    fireEvent(
      window,
      new PointerEvent('pointerup', { bubbles: true, clientX: 660, clientY: 300, button: 0 })
    );

    // Selecting the node opens NodeInspector on the right, shifting Internal watermark clear of it
    expect(intWatermark.style.right).toBe('376px');

    const draggedTransform = nodeEl.style.transform;
    expect(draggedTransform).not.toBe(initialTransform);

    // Ctrl+Z must restore the EXACT pre-drag transform
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(nodeEl.style.transform).toBe(initialTransform);

    // Ctrl+Y must restore the dragged transform again
    fireEvent.keyDown(document.body, { key: 'y', ctrlKey: true });
    expect(nodeEl.style.transform).toBe(draggedTransform);

    // Magnetic Snap toggle now lives cleanly inside the Header Flow menu
    fireEvent.click(screen.getByText('Flow'));
    const snapToggle = screen.getByTitle(
      'Toggle magnetic alignment snap (hold Alt to bypass temporarily)'
    );
    expect(snapToggle.textContent).toContain('ON');
    fireEvent.click(snapToggle);
    expect(snapToggle.textContent).toContain('OFF');
  });
});

describe('Meridian Item 2 — Canvas Keyboard Ergonomics', () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 56,
        right: 1280,
        bottom: 800,
        width: 1280,
        height: 744,
        x: 0,
        y: 56,
        toJSON: () => ({}),
      }) as DOMRect;
  });

  afterEach(() => {
    cleanup();
  });

  it('supports Ctrl+D duplicate, Delete remove + Undo, Ctrl+A select all, Escape, F spotlight, and +/-/0 zoom without hijacking inputs', () => {
    const { container } = render(<App />);

    const initialNodes = container.querySelectorAll('[data-node-id]');
    const initialCount = initialNodes.length;
    expect(initialCount).toBe(SAMPLE_MAPS[0].nodes.length);

    // Select a non-terminal node
    const firstNodeId = SAMPLE_MAPS[0].nodes[1].id;
    const firstNodeEl = container.querySelector(`[data-node-id="${firstNodeId}"]`) as HTMLElement;
    fireEvent(
      firstNodeEl,
      new PointerEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300, button: 0 })
    );
    fireEvent(
      window,
      new PointerEvent('pointerup', { bubbles: true, clientX: 300, clientY: 300, button: 0 })
    );

    // Ctrl+D duplicates selected node
    fireEvent.keyDown(document.body, { key: 'd', ctrlKey: true });
    expect(container.querySelectorAll('[data-node-id]').length).toBe(initialCount + 1);

    // Delete removes the newly duplicated node (now selected)
    fireEvent.keyDown(document.body, { key: 'Delete' });
    expect(container.querySelectorAll('[data-node-id]').length).toBe(initialCount);

    // Clicking Delete while focused inside an input inside NodeInspector must NOT delete node
    fireEvent(
      firstNodeEl,
      new PointerEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300, button: 0 })
    );
    fireEvent(
      window,
      new PointerEvent('pointerup', { bubbles: true, clientX: 300, clientY: 300, button: 0 })
    );
    const titleInput = screen.getByDisplayValue(SAMPLE_MAPS[0].nodes[1].title) as HTMLInputElement;
    titleInput.focus();
    fireEvent.keyDown(titleInput, { key: 'Delete' });
    expect(container.querySelectorAll('[data-node-id]').length).toBe(initialCount);

    // Ctrl+A selects all shapes on the map; Escape clears selection
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true });
    expect(screen.getByText(`${initialCount} Shapes Selected`)).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByText(`${initialCount} Shapes Selected`)).toBeNull();

    // F toggles Friction Spotlight (healthy non-friction nodes dim to 0.22)
    const healthyNode = SAMPLE_MAPS[0].nodes.find((n) => !n.hasFriction)!;
    const healthyEl = container.querySelector(`[data-node-id="${healthyNode.id}"]`) as HTMLElement;
    expect(healthyEl.style.opacity).toBe('1');
    fireEvent.keyDown(document.body, { key: 'f' });
    expect(healthyEl.style.opacity).toBe('0.22');
    fireEvent.keyDown(document.body, { key: 'f' });
    expect(healthyEl.style.opacity).toBe('1');

    // Zoom shortcuts +, -, 0 — also verify initial Zoom-to-Fit stays readable (>= 65% on 744px desktop pane)
    const zoomDisplay = screen.getByTitle('Zoom in').previousElementSibling as HTMLElement;
    const startZoom = Number(zoomDisplay.textContent?.replace('%', ''));
    expect(startZoom).toBeGreaterThanOrEqual(65);
    fireEvent.keyDown(document.body, { key: '=' });
    expect(zoomDisplay.textContent).toBe(`${Math.min(160, startZoom + 10)}%`);
    fireEvent.keyDown(document.body, { key: '-' });
    expect(zoomDisplay.textContent).toBe(`${startZoom}%`);
    fireEvent.keyDown(document.body, { key: '=' });
    expect(zoomDisplay.textContent).toBe(`${Math.min(160, startZoom + 10)}%`);
    fireEvent.keyDown(document.body, { key: '0' });
    expect(zoomDisplay.textContent).toBe(`${startZoom}%`);
  });

  it('renders BPMN Event rings, Gateway symbols, Task icons, and Inspector subtype pickers cleanly', () => {
    const { container } = render(<App />);

    // Confirm written noise tags are absent from resting canvas nodes
    expect(screen.queryByText(/POINT A/i)).toBeNull();
    expect(screen.queryByText('GATE')).toBeNull();

    // Message Flow markers & Default '/' marker present on canvas SVG edges
    expect(container.querySelector('#meridian-msg-start')).not.toBeNull();
    expect(container.querySelector('#meridian-msg-end')).not.toBeNull();

    // Selecting Gateway opens BPMN Gateway Logic picker (XOR / AND / OR) & renders label cleanly in outside pill
    const gateNode = container.querySelector('[data-node-id="kyc-gate"]') as HTMLElement;
    expect(gateNode).not.toBeNull();
    expect(gateNode.querySelector('[data-testid="gateway-label-pill"]')?.textContent).toBe(
      'EDD Triggered?'
    );
    fireEvent(
      gateNode,
      new PointerEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 300, button: 0 })
    );
    fireEvent(
      window,
      new PointerEvent('pointerup', { bubbles: true, clientX: 300, clientY: 300, button: 0 })
    );

    const andBtn = screen.getByRole('button', { name: 'AND (+)' });
    fireEvent.click(andBtn);
    expect(andBtn.style.color).toBe('var(--prism-primary)');

    // Selecting Start Event opens BPMN Event Ring & Trigger Symbol pickers
    const startNode = container.querySelector('[data-node-id="kyc-start"]') as HTMLElement;
    fireEvent(
      startNode,
      new PointerEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 100, button: 0 })
    );
    fireEvent(
      window,
      new PointerEvent('pointerup', { bubbles: true, clientX: 300, clientY: 100, button: 0 })
    );
    const timerBtn = screen.getByRole('button', { name: 'Timer' });
    fireEvent.click(timerBtn);
    expect(timerBtn.style.color).toBe('var(--prism-primary)');
  });

  it('exposes Export Executive HTML Pack in Workspace menu and uses BPMN labels in Story Mode', () => {
    render(<App />);

    // Open Workspace dropdown -> Export Executive HTML Pack, Mermaid, BPMN, and Offline MCP buttons are present
    fireEvent.click(screen.getByText('Workspace'));
    expect(screen.getByText('Export Executive HTML Pack')).toBeTruthy();
    expect(screen.getByText('Export Mermaid (.mmd)')).toBeTruthy();
    expect(screen.getByText('Export BPMN 2.0 XML (.bpmn)')).toBeTruthy();
    expect(screen.getByText('Copy Offline MCP Config')).toBeTruthy();

    // Switch to Walkthrough mode and confirm BPMN labels (e.g. Event / Task / Gateway) rather than legacy Milestone label
    fireEvent.click(screen.getByText('Walkthrough'));
    expect(screen.queryByText(/Milestone/i)).toBeNull();
    expect(screen.getByText(/Event/)).toBeTruthy();
  });

  it('opens Side-by-Side As-Is / To-Be Studio with linked dual territories and savings delta', () => {
    render(<App />);

    // Open As-Is / To-Be tab from PROC-01 (which has child PROC-01-TOBE in SAMPLE_MAPS)
    fireEvent.click(screen.getByText('As-Is / To-Be'));
    expect(screen.getByTestId('compare-pane-asis')).toBeTruthy();
    expect(screen.getByTestId('compare-pane-tobe')).toBeTruthy();
    expect(screen.getByTestId('compare-lead-delta')).toBeTruthy();

    // Switching to Flow Audit on PROC-01-TOBE shows vs As-Is Savings Delta banner + Phase 4 CSV/Issue Hook triggers
    fireEvent.click(screen.getByText('Workspace'));
    fireEvent.click(screen.getByText('Maps Vault'));
    fireEvent.click(screen.getByText('Client Onboarding & KYC (Target Automated To-Be)'));
    fireEvent.click(screen.getByText('Flow Audit'));
    expect(screen.getByTestId('audit-savings-banner')).toBeTruthy();
    expect(screen.getByText('Calibrate CSV')).toBeTruthy();
    expect(screen.getByText(/Issue Hooks/)).toBeTruthy();
  });

  it('supports Review Governance Approved soft-lock and Re-open as Draft unlock', () => {
    render(<App />);

    // Open Map Specification via top-left map title button and mark workflow Approved
    fireEvent.click(screen.getByTitle('Edit process map specification & review status'));
    fireEvent.click(screen.getByRole('button', { name: 'Approved' }));

    // Soft-lock banner appears and unlocks back to Draft on click
    const lockBanner = screen.getByTestId('approved-softlock-banner');
    expect(lockBanner).toBeTruthy();
    fireEvent.click(screen.getByText('Re-open as Draft'));
    expect(screen.queryByTestId('approved-softlock-banner')).toBeNull();
  });
});
