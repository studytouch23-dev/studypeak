---
name: consulting-dev
description: 스터디피크 진단 컨설팅 사이트(consulting/) 개발 가이드. 설계기·정밀도·가격·AI 비용·신청 폼·샘플 차트·로그인·하위 페이지를 고치거나 늘릴 때 먼저 읽는다. 파일 지도, 카탈로그 구조, 계산 규칙, 디자인 토큰, 테스트(smoke86) 실행법, 하지 말 것.
---

# 진단 컨설팅 사이트 개발 가이드

`consulting/` 폴더, 정적 파일 여섯 쪽(`index about measure pricing login policy`) + `css/site.css` + `js/{catalog,builder,charts,site}.js`. 빌드 없음.
외부 의존성은 Pretendard·Paperlogy CDN(jsdelivr)과 `login.html`의 supabase-js뿐. 과목은 국어·수학(영어는 카탈로그에 없고, 넣으면 탭이 자동 생성). 기획·점검표·가격 근거는 `consulting/PLAN.md`를 먼저 읽을 것.

## 파일 지도

| 파일 | 내용 |
|---|---|
| `js/catalog.js` | **내용은 전부 여기서만 고친다.** `window.CATALOG = { formUrl, consultUrl, fx, levels{explore,standard,precise → n{kor,math}}, price{base, perItem, tiers}, aiCost{opus,sonnet,report}, consult{sub,full}, subjects{kor,math}, presets }` 와 계산 함수 `window.PRICING = { itemPrice(subj,n), se(n), total(subj,n), aiCost(n,model) }` |
| `js/builder.js` | 설계기. `state{subj,curr,level,sel}` → `render()` → `#tabs #level #presets #groups #curr-wrap #sel #k-n #k-min #k-price #acc`. 정밀도 토글 `.lvl`은 `.hl`(먹색 배경)을 `moveHl()`로 미끄러뜨린다(창 크기 바뀌면 다시 계산). 신청 `#apply-btn`(폼 주소 있으면 복사+새 창, 없으면 `#apply-dialog`), `[data-consult]`, `[data-consult-price]`. `window.BUILDER` 노출 |
| `js/charts.js` | `SAMPLE` 데이터 → `heroChart/matrixChart/timeChart/confChart` SVG. `#hero-chart #matrix-chart #time-chart #conf-chart`가 있으면 자동 그림. 매트릭스 칸 `.pop`, 시간 막대 `.growy`, 확신도 막대 `.grow`에 `--i`로 순서를 준다 |
| `js/site.js` | 머리말·바닥글 주입(`header.site`, `footer.site`), `.rv`/`.grow-host`/`[data-count]` 등장 모션(IntersectionObserver, 한 번만), 히어로 제목 줄 나누기(`.ln` + `up`), `[data-count]` 카운트업(0.9s, `data-prefix`/`data-suffix`), `.hero .rep` 마우스 기울임(hover:hover + pointer:fine에서만), 햄버거 `.burger`/`.mnav` |
| `css/site.css` | 토큰(`--blue --navy --ink --bg2 …`), `.btn.pri/.sec/.ghost`, 모션 `.rv .grow .growy .pop .dots i.on .hero h1 .ln .step::before`(+ reduced-motion 해제), 설계기(`.lvl .hl`), `table.pt`, `.plan`, `.faq`, `.auth` |
| `index.html` | 홈. 인라인 스크립트가 `CATALOG.presets`로 `#price-table`을, 정밀도 점 격자 `.dots`를 채운다 |
| `measure.html` / `pricing.html` | 인라인 스크립트가 `CATALOG`로 `#tree`, `#price-table #se-table #ai-table #c-sub #c-full`을 채운다 |
| `login.html` | Supabase(수학 랩과 같은 프로젝트) `signInWithPassword` / `signInWithOtp`. 키는 공개 키(RLS). 로그인 뒤 화면은 아직 없음 |

## 계산 규칙 (`builder.js summary()` + `PRICING`)

- 영역당 문항 = `levels[level].n[subj]`, 시간 = 문항 × 과목별 분/문항(`subjects[x].groups[].mpi`).
- 한 과목의 영역을 **모두** 고르면 `subjects[x].full`(국어 45/80)로 바꿈. 수학은 `full` 없음.
- 응시료 `PRICING.total(subj, n)` = `base + Σ perItem[subj] × 구간 배수`(1~24 ×1, 25~48 ×0.85, 49+ ×0.7), 100원 반올림. 영역이 없으면 0, 버튼 잠김.
- 오차 `PRICING.se(n)` = `sqrt(0.25/n) × 100`(%p). 영역당 오차로 "단독 판정(≤11.5) / 수준 구분(≤15) / 경향 파악" 태그.
- AI 비용 `PRICING.aiCost(n, 'opus'|'sonnet')` = `n × aiCost[model] + aiCost.report`. 가격 페이지 AI 비용표가 이걸로 비중(%)을 계산.
- 수학은 `curricula['2022'|'2015']`로 과목 이름이 바뀐다. 같은 단원은 같은 `id`(`m-d2` = 미분)라 추천 구성이 양쪽에서 쓰인다.

