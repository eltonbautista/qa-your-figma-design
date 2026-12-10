// THROWAWAY spike helper: total size of the files traced into the /api/spike function.
import fs from 'node:fs';
import path from 'node:path';

const nft = path.join(process.cwd(), '.next/server/app/api/spike/route.js.nft.json');
const { files } = JSON.parse(fs.readFileSync(nft, 'utf8')) as { files: string[] };
const dir = path.dirname(nft);
let bytes = fs.statSync(path.join(dir, 'route.js')).size;
for (const f of files) {
  const p = path.resolve(dir, f);
  if (fs.existsSync(p) && fs.statSync(p).isFile()) bytes += fs.statSync(p).size;
}
console.log(`${files.length} traced files, ${(bytes / 1048576).toFixed(1)} MB uncompressed`);
