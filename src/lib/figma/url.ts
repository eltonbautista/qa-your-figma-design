/** Any link to a Figma design. `nodeId` is null when it points at the whole file. */
export function parseFigmaLink(url: string): { fileKey: string; nodeId: string | null } {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error('Not a valid URL: expected a figma.com link');
  }
  if (u.hostname !== 'figma.com' && !u.hostname.endsWith('.figma.com')) {
    throw new Error('Not a figma.com URL');
  }
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts[0] !== 'design' && parts[0] !== 'file' && parts[0] !== 'proto') {
    throw new Error('Figma URL must be a /design/ or /file/ link');
  }
  const branchAt = parts.indexOf('branch');
  const fileKey = branchAt === 2 ? parts[3] : parts[1];
  if (!fileKey) throw new Error('Figma URL is missing the file key');
  const raw = u.searchParams.get('node-id');
  if (raw !== null && !/^I?\d+[-:]\d+(;\d+[-:]\d+)*$/.test(raw)) throw new Error('Figma URL has an invalid node-id');
  if (!/^[A-Za-z0-9]+$/.test(fileKey)) throw new Error('Figma URL has an invalid file key');
  return { fileKey, nodeId: raw === null ? null : raw.replace(/-/g, ':') };
}

/** A link to one frame. */
export function parseFigmaUrl(url: string): { fileKey: string; nodeId: string } {
  const { fileKey, nodeId } = parseFigmaLink(url);
  if (!nodeId) throw new Error('Figma URL is missing node-id (select a frame and copy its link)');
  return { fileKey, nodeId };
}
