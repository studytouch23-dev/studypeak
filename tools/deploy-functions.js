#!/usr/bin/env node
/* Supabase Edge Function 배포 (관리 API). Supabase CLI 없이 쓴다.
 *
 * 사용법:  SUPABASE_ACCESS_TOKEN=<관리 토큰> node tools/deploy-functions.js [toss-confirm generate-exam]
 *          (Claude Code 클라우드 세션에서는 프록시가 토큰을 넣어 주므로 변수 없이 실행)
 * 하는 일: supabase/functions/<이름>/index.ts + _shared/*.ts + consulting/js/catalog.js(→ _shared/catalog.ts 문자열 모듈) 를
 *          multipart 로 올린다. 가격 원본은 catalog.js 한 곳이라 배포 때마다 다시 감싼다.
 *          실행: NODE_USE_ENV_PROXY=1 이 필요할 수 있다(프록시 환경).
 */
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const REF = process.env.SUPABASE_REF || 'vtbpeznvampiisadinjy';
const names = process.argv.slice(2).length ? process.argv.slice(2) : ['toss-confirm', 'generate-exam'];

function catalogModule() {
  const src = fs.readFileSync(path.join(ROOT, 'consulting/js/catalog.js'), 'utf8');
  return `// 생성 파일: consulting/js/catalog.js 원문 (tools/deploy-functions.js 가 배포 때 만든다)\nexport const CATALOG_JS = ${JSON.stringify(src)};\n`;
}

async function deploy(name) {
  const fd = new FormData();
  fd.append('metadata', JSON.stringify({ name, entrypoint_path: `${name}/index.ts`, verify_jwt: false }));
  const add = (rel, src) => fd.append('file', new Blob([src], { type: 'text/plain' }), rel);
  add(`${name}/index.ts`, fs.readFileSync(path.join(ROOT, 'supabase/functions', name, 'index.ts')));
  for (const f of fs.readdirSync(path.join(ROOT, 'supabase/functions/_shared'))) if (f.endsWith('.ts') && f !== 'catalog.ts') add(`_shared/${f}`, fs.readFileSync(path.join(ROOT, 'supabase/functions/_shared', f)));
  // 가격 원본(consulting/js/catalog.js)을 문자열 모듈로 감싸서 올린다 → _shared/pricing.ts 가 import
  add('_shared/catalog.ts', catalogModule());
  const headers = {}; if (process.env.SUPABASE_ACCESS_TOKEN) headers.Authorization = 'Bearer ' + process.env.SUPABASE_ACCESS_TOKEN;
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/functions/deploy?slug=${name}`, { method: 'POST', headers, body: fd });
  const txt = await r.text();
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status} ${txt.slice(0, 500)}`);
  const j = JSON.parse(txt);
  console.log(`✅ ${name} 배포됨 · version ${j.version} · verify_jwt ${j.verify_jwt} · ${j.status}`);
}
(async () => { for (const n of names) await deploy(n); })().catch(e => { console.error('❌', e.message); process.exit(1); });
