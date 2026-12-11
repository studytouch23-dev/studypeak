---
name: hwpx-format
description: HWPX(한글 OWPML) 파일 생성·파싱과 한글 수식 스크립트↔LaTeX 변환 레퍼런스. HWPX 내보내기/가져오기, 수식 깨짐, 이미지 임베드, 한글 파일 관련 작업 시 읽는다. 검증된 최소 구조라 다시 리버스엔지니어링하지 말 것.
---

# HWPX / 한글 수식 레퍼런스

> **모의고사(수능 양식) 조판**: 같은 폴더의 `mockexam-spec.md`가 사용자 제공 실측 스펙(A3 2단,
> 쪽당 4문항 고정 슬롯, 서식 수치, 넘침 처리)의 원본이다. 모의고사 출력 수정 시 반드시 먼저 읽을 것.
> 구현은 lab/index.html의 `downloadMockExam()`/`buildMockSections()` 계열(검증 테스트: scratchpad smoke12.js 패턴).
> - 슬롯 = 테두리 없는 1×1 `hp:tbl`(treatAsChar, 줄간격 100% 문단에 담음). 요소 순서는 실파일 그대로:
>   `tbl > sz > pos > outMargin > inMargin > tr > tc(> subList > p… > cellAddr > cellSpan > cellSz > cellMargin)`.
>   `cellSz`/`sz` 높이는 '최소 높이'라 내용이 넘치면 늘어난다(§9 사전 추정으로 방지).
> - 머리말 = 첫 문단 첫 run에 `secPr` + `<hp:ctrl><hp:colPr…(hp:colLine 자식)></hp:ctrl>` +
>   `<hp:ctrl><hp:header applyPageType="BOTH"><hp:subList>문단들</hp:subList></hp:header></hp:ctrl>` 순.
> - 단 나누기/쪽 나누기는 빈 문단이 아니라 **다음 슬롯 문단의** `columnBreak="1"`/`pageBreak="1"` 속성으로.
> - 모의고사 전용 header.xml은 `mockHeaderXML()`(charPr 0~7, paraPr 0~6, borderFill 3=아래선 0.4mm, 4=사방 0.12mm).
>   수식 크기는 전역 `EQ_BASE`(기본 1000, 모의고사 1100)로 바꾸고 **finally에서 복원**할 것.
> - **내어쓰기(번호 문단)**: 한글은 `left=0 + intent=음수`로 저장한다(실파일 확인).
>   `left=1130 + intent=-1130`처럼 쓰면 첫 줄이 left만큼 밀린다 — 첫 줄은 left 위치, 이후 줄은 |intent| 위치.
> - 문항 이미지는 `hwpxImageParas`가 `trimImageWhite()`로 흰 여백을 자르고 내용 없는 이미지는 버린다
>   (AI 변환이 남긴 크롭 여백·빈 이미지 대책). 넘침 추정(`mockEstimateHU`)도 트리밍 후 크기 기준.
> - **조건 상자**: question 안의 `[박스]`…`[/박스]` 줄, 또는 연속된 `(가)(나)…` 줄을 `splitBoxBlocks()`가
>   상자 블록으로 분리 → 출력 시 `hwpxBoxP()`(테두리 1×1 표, 일반=borderFill 3 / 모의고사=4, 안여백 1130/850).
> - **그림 위치**: question 안의 `[그림]` 줄(IMG_SLOT_RE, "(그림: …)"도 인식)이 그림 삽입 자리 —
>   일반·모의고사·인쇄 조립이 그 자리(상자 안 포함)에 이미지를 소비식으로 넣고, 남은 그림은 질문 뒤에 붙인다.
>   AI 프롬프트가 상자를 [박스] 마커로 표시하게 지시함. 미리보기에선 `stripBoxMarks()`로 마커 숨김.

lab/index.html의 구현은 실제 한컴오피스에서 열리는 것이 사용자 확인됨. 구조 변경 금지,
확장만 할 것.

## HWPX = ZIP (mimetype은 비압축 STORE, 첫 엔트리)

