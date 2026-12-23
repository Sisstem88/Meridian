// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { SAMPLE_MAPS } from './data/sampleMaps';
import { STORAGE_KEYS } from './store/persistence';
import { App } from './App';

if (typeof window !== 'undefined' && !window.PointerEvent) {
  // jsdom lacks native PointerEvent constructor; MouseEvent carries clientX/clientY/button cleanly
  (window as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = window.MouseEvent;
}

describe('Meridian Item 1 — Drag Undo & Dynamic World Bounds Integration', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(STORAGE_KEYS.maps, JSON.stringify(SAMPLE_MAPS));
    localStorage.setItem(STORAGE_KEYS.activeMapId, SAMPLE_MAPS[0].id);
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

  it('starts completely clean with zero mock nodes or flows when storage is empty', () => {
    localStorage.clear();
    const { container } = render(<App />);

    expect(container.querySelectorAll('[data-node-id]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-edge-id]')).toHaveLength(0);
    expect(screen.getByTestId('header-map-switcher').textContent).toContain('Untitled Process');
    expect(screen.getByTestId('empty-canvas-prompt')).toBeTruthy();
  });

  it('renders FlowEdgeLayer SVG with non-zero bounds and restores exact pre-drag coordinates on Undo', () => {
    const { container } = render(<App />);

    // Confirm FlowEdgeLayer SVG has non-zero bounds (prevents Chromium culling)
    const edgeSvg = container.querySelector('svg[viewBox="-2400 -1800 4800 5200"]');
    expect(edgeSvg).not.toBeNull();
    expect(edgeSvg?.getAttribute('width')).toBe('4800');
    expect(edgeSvg?.getAttribute('height')).toBe('5200');

    // Confirm floating top-right Connect pill and interfering centre header/shortcut pills were removed,
    // while Header Undo/Redo buttons are present and initially disabled
    expect(screen.queryByTitle('Connect Mode: click two shapes to wire a connection')).toBeNull();
    expect((screen.getByTitle('Undo (Ctrl+Z)') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTitle('Redo (Ctrl+Y)') as HTMLButtonElement).disabled).toBe(true);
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

    // Moving a shape must NOT pop open the Inspector menu (Internal watermark stays at 20px)
    expect(intWatermark.style.right).toBe('20px');

    // Double-clicking a shape opens NodeInspector on the right, shifting Internal watermark clear of it
    fireEvent.doubleClick(nodeEl);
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
    localStorage.setItem(STORAGE_KEYS.maps, JSON.stringify(SAMPLE_MAPS));
    localStorage.setItem(STORAGE_KEYS.activeMapId, SAMPLE_MAPS[0].id);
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
    fireEvent.doubleClick(firstNodeEl);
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
    // and keeps the Meridian balance line centred horizontally (translate3d(0px, ...))
    const stage = screen.getByTestId('meridian-stage') as HTMLElement;
    expect(stage.style.transform).toContain('translate3d(0px,');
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
    expect(stage.style.transform).toContain('translate3d(0px,');

    // Create a new asymmetric map (starts with 1 Internal shape) and verify Zoom to Fit still centres Meridian
    fireEvent.click(screen.getByText('Workspace'));
    fireEvent.click(screen.getByText('Maps Vault'));
    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom to Fit' }));
    expect(screen.getByTestId('meridian-stage').style.transform).toContain('translate3d(0px,');
  });

  it('renders BPMN Event rings, Gateway symbols, Task icons, and Inspector subtype pickers cleanly', () => {
    const { container } = render(<App />);

    // Confirm written noise tags are absent from resting canvas nodes
    expect(screen.queryByText(/POINT A/i)).toBeNull();
    expect(screen.queryByText('GATE')).toBeNull();

    // Message Flow markers & Default '/' marker present on canvas SVG edges
    expect(container.querySelector('#meridian-msg-start')).not.toBeNull();
    expect(container.querySelector('#meridian-msg-end')).not.toBeNull();

    // Double-clicking Gateway opens BPMN Gateway Logic picker (XOR / AND / OR) & renders label cleanly in outside pill
    const gateNode = container.querySelector('[data-node-id="kyc-gate"]') as HTMLElement;
    expect(gateNode).not.toBeNull();
    expect(gateNode.querySelector('[data-testid="gateway-label-pill"]')?.textContent).toBe(
      'EDD Triggered?'
    );
    fireEvent.doubleClick(gateNode);

    const andBtn = screen.getByRole('button', { name: 'AND (+)' });
    fireEvent.click(andBtn);
    expect(andBtn.style.color).toBe('var(--prism-primary)');

    // Double-clicking Start Event opens BPMN Event Ring & Trigger Symbol pickers
    const startNode = container.querySelector('[data-node-id="kyc-start"]') as HTMLElement;
    fireEvent.doubleClick(startNode);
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

    // Switch to Walkthrough mode and confirm BPMN labels (e.g. Event / Task / Gateway) in Details rather than legacy Milestone label
    fireEvent.click(screen.getByText('Walkthrough'));
    expect(screen.queryByText(/Milestone/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Details/i }));
    expect(screen.getByText(/Event/)).toBeTruthy();
  });

  it('opens Side-by-Side As-Is / To-Be Studio with linked dual territories and savings delta', async () => {
    render(<App />);

    // Open As-Is / To-Be tab from PROC-01 (which has child PROC-01-TOBE in SAMPLE_MAPS)
    fireEvent.click(screen.getByText('As-Is / To-Be'));
    expect(await screen.findByTestId('compare-pane-asis')).toBeTruthy();
    expect(screen.getByTestId('compare-pane-tobe')).toBeTruthy();
    expect(screen.getByTestId('compare-lead-delta')).toBeTruthy();

    // Switching to Flow Audit on PROC-01-TOBE shows vs As-Is Savings Delta banner + Phase 4 CSV/Issue Hook triggers
    fireEvent.click(screen.getByText('Workspace'));
    fireEvent.click(screen.getByText('Maps Vault'));
    expect(screen.getByTestId('map-drawer').getAttribute('data-side')).toBe('right');
    fireEvent.click(screen.getByText('Client Onboarding & KYC (Target Automated To-Be)'));
    fireEvent.click(screen.getByText('Flow Audit'));
    expect(screen.getByTestId('audit-savings-banner')).toBeTruthy();
    expect(screen.getByText('Calibrate CSV')).toBeTruthy();
    expect(screen.getByText(/Issue Hooks/)).toBeTruthy();
  });

  it('opens top-left Map Switcher and Map Spec Inspector on the left, while Workspace Maps Vault opens on the right', () => {
    render(<App />);

    // Clicking top-left active map switcher opens Maps Vault anchored on the left
    fireEvent.click(screen.getByTestId('header-map-switcher'));
    expect(screen.getByTestId('map-drawer').getAttribute('data-side')).toBe('left');
    fireEvent.click(screen.getByText('SaaS Incident Triage & Resolution'));
    expect(screen.getByTestId('header-map-switcher').textContent).toContain('SaaS Incident Triage & Resolution');

    // Clicking top-left Map Spec button opens MapSpecInspectorPanel on the left & shifts External watermark
    fireEvent.click(screen.getByTitle('Edit process map specification & review status'));
    expect(screen.getByTestId('map-spec-inspector').getAttribute('data-side')).toBe('left');
    expect(screen.getByTestId('watermark-external').style.left).toBe('376px');
    expect(screen.getByTestId('watermark-internal').style.right).toBe('20px');

    // Clicking Workspace -> Maps Vault on the right opens Maps Vault anchored on the right
    fireEvent.click(screen.getByText('Workspace'));
    fireEvent.click(screen.getByText('Maps Vault'));
    expect(screen.getByTestId('map-drawer').getAttribute('data-side')).toBe('right');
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

  it('creates a collapsed Sub-Process without auto-connecting, lets shapes move freely inside the floating sub-process view, drills down with breadcrumbs, and expands inside Flow Audit', () => {
    const { container } = render(<App />);
    const initialEdgeCount = SAMPLE_MAPS[0].edges.length;

    // Add a Sub-Process shape from + Add Shape -> must NOT auto-connect an edge
    fireEvent.click(screen.getByText('Add Shape'));
    fireEvent.click(screen.getByText('Sub-Process [+]'));
    const edgePathsAfterAdd = container.querySelectorAll('[data-edge-id]');
    expect(edgePathsAfterAdd.length).toBe(initialEdgeCount);

    // Collapsed card shows rolled-up step count & lead time + Open badge
    expect(screen.getByText('3 steps · 15m')).toBeTruthy();
    const openBadge = screen.getByTestId('subprocess-open-badge');
    fireEvent.click(openBadge);

    // Floating sub-canvas window opens
    const floatingWindow = screen.getByTestId('subprocess-floating-window');
    expect(floatingWindow).toBeTruthy();

    // Quick Add a Task inside the floating sub-process window -> must NOT auto-connect an edge
    const subEdgePathsBefore = floatingWindow.querySelectorAll('[data-edge-id]').length;
    fireEvent.click(within(floatingWindow).getByRole('button', { name: 'Task' }));
    const subEdgePathsAfter = floatingWindow.querySelectorAll('[data-edge-id]').length;
    expect(subEdgePathsAfter).toBe(subEdgePathsBefore);

    // Drag a shape inside the floating sub-process window -> coordinates must move freely
    const subNodes = floatingWindow.querySelectorAll('[data-node-id]');
    const newTaskEl = subNodes[subNodes.length - 1] as HTMLElement;
    const beforeTransform = newTaskEl.style.transform;
    fireEvent(
      newTaskEl,
      new PointerEvent('pointerdown', { bubbles: true, clientX: 400, clientY: 300, button: 0 })
    );
    fireEvent(
      window,
      new PointerEvent('pointermove', { bubbles: true, clientX: 540, clientY: 390, button: 0 })
    );
    fireEvent(
      window,
      new PointerEvent('pointerup', { bubbles: true, clientX: 540, clientY: 390, button: 0 })
    );
    expect(newTaskEl.style.transform).not.toBe(beforeTransform);

    // Drill down into child map & verify breadcrumb navigation back to PROC-01
    fireEvent.click(screen.getByTestId('subprocess-drilldown-btn'));
    expect(screen.queryByTestId('subprocess-floating-window')).toBeNull();
    const breadcrumbs = screen.getByTestId('drill-breadcrumbs');
    expect(breadcrumbs.textContent).toContain('PROC-01');

    // Navigate back to parent PROC-01 via breadcrumb
    fireEvent.click(breadcrumbs.querySelector('button')!);
    expect(screen.queryByTestId('drill-breadcrumbs')).toBeNull();

    // Switch to Flow Audit and expand the nested sub-process row inline
    fireEvent.click(screen.getByText('Flow Audit'));
    fireEvent.click(screen.getByTitle('Expand nested sub-process stages'));
    expect(screen.getAllByTestId('audit-sub-row').length).toBe(4);
  });

  it('supports Header Undo/Redo buttons, SubProcessModal Esc close, Event/Data Object Quick Add, and contained Inspector editing', () => {
    const { container } = render(<App />);
    const undoBtn = screen.getByTitle('Undo (Ctrl+Z)') as HTMLButtonElement;
    const redoBtn = screen.getByTitle('Redo (Ctrl+Y)') as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(true);
    expect(redoBtn.disabled).toBe(true);

    // Add a Task stage via Header Add Shape -> Undo button activates
    const initialNodeCount = container.querySelectorAll('[data-node-id]').length;
    fireEvent.click(screen.getByText('Add Shape'));
    fireEvent.click(screen.getByText('BPMN Task Stage'));
    expect(container.querySelectorAll('[data-node-id]').length).toBe(initialNodeCount + 1);
    expect(undoBtn.disabled).toBe(false);

    // Clicking Header Undo removes the added shape and enables Redo
    fireEvent.click(undoBtn);
    expect(container.querySelectorAll('[data-node-id]').length).toBe(initialNodeCount);
    expect(redoBtn.disabled).toBe(false);

    // Clicking Header Redo restores the added shape
    fireEvent.click(redoBtn);
    expect(container.querySelectorAll('[data-node-id]').length).toBe(initialNodeCount + 1);

    // Add a Sub-Process and open the floating SubProcessModal
    fireEvent.click(screen.getByText('Add Shape'));
    fireEvent.click(screen.getByText('Sub-Process [+]'));
    fireEvent.click(screen.getByTestId('subprocess-open-badge'));
    const floatingWindow = screen.getByTestId('subprocess-floating-window');
    expect(floatingWindow).toBeTruthy();

    // Quick Add Event & Data Object inside SubProcessModal
    const subCountBefore = floatingWindow.querySelectorAll('[data-node-id]').length;
    fireEvent.click(within(floatingWindow).getByRole('button', { name: 'Event' }));
    expect(floatingWindow.querySelectorAll('[data-node-id]').length).toBe(subCountBefore + 1);
    expect(within(floatingWindow).getByText('Event Trigger')).toBeTruthy();

    fireEvent.click(within(floatingWindow).getByRole('button', { name: 'Data Object' }));
    expect(floatingWindow.querySelectorAll('[data-node-id]').length).toBe(subCountBefore + 2);
    expect(within(floatingWindow).getByText('Data Artefact')).toBeTruthy();

    // Click an edge inside SubProcessModal to open its contained Edge Inspector & edit its label
    const subEdgeHit = floatingWindow.querySelector('[data-edge-id] path.pointer-events-auto') as Element;
    expect(subEdgeHit).not.toBeNull();
    fireEvent.click(subEdgeHit);
    expect(within(floatingWindow).getByText('Flow Connection')).toBeTruthy();
    const edgeLabelInput = within(floatingWindow).getByDisplayValue('Enter') as HTMLInputElement;
    fireEvent.change(edgeLabelInput, { target: { value: 'Escalate Handover' } });
    expect(within(floatingWindow).getByText('Escalate Handover')).toBeTruthy();

    // Double-click a stage inside SubProcessModal to edit it in the contained Stage Inspector
    const subStepNode = within(floatingWindow)
      .getByText('Core Sub-Process Step')
      .closest('[data-node-id]') as HTMLElement;
    fireEvent.doubleClick(subStepNode);
    const stageTitleInput = within(floatingWindow).getByDisplayValue(
      'Core Sub-Process Step'
    ) as HTMLInputElement;
    fireEvent.change(stageTitleInput, { target: { value: 'Verified Sub-Step' } });
    expect(within(floatingWindow).getByText('Verified Sub-Step')).toBeTruthy();

    // Pressing Escape while focus is inside an input does NOT close the SubProcessModal
    stageTitleInput.focus();
    fireEvent.keyDown(stageTitleInput, { key: 'Escape' });
    expect(screen.getByTestId('subprocess-floating-window')).toBeTruthy();

    // Pressing Escape outside inputs closes the SubProcessModal cleanly
    stageTitleInput.blur();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByTestId('subprocess-floating-window')).toBeNull();
  });
});
