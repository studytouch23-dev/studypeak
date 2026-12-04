/* ═══ 카탈로그: 학년·영역·난도·문항 수·시간·가격·AI 비용은 전부 여기서만 고친다. 과목은 국어·수학(영어는 다음 단계) ═══
   주의: 가격의 핵심 숫자(levels.n, price, full)는 결제 승인 함수(supabase/functions/toss-confirm)에도 복사돼 있다.
   여기를 바꾸면 그 파일의 PRICE 상수도 같이 바꿀 것(테스트 smoke87이 두 곳을 대조한다). */
window.CATALOG = {
  formUrl: '',                 // (예전) 구글 폼 주소. 비어 있으면 결제 흐름(checkout.html)을 쓴다
  consultUrl: '',              // 컨설팅 신청 폼. 비어 있으면 대화상자
  fx: 1400,                    // 원/달러 가정 (AI 비용 환산용)
  // 토스페이먼츠 결제위젯 클라이언트 키(공개 키). 아래 값은 토스 문서가 공개한 공용 테스트 키라 실제 돈이 오가지 않는다.
  // 실서비스는 내 상점의 live_gck_ 키로 바꾼다(시크릿 키는 여기 아니라 Supabase 비밀 설정 TOSS_SECRET_KEY에만).
  tossClientKey: 'test_gck_docs_Ovk5rk1EwkEbP0W43n07xlzm',
  supabase: { url: 'https://vtbpeznvampiisadinjy.supabase.co', key: 'sb_publishable_-1ixpk3wNhXvPJzc71k_zg_aaarZDoD' },
  // 학년: 중등(mid)·고등(high) 두 묶음. 고등 수학은 학년에 따라 기본 교육과정이 다르다
  grades: {
    m1: { name: '중1', band: 'mid' }, m2: { name: '중2', band: 'mid' }, m3: { name: '중3', band: 'mid' },
    h1: { name: '고1', band: 'high', curr: '2022' }, h2: { name: '고2', band: 'high', curr: '2022' }, h3: { name: '고3', band: 'high', curr: '2015' }
  },
  defaultGrade: 'h1',
  // 난도: 문항 생성 지시와 소요 시간 배수에 쓴다. 가격은 같다
  difficulty: {
    basic:    { name: '기본', desc: '교과서·개념 확인 수준', time: 0.85 },
    standard: { name: '표준', desc: '학교 시험 수준',        time: 1 },
    advanced: { name: '심화', desc: '모의고사 상위권 수준',  time: 1.3 }
  },
  defaultDifficulty: 'standard',
  // 측정 정밀도: 세부 영역 하나당 문항 수. 표준오차(±%p) = sqrt(0.25/n)*100
  levels: {
    explore:  { name: '탐색', desc: '경향만 봅니다',            n: { kor: 8,  math: 6 } },
    standard: { name: '표준', desc: '세부 영역별 수준을 나눕니다', n: { kor: 12, math: 10 } },
    precise:  { name: '정밀', desc: '세부 영역 하나를 단독 판정', n: { kor: 20, math: 16 } }
  },
  defaultLevel: 'standard',
  // 가격: 문항당 165원, 100원 단위 반올림. 30문항 5,000원 · 60문항 9,900원. 기본료 없음
  price: { base: 0, perItem: { kor: 165, math: 165 }, tiers: [[Infinity, 1]] },
  // AI 비용(원/문항): 생성 1회 + 검증 1회. Claude Sonnet 5.5 $2/$10, Haiku 5.5 $0.1/$0.5 per 1M tokens, 1,400원/$ 가정. 리포트 1회 130원
  aiCost: { sonnet: 60, haiku: 12, report: 130 },
  consult: { sub: { name: '세부 영역 컨설팅', price: 79000, min: 40 }, full: { name: '통합 컨설팅', price: 190000, min: 90 } },
  subjects: {
    kor: { name: '국어', bands: {
      high: { full: { n: 45, min: 80 }, groups: [
        { name: '문학', mpi: 1.5, areas: [ { id: 'k-ms', name: '현대시', tag: '운문' }, { id: 'k-gs', name: '고전시가', tag: '운문' },
          { id: 'k-mn', name: '현대소설', tag: '산문' }, { id: 'k-gn', name: '고전소설', tag: '산문' }, { id: 'k-ge', name: '극·수필', tag: '산문' } ] },
        { name: '독서', mpi: 2.0, areas: [ { id: 'k-rh', name: '인문·예술' }, { id: 'k-rs', name: '사회·문화' }, { id: 'k-rt', name: '과학·기술' }, { id: 'k-ri', name: '주제 통합' } ] },
        { name: '문법', mpi: 1.3, areas: [ { id: 'k-gp', name: '음운과 단어' }, { id: 'k-gq', name: '문장과 담화' }, { id: 'k-gr', name: '국어사와 규범' } ] },
        { name: '화법과 작문 · 매체', mpi: 1.4, areas: [ { id: 'k-sw', name: '화법과 작문' }, { id: 'k-md', name: '매체' } ] } ] },
      mid: { groups: [
        { name: '문학', mpi: 1.3, areas: [ { id: 'j-po', name: '시', tag: '운문' }, { id: 'j-no', name: '소설', tag: '산문' }, { id: 'j-es', name: '수필·극', tag: '산문' } ] },
        { name: '읽기', mpi: 1.6, areas: [ { id: 'j-ex', name: '설명하는 글' }, { id: 'j-ar', name: '주장하는 글' }, { id: 'j-md', name: '매체 자료' } ] },
        { name: '문법', mpi: 1.1, areas: [ { id: 'j-ph', name: '음운' }, { id: 'j-wd', name: '단어와 품사' }, { id: 'j-se', name: '문장' }, { id: 'j-hi', name: '한글과 국어 규범' } ] } ] } } },
    math: { name: '수학', bands: {
      // 고등: 교육과정(2022·2015)별 과목. 같은 단원은 같은 id(m-d2 = 미분)라 추천 구성이 양쪽에서 쓰인다
      high: { curricula: {
        '2022': [
          { name: '공통수학1', mpi: 3.2, areas: [ { id: 'm-a1', name: '다항식' }, { id: 'm-a2', name: '방정식과 부등식' }, { id: 'm-a3', name: '경우의 수' }, { id: 'm-a4', name: '행렬' } ] },
          { name: '공통수학2', mpi: 3.2, areas: [ { id: 'm-b1', name: '도형의 방정식' }, { id: 'm-b2', name: '집합과 명제' }, { id: 'm-b3', name: '함수와 그래프' } ] },
          { name: '대수', mpi: 3.5, areas: [ { id: 'm-c1', name: '지수함수와 로그함수' }, { id: 'm-c2', name: '삼각함수' }, { id: 'm-c3', name: '수열' } ] },
          { name: '미적분Ⅰ', mpi: 3.5, areas: [ { id: 'm-d1', name: '함수의 극한과 연속' }, { id: 'm-d2', name: '미분' }, { id: 'm-d3', name: '적분' } ] },
          { name: '미적분Ⅱ', mpi: 3.8, areas: [ { id: 'm-e1', name: '수열의 극한' }, { id: 'm-e2', name: '미분법' }, { id: 'm-e3', name: '적분법' } ] },
          { name: '확률과 통계', mpi: 3.3, areas: [ { id: 'm-f1', name: '경우의 수' }, { id: 'm-f2', name: '확률' }, { id: 'm-f3', name: '통계' } ] },
          { name: '기하', mpi: 3.5, areas: [ { id: 'm-g1', name: '이차곡선' }, { id: 'm-g2', name: '평면벡터' }, { id: 'm-g3', name: '공간도형과 공간좌표' } ] } ],
        '2015': [
          { name: '수학(상)', mpi: 3.2, areas: [ { id: 'm-h1', name: '다항식' }, { id: 'm-h2', name: '방정식과 부등식' }, { id: 'm-h3', name: '도형의 방정식' } ] },
          { name: '수학(하)', mpi: 3.2, areas: [ { id: 'm-i1', name: '집합과 명제' }, { id: 'm-i2', name: '함수' }, { id: 'm-i3', name: '경우의 수' } ] },
          { name: '수학Ⅰ', mpi: 3.5, areas: [ { id: 'm-c1', name: '지수함수와 로그함수' }, { id: 'm-c2', name: '삼각함수' }, { id: 'm-c3', name: '수열' } ] },
          { name: '수학Ⅱ', mpi: 3.5, areas: [ { id: 'm-d1', name: '함수의 극한과 연속' }, { id: 'm-d2', name: '미분' }, { id: 'm-d3', name: '적분' } ] },
          { name: '미적분', mpi: 3.8, areas: [ { id: 'm-e1', name: '수열의 극한' }, { id: 'm-e2', name: '미분법' }, { id: 'm-e3', name: '적분법' } ] },
          { name: '확률과 통계', mpi: 3.3, areas: [ { id: 'm-f1', name: '경우의 수' }, { id: 'm-f2', name: '확률' }, { id: 'm-f3', name: '통계' } ] },
          { name: '기하', mpi: 3.5, areas: [ { id: 'm-g1', name: '이차곡선' }, { id: 'm-g2', name: '평면벡터' }, { id: 'm-g3', name: '공간도형과 공간좌표' } ] } ] } },
      // 중등: 학년별 단원(2022 개정 기준). 그룹은 영역, 세부는 단원
      mid: { byGrade: {
        m1: [
          { name: '수와 연산', mpi: 2.2, areas: [ { id: 'n1-a1', name: '소인수분해' }, { id: 'n1-a2', name: '정수와 유리수' } ] },
          { name: '문자와 식', mpi: 2.4, areas: [ { id: 'n1-b1', name: '문자의 사용과 식의 계산' }, { id: 'n1-b2', name: '일차방정식' } ] },
          { name: '함수', mpi: 2.4, areas: [ { id: 'n1-c1', name: '좌표평면과 그래프' } ] },
          { name: '기하', mpi: 2.6, areas: [ { id: 'n1-d1', name: '기본 도형과 작도' }, { id: 'n1-d2', name: '평면도형의 성질' }, { id: 'n1-d3', name: '입체도형의 성질' } ] },
          { name: '확률과 통계', mpi: 2.2, areas: [ { id: 'n1-e1', name: '자료의 정리와 해석' } ] } ],
        m2: [
          { name: '수와 연산', mpi: 2.2, areas: [ { id: 'n2-a1', name: '유리수와 순환소수' } ] },
          { name: '문자와 식', mpi: 2.5, areas: [ { id: 'n2-b1', name: '식의 계산' }, { id: 'n2-b2', name: '일차부등식' }, { id: 'n2-b3', name: '연립일차방정식' } ] },
          { name: '함수', mpi: 2.6, areas: [ { id: 'n2-c1', name: '일차함수와 그래프' }, { id: 'n2-c2', name: '일차함수와 일차방정식' } ] },
          { name: '기하', mpi: 2.8, areas: [ { id: 'n2-d1', name: '삼각형의 성질' }, { id: 'n2-d2', name: '사각형의 성질' }, { id: 'n2-d3', name: '도형의 닮음' }, { id: 'n2-d4', name: '피타고라스 정리' } ] },
          { name: '확률과 통계', mpi: 2.3, areas: [ { id: 'n2-e1', name: '경우의 수와 확률' } ] } ],
        m3: [
          { name: '수와 연산', mpi: 2.3, areas: [ { id: 'n3-a1', name: '제곱근과 실수' } ] },
          { name: '문자와 식', mpi: 2.6, areas: [ { id: 'n3-b1', name: '다항식의 곱셈과 인수분해' }, { id: 'n3-b2', name: '이차방정식' } ] },
          { name: '함수', mpi: 2.8, areas: [ { id: 'n3-c1', name: '이차함수와 그래프' } ] },
          { name: '기하', mpi: 2.9, areas: [ { id: 'n3-d1', name: '삼각비' }, { id: 'n3-d2', name: '원의 성질' } ] },
          { name: '확률과 통계', mpi: 2.4, areas: [ { id: 'n3-e1', name: '대푯값과 산포도' }, { id: 'n3-e2', name: '상관관계' } ] } ] } } } }
  },
  // 추천 구성: 과목 → 묶음(고등은 교육과정, 중등은 학년) → 목록
  presets: {
    kor: { high: [ { name: '문학만', ids: ['k-ms','k-gs','k-mn','k-gn','k-ge'] }, { name: '운문만 (현대시 + 고전시가)', ids: ['k-ms','k-gs'] }, { name: '독서만', ids: ['k-rh','k-rs','k-rt','k-ri'] }, { name: '문법만', ids: ['k-gp','k-gq','k-gr'] }, { name: '국어 전 영역', all: true } ],
           mid:  [ { name: '문학만', ids: ['j-po','j-no','j-es'] }, { name: '읽기만', ids: ['j-ex','j-ar','j-md'] }, { name: '문법만', ids: ['j-ph','j-wd','j-se','j-hi'] }, { name: '국어 전체', all: true } ] },
    math: { '2022': [ { name: '공통수학1 전체', ids: ['m-a1','m-a2','m-a3','m-a4'] }, { name: '미적분Ⅰ 전체', ids: ['m-d1','m-d2','m-d3'] }, { name: '미적분Ⅰ 미분만', ids: ['m-d2'] }, { name: '대수 전체', ids: ['m-c1','m-c2','m-c3'] } ],
            '2015': [ { name: '수학Ⅰ 전체', ids: ['m-c1','m-c2','m-c3'] }, { name: '수학Ⅱ 미분만', ids: ['m-d2'] }, { name: '미적분 전체', ids: ['m-e1','m-e2','m-e3'] }, { name: '확률과 통계 전체', ids: ['m-f1','m-f2','m-f3'] } ],
            m1: [ { name: '1학기 전체 (수와 연산 · 문자와 식 · 함수)', ids: ['n1-a1','n1-a2','n1-b1','n1-b2','n1-c1'] }, { name: '일차방정식만', ids: ['n1-b2'] }, { name: '기하 전체', ids: ['n1-d1','n1-d2','n1-d3'] }, { name: '중1 전체', all: true } ],
            m2: [ { name: '문자와 식 전체', ids: ['n2-b1','n2-b2','n2-b3'] }, { name: '일차함수만', ids: ['n2-c1','n2-c2'] }, { name: '기하 전체', ids: ['n2-d1','n2-d2','n2-d3','n2-d4'] }, { name: '중2 전체', all: true } ],
            m3: [ { name: '인수분해 · 이차방정식', ids: ['n3-b1','n3-b2'] }, { name: '이차함수만', ids: ['n3-c1'] }, { name: '삼각비 · 원', ids: ['n3-d1','n3-d2'] }, { name: '중3 전체', all: true } ] }
  }
};

