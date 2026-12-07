import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadSemantic, SemanticValidationError } from './loader.js';

/** Kiểm tra mọi file YAML trong thư mục semantic. Dùng trong CI và trước khi mở PR. */
const dir = process.argv[2] ?? 'semantic';
let failed = 0;
for (const file of readdirSync(dir).filter((f) => f.endsWith('.yaml'))) {
  try {
    const { semantic, hash } = loadSemantic(readFileSync(join(dir, file), 'utf8'));
    console.log(`OK   ${file} (${semantic.project}, ${hash.slice(0, 8)})`);
  } catch (err) {
    failed++;
    console.error(`FAIL ${file}`);
    console.error(err instanceof SemanticValidationError ? err.message : err);
  }
}
process.exit(failed > 0 ? 1 : 0);
