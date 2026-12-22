export type Box = { x: number; y: number; w: number; h: number }; // relative to frame/page top-left
export type RGBA = { r: number; g: number; b: number; a: number }; // r,g,b 0–255 ints, a 0–1
export type Font = { family: string; size: number; weight: number; lineHeight: number; letterSpacing: number };
/** Design-side font. An SVG export leaves out weight and line height for some layers; undefined means "not known". */
export type DesignFont = { family: string; size: number; weight?: number; lineHeight?: number; letterSpacing?: number };
/** Where the letters themselves start, as opposed to the box around them. */
export type Ink = { x: number; baseline: number };
export type Category = 'color' | 'typography' | 'spacing' | 'position' | 'size' | 'radius' | 'text';
export interface Token { name: string; kind: 'color' | 'text'; color?: RGBA; font?: DesignFont }
export interface DesignElement {
  id: string; name: string; path: string; type: string; parentId: string | null; childIds: string[];
  box: Box; ignored: boolean;
  text?: string; font?: DesignFont; color?: RGBA; truncated?: boolean;
  /** Set for SVG imports, which give letter positions instead of text boxes. */
  ink?: Ink;
  fill?: RGBA; stroke?: RGBA; radius?: number;
  fixedWidth: boolean; fixedHeight: boolean;
  /** Taken out of auto layout, so it plays no part in gaps and padding. */
  absolute?: boolean;
  /** The parent was worked out from geometry (SVG), so sizes and offsets are less certain. */
  inferred?: boolean;
  layout?: { wrap?: boolean; direction: 'row' | 'column'; spaceBetween: boolean; padding: [number, number, number, number] };
}
export interface PageElement {
  id: string; selector: string; tag: string; parentId: string | null; childIds: string[];
  box: Box; text?: string; font: Font;
  /** Text including inline children (`<h1>Big <em>news</em></h1>`), when it differs from `text`. */
  fullText?: string;
  ink?: Ink;
  color: RGBA; background: RGBA; border?: RGBA; radius: number; truncated: boolean;
}
export type Pairs = Map<string, string>; // designId → pageId
export interface Finding {
  id: string; category: Category; figmaNodeId: string; layerPath: string; selector: string;
  property: string; design: string | number; page: string | number;
  designBox: Box; pageBox: Box; token?: string; note?: string; related: Finding[];
  explanation?: { title: string; explanation: string; likelyCause: string };
}
/** A design ready to compare, whichever way it was imported. */
export interface DesignSource {
  name: string;
  origin: 'figma' | 'svg' | 'png';
  figmaUrl?: string;
  frame: { width: number; height: number };
  elements: DesignElement[];
  tokens: Token[];
}
export interface Coverage {
  matchedText: number;
  totalText: number;
  /** Design text layers with no counterpart on the page. */
  missing: { id: string; path: string; text: string; box: Box }[];
}
export interface QaResult {
  slug: string; figmaUrl: string; pageUrl: string; createdAt: string;
  frame: { width: number; height: number }; findings: Finding[];
  /** How much of the design was found on the page. Without it, "no differences" could mean "nothing compared". */
  coverage?: Coverage;
  name?: string;
  origin?: DesignSource['origin'];
  unpaired: { design: number; page: number }; summary: string; explainedBy: 'claude' | 'template';
}
