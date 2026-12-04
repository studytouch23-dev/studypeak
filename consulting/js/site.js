/* ═══ 공통 틀: 머리말·바닥글 주입, 현재 메뉴 표시, 모바일 메뉴, 등장 모션, 머리말 그림자 ═══ */
(function () {
  const NAV = [ ['about.html', '소개'], ['measure.html', '측정 항목'], ['index.html#builder', '진단 설계'], ['index.html#report', '리포트'], ['pricing.html', '가격'], ['index.html#consult', '컨설팅'] ];
  const here = location.pathname.split('/').pop() || 'index.html';
  const links = NAV.map(([h, t]) => `<a href="${h}" class="${h.split('#')[0] === here && !h.includes('#') ? 'on' : ''}">${t}</a>`).join('');
  const header = document.querySelector('header.site');
  if (header) header.innerHTML = `<div class="wrap nav">
    <a class="brand" href="index.html"><i class="mark"></i>스터디피크 <span>진단 컨설팅</span></a>
    <nav aria-label="사이트 메뉴">${links}</nav>
    <div class="right"><a class="login" href="login.html">로그인</a><a class="btn sm pri arrow" href="index.html#builder">진단 설계하기</a>
      <button class="burger" aria-label="메뉴 열기" aria-expanded="false"><i></i><i></i><i></i></button></div>
  </div><div class="mnav">${links}<a href="login.html">로그인</a><a href="index.html#builder" style="color:var(--blue)">진단 설계하기</a></div>`;
  const footer = document.querySelector('footer.site');
  if (footer) footer.innerHTML = `<div class="wrap"><div class="cols">
    <div><h4>스터디피크 학습데이터 연구소</h4><p style="max-width:36ch">공부는 감이 아니라 데이터입니다. 종이로 풀고, 문항마다 기록하고, 숫자로 받습니다.</p></div>
    <div><h4>서비스</h4><a href="index.html#builder">진단 설계</a><a href="measure.html">측정 항목</a><a href="pricing.html">가격</a><a href="index.html#consult">컨설팅</a></div>
    <div><h4>스터디피크</h4><a href="about.html">소개</a><a href="/">메인 사이트</a><a href="/eumkorean/">국어 적합도 진단</a><a href="login.html">로그인</a></div>
    <div><h4>안내</h4><a href="policy.html#terms">이용약관</a><a href="policy.html#privacy">개인정보처리방침</a><a href="index.html#faq">자주 묻는 질문</a></div>
  </div><div class="legal"><span>상호 · 대표 · 사업자등록번호 · 주소 · 문의 메일 (확정 후 입력)</span><span>© 2026 StudyPeak</span></div></div>`;
  const burger = header && header.querySelector('.burger');
  if (burger) burger.addEventListener('click', () => { const o = header.classList.toggle('open'); burger.setAttribute('aria-expanded', o); });
  // 머리말 그림자: 맨 위 감시 요소가 화면에서 사라지면 켠다(스크롤 리스너 대신 IntersectionObserver)
  if (header) {
    const s = document.createElement('div'); s.style.cssText = 'position:absolute;top:0;height:1px;width:1px'; document.body.prepend(s);
    new IntersectionObserver(([e]) => header.classList.toggle('scrolled', !e.isIntersecting)).observe(s);
  }
  // 등장 모션
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .15 });
  document.querySelectorAll('.rv, .grow-host').forEach(el => io.observe(el));
  // 같은 페이지 앵커로 들어왔을 때(index.html#builder) 머리말 높이만큼 보정
  document.documentElement.style.scrollPaddingTop = '80px';
})();
