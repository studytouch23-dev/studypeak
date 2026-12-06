# rhwp (HWPX → HWP 변환기)

- 출처: npm `@rhwp/core@0.9.1` (MIT, Edward Kim) — `rhwp.js`, `rhwp_bg.wasm`, `LICENSE`, 제3자 고지(`THIRD_PARTY_LICENSES.md`, `licenses/`) 그대로.
- 쓰는 곳: `lab/index.html` 의 `hwpxToHwp()` — 앱이 만든 HWPX를 `new HwpDocument(bytes).exportHwp()` 로 HWP 5.0(구버전 한글용)으로 바꾼다.
  [📥 HWP(구버전 한글)] / [📘 모의고사 HWP] 버튼을 처음 누를 때만 불러온다(약 10MB 압축 전송, 이후 브라우저 캐시).
- 고치지 말 것. 버전을 올릴 때는 파일 네 개를 통째로 바꾸고 `tests/smoke89.js` 의 HWP 검사를 돌린다.
