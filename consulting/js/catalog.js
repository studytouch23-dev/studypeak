/* ═══ 카탈로그: 영역·문항 수·시간·가격·AI 비용은 전부 여기서만 고친다 ═══ */
window.CATALOG = {
  formUrl: '',                 // 진단 신청 폼(구글 폼) 주소. 비어 있으면 '요약 복사' 대화상자
  consultUrl: '',              // 컨설팅 신청 폼. 비어 있으면 formUrl, 그것도 없으면 대화상자
  fx: 1400,                    // 원/달러 가정 (AI 비용 환산용)
  // 측정 정밀도: 세부 영역 하나당 문항 수. 표준오차(±%p) = sqrt(0.25/n)*100
  levels: {
    explore:  { name: '탐색', desc: '경향만 봅니다',            n: { kor: 8,  eng: 8,  math: 6 } },
    standard: { name: '표준', desc: '세부 영역별 수준을 나눕니다', n: { kor: 12, eng: 12, math: 10 } },
    precise:  { name: '정밀', desc: '세부 영역 하나를 단독 판정', n: { kor: 20, eng: 20, math: 16 } }
  },
  defaultLevel: 'standard',
  // 가격: 기본료 + 문항당 단가(과목별) × 문항 수. 문항이 많을수록 단가가 내려간다(구간 누진)
  price: { base: 3000, perItem: { kor: 700, eng: 600, math: 900 }, tiers: [[24, 1], [48, .85], [Infinity, .7]] },
  // AI 비용(원/문항): 생성 1회 + 검증 1회. Claude Opus 5.5 $4/$20, Sonnet 5.5 $2/$10 per 1M tokens, 1,400원/$ 가정
  aiCost: { opus: 120, sonnet: 60, report: 130 },
  consult: { sub: { name: '세부 영역 컨설팅', price: 79000, min: 40 }, full: { name: '통합 컨설팅', price: 190000, min: 90 } },
  subjects: {
    kor: { name: '국어', full: { n: 45, min: 80 }, groups: [
      { name: '문학', mpi: 1.5, areas: [ { id: 'k-ms', name: '현대시', tag: '운문' }, { id: 'k-gs', name: '고전시가', tag: '운문' },
        { id: 'k-mn', name: '현대소설', tag: '산문' }, { id: 'k-gn', name: '고전소설', tag: '산문' }, { id: 'k-ge', name: '극·수필', tag: '산문' } ] },
      { name: '독서', mpi: 2.0, areas: [ { id: 'k-rh', name: '인문·예술' }, { id: 'k-rs', name: '사회·문화' }, { id: 'k-rt', name: '과학·기술' }, { id: 'k-ri', name: '주제 통합' } ] },
      { name: '문법', mpi: 1.3, areas: [ { id: 'k-gp', name: '음운과 단어' }, { id: 'k-gq', name: '문장과 담화' }, { id: 'k-gr', name: '국어사와 규범' } ] },
      { name: '화법과 작문 · 매체', mpi: 1.4, areas: [ { id: 'k-sw', name: '화법과 작문' }, { id: 'k-md', name: '매체' } ] } ] },
    eng: { name: '영어', full: { n: 45, min: 70 }, note: '영어 영역 구성은 담당 선생님 확인 후 확정합니다.', groups: [
      { name: '어휘 · 어법', mpi: 1.2, areas: [ { id: 'e-vc', name: '어휘' }, { id: 'e-gr', name: '어법' } ] },
      { name: '독해', mpi: 1.6, areas: [ { id: 'e-mi', name: '대의 파악 (주제·요지·제목)' }, { id: 'e-dt', name: '세부 정보 (일치·도표)' },
        { id: 'e-bl', name: '빈칸 추론', tag: '간접 쓰기' }, { id: 'e-or', name: '순서·삽입', tag: '간접 쓰기' }, { id: 'e-sm', name: '요약·함축 의미' }, { id: 'e-lg', name: '장문 독해' } ] },
      { name: '듣기', mpi: 1.5, areas: [ { id: 'e-ls', name: '듣기 (선택)' } ] } ] },
    math: { name: '수학', curricula: {
      '2022': [
        { name: '중등 수학', mpi: 2.5, areas: [ { id: 'm-j1', name: '수와 연산' }, { id: 'm-j2', name: '문자와 식' }, { id: 'm-j3', name: '함수' }, { id: 'm-j4', name: '기하' }, { id: 'm-j5', name: '확률과 통계' } ] },
        { name: '공통수학1', mpi: 3.2, areas: [ { id: 'm-a1', name: '다항식' }, { id: 'm-a2', name: '방정식과 부등식' }, { id: 'm-a3', name: '경우의 수' }, { id: 'm-a4', name: '행렬' } ] },
        { name: '공통수학2', mpi: 3.2, areas: [ { id: 'm-b1', name: '도형의 방정식' }, { id: 'm-b2', name: '집합과 명제' }, { id: 'm-b3', name: '함수와 그래프' } ] },
        { name: '대수', mpi: 3.5, areas: [ { id: 'm-c1', name: '지수함수와 로그함수' }, { id: 'm-c2', name: '삼각함수' }, { id: 'm-c3', name: '수열' } ] },
        { name: '미적분Ⅰ', mpi: 3.5, areas: [ { id: 'm-d1', name: '함수의 극한과 연속' }, { id: 'm-d2', name: '미분' }, { id: 'm-d3', name: '적분' } ] },
        { name: '미적분Ⅱ', mpi: 3.8, areas: [ { id: 'm-e1', name: '수열의 극한' }, { id: 'm-e2', name: '미분법' }, { id: 'm-e3', name: '적분법' } ] },
        { name: '확률과 통계', mpi: 3.3, areas: [ { id: 'm-f1', name: '경우의 수' }, { id: 'm-f2', name: '확률' }, { id: 'm-f3', name: '통계' } ] },
        { name: '기하', mpi: 3.5, areas: [ { id: 'm-g1', name: '이차곡선' }, { id: 'm-g2', name: '평면벡터' }, { id: 'm-g3', name: '공간도형과 공간좌표' } ] } ],
      '2015': [
        { name: '중등 수학', mpi: 2.5, areas: [ { id: 'm-j1', name: '수와 연산' }, { id: 'm-j2', name: '문자와 식' }, { id: 'm-j3', name: '함수' }, { id: 'm-j4', name: '기하' }, { id: 'm-j5', name: '확률과 통계' } ] },
        { name: '수학(상)', mpi: 3.2, areas: [ { id: 'm-h1', name: '다항식' }, { id: 'm-h2', name: '방정식과 부등식' }, { id: 'm-h3', name: '도형의 방정식' } ] },
        { name: '수학(하)', mpi: 3.2, areas: [ { id: 'm-i1', name: '집합과 명제' }, { id: 'm-i2', name: '함수' }, { id: 'm-i3', name: '경우의 수' } ] },
        { name: '수학Ⅰ', mpi: 3.5, areas: [ { id: 'm-c1', name: '지수함수와 로그함수' }, { id: 'm-c2', name: '삼각함수' }, { id: 'm-c3', name: '수열' } ] },
        { name: '수학Ⅱ', mpi: 3.5, areas: [ { id: 'm-d1', name: '함수의 극한과 연속' }, { id: 'm-d2', name: '미분' }, { id: 'm-d3', name: '적분' } ] },
        { name: '미적분', mpi: 3.8, areas: [ { id: 'm-e1', name: '수열의 극한' }, { id: 'm-e2', name: '미분법' }, { id: 'm-e3', name: '적분법' } ] },
        { name: '확률과 통계', mpi: 3.3, areas: [ { id: 'm-f1', name: '경우의 수' }, { id: 'm-f2', name: '확률' }, { id: 'm-f3', name: '통계' } ] },
        { name: '기하', mpi: 3.5, areas: [ { id: 'm-g1', name: '이차곡선' }, { id: 'm-g2', name: '평면벡터' }, { id: 'm-g3', name: '공간도형과 공간좌표' } ] } ] } }
  },
  presets: {
    kor: [ { name: '문학만', ids: ['k-ms','k-gs','k-mn','k-gn','k-ge'] }, { name: '운문만 (현대시 + 고전시가)', ids: ['k-ms','k-gs'] }, { name: '독서만', ids: ['k-rh','k-rs','k-rt','k-ri'] }, { name: '문법만', ids: ['k-gp','k-gq','k-gr'] }, { name: '국어 전 영역', all: true } ],
    eng: [ { name: '독해 전체', ids: ['e-mi','e-dt','e-bl','e-or','e-sm','e-lg'] }, { name: '빈칸 · 순서 · 삽입만', ids: ['e-bl','e-or'] }, { name: '어휘 + 어법', ids: ['e-vc','e-gr'] }, { name: '영어 전 영역', all: true } ],
    math: { '2022': [ { name: '공통수학1 전체', ids: ['m-a1','m-a2','m-a3','m-a4'] }, { name: '미적분Ⅰ 전체', ids: ['m-d1','m-d2','m-d3'] }, { name: '미적분Ⅰ 미분만', ids: ['m-d2'] }, { name: '대수 전체', ids: ['m-c1','m-c2','m-c3'] } ],
             '2015': [ { name: '수학Ⅰ 전체', ids: ['m-c1','m-c2','m-c3'] }, { name: '수학Ⅱ 미분만', ids: ['m-d2'] }, { name: '미적분 전체', ids: ['m-e1','m-e2','m-e3'] }, { name: '확률과 통계 전체', ids: ['m-f1','m-f2','m-f3'] } ] }
  }
};

/* 가격·시간·오차 계산 (설계기와 가격 페이지가 같이 쓴다) */
window.PRICING = (function () {
  const C = window.CATALOG;
  function itemPrice(subj, n) {           // 구간 누진 단가 합
    const unit = C.price.perItem[subj]; let sum = 0, prev = 0;
    for (const [upto, k] of C.price.tiers) { if (n <= prev) break; const cnt = Math.min(n, upto) - prev; sum += cnt * unit * k; prev = upto; }
    return Math.round(sum / 100) * 100;
  }
  const se = n => n ? Math.sqrt(0.25 / n) * 100 : 0;                  // 표준오차 (%p)
  const total = (subj, n) => n ? C.price.base + itemPrice(subj, n) : 0;
  const aiCost = (n, model) => n ? n * C.aiCost[model || 'opus'] + C.aiCost.report : 0;
  return { itemPrice, se, total, aiCost };
})();
