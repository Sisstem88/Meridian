import React, { useState } from 'react';
import {
  EdgeRouting,
  FlowDirection,
  PortSide,
  ProcessEdge,
  ProcessNode,
} from '../types/process';
import {
  formatEdgePillLabel,
  resolveOutgoingBranchWeights,
} from '../utils/analytics';
import {
  VisualBounds,
  WorldBounds,
  buildBezierEdgePath,
  buildDefaultSlashLine,
  buildOrthogonalRiverPath,
  computeParallelEdgeOffsets,
  resolveEdgeGeometry,
} from '../utils/geometry';

interface FlowEdgeLayerProps {
  nodes: ProcessNode[];
  edges: ProcessEdge[];
  boundsMap: Map<string, VisualBounds>;
  worldBounds: WorldBounds;
  flowDirection: FlowDirection;
  edgeRouting: EdgeRouting;
  selectedEdgeId: string | null;
  frictionSpotlight: boolean;
  showFlowPulses: boolean;
  storyActiveNodeId?: string | null;
  connectingDraft: {
    startX: number;
    startY: number;
    startSide: PortSide;
    cursorX: number;
    cursorY: number;
  } | null;
  onSelectEdge: (edgeId: string) => void;
  onInsertIntoEdge: (edgeId: string) => void;
}