/* 카탈로그 조회 도우미: 학년·과목·교육과정으로 그룹(영역 묶음) 목록을 돌려준다 */
window.CAT = (function () {
  const C = window.CATALOG;
  const band = g => (C.grades[g] || C.grades[C.defaultGrade]).band;
  function groups(subj, grade, curr) {
    const b = C.subjects[subj].bands[band(grade)]; if (!b) return [];
    if (b.curricula) return b.curricula[curr || C.grades[grade].curr || '2022'] || [];
    if (b.byGrade) return b.byGrade[grade] || [];
    return b.groups || [];
  }
  function full(subj, grade) { const b = C.subjects[subj].bands[band(grade)]; return b && b.full || null; }
  function presets(subj, grade, curr) {
    const p = C.presets[subj]; if (!p) return [];
    if (band(grade) === 'mid') return p.mid || p[grade] || [];
    return p.high || p[curr || C.grades[grade].curr] || [];
  }
  const areas = (subj, grade, curr) => groups(subj, grade, curr).flatMap(g => g.areas.map(a => ({ ...a, group: g.name, mpi: g.mpi })));
  return { band, groups, full, presets, areas };
})();

/* 가격·시간·오차 계산 (설계기·가격 페이지·결제 페이지가 같이 쓴다) */
window.PRICING = (function () {
  const C = window.CATALOG;
  function itemPrice(subj, n) {           // 구간 누진 단가 합
    const unit = C.price.perItem[subj]; let sum = 0, prev = 0;
    for (const [upto, k] of C.price.tiers) { if (n <= prev) break; const cnt = Math.min(n, upto) - prev; sum += cnt * unit * k; prev = upto; }
    return Math.round(sum / 100) * 100;
  }
  const se = n => n ? Math.sqrt(0.25 / n) * 100 : 0;
  const total = (subj, n) => n ? C.price.base + itemPrice(subj, n) : 0;
  const aiCost = (n, model) => n ? n * C.aiCost[model || 'sonnet'] + C.aiCost.report : 0;
  // 설계 사양(spec) → 문항 수·시간·가격. spec = {grade, subj, curr, level, difficulty, areas:[id…]}
  function quote(spec) {
    const all = window.CAT.areas(spec.subj, spec.grade, spec.curr), areas = all.filter(a => spec.areas.includes(a.id));
    const k = C.levels[spec.level].n[spec.subj], fullCfg = window.CAT.full(spec.subj, spec.grade);
    const isFull = !!fullCfg && areas.length > 0 && areas.length === all.length, tf = (C.difficulty[spec.difficulty] || C.difficulty.standard).time;
    let n = areas.length * k, min = Math.round(areas.reduce((s, a) => s + k * a.mpi, 0) * tf);
    if (isFull) { n = fullCfg.n; min = Math.round(fullCfg.min * tf); }
    return { areas, n, min, price: areas.length ? total(spec.subj, n) : 0, isFull, perLeaf: k, seLeaf: se(isFull ? Math.round(fullCfg.n / areas.length) : k), seAll: se(n), ai: aiCost(n) };
  }
  return { itemPrice, se, total, aiCost, quote };
})();

