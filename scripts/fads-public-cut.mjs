// Writes the publishable cut of the All fads data: fads/full/ (kept on this machine, not in git) -> fads/.
// Keeps pictures whose licence allows reuse in a commercial project and a crop, each with its credit. Leaves out
// noncommercial, no-derivatives and fair-use pictures, New York Times index subjects and article counts, yearly
// figures no page shows, and the words of two forum post titles. Run: node scripts/fads-public-cut.mjs
import fs from 'node:fs';
import vm from 'node:vm';
const dir = new URL('../fads/', import.meta.url), full = new URL('full/', dir), win = {};
for (const f of ['data', 'records', 'marks']) vm.runInNewContext(fs.readFileSync(new URL(f + '.js', full), 'utf8'), { window: win });
const { HINDSIGHT_FADS: H, HINDSIGHT_RECORDS: R, HINDSIGHT_MARKS: M } = win;

const FREE = /^(CC0|CC PDM 1\.0|public domain|CC BY(-SA)? \d\.\d( de)?)$/;
fs.rmSync(new URL('img/', dir), { recursive: true, force: true });
fs.mkdirSync(new URL('img/', dir));
let kept = 0, out = 0;
for (const f of H.f) {
  if (!f.p) continue;
  if (!FREE.test(f.p.l)) { f.p = null; out++; continue; }
  const file = f.p.f.split('/').pop();
  fs.copyFileSync(new URL('img/' + file, full), new URL('img/' + file, dir));
  kept++;
}
for (const y in H.y) { const { u, i, r } = H.y[y]; H.y[y] = { u, i, r, nw: [] }; }
for (const k in R) {
  R[k].n = null;
  for (const a of R[k].a || []) if (/reddit\.com\/r\//.test(a[6])) a[7] = '';
}

const put = (f, note, name, v) => fs.writeFileSync(new URL(f + '.js', dir), `${note}\n// Written by scripts/fads-public-cut.mjs; don't edit by hand.\nwindow.${name}=${JSON.stringify(v)};\n`);
put('data', '// All fads: 104 dated fads, their domains, record-backed ties, and US unemployment, inflation (Bureau of Labor Statistics) and recession months by year.', 'HINDSIGHT_FADS', H);
put('records', '// Dated records per fad: when each stage happened, who reported it, and the link.', 'HINDSIGHT_RECORDS', R);
put('marks', '// Where each fad touched a part of culture: two separate readings agreed. w: part, relation, years, quote, source, link. u: agreed, no dated source.', 'HINDSIGHT_MARKS', M);
console.log(`${kept} pictures kept, ${out} left out`);
