// Size of the serverless function that runs Chromium. Vercel's limit is 250 MB. Run after `npm run build`.
import fs from 'node:fs';
import path from 'node:path';

const route = path.join(process.cwd(), '.next/server/app/api/check/route.js');
const { files } = JSON.parse(fs.readFileSync(`${route}.nft.json`, 'utf8')) as { files: string[] };
const sizes = files.map((f) => path.resolve(path.dirname(route), f)).filter((f) => fs.existsSync(f) && fs.statSync(f).isFile())
  .map((f) => [f, fs.statSync(f).size] as const);
const total = sizes.reduce((n, [, s]) => n + s, 0) / 1048576;
console.log(`${sizes.length} files, ${total.toFixed(1)} MB (limit 250)`);
for (const need of ['chromium.br', 'al2023.tar.br', 'LiberationSans-Regular.ttf', 'playwright-core/lib', '.env']) {
  console.log(`${need}: ${sizes.filter(([f]) => f.includes(need)).length} files`);
}
if (total > 250) process.exit(1);