/* 대표 가격표 행(홈·가격 페이지 공용). spec은 PRICING.quote 입력 */
window.PRICE_ROWS = [
  { name: '현대시만', spec: { grade: 'h1', subj: 'kor', level: 'explore', difficulty: 'standard', areas: ['k-ms'] } },
  { name: '현대시만', spec: { grade: 'h1', subj: 'kor', level: 'standard', difficulty: 'standard', areas: ['k-ms'] }, home: true },
  { name: '현대시만', spec: { grade: 'h1', subj: 'kor', level: 'precise', difficulty: 'standard', areas: ['k-ms'] }, home: true },
  { name: '운문만 (현대시 + 고전시가)', spec: { grade: 'h1', subj: 'kor', level: 'standard', difficulty: 'standard', areas: ['k-ms', 'k-gs'] }, home: true, hi: true },
  { name: '문학 전체 (세부 5개)', spec: { grade: 'h1', subj: 'kor', level: 'standard', difficulty: 'standard', areas: ['k-ms', 'k-gs', 'k-mn', 'k-gn', 'k-ge'] }, home: true },
  { name: '독서 전체 (세부 4개)', spec: { grade: 'h1', subj: 'kor', level: 'standard', difficulty: 'standard', areas: ['k-rh', 'k-rs', 'k-rt', 'k-ri'] } },
  { name: '국어 전 영역 (수능형 45문항)', spec: { grade: 'h1', subj: 'kor', level: 'standard', difficulty: 'standard', areas: ['k-ms','k-gs','k-mn','k-gn','k-ge','k-rh','k-rs','k-rt','k-ri','k-gp','k-gq','k-gr','k-sw','k-md'] }, home: true },
  { name: '중2 일차함수만', spec: { grade: 'm2', subj: 'math', level: 'standard', difficulty: 'standard', areas: ['n2-c1', 'n2-c2'] }, home: true },
  { name: '미적분Ⅰ 미분만', spec: { grade: 'h2', subj: 'math', curr: '2022', level: 'standard', difficulty: 'standard', areas: ['m-d2'] }, home: true },
  { name: '미적분Ⅰ 미분만', spec: { grade: 'h2', subj: 'math', curr: '2022', level: 'precise', difficulty: 'standard', areas: ['m-d2'] } },
  { name: '미적분Ⅰ 전체 (세부 3개)', spec: { grade: 'h2', subj: 'math', curr: '2022', level: 'standard', difficulty: 'standard', areas: ['m-d1', 'm-d2', 'm-d3'] }, home: true },
  { name: '공통수학1 전체 (세부 4개)', spec: { grade: 'h1', subj: 'math', curr: '2022', level: 'standard', difficulty: 'standard', areas: ['m-a1', 'm-a2', 'm-a3', 'm-a4'] }, home: true }
];
