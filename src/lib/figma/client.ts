const API = 'https://api.figma.com/v1';

async function figmaGet(path: string, token: string): Promise<unknown> {
  const res = await fetch(`${API}${path}`, { headers: { 'X-Figma-Token': token } });
  if (!res.ok) throw new Error(`Figma API request failed with HTTP ${res.status}`);
  return res.json();
}

export async function fetchFigmaNodes(fileKey: string, nodeId: string, token: string): Promise<unknown> {
  return figmaGet(`/files/${encodeURIComponent(fileKey)}/nodes?ids=${encodeURIComponent(nodeId)}`, token);
}

export async function fetchFigmaImage(
  fileKey: string,
  nodeId: string,
  token: string,
  format: 'png' | 'svg' = 'png',
): Promise<Buffer> {
  const data = (await figmaGet(
    `/images/${encodeURIComponent(fileKey)}?ids=${encodeURIComponent(nodeId)}&format=${format}&scale=1`,
    token,
  )) as { images?: Record<string, string | null> };
  const url = data.images?.[nodeId];
  if (!url) throw new Error('Figma returned no image URL for this node');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Image download failed with HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