```
mimetype                  "application/hwp+zip" (STORE)
version.xml               hv:HCFVersion, tagetApplication(오타 아님, 스펙임)
settings.xml              ha:HWPApplicationSetting + CaretPosition
META-INF/container.xml    rootfile → Contents/content.hpf (application/hwpml-package+xml)
META-INF/manifest.xml     odf:manifest — BinData 포함 전 파일 나열
Contents/content.hpf      opf:package — manifest(item: header/section0/settings/BinData,
                          이미지엔 isEmbeded="1") + spine
Contents/header.xml       hh:head — fontfaces(7개 lang, 함초롬바탕), borderFills(2),
                          charProperties(0:본문/1:굵게/2:제목1600), tabPr, paraPr(0:JUSTIFY/1:CENTER), styles
Contents/section0.xml     hs:sec — 첫 문단의 run에 secPr(+colPr) 필수
BinData/imageN.jpg        이미지 (registerHwpxBin)
```

네임스페이스: `http://www.hancom.co.kr/hwpml/2011/{section|paragraph|core|head}` (hs/hp/hc/hh).

## 핵심 요소

- 문단: `<hp:p paraPrIDRef styleIDRef pageBreak columnBreak merged>` > `<hp:run charPrIDRef>` >
  `<hp:t>텍스트</hp:t>`. 생성은 `hwpxP()`/`hwpxRuns()` — `$...$` 구간을 수식 run으로 분리.
- 수식: `<hp:equation ... version="Equation Version 60" baseLine="65" baseUnit="1000"
  lineMode="CHAR" font="HYhwpEQ">` + `<hp:sz width h>` + `<hp:pos treatAsChar="1" .../>`
  + `<hp:script>한글수식스크립트</hp:script>`.
  **sz를 작게 잡으면 뒤 글자와 겹친다** → `eqMeasure()`가 분수/첨자/극한 구조를 재귀 측정
  (10pt 기준: 라틴 520, 한글 1050 hwpunit/자, 분수=max(분자,분모)+500, 첨자 62%).
- 그림: `<hp:pic>` (orgSz/curSz/renderingInfo/`<hc:img binaryItemIDRef>`/imgRect/imgClip/
  imgDim/sz/pos/outMargin) — `hwpxPic()`. px→hwpunit: 스케일2 크롭 기준 ×50, 본문 최대폭 42000.
  **크기 두 가지를 섞지 말 것**: 놓이는 크기(orgSz·curSz·imgRect·sz) = 화면에 보일 크기(hwpunit, 크롭 px×50×배율),
  그림 자체의 크기(`imgClip` right/bottom·`imgDim`) = **그림 파일 픽셀 × 75**(96dpi 기준 1px = 75 hwpunit) — `hwpxPic(binId, w, h, pxW, pxH)`.
  imgClip 을 놓이는 크기로 적으면 HWPX 는 멀쩡해 보여도 HWP(rhwp 변환 → 그림 레코드의 자르기 범위)에서는 그림의 왼쪽 위 일부만
  확대되어 보인다(자르기 범위 < 그림). 확인: `tests/smoke96.js` 가 .hwp 의 SHAPE_COMPONENT_PICTURE 레코드를 직접 읽는다.
- 단위: 1 hwpunit = 1/7200 inch. A4 = 59528×84188, 본문폭(여백 8504×2 제외) ≈ 42520.

## 한글 수식 스크립트 ↔ LaTeX

