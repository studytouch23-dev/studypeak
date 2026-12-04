---
name: consulting-dev
description: 스터디피크 진단 컨설팅 페이지(consulting/index.html) 개발 가이드. 영역별 진단 설계기·가격·신청 폼·리포트 샘플 차트를 고치거나 늘릴 때 먼저 읽는다. 카탈로그 구조, 계산 규칙, 디자인 토큰, 테스트(smoke86) 실행법, 하지 말 것.
---

# 진단 컨설팅 페이지 개발 가이드

`consulting/index.html` 한 파일(CSS+HTML+JS, ~46KB). 외부 의존성은 Pretendard CDN(jsdelivr)만. 빌드 없음.
기획·점검표·레퍼런스는 `consulting/PLAN.md`를 먼저 읽을 것.

## 코드 지도 (파일 안 `/* ═══ 섹션명 ═══ */` 주석으로 검색)

| 섹션 | 내용 |
|---|---|
| 토큰(`:root`) | 종이색·먹색·퍼플(강조 하나)·리포트 면(딥 그린+골드). 메인 `index.html` 토큰과 같은 값 |
| `CATALOG` | **내용은 전부 여기서만 고친다**: `formUrl`/`consultUrl`(신청 폼), `price`(기본료·문항당·정밀 배수), `consult`(두 상품), `subjects`(과목 → 그룹 → 영역 `{id,name,n,min,tag}`), `presets`(추천 구성) |
| 설계기 | `state{subj,curr,sel,deep}` · `groupsOf/areasOf/presetsOf` · `renderTabs/renderPresets/renderGroups/renderSummary` · `summary()`(계산) · `summaryText()`(복사 문구) |
| 신청 | `#apply-btn`: 폼 주소가 있으면 요약 복사 후 새 창, 없으면 `<dialog>`에 요약 표시. 컨설팅 버튼 `[data-consult]`도 같은 흐름 |
| 샘플 차트 | `SAMPLE` 데이터 → `heroChart/matrixChart/timeChart/confChart`가 SVG 문자열 생성. 전부 "샘플 데이터" 캡션 유지 |

## 계산 규칙 (`summary()`)

- 문항·시간 = 선택 영역 합. `deep`이면 둘 다 `price.deepMul`(1.6)배 후 반올림.
- 한 과목의 영역을 **모두** 고르면 `subjects[x].full`(수능형 45/80 등)로 바꿈. 수학은 `full` 없음(과목이 여러 개라서).
- 응시료 = `base + perItem × n`. 영역이 없으면 0, 버튼 잠김.
- 수학은 `curricula['2022'|'2015']`로 과목 이름이 바뀐다. 같은 단원은 같은 `id`(`m-d2` = 미분)라 추천 구성이 양쪽에서 쓰인다.

## 디자인 규칙 (어기면 페이지 톤이 깨짐)

- 강조색은 퍼플 하나. 골드는 리포트 면(`.rep`, `.cell.dark`) 안에서만.
- 보이는 글에 줄표(— –) 금지, 섹션 라벨(작은 대문자 eyebrow) 금지, 세 칸 똑같은 카드 금지. 테스트가 줄표를 검사한다.
- 숫자는 전부 `CATALOG`/`SAMPLE`에서 오고, 확정 전 금액은 "예시" 배지와 함께만 보인다.
- 가짜 화면 캡처 넣지 말 것. 리포트 미리보기는 데이터에서 그린 SVG여야 한다.
- 메인 사이트와 다른 대상(학생·학부모)이므로 강사·원장용 문구를 섞지 않는다.

## 테스트 (커밋 전 필수)

```bash
cd tests && node smoke86.js            # 이 페이지만
cd tests && node run-all.js            # 전체 회귀
```
`smoke86`은 `tools/_common.js`의 `serveRepo`로 저장소를 서빙해 `/consulting/`을 열고, 설계기 계산값(문학만 25문항 41분 26,500원 등)을 숫자로 검사한다.
`CATALOG` 숫자를 바꾸면 테스트의 기대값도 같이 바꿀 것. 화면 캡처는 `SHOT_DIR=<폴더>` 환경변수로 저장 위치 지정.
샌드박스에서 CDN이 막혀 글꼴만 대체 글꼴로 뜬다(오류 아님).

## 자주 하는 작업

- **가격 바꾸기**: `CATALOG.price`, `CATALOG.consult` → smoke86 기대값 갱신 → PLAN.md 1번 표 갱신.
- **폼 연결**: `CATALOG.formUrl`에 구글 폼 주소. 폼에 "희망 영역(붙여 넣기)" 긴 글 칸을 만들어 둘 것.
- **영역 추가**: 해당 과목 `groups[].areas[]`에 `{id,name,n,min}` 추가. `id`는 과목 접두(`k-`,`e-`,`m-`) + 짧은 영문. 추천 구성이 그 영역을 쓰면 `presets`에도.
- **실제 리포트로 교체**: `SAMPLE` 값을 바꾸고 캡션의 "샘플 데이터"를 "○○○ 학생 실제 결과(동의 받음)"로.
