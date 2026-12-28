export type ChartKind =
  | 'table'
  | 'column'
  | 'bar'
  | 'line'
  | 'area'
  | 'pie'
  | 'doughnut'
  | 'scatter'
  | 'bubble'
  | 'combo'
  | 'radar'
  | 'stock'
  | 'surface'
  | 'treemap'
  | 'sunburst'
  | 'histogram'
  | 'pareto'
  | 'box'
  | 'waterfall'
  | 'funnel'
  | 'map'
  | 'radialGauge'
  | 'rose'
  | 'ridge'
  | 'voxel3D'
  | 'auraQuadrant'
  | 'stream';
export type ChartTheme =
  | 'obsidianGlow'
  | 'neonAurora'
  | 'nordicGold'
  | 'acidVolt'
  | 'cyberRose'
  | 'nebulaRidge'
  | 'frostedCobalt'
  | 'etherealAura'
  | 'arcticVoxel'
  | 'solarThermal'
  | 'opticPrism';
export interface ChartLayoutOffsets {
  titleOffsetX?: number | null;
  titleOffsetY?: number | null;
  legendOffsetX?: number | null;
  legendOffsetY?: number | null;
}
