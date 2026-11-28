export type Box = { x: number; y: number; w: number; h: number }; // relative to frame/page top-left
export type RGBA = { r: number; g: number; b: number; a: number }; // r,g,b 0–255 ints, a 0–1
export type Font = { family: string; size: number; weight: number; lineHeight: number; letterSpacing: number };
export type Category = 'color' | 'typography' | 'spacing' | 'position' | 'size' | 'radius' | 'text';
export interface Token { name: string; kind: 'color' | 'text'; color?: RGBA; font?: Font }
export interface DesignElement {
  id: string; name: string; path: string; type: string; parentId: string | null; childIds: string[];
  box: Box; ignored: boolean;
  text?: string; font?: Font; color?: RGBA; truncated?: boolean;
  fill?: RGBA; stroke?: RGBA; radius?: number;
  fixedWidth: boolean; fixedHeight: boolean;
  layout?: { direction: 'row' | 'column'; spaceBetween: boolean; padding: [number, number, number, number] };
}
export interface PageElement {
  id: string; selector: string; tag: string; parentId: string | null; childIds: string[];
  box: Box; text?: string; font: Font; color: RGBA; background: RGBA; border?: RGBA; radius: number; truncated: boolean;
}
export type Pairs = Map<string, string>; // designId → pageId
export interface Finding {
  id: string; category: Category; figmaNodeId: string; layerPath: string; selector: string;
  property: string; design: string | number; page: string | number;
  designBox: Box; pageBox: Box; token?: string; note?: string; related: Finding[];
  explanation?: { title: string; explanation: string; likelyCause: string };
}
export interface QaResult {
  slug: string; figmaUrl: string; pageUrl: string; createdAt: string;
  frame: { width: number; height: number }; findings: Finding[];
  unpaired: { design: number; page: number }; summary: string; explainedBy: 'claude' | 'template';
}
