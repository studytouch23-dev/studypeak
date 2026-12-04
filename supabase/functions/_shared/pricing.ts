// 카탈로그·가격 계산을 Edge Function에서 쓰기 위한 로더.
// 배포 스크립트(tools/deploy-functions.js)가 consulting/js/catalog.js 원문을 _shared/catalog.ts(문자열 모듈)로 만들어 같이 올리므로
// 가격의 원본은 한 곳(catalog.js)뿐이다. _shared/catalog.ts 는 생성 파일이라 저장소에 넣지 않는다.

// deno-lint-ignore no-explicit-any
export type Catalog = { C: any; CAT: any; PRICING: any; PRICE_ROWS: any[] };

import { CATALOG_JS } from './catalog.ts';

let cached: Catalog | null = null;

export function loadCatalog(): Catalog {
  if (cached) return cached;
  // deno-lint-ignore no-explicit-any
  const win: any = {};
  new Function('window', CATALOG_JS)(win);
  cached = { C: win.CATALOG, CAT: win.CAT, PRICING: win.PRICING, PRICE_ROWS: win.PRICE_ROWS || [] };
  return cached;
}

// 주문 사양 → 견적(문항 수·시간·가격·영역 목록). 클라이언트가 보낸 금액은 믿지 않고 여기서 다시 계산한다
// deno-lint-ignore no-explicit-any
export function quoteSpec(cat: Catalog, spec: any) {
  const C = cat.C;
  if (!spec || !C.grades[spec.grade] || !C.subjects[spec.subj] || !C.levels[spec.level] || !Array.isArray(spec.areas) || !spec.areas.length) throw new Error('사양이 올바르지 않습니다');
  const q = cat.PRICING.quote({ grade: spec.grade, subj: spec.subj, curr: spec.curr, level: spec.level, difficulty: C.difficulty[spec.difficulty] ? spec.difficulty : C.defaultDifficulty, areas: spec.areas });
  if (!q.areas.length || q.areas.length !== spec.areas.length) throw new Error('영역 id가 카탈로그와 맞지 않습니다');
  // 영역별 문항 수: 보통은 정밀도의 n, 수능형(전 영역)은 총 문항을 영역에 고르게 나눈다
  const per = q.isFull ? Math.floor(q.n / q.areas.length) : q.perLeaf;
  let rest = q.isFull ? q.n - per * q.areas.length : 0;
  // deno-lint-ignore no-explicit-any
  const jobs = q.areas.map((a: any) => { const n = per + (rest > 0 ? 1 : 0); if (rest > 0) rest--; return { area_id: a.id, area_name: a.name, group_name: a.group, n }; });
  return { ...q, jobs };
}

// deno-lint-ignore no-explicit-any
export function orderTitle(cat: Catalog, spec: any, n: number) {
  const C = cat.C, g = C.grades[spec.grade]?.name || '', s = C.subjects[spec.subj]?.name || '';
  const areas = cat.CAT.areas(spec.subj, spec.grade, spec.curr).filter((a: any) => spec.areas.includes(a.id));
  const label = areas.length === 1 ? `${areas[0].group} ${areas[0].name}` : areas.length <= 3 ? areas.map((a: any) => a.name).join('·') : `${areas[0].group} 외 ${areas.length}개 영역`;
  return `${g} ${s} · ${label} ${n}문항`.slice(0, 100);
}

export function corsHeaders(origin: string | null) {
  const ok = !origin || /^https:\/\/(www\.)?studypeak\.co\.kr$/.test(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return {
    'Access-Control-Allow-Origin': ok && origin ? origin : 'https://www.studypeak.co.kr',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

export function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...extra } });
}