한글 수식은 **대소문자 무관 토큰**과 간격문자 **백틱(`)**, 공백 토큰 `~`을 쓴다.

| 한글 스크립트 | LaTeX | 주의 |
|---|---|---|
| `{A} over {B}` | `\dfrac{A}{B}` | 중괄호 중첩 → 균형 파서 필수 (`convHwpOver`) |
| `sqrt {A}` | `\sqrt{A}` | 중괄호 없는 `\sqrt2`·`\frac12`도 `readTexArg`가 한 토큰을 인수로 잡음 |
| `~` (보통 간격)·`` ` `` (좁은 간격) | `\ `·`\enspace`·`\quad`(~~)·`\qquad`(~~~~) / `\,`·`\;`·`\thinspace` | 한글 수식은 일반 공백을 무시. `\ `는 `&` 처리 전에 바꿔야 `\&`(리터럴 앰퍼샌드)가 공백으로 사라지지 않고 미지원으로 보고됨 |
| `root {n} of {A}` | `\sqrt[n]{A}` | n제곱근. `of`는 eqMeasure에서 폭 0 |
| `left ( … right )` | `\left( … \right)` | 내보내기: 짝이 맞고 ( [ \| 일 때만 보존(괄호가 내용 높이로 늘어남). `\left.`·`\{` 등은 괄호만 남김. 가져오기는 괄호만 남김 |
| `pmatrix{a & b # c & d}` | `\begin{pmatrix}…\end{pmatrix}` | matrix/pmatrix/bmatrix, vmatrix↔`dmatrix`. 열 구분 `&`는 변환 중 `\u0001`로 대피 후 복원 |
| `matrix{a=1 # b=2}` | `\begin{aligned}`(gathered/align/split) | 여러 줄 정렬식은 한 열 행렬로 줄만 쌓음(정렬 기호 & 제거) |
| `TIMES, DIVIDE, BULLET` | `\times \div \cdot` | |
| `LEQ/le, GEQ/ge, !=` | `\le \ge \ne` | 소문자 `le`도 실파일에 등장 |
| `cases{a # b}` | `\begin{cases}a\\b\end{cases}` | `#`=행 구분 |
| `vec X` / `vec{X}` / `bar{X}` | `\vec{X}` / `\overline{X}` | 중괄호 없는 형태도 옴 |
| `dyad{AB}` | `\overleftrightarrow{AB}` | 직선 AB(양쪽 화살표). 내보낼 때 `\overrightarrow` → `vec`, 호(`\overgroup`·`\overarc`) → `arch` |
| `rm, it` | 제거 | 서체 전환. 내보내기는 `\mathrm/\text/\operatorname/\mathbf → rm`, `\mathit → it` |
| `PI, SIGMA, DELTA…`(전부 대문자) | `\Pi \Sigma \Delta…` | 대문자 그리스는 대문자 토큰. 소문자 `pi`=π와 구분 |
| `{}_{3} H _{2}` | `_{3}H_{2}` (조합·중복순열) | 첨자로 시작하면 빈 그룹 `{}`를 앞에 붙여야 렌더됨 — 내보내기가 `^/_` 선행 시 자동 보정 |
| `prime` | `'` | |
| `THEREFORE, sim, inf, rarrow` | `\therefore \sim \infty \to` | |
| `lim _{...}, int, sum` | `\lim_{...} \int \sum` | |

- 가져오기: `hwpEqToLatex()` (hp:script → `$latex$`로 본문 삽입).
- 내보내기: `latexToHwpEq()` (소문자 토큰으로 생성; `\{`→`lbrace`).
- 토큰 추가 시 양방향 + `eqMeasure` + diagnostics(`EQ_DIAG`, 미지원 명령 보고) 함께.

## 가져오기(parseHWPX) 규칙

- `Contents/section\d+.xml` 전부, 문단 텍스트는 **가장 가까운 hp:p 조상 기준으로 수집**
  (표 중첩 문단 중복 방지). `hp:t`는 그대로, `hp:script`는 `$변환$`으로.
- 해설지 형식(`[답]` 블록 ≥2)은 `parseAnswerBlock`이 문제/정답/해설/①~⑤ 분리.
  문제 경계는 질문 큐 문장(구하시오/은? 등) + 해설 신호(짧은 결론·순수수식·[풀이] 등) 휴리스틱 —
  조건 박스 많은 문항은 경계가 어긋날 수 있음(미검수로 들어가므로 허용).
- 구형 `.hwp`(CFB 바이너리) **가져오기**는 불가 — "한글에서 .hwpx로 저장" 안내가 정책.

## HWP(5.0 바이너리) 내보내기 — 구버전 한글용

- 직접 쓰지 않는다. 위 HWPX를 그대로 만든 뒤 `lab/vendor/rhwp`(npm `@rhwp/core` 0.9.1, MIT, Rust+WASM)의
  `new HwpDocument(hwpxBytes).exportHwp()` 로 변환(`hwpxToHwp`). 수식은 EQEDIT 개체(스크립트 그대로), 그림은 BinData,
  표·colPr·A3 쪽 설정 유지 — smoke90 이 rhwp 로 다시 열어 `exportHwpx()` 왕복으로 확인한다.
- 알려진 차이: 요약 정보 스트림 이름이 한글 원본(`\x05HwpSummaryInformation`)과 달리 `HwpSummaryInformation`,
  `RhwpHwpxOrigin` 등 rhwp 전용 스트림이 붙음(pyhwp 의 hwp5txt 는 이 때문에 실패하지만 한글은 모르는 스트림을 무시하는 것이 정상).
  실제 구버전 한글에서 깨지면 이 부분부터 의심할 것.
