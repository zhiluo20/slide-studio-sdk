import type { RGBA } from './index.js';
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
  | 'opticPrism'
  | 'clearGlass'
  | 'frostedGlass';
export type ChartGlassFinish = 'engraved' | 'segmented' | 'shapeOnly';
export interface ChartLayoutOffsets {
  titleOffsetX?: number | null;
  titleOffsetY?: number | null;
  legendOffsetX?: number | null;
  legendOffsetY?: number | null;
}
export type ChartLineStyle = 'solid' | 'dashed' | 'dotted';
interface ChartElementFields {
  color: RGBA;
  strokeColor: RGBA;
  opacity: number;
  fontSize: number;
  lineWidth: number;
  scale: number;
  barCornerRadius: number;
  bold: boolean;
  italic: boolean;
  lineStyle: ChartLineStyle;
}
export type ChartElementStyle = {
  [Key in keyof ChartElementFields]: Pick<ChartElementFields, Key> & Partial<ChartElementFields>
}[keyof ChartElementFields];
export interface ChartAppearance {
  glassFinish?: ChartGlassFinish | null;
  bodyOpacity?: number | null;
  barCornerRadius?: number | null;
  showXTicks?: boolean | null;
  showYTicks?: boolean | null;
  elementStyles?: Record<string, ChartElementStyle> | null;
}
