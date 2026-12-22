export type NodeLane = 'external' | 'internal' | 'spine';

export type ShapeKind =
  | 'terminal'
  | 'action'
  | 'touchpoint'
  | 'decision'
  | 'document'
  | 'subprocess';

export type EventRole = 'start' | 'intermediate' | 'end';

export type EventTrigger = 'none' | 'message' | 'timer' | 'rule';

export type TaskKind = 'manual' | 'service' | 'rule' | 'loop';

export type GatewayKind = 'xor' | 'and' | 'or';

export type PortSide = 'top' | 'bottom' | 'left' | 'right';

export type EdgeStyle = 'solid' | 'default' | 'dashed' | 'message' | 'association' | 'friction';

export type EdgeRouting = 'orthogonal' | 'river';

export type PortMode = 'auto' | 'manual';

export type FlowDirection = 'bottom-to-top' | 'top-to-bottom';

export type FrictionSeverity = 'minor' | 'moderate' | 'critical';

export type LaneFilter = 'all' | NodeLane;

export type WorkspaceTab = 'spine' | 'audit' | 'story' | 'compare';

export type ReviewStatus = 'draft' | 'in-review' | 'approved';

export interface ProcessNode {
  id: string;
  shape: ShapeKind;
  /** BPMN Event ring role when shape is 'terminal' (Event) */
  eventRole?: EventRole;
  /** BPMN Event trigger glyph when shape is 'terminal' (Event) */
  eventTrigger?: EventTrigger;
  /** BPMN Task subtype icon when shape is 'action' or 'touchpoint' */
  taskKind?: TaskKind;
  /** BPMN Gateway logic symbol when shape is 'decision' */
  gatewayKind?: GatewayKind;
  lane: NodeLane;
  /** World X coordinate relative to central Meridian axis (0 = neutral spine) */
  x: number;
  /** World Y coordinate in canonical top-to-bottom sequence (mirrored visually when bottom-to-top) */
  y: number;
  width: number;
  height: number;
  stepCode: string;
  title: string;
  description: string;
  owner: string;
  systems: string[];
  duration: string;
  /** Active work duration in minutes */
  touchMinutes?: number;
  /** Queue / handoff wait delay in minutes */
  waitMinutes?: number;
  /** Fully-loaded hourly rate in GBP (£/hr) */
  hourlyRateGbp?: number;
  /** Identifier of original source node when cloned into a To-Be variant (As-Is vs To-Be lineage) */
  originNodeId?: string;
  /** Linked workspace ProcessMap ID when shape is 'subprocess' (BPMN Call Activity) */
  subProcessMapId?: string;
  /** When true on a 'subprocess' node, uses manual Touch/Wait/Rate instead of rolling up from child map */
  subProcessManualOverride?: boolean;
  hasFriction: boolean;
  frictionSeverity: FrictionSeverity;
  frictionNote: string;
}

export interface ProcessEdge {
  id: string;
  sourceId: string;
  sourcePort: PortSide;
  targetId: string;
  targetPort: PortSide;
  portMode?: PortMode;
  label: string;
  style: EdgeStyle;
  /** Branch execution probability (0-100%) used by branch-aware XOR/OR/rework analytics */
  probabilityPct?: number;
}

export interface ProcessMap {
  id: string;
  code: string;
  title: string;
  category: string;
  description: string;
  flowDirection: FlowDirection;
  /** Monthly workflow run volume for ROI / annualised friction roll-ups */
  monthlyVolume?: number;
  /** Optional linked As-Is baseline map ID for side-by-side To-Be scenario diffing */
  baselineMapId?: string;
  /** Governance sign-off lifecycle status */
  reviewStatus?: ReviewStatus;
  reviewerName?: string;
  reviewNote?: string;
  approvedAt?: string;
  nodes: ProcessNode[];
  edges: ProcessEdge[];
  updatedAt: string;
}

export interface MeridianViewState {
  themeId: string;
  workspaceTab: WorkspaceTab;
  frictionSpotlight: boolean;
  magneticSnap: boolean;
  showFlowPulses: boolean;
  edgeRouting: EdgeRouting;
  laneFilter: LaneFilter;
  zoom: number;
}

export type SelectionTarget =
  | { kind: 'nodes'; nodeIds: string[] }
  | { kind: 'edge'; edgeId: string }
  | { kind: 'map' }
  | null;