## 디자인 규칙 (어기면 페이지 톤이 깨짐)

- 강조색은 블루(`--blue`) 하나. 황색(`--amber`)은 차트의 "기준 초과"에만. 리포트 면은 네이비(`.rep`, `.cell.dark`, `.plan.hi`).
- 글꼴: 제목·큰 숫자 `var(--display)`(Paperlogy, jsdelivr `fonts-archive/Paperlogy`, 11,172자 전부 있음), 본문 `var(--font)`(Pretendard). Paperlogy는 둥근 기하 고딕이라 제목 자간은 -0.02em까지만(더 좁히면 글자가 붙는다). 이전 후보 Wanted Sans와의 비교는 PLAN.md 5절. `h1 h2 h3 .big .se .kv b .pr .won`이 display. 숫자엔 `.num`.
- 보이는 글에 줄표(— –) 금지, 섹션 라벨(작은 대문자 eyebrow) 금지, 세 칸 똑같은 카드 금지, 제목 한 단어만 색 강조 금지, 버튼 뒤 화살표(`.arrow`) 금지, 순서 없는 내용에 01~04 번호 금지. 테스트가 줄표·화살표를 검사한다.
- 모션은 CSS만(`.rv`, `.grow`, 카운트업, `:active` scale). 호버 효과는 `@media (hover:hover)` 안에만. 스크롤 리스너 추가 금지. 새 섹션에는 `class="rv"`(필요하면 `style="--i:n"`)만 붙이면 된다.
- v0.4 모션 부품(출처는 PLAN.md 9절 awwwards 표): 숫자 카운트업은 `<span data-count="68" data-prefix="±" data-suffix="%">68</span>`(HTML 안 글자는 최종값, JS 없이도 읽힘). 차트 요소는 `.pop`(칸, 투명도) `.growy`(세로 막대, scaleY) `.grow`(가로 막대) + `style="--i:n"`으로 순서. 절차 선은 `.step` 자체가 `::before`로 그리므로 `.step`에 윗선 테두리를 넣지 말 것. 모든 모션은 한 번만, 0.9초 안, 이징 `var(--out)`. 커서 효과·마키·가로 스크롤·전체 화면 전환은 넣지 않는다.
- 새 모션을 더할 때는 `@media (prefers-reduced-motion:reduce)` 블록에 그 클래스의 `opacity:1;transform:none;transition:none`도 같이 넣을 것(빠지면 움직임 줄이기 사용자와 테스트 캡처에서 빈 칸이 된다).
- 숫자는 전부 `CATALOG`/`SAMPLE`에서 온다. HTML에 금액·문항 수를 직접 적지 말 것.
- 가짜 화면 캡처 금지. 리포트 미리보기는 데이터에서 그린 SVG.
- 대상은 학생·학부모. 강사·원장용 문구를 섞지 않는다.
- `[hidden]{display:none!important}`가 있다. 숨김은 `hidden` 속성으로.

## 테스트 (커밋 전 필수)

```bash
cd tests && node smoke86.js            # 이 사이트만 (SHOT_DIR=<폴더> 주면 캡처 저장)
cd tests && node run-all.js            # 전체 회귀
```
`smoke86`은 `tools/_common.js`의 `serveRepo`로 저장소를 서빙해 홈 설계기 계산값(운문만 표준 24문항 36분 19,800원, 정밀 40문항 29,300원, 문학만 60/90/40,000, 전 영역 45/80/32,300, 미적분Ⅰ 미분만 10/35/12,000, 미적분Ⅰ 전체 30/105/29,200)과 과목 탭이 국어·수학뿐인지, 영어 언급이 없는지,
하위 다섯 쪽의 머리말·바닥글·내용, 로그인 검증 문구, 모바일 390px 넘침, 모션 최종 상태(카운트업 결과값·매트릭스 20칸·막대 12개·절차 4단·토글 배경 폭)를 검사한다. `CATALOG` 숫자를 바꾸면 기대값도 같이 바꿀 것.
샌드박스에서 CDN이 막혀 글꼴은 대체 글꼴, 로그인 링크 요청은 "구성요소를 불러오지 못했습니다"가 정상.

## 자주 하는 작업

- **가격 바꾸기**: `CATALOG.price`/`levels`/`consult`/`aiCost` → smoke86 기대값 → PLAN.md 1·3절.
- **폼 연결**: `CATALOG.formUrl`, `consultUrl`. 폼에 "희망 영역(붙여 넣기)" 긴 글 칸.
- **영역 추가**: 과목 `groups[].areas[]`에 `{id,name,tag}`. `id`는 접두(`k-`,`e-`,`m-`) + 짧은 영문. 추천 구성은 `presets[subj]`에 `{name, areas:[id…], curr?}`.
- **사업자 정보**: `js/site.js` 바닥글 `.legal` 문자열.
- **실제 리포트로 교체**: `SAMPLE` 값을 바꾸고 캡션 "샘플 데이터"를 "○○○ 학생 실제 결과(동의 받음)"로.
