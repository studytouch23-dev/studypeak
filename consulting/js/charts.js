/* ═══ 샘플 차트: 전부 샘플 데이터, SVG를 데이터에서 그린다. 색은 블루 계열, '초과'만 앰버(상태색) ═══ */
window.SAMPLE = {
  areas: [ { k: '현대시', me: 83, peer: 71 }, { k: '고전시가', me: 75, peer: 64 }, { k: '현대소설', me: 57, peer: 69 }, { k: '고전소설', me: 50, peer: 62 }, { k: '극·수필', me: 67, peer: 70 } ],
  types: ['표현·서술상 특징', '시어·구절 의미', '정서·태도·심리', '<보기> 적용'],
  matrix: [ [100, 80, 80, 60], [80, 80, 60, 60], [60, 40, 80, 40], [40, 40, 60, 20], [80, 60, 60, 60] ],
  times: [ 62, 95, 140, 88, 210, 75, 130, 185, 70, 160, 240, 90 ], std: 120,
  conf: [ { k: '확신', right: 14, wrong: 2 }, { k: '애매', right: 5, wrong: 4 }, { k: '찍기', right: 2, wrong: 3 } ]
};
(function () {
  const S = window.SAMPLE, $ = s => document.querySelector(s);
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function heroChart(el) {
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
  function matrixChart(el) {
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
  function timeChart(el) {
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
  function confChart(el) {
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
  window.CHARTS = { heroChart, matrixChart, timeChart, confChart };
  document.addEventListener('DOMContentLoaded', () => {
    const m = { '#hero-chart': heroChart, '#matrix-chart': matrixChart, '#time-chart': timeChart, '#conf-chart': confChart };
    for (const k in m) { const el = $(k); if (el) m[k](el); }
  });
})();
