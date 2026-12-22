// Writes the demo's design file from the recorded Figma data. Run after changing the normaliser:
//   npx tsx scripts/build-demo-design.ts
import fs from 'node:fs';
import { demoDesign } from '../src/lib/demo';

fs.writeFileSync('public/examples/mainit-pa-fixture/design.json', JSON.stringify(demoDesign()) + '\n');
