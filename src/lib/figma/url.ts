export function parseFigmaUrl(url: string): { fileKey: string; nodeId: string } {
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
  if (parts[0] !== 'design' && parts[0] !== 'file') {
    throw new Error('Figma URL must be a /design/ or /file/ link');
  }
  const branchAt = parts.indexOf('branch');
  const fileKey = branchAt === 2 ? parts[3] : parts[1];
  if (!fileKey) throw new Error('Figma URL is missing the file key');
  const raw = u.searchParams.get('node-id');
  if (!raw) throw new Error('Figma URL is missing node-id (select a frame and copy its link)');
  return { fileKey, nodeId: raw.replace('-', ':') };
}
