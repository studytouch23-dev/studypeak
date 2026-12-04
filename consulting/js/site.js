/* ═══ 공통 틀: 머리말·바닥글 주입, 현재 메뉴 표시, 모바일 메뉴, 등장 모션, 머리말 그림자 ═══ */
(function () {
  const NAV = [ ['about.html', '소개'], ['measure.html', '측정 항목'], ['index.html#builder', '진단 설계'], ['index.html#report', '리포트'], ['pricing.html', '가격'], ['index.html#consult', '컨설팅'] ];
  const here = location.pathname.split('/').pop() || 'index.html';
  const links = NAV.map(([h, t]) => `<a href="${h}" class="${h.split('#')[0] === here && !h.includes('#') ? 'on' : ''}">${t}</a>`).join('');
  const header = document.querySelector('header.site');
  if (header) header.innerHTML = `<div class="wrap nav">
    <a class="brand" href="index.html"><i class="mark"></i>스터디피크 <span>진단 컨설팅</span></a>
    <nav aria-label="사이트 메뉴">${links}</nav>
    <div class="right"><a class="login" href="login.html">로그인</a><a class="btn sm pri" href="index.html#builder">진단 설계하기</a>
      <button class="burger" aria-label="메뉴 열기" aria-expanded="false"><i></i><i></i><i></i></button></div>
  </div><div class="mnav">${links}<a href="login.html">로그인</a><a href="index.html#builder" style="color:var(--blue)">진단 설계하기</a></div>`;
  const footer = document.querySelector('footer.site');
  if (footer) footer.innerHTML = `<div class="wrap"><div class="cols">
    <div><h4>스터디피크 학습데이터 연구소</h4><p style="max-width:36ch">공부는 감이 아니라 데이터입니다. 종이로 풀고, 문항마다 기록하고, 숫자로 받습니다.</p></div>
    <div><h4>서비스</h4><a href="index.html#builder">진단 설계</a><a href="measure.html">측정 항목</a><a href="pricing.html">가격</a><a href="index.html#consult">컨설팅</a></div>
    <div><h4>스터디피크</h4><a href="about.html">소개</a><a href="/">메인 사이트</a><a href="/eumkorean/">국어 적합도 진단</a><a href="login.html">로그인</a></div>
    <div><h4>안내</h4><a href="policy.html#terms">이용약관</a><a href="policy.html#privacy">개인정보처리방침</a><a href="index.html#faq">자주 묻는 질문</a></div>
  </div><div class="legal"><span>상호 · 대표 · 사업자등록번호 · 주소 · 문의 메일 (확정 후 입력)</span><span>© 2026 StudyPeak</span></div></div>`;
  // 로그인 흔적(supabase 세션 저장 키)이 있으면 "로그인" 대신 "내 페이지"
  try { if (Object.keys(localStorage).some(k => /^sb-.*-auth-token$/.test(k))) document.querySelectorAll('header.site a[href="login.html"]').forEach(a => { a.href = 'me.html'; a.textContent = '내 페이지'; }); } catch (e) {}
  const burger = header && header.querySelector('.burger');
  if (burger) burger.addEventListener('click', () => { const o = header.classList.toggle('open'); burger.setAttribute('aria-expanded', o); });
  // 머리말 그림자: 맨 위 감시 요소가 화면에서 사라지면 켠다(스크롤 리스너 대신 IntersectionObserver)
  if (header) {
    const s = document.createElement('div'); s.style.cssText = 'position:absolute;top:0;height:1px;width:1px'; document.body.prepend(s);
    new IntersectionObserver(([e]) => header.classList.toggle('scrolled', !e.isIntersecting)).observe(s);
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 히어로 제목: 줄마다 가림막 아래서 올라온다(첫 화면 한 번만)
  const h1 = document.querySelector('.hero h1');
  if (h1 && !h1.querySelector('.ln')) {
    h1.innerHTML = h1.innerHTML.split(/<br\s*\/?>/i).map((t, i) => `<span class="ln"><span style="--i:${i}">${t.trim()}</span></span>`).join('');
    requestAnimationFrame(() => requestAnimationFrame(() => h1.classList.add('up')));
  }
  // 숫자 카운트업: data-count="68" data-prefix="±" data-suffix="" 인 요소가 보이면 0부터 굴러간다
  function countUp(el) {
    const to = +el.dataset.count, pre = el.dataset.prefix || '', suf = el.dataset.suffix || '', dur = 900, t0 = performance.now();
    if (reduce) { el.textContent = pre + to + suf; return; }
    (function step(t) { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = pre + Math.round(to * e) + suf; if (p < 1) requestAnimationFrame(step); })(t0);
  }
  // 등장 모션(섹션·막대·숫자). 한 번 켜지면 관찰을 끝낸다
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in'); io.unobserve(e.target);
    e.target.querySelectorAll('[data-count]').forEach(countUp);
    if (e.target.dataset.count !== undefined) countUp(e.target);
  }), { threshold: .15 });
  document.querySelectorAll('.rv, .grow-host, [data-count]').forEach(el => io.observe(el));
  // 리포트 카드: 마우스 위치를 따라 아주 조금 기울어진다(마우스가 있는 기기에서만, 스프링처럼 따라감)
  const rep = document.querySelector('.hero .rep');
  if (rep && !reduce && matchMedia('(hover:hover) and (pointer:fine)').matches) {
    let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
    const tick = () => { cx += (tx - cx) * .12; cy += (ty - cy) * .12; rep.style.transform = `perspective(1100px) rotateX(${cy}deg) rotateY(${cx}deg)`; raf = (Math.abs(tx - cx) + Math.abs(ty - cy) > .01) ? requestAnimationFrame(tick) : 0; };
    const go = () => { if (!raf) raf = requestAnimationFrame(tick); };
    rep.addEventListener('pointermove', e => { const r = rep.getBoundingClientRect(); tx = ((e.clientX - r.left) / r.width - .5) * 6; ty = -((e.clientY - r.top) / r.height - .5) * 6; go(); });
    rep.addEventListener('pointerleave', () => { tx = ty = 0; go(); });
  }
  // 같은 페이지 앵커로 들어왔을 때(index.html#builder) 머리말 높이만큼 보정
  document.documentElement.style.scrollPaddingTop = '80px';
})();
