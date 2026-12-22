import { useEffect, useRef } from 'react';
import { ProcessMap, SelectionTarget } from '../../types/process';

interface UseCanvasKeyboardOptions {
  disabledRef?: React.MutableRefObject<boolean>;
  readOnlyRef: React.MutableRefObject<boolean>;
  storyModeRef: React.MutableRefObject<boolean>;
  mapRef: React.MutableRefObject<ProcessMap>;
  selectionRef: React.MutableRefObject<SelectionTarget>;
  zoomPercentRef: React.MutableRefObject<number>;
  zoomToFitRef: React.MutableRefObject<() => void>;
  connectingRef: React.MutableRefObject<unknown>;
  onSpaceChange: (pressed: boolean) => void;
  onAltChange: (pressed: boolean) => void;
  onCancelConnect: () => void;
  onZoomChange: (zoom: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSelect: (target: SelectionTarget) => void;
  onDuplicateNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onBatchDeleteNodes: (nodeIds: string[]) => void;
  onDeleteEdge: (edgeId: string) => void;
  onToggleFrictionSpotlight: () => void;
}

/**
 * Registers Meridian canvas keyboard shortcuts (Pan Space/Alt, Zoom +/-/0,
 * Ctrl+Z/Y Undo/Redo, Ctrl+A/D, Delete/Backspace, Esc, F Spotlight) while keeping
 * callback references fresh across renders without re-subscribing DOM listeners.
 */
export function useCanvasKeyboard({
  disabledRef,
  readOnlyRef,
  storyModeRef,
  mapRef,
  selectionRef,
  zoomPercentRef,
  zoomToFitRef,
  connectingRef,
  onSpaceChange,
  onAltChange,
  onCancelConnect,
  onZoomChange,
  onUndo,
  onRedo,
  onSelect,
  onDuplicateNode,
  onDeleteNode,
  onBatchDeleteNodes,
  onDeleteEdge,
  onToggleFrictionSpotlight,
}: UseCanvasKeyboardOptions): void {
  const callbacksRef = useRef({
    onSpaceChange,
    onAltChange,
    onCancelConnect,
    onZoomChange,
    onUndo,
    onRedo,
    onSelect,
    onDuplicateNode,
    onDeleteNode,
    onBatchDeleteNodes,
    onDeleteEdge,
    onToggleFrictionSpotlight,
  });
  callbacksRef.current = {
    onSpaceChange,
    onAltChange,
    onCancelConnect,
    onZoomChange,
    onUndo,
    onRedo,
    onSelect,
    onDuplicateNode,
    onDeleteNode,
    onBatchDeleteNodes,
    onDeleteEdge,
    onToggleFrictionSpotlight,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (disabledRef?.current) return;
      const target = e.target as HTMLElement | null;
      const inInput =
        !target ||
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable;

      if (inInput) return;

      const cb = callbacksRef.current;

      if (e.code === 'Space') cb.onSpaceChange(true);
      if (e.key === 'Alt') cb.onAltChange(true);

      if ((e.key === '=' || e.key === '+') && !e.altKey) {
        e.preventDefault();
        cb.onZoomChange(Math.min(160, zoomPercentRef.current + 10));
        return;
      }
      if ((e.key === '-' || e.key === '_') && !e.altKey) {
        e.preventDefault();
        cb.onZoomChange(Math.max(40, zoomPercentRef.current - 10));
        return;
      }
      if (e.key === '0' && !e.altKey) {
        e.preventDefault();
        zoomToFitRef.current();
        return;
      }

      if (storyModeRef.current) return;

      if (e.key === 'Escape') {
        if (connectingRef.current) {
          cb.onCancelConnect();
        } else if (selectionRef.current) {
          cb.onSelect(null);
        }
        return;
      }

      const keyLower = e.key.toLowerCase();

      if (readOnlyRef.current) return;

      if ((e.ctrlKey || e.metaKey) && keyLower === 'z') {
        e.preventDefault();
        if (e.shiftKey) cb.onRedo();
        else cb.onUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && keyLower === 'y') {
        e.preventDefault();
        cb.onRedo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && keyLower === 'a') {
        e.preventDefault();
        const allIds = mapRef.current.nodes.map((n) => n.id);
        if (allIds.length > 0) {
          cb.onSelect({ kind: 'nodes', nodeIds: allIds });
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && keyLower === 'd') {
        const curSel = selectionRef.current;
        if (curSel?.kind === 'nodes' && curSel.nodeIds.length === 1) {
          e.preventDefault();
          cb.onDuplicateNode(curSel.nodeIds[0]);
        }
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey) {
        const curSel = selectionRef.current;
        if (curSel?.kind === 'nodes' && curSel.nodeIds.length === 1) {
          e.preventDefault();
          cb.onDeleteNode(curSel.nodeIds[0]);
        } else if (curSel?.kind === 'nodes' && curSel.nodeIds.length > 1) {
          e.preventDefault();
          cb.onBatchDeleteNodes(curSel.nodeIds);
        } else if (curSel?.kind === 'edge') {
          e.preventDefault();
          cb.onDeleteEdge(curSel.edgeId);
        }
        return;
      }

      if (keyLower === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        cb.onToggleFrictionSpotlight();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') callbacksRef.current.onSpaceChange(false);
      if (e.key === 'Alt') callbacksRef.current.onAltChange(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
