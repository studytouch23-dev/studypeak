/* ═══ 샘플 차트: 전부 샘플 데이터, SVG를 데이터에서 그린다. 색은 블루 계열, '초과'만 앰버(상태색) ═══
 * 과목별 샘플 두 벌(국어 문학 · 수학 공통수학1). 히어로 카드는 국어, 리포트 예시 구간은 토글(기본 수학). */
window.SAMPLES = {
  kor: {
    name: '국어 · 고1 문학', std: 120,
    areas: [ { k: '현대시', me: 83, peer: 71 }, { k: '고전시가', me: 75, peer: 64 }, { k: '현대소설', me: 57, peer: 69 }, { k: '고전소설', me: 50, peer: 62 }, { k: '극·수필', me: 67, peer: 70 } ],
    types: ['표현·서술상 특징', '시어·구절 의미', '정서·태도·심리', '<보기> 적용'],
    typesNote: '열 이름은 국어 마스터 유형 중 문학 유형 네 가지를 예로 든 것입니다.',
    matrix: [ [100, 80, 80, 60], [80, 80, 60, 60], [60, 40, 80, 40], [40, 40, 60, 20], [80, 60, 60, 60] ],
    times: [ 62, 95, 140, 88, 210, 75, 130, 185, 70, 160, 240, 90 ],
    conf: [ { k: '확신', right: 14, wrong: 2 }, { k: '애매', right: 5, wrong: 4 }, { k: '찍기', right: 2, wrong: 3 } ]
  },
  math: {
    name: '수학 · 고1 공통수학1', std: 150,
    areas: [ { k: '다항식', me: 90, peer: 78 }, { k: '인수분해', me: 80, peer: 72 }, { k: '이차방정식', me: 60, peer: 70 }, { k: '이차함수', me: 40, peer: 63 }, { k: '경우의 수', me: 70, peer: 66 } ],
    types: ['계산', '개념 이해', '활용·문장제', '추론·합답형'],
    typesNote: '열 이름은 수학 문항을 푸는 방식 네 가지입니다. 계산은 되는데 활용·추론에서 떨어지면 개념이 식으로만 남아 있다는 뜻입니다.',
    matrix: [ [100, 100, 80, 80], [100, 80, 80, 60], [80, 60, 60, 40], [60, 40, 40, 20], [80, 80, 60, 60] ],
    times: [ 70, 110, 95, 260, 140, 85, 310, 120, 150, 230, 100, 180 ],
    conf: [ { k: '확신', right: 13, wrong: 3 }, { k: '애매', right: 4, wrong: 5 }, { k: '찍기', right: 2, wrong: 3 } ]
  }
};
window.SAMPLE = window.SAMPLES.kor;
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function heroChart(el, S = window.SAMPLE) {
    const W = 400, left = 64, right = 28, bw = W - left - right, rowH = 30, top = 8; let out = '';
    S.areas.forEach((a, i) => {
      const y = top + i * rowH;
      out += `<text x="${left - 10}" y="${y + 17}" text-anchor="end" font-size="12" fill="rgba(255,255,255,.78)">${a.k}</text>`;
      out += `<rect x="${left}" y="${y + 6}" width="${bw}" height="14" rx="4" fill="rgba(255,255,255,.08)"/>`;
      out += `<rect class="grow" style="--i:${i}" x="${left}" y="${y + 6}" width="${bw * a.me / 100}" height="14" rx="4" fill="#5B8CFF"/>`;
      out += `<rect x="${left + bw * a.peer / 100 - 1.5}" y="${y + 2}" width="3" height="22" rx="1" fill="#fff"/>`;
      const lx = left + bw * a.me / 100 + 6, px = left + bw * a.peer / 100;   // 값 글자가 또래 기준선과 겹치면 기준선 오른쪽으로 비킨다
      out += `<text x="${Math.abs(lx + 8 - px) < 14 ? px + 8 : lx}" y="${y + 17}" font-size="11.5" fill="#fff" font-weight="600">${a.me}</text>`;
    });
    const axisY = top + S.areas.length * rowH + 6;
    [0, 50, 100].forEach(v => out += `<text x="${left + bw * v / 100}" y="${axisY + 12}" text-anchor="${v === 0 ? 'start' : v === 100 ? 'end' : 'middle'}" font-size="10.5" fill="rgba(255,255,255,.5)">${v}%</text>`);
    el.innerHTML = out;
  }
  function matrixChart(el, S = window.SAMPLE) {
    const W = 560, left = 76, top = 44, cw = (W - left - 8) / S.types.length, ch = 38, ramp = ['#0B3FBF', '#2F64E8', '#7FA3FF', '#BFD2FF', '#EAF0FF']; let out = '';
    S.types.forEach((t, j) => out += `<text x="${left + cw * j + cw / 2}" y="${top - 22}" text-anchor="middle" font-size="11.5" fill="#46546E">${esc(t)}</text>`);
    S.areas.forEach((a, i) => {
      out += `<text x="${left - 10}" y="${top + i * ch + ch / 2 + 4}" text-anchor="end" font-size="12.5" fill="#0E1B33" font-weight="600">${a.k}</text>`;
      S.matrix[i].forEach((v, j) => {
        const c = ramp[Math.min(4, Math.round((v / 100) * 4))], dark = v <= 40;   // ramp[0]이 가장 어두움: 낮을수록 어둡게(약한 자리)
        const k = i * S.types.length + j;   // 칸이 왼쪽 위부터 차례로 켜진다
        out += `<g class="pop" style="--i:${k}"><rect x="${left + cw * j + 1}" y="${top + i * ch + 1}" width="${cw - 2}" height="${ch - 2}" rx="6" fill="${c}"/>`;
        out += `<text x="${left + cw * j + cw / 2}" y="${top + i * ch + ch / 2 + 4}" text-anchor="middle" font-size="12" font-weight="600" fill="${dark ? '#fff' : '#0E1B33'}">${v}%</text></g>`;
      });
    });
    el.innerHTML = out;
  }
  function timeChart(el, S = window.SAMPLE) {
    const W = 320, H = 230, left = 30, bottom = 26, top = 10, n = S.times.length, max = 260, bw = (W - left - 8) / n;
    const y = v => top + (H - top - bottom) * (1 - v / max); let out = '';
    [60, 120, 180, 240].forEach(v => out += `<text x="${left - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10.5" fill="rgba(255,255,255,.55)">${v}s</text><line x1="${left}" x2="${W - 8}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.08)"/>`);
    S.times.forEach((t, i) => {
      const x = left + bw * i + 3, w = bw - 6, over = t > S.std;
      out += `<rect class="growy" style="--i:${i}" x="${x}" y="${y(t)}" width="${w}" height="${y(0) - y(t)}" rx="3" fill="${over ? '#F2B544' : '#5B8CFF'}"/>`;
      out += `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="rgba(255,255,255,.6)">${i + 1}</text>`;
    });
    out += `<line x1="${left}" x2="${W - 8}" y1="${y(S.std)}" y2="${y(S.std)}" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 3"/>`;
    el.innerHTML = out;
  }
  function confChart(el, S = window.SAMPLE) {
    const W = 440, left = 56, rowH = 36, top = 6, total = 22, bw = W - left - 60; let out = '';
    S.conf.forEach((c, i) => {
      const y = top + i * rowH, rw = bw * c.right / total, ww = bw * c.wrong / total;
      out += `<text x="${left - 10}" y="${y + 18}" text-anchor="end" font-size="13" font-weight="600" fill="#0E1B33">${c.k}</text>`;
      out += `<rect class="grow" style="--i:${i * 2}" x="${left}" y="${y + 6}" width="${rw}" height="18" rx="4" fill="#1E5EFF"/>`;
      out += `<rect class="grow" style="--i:${i * 2 + 1}" x="${left + rw + 2}" y="${y + 6}" width="${ww}" height="18" rx="4" fill="#CBD5E4"/>`;
      out += `<text x="${left + rw + ww + 10}" y="${y + 19}" font-size="12" fill="#46546E">정답 ${c.right} · 오답 ${c.wrong}</text>`;
    });
    const ly = top + 3 * rowH + 4;
    out += `<rect x="${left}" y="${ly}" width="10" height="10" rx="2" fill="#1E5EFF"/><text x="${left + 15}" y="${ly + 9}" font-size="11.5" fill="#46546E">정답</text>`;
    out += `<rect x="${left + 52}" y="${ly}" width="10" height="10" rx="2" fill="#CBD5E4"/><text x="${left + 67}" y="${ly + 9}" font-size="11.5" fill="#46546E">오답</text>`;
    el.innerHTML = out;
  }
  // 리포트 예시 구간: 과목 토글로 샘플을 바꾼다(차트 셋 + 설명 글). 호스트의 .in 을 잠깐 내렸다 올려 등장 모션을 다시 켠다
  let current = 'math';
  function setSubject(subj) {
    const S = window.SAMPLES[subj] || window.SAMPLES.kor; current = subj;
    const m = { '#matrix-chart': matrixChart, '#time-chart': timeChart, '#conf-chart': confChart };
    for (const k in m) { const el = $(k); if (!el) continue; const host = el.closest('.grow-host'); m[k](el, S); if (host && host.classList.contains('in')) { host.classList.remove('in'); requestAnimationFrame(() => requestAnimationFrame(() => host.classList.add('in'))); } }
    document.querySelectorAll('[data-sample-name]').forEach(e => e.textContent = S.name);
    const note = $('#cap-matrix'); if (note) note.textContent = '샘플 데이터. ' + S.typesNote;
    const tcap = $('#cap-time'); if (tcap) tcap.textContent = `샘플 데이터. 기준 시간 ${S.std}초/문항.`;
    document.querySelectorAll('[data-sample]').forEach(b => { const on = b.dataset.sample === subj; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  }
  window.CHARTS = { heroChart, matrixChart, timeChart, confChart, setSubject, subject: () => current };
  document.addEventListener('DOMContentLoaded', () => {
    const h = $('#hero-chart'); if (h) heroChart(h, window.SAMPLES.kor);
    if ($('#matrix-chart')) setSubject(current);
    document.querySelectorAll('[data-sample]').forEach(b => b.addEventListener('click', () => setSubject(b.dataset.sample)));
  });
})();
