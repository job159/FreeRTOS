// Assemble index.html from build/chapter_*.json + build/template.html
const fs = require('fs');
const path = require('path');

const buildDir = __dirname;
const outFile = path.join(buildDir, '..', 'index.html');

const BLOCK_TYPES = new Set(['h3', 'p', 'analogy', 'code', 'diagram', 'timeline', 'compare', 'warn', 'tip', 'list', 'interview']);

const files = fs.readdirSync(buildDir).filter(f => /^chapter_\d+\.json$/.test(f)).sort();
if (files.length === 0) { console.error('FAIL: no chapter_*.json found'); process.exit(1); }

const errors = [];
const warnings = [];
const chapters = [];

for (const f of files) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(path.join(buildDir, f), 'utf8'));
  } catch (e) {
    errors.push(`${f}: JSON parse error: ${e.message}`);
    continue;
  }
  for (const field of ['id', 'num', 'title', 'subtitle', 'blocks', 'questions']) {
    if (data[field] === undefined) errors.push(`${f}: missing top-level field "${field}"`);
  }
  (data.blocks || []).forEach((b, i) => {
    if (!BLOCK_TYPES.has(b.type)) errors.push(`${f}: blocks[${i}] unknown type "${b.type}"`);
    if (b.type === 'code' && (!b.code || !['good', 'bad', 'neutral'].includes(b.variant)))
      errors.push(`${f}: blocks[${i}] code block missing code/variant`);
    if (b.type === 'timeline' && (!Array.isArray(b.rows) || b.rows.some(r => !r.t || !r.event)))
      errors.push(`${f}: blocks[${i}] timeline rows malformed`);
    if (b.type === 'compare' && (!Array.isArray(b.headers) || !Array.isArray(b.rows)))
      errors.push(`${f}: blocks[${i}] compare malformed`);
    if (b.type === 'list' && !Array.isArray(b.items)) errors.push(`${f}: blocks[${i}] list missing items`);
    if (b.type === 'interview' && (!b.q || !b.a)) errors.push(`${f}: blocks[${i}] interview missing q/a`);
    if (['h3', 'p', 'analogy', 'warn', 'tip', 'diagram'].includes(b.type) && !b.text)
      errors.push(`${f}: blocks[${i}] (${b.type}) missing text`);
  });
  const qs = data.questions || [];
  if (qs.length < 10) errors.push(`${f}: only ${qs.length} questions (need >= 10)`);
  qs.forEach((q, i) => {
    if (!q.q) errors.push(`${f}: questions[${i}] missing q`);
    if (!Array.isArray(q.options) || q.options.length !== 4)
      errors.push(`${f}: questions[${i}] needs exactly 4 options (has ${(q.options || []).length})`);
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3)
      errors.push(`${f}: questions[${i}] bad answer index: ${q.answer}`);
    if (!q.explain || q.explain.length < 20) errors.push(`${f}: questions[${i}] explain missing/too short`);
  });
  // simplified-Chinese-term spot check (warning only)
  const raw = JSON.stringify(data);
  for (const bad of ['内存', '指针', '数据', '数组', '代码', '设置', '优先级', '队列', '信号量', '这个', '什么', '发送']) {
    if (raw.includes(bad)) warnings.push(`${f}: contains simplified/mainland term "${bad}"`);
  }
  chapters.push(data);
}

chapters.sort((a, b) => a.num - b.num);

console.log('--- chapters ---');
for (const c of chapters) console.log(`  ch${c.num} ${c.title}: ${c.blocks.length} blocks, ${c.questions.length} questions`);
console.log(`total questions: ${chapters.reduce((s, c) => s + c.questions.length, 0)}`);
if (warnings.length) { console.log('--- warnings ---'); warnings.forEach(w => console.log('  WARN ' + w)); }
if (errors.length) { console.log('--- errors ---'); errors.forEach(e => console.log('  ERROR ' + e)); process.exit(1); }

const template = fs.readFileSync(path.join(buildDir, 'template.html'), 'utf8');
const LS = String.fromCharCode(0x2028); // line separator: illegal raw in some JS parsers
const PS = String.fromCharCode(0x2029); // paragraph separator
const json = JSON.stringify(chapters)
  .split('<').join('\\u003c')
  .split(LS).join('\\u2028')
  .split(PS).join('\\u2029');
fs.writeFileSync(outFile, template.replace('__CHAPTER_DATA__', json), 'utf8');
console.log(`OK: wrote ${outFile} (${(fs.statSync(outFile).size / 1024).toFixed(1)} KB)`);