export const FlowEdgeLayer: React.FC<FlowEdgeLayerProps> = ({
  nodes,
  edges,
  boundsMap,
  worldBounds,
  flowDirection,
  edgeRouting,
  selectedEdgeId,
  frictionSpotlight,
  showFlowPulses,
  storyActiveNodeId = null,
  connectingDraft,
  onSelectEdge,
  onInsertIntoEdge,
}) => {
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const parallelOffsets = computeParallelEdgeOffsets(edges);
  const branchWeights = resolveOutgoingBranchWeights(nodes, edges);

  return (
    <svg
      width={worldBounds.width}
      height={worldBounds.height}
      viewBox={`${worldBounds.minX} ${worldBounds.minY} ${worldBounds.width} ${worldBounds.height}`}
      className="absolute overflow-visible pointer-events-none z-10"
      style={{
        left: worldBounds.minX,
        top: worldBounds.minY,
        width: worldBounds.width,
        height: worldBounds.height,
      }}
    >
      <defs>
        <marker
          id="meridian-arrow-default"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--m-line-color)" fillOpacity="0.85" />
        </marker>
        <marker
          id="meridian-arrow-active"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--prism-primary)" />
        </marker>
        <marker
          id="meridian-arrow-friction"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--prism-danger)" />
        </marker>
        <marker
          id="meridian-msg-start"
          viewBox="0 0 10 10"
          refX="5"
          refY="5"
          markerWidth="6"
          markerHeight="6"
        >
          <circle cx="5" cy="5" r="3.5" fill="var(--plx-bg)" stroke="var(--prism-secondary)" strokeWidth="1.6" />
        </marker>
        <marker
          id="meridian-msg-end"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="var(--plx-bg)" stroke="var(--prism-secondary)" strokeWidth="1.5" />
        </marker>
        <marker
          id="meridian-msg-end-active"
          viewBox="0 0 10 10"
          refX="8.5"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="var(--plx-bg)" stroke="var(--prism-primary)" strokeWidth="1.5" />
        </marker>
      </defs>

      {edges.map((edge) => {
        const srcNode = nodeMap.get(edge.sourceId);
        const srcBounds = boundsMap.get(edge.sourceId);
        const tgtBounds = boundsMap.get(edge.targetId);
        if (!srcNode || !srcBounds || !tgtBounds) return null;

        const obstacles: VisualBounds[] = [];
        boundsMap.forEach((b, id) => {
          if (id !== edge.sourceId && id !== edge.targetId) {
            obstacles.push(b);
          }
        });

        const geom = resolveEdgeGeometry(
          edge,
          srcNode,
          srcBounds,
          tgtBounds,
          flowDirection,
          edgeRouting,
          obstacles,
          parallelOffsets.get(edge.id) ?? 0
        );

        const isSelected = selectedEdgeId === edge.id;
        const isHovered = hoveredEdgeId === edge.id;
        const isFriction = edge.style === 'friction';
        const isMessage = edge.style === 'message' || edge.style === 'dashed';
        const isAssociation = edge.style === 'association';
        const isDefault = edge.style === 'default';
        const touchesStoryNode = storyActiveNodeId
          ? edge.sourceId === storyActiveNodeId || edge.targetId === storyActiveNodeId
          : false;
        const isHighlighted = isSelected || isHovered || touchesStoryNode;
        const dimmed = storyActiveNodeId ? !touchesStoryNode : frictionSpotlight && !isFriction;

        const strokeColor = isSelected
          ? 'var(--prism-primary)'
          : isFriction
            ? 'var(--prism-danger)'
            : isHovered
              ? 'var(--prism-primary)'
              : isMessage
                ? 'var(--prism-secondary)'
                : 'var(--m-line-color)';

        const strokeOpacity = isHighlighted || isFriction ? 0.98 : isAssociation ? 0.72 : 0.86;

        const markerStart = isMessage ? 'url(#meridian-msg-start)' : undefined;
        const markerEnd = isAssociation
          ? undefined
          : isMessage
            ? isSelected || isHovered
              ? 'url(#meridian-msg-end-active)'
              : 'url(#meridian-msg-end)'
            : isSelected || isHovered
              ? 'url(#meridian-arrow-active)'
              : isFriction
                ? 'url(#meridian-arrow-friction)'
                : 'url(#meridian-arrow-default)';

        const dashArray = isAssociation ? '2 4' : isMessage ? '6 4' : undefined;
        const defaultSlash = isDefault ? buildDefaultSlashLine(geom.start) : null;

        const labelText = formatEdgePillLabel(
          edge,
          srcNode,
          branchWeights.get(edge.id) ?? 1
        );
        const pillW = labelText ? Math.max(60, labelText.length * 7.2 + 20) : 0;

        return (
          <g key={edge.id} data-edge-id={edge.id} style={{ opacity: dimmed ? 0.16 : 1 }} className="transition-opacity">
            {/* Wide invisible hit target */}
            <path
              d={geom.pathD}
              fill="none"
              stroke="transparent"
              strokeWidth={22}
              className="pointer-events-auto cursor-pointer"
              onMouseEnter={() => setHoveredEdgeId(edge.id)}
              onMouseLeave={() => setHoveredEdgeId(null)}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSelectEdge(edge.id);
              }}
            />

            {/* Soft Glow Aura on hover/select/spotlight */}
            {(isHighlighted || (isFriction && frictionSpotlight)) && (
              <path
                d={geom.pathD}
                fill="none"
                stroke={strokeColor}
                strokeWidth={6}
                strokeOpacity={0.22}
                className="pointer-events-none"
              />
            )}

            {/* Main Calm River Path */}
            <path
              d={geom.pathD}
              fill="none"
              stroke={strokeColor}
              strokeOpacity={strokeOpacity}
              strokeWidth={isHighlighted ? 2.75 : isAssociation ? 1.65 : 2}
              strokeDasharray={dashArray}
              markerStart={markerStart}
              markerEnd={markerEnd}
              className="pointer-events-none transition-colors"
            />

            {/* BPMN Default Flow Diagonal '/' Tick */}
            {defaultSlash && (
              <line
                x1={defaultSlash.x1}
                y1={defaultSlash.y1}
                x2={defaultSlash.x2}
                y2={defaultSlash.y2}
                stroke={strokeColor}
                strokeWidth={2.25}
                strokeLinecap="round"
                className="pointer-events-none"
              />
            )}

            {/* Subtle Flow Pulse */}
            {showFlowPulses && (
              <path
                d={geom.pathD}
                fill="none"
                stroke={isFriction ? 'var(--prism-danger)' : 'var(--m-line-pulse)'}
                strokeOpacity={isHighlighted ? 0.95 : 0.72}
                strokeWidth={2}
                strokeLinecap="round"
                className="pointer-events-none meridian-edge-pulse"
              />
            )}

            {/* Subtle Meridian Boundary Crossing Diamond (x = 0) */}
            {geom.crossingPoint && (
              <g
                transform={`translate(${geom.crossingPoint.x}, ${geom.crossingPoint.y})`}
                className="pointer-events-none"
              >
                <rect
                  x={-4.5}
                  y={-4.5}
                  width={9}
                  height={9}
                  rx={1.5}
                  transform="rotate(45)"
                  fill="var(--plx-bg)"
                  stroke={isFriction ? 'var(--prism-danger)' : 'var(--prism-primary)'}
                  strokeOpacity={isHighlighted ? 1 : 0.7}
                  strokeWidth={1.5}
                />
              </g>
            )}

            {/* Midpoint Pill + Inline Insert '+' Action */}
            {(labelText || isHighlighted) && (
              <g
                transform={`translate(${geom.midpoint.x}, ${geom.midpoint.y})`}
                onMouseEnter={() => setHoveredEdgeId(edge.id)}
                onMouseLeave={() => setHoveredEdgeId(null)}
              >
                {labelText && (
                  <g
                    className="pointer-events-auto cursor-pointer"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectEdge(edge.id);
                    }}
                  >
                    <rect
                      x={-pillW / 2 - (isHighlighted ? 12 : 0)}
                      y={-11}
                      width={pillW}
                      height={22}
                      rx={11}
                      fill="var(--plx-surface)"
                      stroke={isHighlighted ? 'var(--prism-primary)' : 'var(--m-shape-outline)'}
                      strokeWidth={1.25}
                    />
                    <text
                      x={isHighlighted ? -12 : 0}
                      y={3.6}
                      textAnchor="middle"
                      className="tabular-nums-mono font-medium"
                      fontSize={11}
                      fill={isFriction ? 'var(--prism-danger)' : 'var(--plx-text)'}
                    >
                      {labelText}
                    </text>
                  </g>
                )}

                {isHighlighted && (
                  <g
                    transform={`translate(${labelText ? pillW / 2 + 4 : 0}, 0)`}
                    className="pointer-events-auto cursor-pointer"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onInsertIntoEdge(edge.id);
                    }}
                  >
                    <title>Insert new stage into this flow segment</title>
                    <circle
                      cx={0}
                      cy={0}
                      r={10}
                      fill="var(--prism-primary)"
                      stroke="var(--plx-bg)"
                      strokeWidth={1.5}
                    />
                    <path
                      d="M -3.5 0 L 3.5 0 M 0 -3.5 L 0 3.5"
                      stroke="#0b0f19"
                      strokeWidth={1.75}
                      strokeLinecap="round"
                    />
                  </g>
                )}
              </g>
            )}
          </g>
        );
      })}

      {/* Live Drag-to-Wire Draft Preview */}
      {connectingDraft && (
        <path
          d={
            edgeRouting === 'orthogonal'
              ? buildOrthogonalRiverPath(
                  {
                    x: connectingDraft.startX,
                    y: connectingDraft.startY,
                    side: connectingDraft.startSide,
                  },
                  {
                    x: connectingDraft.cursorX,
                    y: connectingDraft.cursorY,
                    side:
                      connectingDraft.startSide === 'top'
                        ? 'bottom'
                        : connectingDraft.startSide === 'bottom'
                          ? 'top'
                          : connectingDraft.startSide === 'left'
                            ? 'right'
                            : 'left',
                  }
                ).pathD
              : buildBezierEdgePath(
                  {
                    x: connectingDraft.startX,
                    y: connectingDraft.startY,
                    side: connectingDraft.startSide,
                  },
                  {
                    x: connectingDraft.cursorX,
                    y: connectingDraft.cursorY,
                    side:
                      connectingDraft.startSide === 'top'
                        ? 'bottom'
                        : connectingDraft.startSide === 'bottom'
                          ? 'top'
                          : connectingDraft.startSide === 'left'
                            ? 'right'
                            : 'left',
                  }
                )
          }
          fill="none"
          stroke="var(--prism-primary)"
          strokeWidth={2}
          strokeDasharray="6 4"
          className="pointer-events-none"
        />
      )}
    </svg>
  );
};
