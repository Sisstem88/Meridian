import { ProcessMap } from '../types/process';

/**
 * Creates a clean, empty Meridian process map with zero pre-seeded mock stages or flows.
 */
export function createBlankProcessMap(id = 'map-workspace-1', code = 'MAP-01'): ProcessMap {
  return {
    id,
    code,
    title: 'Untitled Process',
    category: 'Operations',
    description: '',
    flowDirection: 'bottom-to-top',
    monthlyVolume: 0,
    reviewStatus: 'draft',
    updatedAt: new Date().toISOString(),
    nodes: [],
    edges: [],
  };
}

/**
 * Default workspace state for fresh desktop downloads and clean browser sessions.
 */
export function createDefaultWorkspaceMaps(): ProcessMap[] {
  return [createBlankProcessMap()];
}
