// Fail the build if the bundle leaks a key or a forbidden internal name.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
const banned = [/sk-ant/, new RegExp(['j', 'a', 'r', 'v', 'i', 's'].join(''), 'i')];
const bad = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (banned.some((re) => re.test(name) || re.test(readFileSync(p, 'latin1')))) bad.push(p);
  }
};
walk(dist);
if (bad.length) {
  console.error('Bundle check FAILED:\n' + bad.join('\n'));
  process.exit(1);
}
console.log('Bundle check OK');
