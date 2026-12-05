// ---------- 访问统计（Umami）：每个页签算一个页面，钓点/钓组详情也单独记 ----------
  const TAB_NAMES = { fish: '鱼种', spots: '钓点', howto: '钓法', rules: '更多' };
  const statQ = [];
  function stat(fn) {
    if (window.umami && typeof window.umami.track === 'function') { try { fn(window.umami); } catch (_) {} }
    else if (statQ.length < 50) statQ.push(fn);
  }
  (function flush(n) {
    if (window.umami && typeof window.umami.track === 'function') { statQ.splice(0).forEach(fn => { try { fn(window.umami); } catch (_) {} }); return; }
    if (n < 40) setTimeout(() => flush(n + 1), 250);
  })(0);
  const ref = (() => { try { return new URLSearchParams(location.search).get('ref') || ''; } catch (_) { return ''; } })();
  function statPage(path, title) {
    stat(u => u.track(p => ({ ...p, url: path + (ref ? '?ref=' + encodeURIComponent(ref) : ''), title })));
  }
  window.statPage = statPage;
  window.statEvent = (n, d) => stat(u => u.track(n, d));

  // 钓位导航：点了哪个钓位（比如 比目鱼钓点 4 · 海狼公园）
  document.addEventListener('click', e => {
    const b = e.target.closest('.pos-btn.sheet-btn');
    if (b) stat(u => u.track('钓位导航', { 钓位: b.dataset.title || '' }));
  }, true);

  // 实时监控：记录哪个钓点的摄像头被点开，是在卡片上还是详情页里点的
  document.addEventListener('click', e => {
    const a = e.target.closest('a.cam'); if (!a) return;
    const card = a.closest('[data-detail]'), page = a.closest('section.detail');
    const t = card ? card.querySelector('h3') : page ? page.querySelector('.detail-bar-title') : null;
    const spot = t ? t.textContent.trim() : '未知';
    stat(u => u.track('实时监控', { 钓点: spot, 位置: page ? '详情页' : '钓点卡片' }));
  }, true);

  // 钓点详情、天气潮汐：记录哪个钓点被点了
  document.addEventListener('click', e => {
    const card = e.target.closest('#spots [data-detail]'), page = e.target.closest('section.detail');
    const name = el => { const t = el && (el.querySelector('.detail-bar-title') || el.querySelector('h3')); return t ? t.textContent.trim() : '未知'; };
    const fc = e.target.closest('.fc-btn');
    if (fc) {
      if (page && page.id === 'detail-fc') return;
      stat(u => u.track('天气潮汐', { 钓点: name(card || page), 位置: page ? '详情页' : '钓点卡片' }));
      return;
    }
    if (card && !e.target.closest('a, button:not(.sp-detail)')) {
      stat(u => u.track('钓点详情', { 钓点: name(card), 方式: e.target.closest('.sp-detail') ? '点按钮' : '点卡片' }));
    }
  }, true);

// ---------- Tab 切换（用 #hash，手机返回键也能用）----------
  const tabs = document.querySelectorAll('.tabbar a');
  const views = document.querySelectorAll('.view');

  function show(id) {
    id = String(id || '').split('/')[0];
    if (!document.getElementById(id)) id = 'fish';
    views.forEach(v => v.classList.toggle('active', v.id === id));
    tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === id));
    window.scrollTo(0, 0);
    if (show._last !== id) { show._last = id; statPage('/' + id, TAB_NAMES[id] || id); }
  }
  // 直接监听点击切换，不依赖 #hash（有些手机预览/内嵌浏览器会拦截 hash 跳转）
  tabs.forEach(t => t.addEventListener('click', e => {
    e.preventDefault();
    show(t.dataset.tab);
    try { history.replaceState(null, '', '#' + t.dataset.tab); } catch (_) {}
  }));
  // 返回 / 前进时 # 变了：页签不同才切换（避免关详情页时列表被滚回顶部），带详情的就打开详情
  window.addEventListener('hashchange', () => {
    const h = location.hash.slice(1), v = h.split('/')[0] || 'fish';
    if (v !== show._last) show(v);
    if (h.includes('/') && window.openDetailFromHash) window.openDetailFromHash(h);
  });
  let start = 'fish';
  try { start = location.hash.slice(1) || 'fish'; } catch (_) {}
  show(start);


  // ---------- 下拉：平滑展开 / 收起 ----------
  const EASE = 'cubic-bezier(.2,.8,.2,1)';
  document.querySelectorAll('details.method').forEach(d => {
    const sum = d.querySelector('summary');
    const dc = document.createElement('div'); dc.className = 'dc';
    while (sum.nextSibling) dc.appendChild(sum.nextSibling);
    d.appendChild(dc);
    let anim = null;
    sum.addEventListener('click', e => {
      e.preventDefault();
      if (anim) anim.cancel();
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!d.open) {
        d.open = true;
        const h = dc.scrollHeight;
        if (reduce) return;
        anim = dc.animate([{ height: '0px', opacity: 0, transform: 'translateY(-4px)' },
                           { height: h + 'px', opacity: 1, transform: 'none' }],
                          { duration: Math.min(380, 200 + h / 4), easing: EASE });
        anim.onfinish = () => anim = null;
      } else {
        if (reduce) { d.open = false; return; }
        const h = dc.offsetHeight;
        d.classList.add('closing');
        anim = dc.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0 }],
                          { duration: Math.min(300, 160 + h / 5), easing: EASE });
        anim.onfinish = () => { d.open = false; d.classList.remove('closing'); anim = null; };
        anim.oncancel = () => d.classList.remove('closing');
      }
    });
  });

  // ---------- 鱼种：排序 / 筛选 + 搜索 ----------
  const fishCards = [...document.querySelectorAll('#fish-list .fish')];
  const fishGroups = document.querySelectorAll('#fish-list .group');
  const sortedBox = document.getElementById('fish-sorted');
  const sortChip = document.getElementById('sort-chip');
  const searchBox = document.getElementById('fish-search');
  fishCards.forEach(c => { c._home = c.parentNode; c._next = null; });
  fishCards.forEach((c, i) => { c._order = i; });
  // 默认：华人钓友最关心的鱼在前。稀有度 / 好吃程度：再点一次同一项就倒过来
  const SORTS = {
    default: { label: '默认排序', key: 'hot', dir: 1 },
    rare:    { label: '岸边稀有度排行', key: 'rare', dir: -1, notes: ['罕见的在前', '常见的在前'] },
    taste:   { label: '好吃程度',   key: 'taste', dir: 1, notes: ['最好吃的在前', '最不好吃的在前'] },
    limited: { label: '有尺寸限制', key: 'hot', dir: 1, group: 'limited' },
    free:    { label: '无尺寸限制', key: 'hot', dir: 1, group: 'free' },
  };
  let curSort = 'default', rev = false;
  function applyFish() {
    const q = searchBox.value.trim().toLowerCase();
    const S = SORTS[curSort], d = S.dir * (rev ? -1 : 1);
    fishCards.slice().sort((a, b) => d * (a.dataset[S.key] - b.dataset[S.key])).forEach(c => sortedBox.appendChild(c));
    sortedBox.hidden = false;
    document.getElementById('fish').classList.toggle('show-rare', curSort === 'rare');
    let shown = 0;
    fishCards.forEach(c => {
      const ok = (!S.group || c.dataset.group === S.group) && (!q || c.dataset.name.toLowerCase().includes(q));
      c.style.display = ok ? '' : 'none';
      if (ok) shown++;
    });
    fishGroups.forEach(g => { g.style.display = 'none'; });
    sortChip.hidden = curSort === 'default';
    document.getElementById('sort-label').textContent = S.notes ? S.label + ' · ' + S.notes[rev ? 1 : 0] : S.label;
    document.getElementById('fish-empty').hidden = shown > 0;
  }
  searchBox.addEventListener('input', applyFish);
  applyFish();

  // 下拉菜单
  const sortBtn = document.getElementById('sort-btn');
  const sortMenu = document.getElementById('sort-menu');
  const sortOpts = sortMenu.querySelectorAll('.sort-opt');
  function setMenu(open) {
    sortMenu.hidden = !open;
    sortBtn.setAttribute('aria-expanded', open);
    sortBtn.classList.toggle('open', open);
    if (open) (sortMenu.querySelector('.sort-opt.on') || sortOpts[0]).focus({ preventScroll: true });
  }
  sortBtn.addEventListener('click', e => { e.stopPropagation(); if (sortMenu.hidden) stat(u => u.track('鱼种筛选按钮')); setMenu(sortMenu.hidden); });
  // 筛选按钮的小提示：用户点过一次就永远不再晃
  try { if (!localStorage.getItem('sortSeen')) sortBtn.classList.add('hint'); } catch (_) { sortBtn.classList.add('hint'); }
  sortBtn.addEventListener('click', () => {
    sortBtn.classList.remove('hint');
    try { localStorage.setItem('sortSeen', '1'); } catch (_) {}
  }, { once: true });
  function pickSort(k) {
    rev = (k === curSort && SORTS[k].notes) ? !rev : false;    // 同一项再点一次：倒序
    curSort = k;
    sortOpts.forEach(x => {
      const on = x.dataset.sort === k; x.classList.toggle('on', on); x.setAttribute('aria-checked', on);
      const ck = x.querySelector('.so-check'); ck.textContent = on && SORTS[k].notes ? (rev ? '↑' : '↓') : '✓';
    });
    sortBtn.classList.toggle('active', k !== 'default');
    setMenu(false);
    applyFish();
    const top = document.getElementById('fish-list').getBoundingClientRect().top + scrollY - 140;
    if (scrollY > top) window.scrollTo({ top, behavior: 'smooth' });
  }
  sortOpts.forEach(o => o.addEventListener('click', () => {
    pickSort(o.dataset.sort);
    stat(u => u.track('鱼种排序', { 选项: SORTS[curSort].label + (SORTS[curSort].notes ? ' · ' + SORTS[curSort].notes[rev ? 1 : 0] : '') }));
  }));
  sortChip.addEventListener('click', () => { rev = false; pickSort('default'); });
  document.addEventListener('click', e => { if (!sortMenu.hidden && !e.target.closest('.sort-wrap')) setMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sortMenu.hidden) { setMenu(false); sortBtn.focus(); } });

  // 每张卡片唯一的「详情」按钮：平滑展开 / 收起，默认全部收起
  const EASE2 = 'cubic-bezier(.2,.8,.2,1)';
  function setCard(c, open, animate = true) {
    const btn = c.querySelector('.fish-toggle'), more = c.querySelector('.fish-more');
    if (c.classList.contains('is-open') === open) return;
    btn.setAttribute('aria-expanded', open);
    btn.setAttribute('aria-label', open ? '收起详情' : '展开详情');
    if (more._anim) more._anim.cancel();
    const reduce = !animate || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (open) {
      c.classList.add('is-open');
      if (reduce) return;
      const h = more.scrollHeight;
      more._anim = more.animate([{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }],
                                { duration: Math.min(360, 180 + h / 4), easing: EASE2 });
      more._anim.onfinish = () => more._anim = null;
    } else {
      if (reduce) { c.classList.remove('is-open'); return; }
      const h = more.offsetHeight;
      c.classList.add('closing');
      more._anim = more.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0 }],
                                { duration: Math.min(300, 160 + h / 5), easing: EASE2 });
      more._anim.onfinish = () => { c.classList.remove('is-open', 'closing'); more._anim = null; };
      more._anim.oncancel = () => c.classList.remove('closing');
    }
  }
  // 右上角「展开 / 收起」：一次操作所有卡片
  const allBtn = document.getElementById('all-toggle');
  function syncAll() {
    const anyOpen = fishCards.some(c => c.classList.contains('is-open'));
    allBtn.querySelector('.eb-text').textContent = anyOpen ? '收起' : '展开';
    allBtn.classList.toggle('is-open', anyOpen);
    allBtn.setAttribute('aria-pressed', anyOpen);
    allBtn.setAttribute('aria-label', anyOpen ? '全部收起' : '全部展开');
  }
  fishCards.forEach(c => c.querySelector('.fish-toggle').addEventListener('click', () => {
    setCard(c, !c.classList.contains('is-open')); syncAll();
  }));
  allBtn.addEventListener('click', () => {
    const open = !allBtn.classList.contains('is-open');
    stat(u => u.track('鱼种全部展开收起', { 操作: open ? '展开' : '收起' }));
    fishCards.forEach(c => setCard(c, open, false));
    syncAll();
  });
  syncAll();


  // ---------- 鱼照片：Wikimedia Commons 免费授权图片，直接用图片地址加载 ----------
  const FP = 'https://en.wikipedia.org/wiki/Special:FilePath/';
  const photoCards = [...document.querySelectorAll('.fish[data-photo]')];
  const photos = {};
  photoCards.forEach(c => {
    const f = encodeURIComponent(c.dataset.photo);
    photos[c.dataset.wiki] = c.dataset.local
      ? { thumb: c.dataset.localThumb || c.dataset.local, big: c.dataset.local, local: true, catchBy: c.dataset.catch }   // 自己的照片，放在 images/
      : c.dataset.url
      ? { thumb: c.dataset.url, big: c.dataset.url, credit: c.dataset.credit, creditLink: c.dataset.creditLink }   // 其他网站的图片，注明来源
      : { thumb: FP + f + '?width=240', big: FP + f + '?width=1200', file: c.dataset.photo, page: c.dataset.wiki };
    const btn = c.querySelector('.avatar');
    const img = new Image();
    img.alt = c.querySelector('h3').firstChild.textContent;
    img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
    if (c.dataset.pos) img.style.objectPosition = c.dataset.pos;   // 小图裁切位置
    if (c.dataset.fit === 'contain') {   // 横长的网络图：整条鱼缩进框里，空白处用同一张图模糊填满
      btn.classList.add('fit-contain'); btn.style.setProperty('--thumb', 'url("' + photos[c.dataset.wiki].thumb + '")');
    }
    img.onload = () => { const p = btn.querySelector('.ph'); if (p) p.remove(); btn.classList.add('has-img'); };
    img.onerror = () => img.remove();   // 加载失败就保留 🐟
    img.src = photos[c.dataset.wiki].thumb;
    btn.prepend(img);
  });
  // 没有照片的鱼：不能点
  document.querySelectorAll('.fish:not([data-photo]) .avatar').forEach(b => { b.disabled = true; b.style.cursor = 'default'; });

  // ---------- 点击看大图 ----------
  const lb = document.getElementById('lightbox');
  const lbImg = document.getElementById('lb-img');
  function openLB(card) {
    const ph = photos[card.dataset.wiki];
    if (!ph) return;
    document.getElementById('lb-title').innerHTML =
      card.querySelector('h3').firstChild.textContent + '<small>' + card.querySelector('.en').textContent + '</small>';
    lbImg.innerHTML = '<div class="lb-loading">加载大图中…</div>';
    const img = new Image();
    img.alt = card.querySelector('h3').firstChild.textContent;
    img.referrerPolicy = 'no-referrer';
    img.onload = () => { lbImg.innerHTML = ''; lbImg.appendChild(img); };
    img.onerror = () => { lbImg.innerHTML = '<div class="lb-loading">大图加载失败，请检查网络</div>'; };
    img.src = ph.big;
    if (ph.local) document.getElementById('lb-credit').textContent = ph.catchBy ? '图片来源：' + ph.catchBy : '';
    else if (ph.credit) {
      const cr = document.getElementById('lb-credit'); cr.textContent = '图片来源：';
      const a = document.createElement('a'); a.href = ph.creditLink || ph.big; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = ph.credit; cr.appendChild(a);
    }
    else {
      const fileLink = 'https://en.wikipedia.org/wiki/File:' + encodeURIComponent(ph.file);
      document.getElementById('lb-credit').innerHTML =
        '图片来源：<a href="' + fileLink + '" target="_blank" rel="noopener">Wikimedia Commons</a>（作者与授权见原页）';
    }
    lb.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  function closeLB() { lb.classList.remove('open'); document.body.style.overflow = ''; }
  photoCards.forEach(c => c.querySelector('.avatar').addEventListener('click', () => { if (c.querySelector('.avatar').classList.contains('has-img')) openLB(c); }));
  document.getElementById('lb-close').onclick = closeLB;
  lbImg.addEventListener('click', e => { if (e.target === lbImg) closeLB(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && lb.classList.contains('open')) { closeLB(); e.stopImmediatePropagation(); } });

  // ---------- 导航 / 鱼饵店：底部弹出选择 Apple 或 Google 地图 ----------
  const sheet = document.getElementById('sheet'), mask = document.getElementById('sheet-mask');
  let sheetBtn = null;
  function openSheet(btn) {
    sheetBtn = btn;
    const d = btn.dataset, $ = id => document.getElementById(id);
    $('sheet-title').textContent = d.title;
    $('sheet-addr').textContent = d.addr || '';
    $('sheet-apple').href = d.apple;
    $('sheet-google').href = d.google;
    $('sheet-bait').href = d.baitGoogle && /iPhone|iPad|Mac/.test(navigator.userAgent) ? d.baitApple : d.baitGoogle;
    $('sheet-bait').hidden = !d.baitGoogle;   // 只给了坐标的钓位，不显示“附近鱼饵店”
    $('sheet-copy').lastChild.textContent = d.coord ? '复制坐标' : '复制地址';
    const ferry = $('sheet-ferry');
    ferry.hidden = !d.ferryGoogle;
    if (d.ferryGoogle) ferry.href = /iPhone|iPad|Mac/.test(navigator.userAgent) ? d.ferryApple : d.ferryGoogle;
    clearTimeout(sheetT);
    sheet.hidden = false; mask.hidden = false;
    sheet.offsetHeight;   // 先显示，再触发滑入动画
    sheet.classList.add('open'); mask.classList.add('open');
  }
  let sheetT;
  function closeSheet() {
    sheet.classList.remove('open'); mask.classList.remove('open');
    clearTimeout(sheetT);
    sheetT = setTimeout(() => { sheet.hidden = true; mask.hidden = true; }, 340);
  }
  document.querySelectorAll('.sheet-btn').forEach(b => b.addEventListener('click', () => openSheet(b)));
  mask.onclick = closeSheet;
  document.getElementById('sheet-cancel').onclick = closeSheet;
  document.querySelectorAll('a.sheet-opt').forEach(a => a.addEventListener('click', () => setTimeout(closeSheet, 300)));

  // ---------- 复制地址 + 提示 ----------
  const toastEl = document.getElementById('toast');
  let toastT;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.hidden = false; toastEl.offsetHeight; toastEl.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => {
      toastEl.classList.remove('show'); toastT = setTimeout(() => toastEl.hidden = true, 250);
    }, 1600);
  }
  document.getElementById('sheet-copy').onclick = async () => {
    const text = sheetBtn ? sheetBtn.dataset.addr : '';
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (_) {
      const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', '');
      t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
      try { ok = document.execCommand('copy'); } catch (_) {} t.remove();
    }
    closeSheet(); toast(ok ? (sheetBtn && sheetBtn.dataset.coord ? '已复制坐标' : '已复制地址') : '复制失败，请长按地址手动复制');
  };


  // ---------- 钓点详情页：从右侧推入，支持返回键 / 右滑返回（可以叠加打开）----------
  (() => {
    const stack = [];
    const root = document.documentElement;
    const top = () => stack[stack.length - 1];
    function openDetail(id, push = true) {
      const d = document.getElementById(id); if (!d || stack.includes(d)) return;
      if (window.statPage && id !== 'detail-fc') { const t = d.querySelector('.detail-bar-title'); window.statPage('/' + id.replace('detail-', 'detail/'), t ? t.textContent.trim() : id); }
      clearTimeout(d._closeT);
      stack.push(d);
      d.style.zIndex = 34 + stack.length;
      d.hidden = false; d.offsetHeight;
      d.classList.add('open'); root.classList.add('lock');
      d.querySelector('.detail-scroll').scrollTop = 0; d.classList.remove('scrolled');
      setDocTitle();
      if (push) {
        const u = detailUrl(id);
        try { u ? history.pushState({ detail: id }, '', u) : history.pushState({ detail: id }, ''); } catch (_) {}
      }
      setTimeout(() => d.querySelector('.detail-back').focus({ preventScroll: true }), 350);
    }
    function closeDetail(fromPop = false) {
      const d = top(); if (!d) return;
      if (!fromPop && history.state && history.state.detail) { history.back(); return; }
      // 没有对应的历史记录（比如手动改了网址）：把网址改回页签本身
      if (!fromPop && location.hash.includes('/')) { try { history.replaceState(null, '', '#' + location.hash.slice(1).split('/')[0]); } catch (_) {} }
      stack.pop();
      d.classList.remove('open', 'dragging'); d.style.transform = '';
      if (!stack.length) root.classList.remove('lock');
      d._closeT = setTimeout(() => { d.hidden = true; }, 360);
      setDocTitle();
    }
    window.openDetail = openDetail;
    // 网页标题跟着当前打开的钓点 / 钓组变：微信「转发给朋友」的卡片标题用的就是它
    const SITE = '德州钓鱼宝典';
    function setDocTitle() {
      const d = [...stack].reverse().find(x => x.id !== 'detail-fc');
      const t = d && d.querySelector('.detail-bar-title');
      document.title = t ? t.textContent.trim() + ' · ' + SITE : SITE;
    }
    // 详情页的专属网址：#spots/somerville、#howto/spoon（天气潮汐页不单独占网址）
    function detailUrl(id) {
      if (id === 'detail-fc') return '';
      const opener = document.querySelector('[data-detail="' + id + '"]');
      const view = opener && opener.closest('.view');
      return view ? '#' + view.id + '/' + id.replace('detail-', '') : '';
    }
    window.openDetailFromHash = h => {
      const id = 'detail-' + h.split('/')[1];
      const d = document.getElementById(id);
      if (!d || id === 'detail-fc' || stack.includes(d)) return false;
      openDetail(id, false);
      return true;
    };
    try { history.scrollRestoration = 'manual'; } catch (_) {}  // 返回时别让浏览器自己改滚动位置
    window.addEventListener('popstate', () => { if (stack.length) closeDetail(true); });
    document.querySelectorAll('[data-detail]').forEach(b => {
      b.addEventListener('click', e => { if (e.target.closest('a, button')) return; openDetail(b.dataset.detail); });
      b.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === b) { e.preventDefault(); openDetail(b.dataset.detail); } });
    });
    document.querySelectorAll('.detail').forEach(d => {
      d.querySelector('.detail-back').addEventListener('click', () => closeDetail());
      const sc = d.querySelector('.detail-scroll');
      sc.addEventListener('scroll', () => d.classList.toggle('scrolled', sc.scrollTop > 40), { passive: true });


      // 手指往右拖：跟手滑出，松手超过 1/3 就返回
      let x0 = 0, y0 = 0, dx = 0, mode = '';
      d.addEventListener('touchstart', e => { const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; dx = 0; mode = e.target.closest('.fc-x, .fc-days') ? 'skip' : ''; }, { passive: true });
      d.addEventListener('touchmove', e => {
        const t = e.touches[0], mx = t.clientX - x0, my = t.clientY - y0;
        if (mode === 'skip') return;
        if (!mode) { if (Math.abs(mx) < 10 && Math.abs(my) < 10) return; mode = (mx > 0 && Math.abs(mx) > Math.abs(my) * 1.5 && x0 < innerWidth * .5) ? 'x' : 'y'; }
        if (mode !== 'x') return;
        dx = Math.max(0, mx); d.classList.add('dragging'); d.style.transform = 'translateX(' + dx + 'px)';
      }, { passive: true });
      d.addEventListener('touchend', () => {
        if (mode !== 'x') return;
        d.classList.remove('dragging'); d.style.transform = '';
        if (dx > innerWidth / 3) closeDetail();
      });
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && stack.length && !document.getElementById('lightbox').classList.contains('open')
          && !document.getElementById('sheet').classList.contains('open')) closeDetail();
    });
  })();

  // ---------- 图解点击放大（复用大图查看器）----------
  document.querySelectorAll('.zoomable').forEach(b => b.addEventListener('click', () => {
    const lbImg = document.getElementById('lb-img');
    document.getElementById('lb-title').innerHTML = b.dataset.title + '<small>' + (b.dataset.sub || '') + '</small>';
    lbImg.innerHTML = '';
    const img = new Image(); img.src = b.querySelector('img').src; img.alt = b.dataset.title;
    lbImg.appendChild(img);
    document.getElementById('lb-credit').textContent = '';
    document.getElementById('lightbox').classList.add('open');
    document.body.style.overflow = 'hidden';
  }));

  // ---------- 钓点照片：卡片顶部小图 + 右上角放大按钮 → 大图 + 版权小字 ----------
  // authorUrl 不填就链到原图页（原图页上有作者信息）；cropped: 自己裁过图片文件才设 true
  const fishingSpotPhotos = {
    surfsideNewJetty: { name: '288 新堤', src: 'images/spot-288-photo-card.webp', srcBig: 'images/spot-288-photo.webp',   // YouTube 视频截图，存在本地
      author: 'Third Coast Drone', license: 'CC BY 3.0', licenseUrl: 'https://creativecommons.org/licenses/by/3.0/',
      sourceUrl: 'https://www.youtube.com/watch?v=qGJ1HtJgoMU', attributionRequired: true, shareAlike: false, modification: 'Video screenshot, cropped' },
    seawolfPark: { name: '海狼公园', fileName: 'Seawolf Park.jpg', author: 'Harrison Tran',
      license: 'CC BY-SA 2.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Seawolf_Park.jpg', attributionRequired: true, shareAlike: true, cropped: false },
    street61: { name: '61 街', fileName: "Galveston's 61 Street Fishing Pier.jpg", author: 'Jim Evans',
      license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Galveston%27s_61_Street_Fishing_Pier.jpg', attributionRequired: true, shareAlike: true, cropped: false },
    texasCityDike: { name: 'TCD', fileName: 'Texas City Dike, Texas City, United States (Unsplash).jpg', author: 'David Solce',
      license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Texas_City_Dike,_Texas_City,_United_States_(Unsplash).jpg', attributionRequired: false, shareAlike: false, cropped: false },
  };
  const SP_FP = 'https://commons.wikimedia.org/wiki/Special:FilePath/';
  const spUrl = (ph, w) => ph.src ? (w > 1000 ? ph.srcBig || ph.src : ph.src) : SP_FP + encodeURIComponent(ph.fileName.replace(/ /g, '_')) + '?width=' + w;
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 版权小字：Photo: 作者 · Original ↗ · CC BY-SA 4.0 ↗ · Cropped
  // 作者名默认纯文字（填了 authorUrl 才可点）；原图、授权协议可点；Cropped 纯文字
  function spotCredit(ph) {
    if (ph.own) return '';
    const lk = (href, text) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}<span class="ar" aria-hidden="true">↗</span></a>`;
    const parts = [];
    if (ph.author) parts.push('Photo: ' + (ph.authorUrl ? `<a href="${esc(ph.authorUrl)}" target="_blank" rel="noopener">${esc(ph.author)}</a>` : esc(ph.author)));
    parts.push(lk(ph.sourceUrl, 'Original'));
    parts.push(lk(ph.licenseUrl, ph.license));
    if (ph.modification) parts.push(esc(ph.modification));   // 自定义改动说明，如 Video screenshot, cropped
    else if (ph.cropped) parts.push('Cropped');   // 裁剪过：注明改动，仍按原协议（BY-SA 相同方式共享）
    return parts.map(x => `<span class="cp">${x}</span>`).join(' · ');   // 每段不拆行，窄屏只在 · 处换行
  }
  document.querySelectorAll('.sp-photo[data-photo]').forEach(box => {
    const ph = fishingSpotPhotos[box.dataset.photo], img = box.querySelector('img');
    if (!ph) { box.remove(); return; }
    img.onload = () => box.classList.add('ok');
    img.onerror = () => box.remove();   // 加载失败就不显示照片区
    img.src = spUrl(ph, 900);
    box.querySelector('.sp-zoom').addEventListener('click', e => {
      e.stopPropagation();
      const card = box.closest('.spot'), lbImg = document.getElementById('lb-img');
      document.getElementById('lb-title').innerHTML = esc(card.querySelector('h3').textContent) + '<small>' + esc(card.querySelector('.sp-en').textContent) + '</small>';
      lbImg.innerHTML = '<div class="lb-loading">加载大图中…</div>';
      const big = new Image(); big.alt = img.alt; big.referrerPolicy = 'no-referrer';
      big.onload = () => { lbImg.innerHTML = ''; lbImg.appendChild(big); };
      big.onerror = () => { lbImg.innerHTML = ''; const s = new Image(); s.src = img.src; s.alt = img.alt; lbImg.appendChild(s); };   // 大图失败就先放卡片上的图
      big.src = spUrl(ph, 2000);
      const cr = document.getElementById('lb-credit'); cr.innerHTML = spotCredit(ph); cr.classList.add('sp-credit');
      document.getElementById('lightbox').classList.add('open');
      document.body.style.overflow = 'hidden';
    });
  });
  // 卡片里的“钓点详情”按钮
  document.querySelectorAll('.sp-detail').forEach(b => b.addEventListener('click', () => window.openDetail && window.openDetail(b.closest('[data-detail]').dataset.detail)));
  // 别的大图打开时去掉钓点版权的小字样式
  new MutationObserver(() => { const lb = document.getElementById('lightbox'); if (!lb.classList.contains('open')) document.getElementById('lb-credit').classList.remove('sp-credit'); })
    .observe(document.getElementById('lightbox'), { attributes: true, attributeFilter: ['class'] });

  // ---------- 钓法详情页的视频：点了才加载 YouTube，离开页面就停掉 ----------
  document.querySelectorAll('.yt[data-id]').forEach(box => {
    const poster = box.querySelector('.yt-poster');
    poster.addEventListener('click', () => {
      const f = document.createElement('iframe');
      f.src = 'https://www.youtube-nocookie.com/embed/' + box.dataset.id + '?autoplay=1&playsinline=1&rel=0' + (box.dataset.start ? '&start=' + box.dataset.start : '');
      f.title = 'YouTube 视频';
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      f.allowFullscreen = true;
      poster.hidden = true; box.appendChild(f);
    });
    const page = box.closest('.detail');
    if (page) new MutationObserver(() => {
      if (!page.classList.contains('open')) { const f = box.querySelector('iframe'); if (f) f.remove(); poster.hidden = false; }
    }).observe(page, { attributes: true, attributeFilter: ['class'] });
  });

  // ---------- 钓法页筛选 ----------
  const howBtns = document.querySelectorAll('#how-filters button');
  howBtns.forEach(btn => btn.onclick = () => {
    howBtns.forEach(b => b.classList.remove('on'));
    btn.classList.add('on');
    const k = btn.dataset.k;
    document.querySelectorAll('.how-card, .how-group').forEach(el => {
      const kk = el.dataset.kind || el.dataset.k;
      el.style.display = (k === 'all' || kk === k) ? '' : 'none';
    });
  });
  const howOn = document.querySelector('#how-filters button.on'); if (howOn) howOn.click();

  // =====================================================================
  // 7 天天气 · 潮汐：温度、风（NWS）+ 潮汐（NOAA）+ 日出日落（本地计算）
  // 三行共用一条时间轴，一起左右滑动；点任一列看那个小时的全部信息
  // =====================================================================
  (() => {
    // 每个钓点用的坐标和最近的 NOAA 潮汐站
    const SPOTS = {
      '288new': { name: '288 新堤', lat: 28.944, lon: -95.293, st: '8772447', stName: 'Freeport' },
      '288old': { name: '288 旧堤', lat: 28.933, lon: -95.306, st: '8772447', stName: 'Freeport' },
      'seawolf': { name: '海狼公园', lat: 29.334, lon: -94.779, st: '8771450', stName: 'Galveston Pier 21' },
      '91':     { name: '91 街', lat: 29.262, lon: -94.84,  st: '8771510', stName: 'Galveston Pleasure Pier' },
      '61':     { name: '61 街', lat: 29.274, lon: -94.816, st: '8771510', stName: 'Galveston Pleasure Pier' },
      '17':     { name: '17 街', lat: 29.372, lon: -94.76,  st: '8771341', stName: 'Galveston Bay Entrance, North Jetty' },
      'tcd':    { name: 'TCD',   lat: 29.375, lon: -94.86,  st: '8771450', stName: 'Galveston Pier 21' },
    };
    const TZ = 'America/Chicago';
    const HOUR = 3600e3, DAYS = 7;
    const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const $ = id => document.getElementById(id);
    const page = $('detail-fc');

    // ---------- 时间工具：统一按休斯顿时间显示 ----------
    const fmtParts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: false, weekday: 'short' });
    function parts(t) {
      const o = {}; fmtParts.formatToParts(new Date(t)).forEach(p => o[p.type] = p.value);
      const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday);
      return { y: +o.year, m: +o.month, d: +o.day, h: (+o.hour) % 24, mi: +o.minute, wd, key: o.year + '-' + o.month + '-' + o.day };
    }
    const hm = t => { const p = parts(t); const ap = p.h < 12 ? 'AM' : 'PM'; return ((p.h + 11) % 12 + 1) + ':' + String(p.mi).padStart(2, '0') + ' ' + ap; };
    const hLabel = h => ((h + 11) % 12 + 1) + (h < 12 ? ' AM' : ' PM');

    // ---------- localStorage 缓存（读写失败就当没缓存） ----------
    function cget(k, maxAge) {
      try { const o = JSON.parse(localStorage.getItem(k) || 'null'); if (o && Date.now() - o.t < maxAge) return o; } catch (_) {}
      return null;
    }
    function cset(k, d) { try { localStorage.setItem(k, JSON.stringify({ t: Date.now(), d })); } catch (_) {} }
    async function getJSON(url, headers) {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 12000);
      try {
        const r = await fetch(url, { headers, signal: ctl.signal });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return await r.json();
      } finally { clearTimeout(tm); }
    }
    const retry = async (fn) => { try { return await fn(); } catch (_) { await new Promise(r => setTimeout(r, 1200)); return fn(); } };

    // ---------- NWS：逐小时温度、天气 + 原始网格数据里的精确风速风向 ----------
    // 逐小时预报（forecastHourly）里的风速被取整成 5 mph 的倍数；
    // 风速风向改从同一网格点的原始数据（forecastGridData）读，取不到时退回逐小时预报。
    const DUR = s => { const m = /P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(s) || []; return ((+m[1] || 0) * 24 + (+m[2] || 0) + (+m[3] || 0) / 60) * HOUR; };
    function gridHours(prop, conv) {           // 把「起始时间/持续多久」展开成每个整点一个值
      const out = {};
      ((prop && prop.values) || []).forEach(v => {
        if (v.value == null) return;
        const [st, du] = v.validTime.split('/');
        const t0 = Date.parse(st), t1 = t0 + DUR(du);
        for (let t = Math.ceil(t0 / HOUR) * HOUR; t < t1; t += HOUR) out[t] = conv(v.value);
      });
      return out;
    }
    const toMph = uom => /m_s/.test(uom || '') ? v => v * 2.23694 : /km_h/.test(uom || '') ? v => v * 0.621371 : v => v;
    const degToDir = d => DIRS[Math.round(((d % 360) + 360) % 360 / 22.5) % 16];

    async function loadNWS(sp) {
      const k = 'nws2:' + sp.lat + ',' + sp.lon;
      const fresh = cget(k, HOUR); if (fresh) return { periods: fresh.d, at: fresh.t };
      try {
        const H = { Accept: 'application/geo+json' };
        const pk = 'nwspt2:' + sp.lat + ',' + sp.lon;
        let urls = (cget(pk, 30 * 24 * HOUR) || {}).d;
        if (!urls) {
          const pt = await retry(() => getJSON('https://api.weather.gov/points/' + sp.lat + ',' + sp.lon, H));
          urls = { hourly: pt.properties.forecastHourly, grid: pt.properties.forecastGridData }; cset(pk, urls);
        }
        const [fc, grid] = await Promise.all([
          retry(() => getJSON(urls.hourly, H)),
          urls.grid ? retry(() => getJSON(urls.grid, H)).catch(() => null) : null,   // 网格数据失败就退回逐小时预报的风
        ]);
        const gp = grid && grid.properties;
        const ws = gp ? gridHours(gp.windSpeed, toMph(gp.windSpeed && gp.windSpeed.uom)) : {};
        const wd = gp ? gridHours(gp.windDirection, v => v) : {};
        const periods = fc.properties.periods.map(p => {
          const t = Date.parse(p.startTime);
          const fallback = (String(p.windSpeed).match(/\d+/g) || [0]).map(Number);
          return {
            t, temp: p.temperature, f: p.shortForecast, day: p.isDaytime,
            wind: ws[t] != null ? Math.round(ws[t]) : Math.round(fallback.reduce((a, b) => a + b, 0) / fallback.length),
            dir: wd[t] != null ? degToDir(wd[t]) : p.windDirection,
            pop: p.probabilityOfPrecipitation && p.probabilityOfPrecipitation.value,
          };
        });
        cset(k, periods);
        return { periods, at: Date.now() };
      } catch (e) {
        const stale = cget(k, 12 * HOUR);           // 联网失败：用 12 小时内的旧数据
        if (stale) return { periods: stale.d, at: stale.t, stale: true };
        throw e;
      }
    }

    // ---------- NOAA：高低潮时间，中间用余弦插值画曲线 ----------
    async function loadTide(sp) {
      const now = new Date(), y = new Date(now.getTime() - 24 * HOUR);
      const begin = y.getUTCFullYear() + String(y.getUTCMonth() + 1).padStart(2, '0') + String(y.getUTCDate()).padStart(2, '0');
      const k = 'tide:' + sp.st + ':' + begin;
      const c = cget(k, 12 * HOUR); if (c) return c.d;
      const url = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions&application=houston_fishing'
        + '&begin_date=' + begin + '&range=240&datum=MLLW&station=' + sp.st + '&time_zone=gmt&units=english&interval=hilo&format=json';
      const j = await retry(() => getJSON(url));
      if (!j.predictions) throw new Error((j.error && j.error.message) || 'no tide data');
      const pts = j.predictions.map(p => ({ t: Date.parse(p.t.replace(' ', 'T') + ':00Z'), v: +p.v, type: p.type }));
      cset(k, pts);
      return pts;
    }
    function tideAt(pts, t) {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        if (t >= a.t && t <= b.t) {
          const f = (t - a.t) / (b.t - a.t);
          return { v: a.v + (b.v - a.v) * (1 - Math.cos(Math.PI * f)) / 2, rising: b.v > a.v };
        }
      }
      return null;
    }

    // ---------- 日出日落（简化版 NOAA 太阳公式，误差约 1 分钟） ----------
    function sunTimes(y, m, d, lat, lon) {
      const rad = Math.PI / 180, J1970 = 2440588, J2000 = 2451545, dayMs = 864e5;
      const toJ = t => t / dayMs - 0.5 + J1970, fromJ = j => (j + 0.5 - J1970) * dayMs;
      const date = Date.UTC(y, m - 1, d, 12);
      const lw = rad * -lon, phi = rad * lat, e = rad * 23.4397;
      const n = Math.round(toJ(date) - J2000 - 0.0009 - lw / (2 * Math.PI));
      const ds = 0.0009 + lw / (2 * Math.PI) + n;
      const M = rad * (357.5291 + 0.98560028 * ds);
      const C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
      const L = M + C + rad * 102.9372 + Math.PI;
      const dec = Math.asin(Math.sin(e) * Math.sin(L));
      const Jnoon = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
      const w = Math.acos((Math.sin(-0.833 * rad) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec)));
      const Jset = J2000 + 0.0009 + (w + lw) / (2 * Math.PI) + n + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
      return { rise: fromJ(Jnoon - (Jset - Jnoon)), set: fromJ(Jset) };
    }

    // ---------- 天气文字 / 图标 ----------
    function wxInfo(f, day) {
      const s = (f || '').toLowerCase();
      if (/thunder|t-storm/.test(s)) return ['⛈️', '雷雨'];
      if (/snow|sleet|ice/.test(s)) return ['🌨️', '雨雪'];
      if (/rain|shower|drizzle/.test(s)) return ['🌧️', /slight|chance/.test(s) ? '可能雨' : '雨'];
      if (/fog|haze|smoke|mist/.test(s)) return ['🌫️', '雾'];
      if (/mostly cloudy|overcast|^cloudy/.test(s)) return ['☁️', '阴'];
      if (/partly|mostly sunny|mostly clear/.test(s)) return [day ? '⛅' : '☁️', '多云'];
      if (/sunny|clear|fair/.test(s)) return [day ? '☀️' : '🌙', '晴'];
      return [day ? '🌤️' : '🌙', f || ''];
    }
    const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    const DIR8 = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];   // 风向文字只用 8 个方位，箭头仍按 16 方位转
    const DIR_CN = { N: '北', NNE: '北偏东', NE: '东北', ENE: '东偏北', E: '东', ESE: '东偏南', SE: '东南', SSE: '南偏东', S: '南', SSW: '南偏西', SW: '西南', WSW: '西偏南', W: '西', WNW: '西偏北', NW: '西北', NNW: '北偏西' };

    // ---------- 渲染 ----------
    const X = $('fc-x'), track = $('fc-track');
    let state = null, COL = 52;

    function build(sp, nws, tide) {
      // 一屏正好 7 个小时
      COL = Math.max(34, Math.floor(X.clientWidth / 7));
      track.classList.toggle('narrow', COL < 46);
      track.style.setProperty('--col', COL + 'px');
      const start = Math.floor(Date.now() / HOUR) * HOUR;
      const cols = [];
      const today = parts(start);
      for (let t = start; ; t += HOUR) {
        const p = parts(t);
        const dayIdx = Math.round((Date.UTC(p.y, p.m - 1, p.d) - Date.UTC(today.y, today.m - 1, today.d)) / 864e5);
        if (dayIdx >= DAYS) break;
        cols.push({ t, p, dayIdx });
      }
      const byHour = {}; (nws ? nws.periods : []).forEach(x => byHour[x.t] = x);
      const days = [];
      cols.forEach((c, i) => {
        if (!days[c.dayIdx]) days[c.dayIdx] = { idx: c.dayIdx, p: c.p, first: i, sun: sunTimes(c.p.y, c.p.m, c.p.d, sp.lat, sp.lon) };
      });
      days.forEach(d => { d.hilo = (tide || []).filter(x => parts(x.t).key === d.p.key); });
      const isNight = t => { const d = days.find(x => x.p.key === parts(t).key); return d && (t + HOUR / 2 < d.sun.rise || t + HOUR / 2 > d.sun.set); };
      const cls = c => 'fc-c' + (c.p.h === 0 ? ' d0' : '') + (isNight(c.t) ? ' night' : '');

      state = { sp, cols, days, byHour, tide, nws, dayShown: -1 };
      track.style.width = cols.length * COL + 'px';

      $('fc-days').innerHTML = days.map(d => `<button type="button" role="tab" data-day="${d.idx}"><b>${dayName(d)}</b><small>${d.p.m}/${d.p.d}</small></button>`).join('');
      $('fc-days').querySelectorAll('button').forEach(b => b.onclick = () => {
        const d = days[+b.dataset.day];
        const six = cols.findIndex(c => c.dayIdx === d.idx && c.p.h === 6);
        state.lockUntil = Date.now() + 900;
        X.scrollTo({ left: d.idx === 0 ? 0 : (six >= 0 ? six : d.first) * COL, behavior: 'smooth' });
        showDay(d.idx);
      });

      $('fc-time').innerHTML = cols.map((c, i) => `<div class="${cls(c)}">${i === 0 ? '<b class="now">现在</b>' : c.p.h === 0 ? `<b>${c.dayIdx === 1 ? '明天' : c.p.m + '/' + c.p.d}</b>` : hLabel(c.p.h)}</div>`).join('');
      $('fc-wx').innerHTML = cols.map(c => {
        const w = byHour[c.t];
        if (!w) return `<div class="${cls(c)}"><span class="na">—</span></div>`;
        const [ic, tx] = w.ic ? [w.ic, w.tx] : wxInfo(w.f, w.day);
        const pop = w.pop > 0 ? `<span class="pop">${Math.round(w.pop)}%</span>` : '';   // 降水概率：0% 或没数据就不显示
        return `<div class="${cls(c)}" title="${tx}${w.pop > 0 ? ' · 降水概率 ' + Math.round(w.pop) + '%' : ''}"><span class="wi">${ic}</span>${pop}<b class="tp">${w.temp}°</b></div>`;
      }).join('');
      $('fc-wind').innerHTML = cols.map(c => {
        const w = byHour[c.t];
        if (!w) return `<div class="${cls(c)}"><span class="na">—</span></div>`;
        const deg = DIRS.indexOf(w.dir) * 22.5;
        const strong = w.wind >= 15 ? ' strong' : w.wind >= 10 ? ' mid' : '';
        return `<div class="${cls(c)}${strong}"><b class="ws">${w.wind}<small>mph</small></b>`
          + `<span class="wdir">` + (deg >= 0 ? `<svg class="wa" viewBox="0 0 24 24" style="transform:rotate(${deg + 180}deg)"><path d="M12 21.5V4.5M5 11.5 12 4.5l7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="butt" stroke-linejoin="miter"/></svg>` : '')
          + `<span class="wd">${deg >= 0 ? DIR8[Math.round(deg / 45) % 8] : (w.dir || '')}</span></span></div>`;
      }).join('');
      drawTide();
      X.scrollLeft = 0;
      showDay(0);
    }

    function drawTide() {
      const box = $('fc-tide'), { cols, tide } = state;
      const W = cols.length * COL, Hh = box.clientHeight || 176, top = 24, bot = 22;
      if (!tide || !tide.length) { box.innerHTML = `<div class="fc-tide-na">${state.tideErr ? '潮汐数据暂时获取不到' : '潮汐加载中…'}</div>`; return; }
      const t0 = cols[0].t, tEnd = cols[cols.length - 1].t, xOf = t => (t - t0) / HOUR * COL + COL / 2;
      const inRange = tide.filter(p => p.t >= t0 - 12 * HOUR && p.t <= tEnd + 12 * HOUR);
      const vs = inRange.map(p => p.v);
      // 固定范围：最高 2.30 ft，最低 -1.20 ft（万一实际潮位超出才往外扩，免得线被切掉）
      const lo = Math.min(-1.2, ...vs), hi = Math.max(2.3, ...vs);
      const yOf = v => top + (1 - (v - lo) / ((hi - lo) || 1)) * (Hh - top - bot);
      // 刻度：0.5 ft 一格
      const ticks = [];
      for (let v = Math.ceil(lo * 2) / 2; v <= hi + 1e-6; v += 0.5) ticks.push(+v.toFixed(1));
      const grid = ticks.map(v => `<line x1="0" x2="${W}" y1="${yOf(v)}" y2="${yOf(v)}" class="gl"/>`).join('');
      let d = '';
      for (let t = t0 - HOUR / 2; t <= tEnd + HOUR / 2; t += HOUR / 4) {
        const v = tideAt(tide, t); if (!v) continue;
        d += (d ? 'L' : 'M') + xOf(t).toFixed(1) + ' ' + yOf(v.v).toFixed(1);
      }
      const area = d ? d + `L${W} ${Hh}L0 ${Hh}Z` : '';
      // 最左边那格的数字往右挪，别被左侧刻度挡住
      const lx = x => x < 34 ? 34 : x, la = x => x < 34 ? ' text-anchor="start"' : '';
      // 高低潮：空心点 + 数值 + 时间
      const ext = inRange.filter(p => p.t >= t0 - HOUR / 2 && p.t <= tEnd + HOUR / 2);
      const extMarks = ext.map(p => {
        const x = xOf(p.t), y = yOf(p.v), H = p.type === 'H';
        return `<circle cx="${x}" cy="${y}" r="4.5" class="${H ? 'hi' : 'lo'}"/><text x="${lx(x)}" y="${H ? y - 9 : y + 16}" class="tl ${H ? 'th' : 'tlo'}"${la(x)}>${p.v.toFixed(1)} ft</text>`;
      }).join('');
      // 每 3 小时一个潮位（离高低潮太近的跳过，免得挤在一起）
      const every = cols.filter(c => c.p.h % 3 === 0).map(c => {
        if (ext.some(p => Math.abs(p.t - c.t) < 1.25 * HOUR)) return '';
        const v = tideAt(tide, c.t); if (!v) return '';
        const x = xOf(c.t), y = yOf(v.v);
        return `<circle cx="${x}" cy="${y}" r="3" class="mid"/><text x="${lx(x)}" y="${y - 8}" class="tl tm"${la(x)}>${v.v.toFixed(1)} ft</text>`;
      }).join('');
      const axis = ticks.map(v => `<span style="top:${yOf(v)}px">${v % 1 ? v.toFixed(1) : v}</span>`).join('');
      box.innerHTML = `<div class="fc-axis" aria-hidden="true">${axis}</div><svg width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}">
        <defs><linearGradient id="fcg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--primary)" stop-opacity=".30"/><stop offset="1" stop-color="var(--primary)" stop-opacity=".04"/></linearGradient></defs>
        ${grid}<path d="${area}" fill="url(#fcg)"/><path d="${d}" fill="none" stroke="var(--primary)" stroke-width="2.4" stroke-linejoin="round"/>
        <line x1="${COL / 2}" x2="${COL / 2}" y1="0" y2="${Hh}" class="nowline"/>
        ${every}${extMarks}</svg>`;
    }

    const dayName = d => d.idx === 0 ? '今天' : d.idx === 1 ? '明天' : WEEK[d.p.wd];
    function showDay(idx) {
      if (!state || state.dayShown === idx) return; state.dayShown = idx;
      const d = state.days[idx]; if (!d) return;
      $('fc-days').querySelectorAll('button').forEach(b => { const on = +b.dataset.day === idx; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); if (on) b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); });
      $('fc-day').innerHTML = `<div class="dy-sun">
          <div><span>🌅 ${dayName(d)}日出</span><b>${hm(d.sun.rise)}</b></div>
          <div><span>🌇 ${dayName(d)}日落</span><b>${hm(d.sun.set)}</b></div>
        </div>`;
    }

    // 滑动时：日期标签和下面的日出日落、高低潮跟着换
    let raf = 0;
    function onScroll() {
      if (!state || Date.now() < (state.lockUntil || 0)) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const i = Math.min(state.cols.length - 1, Math.floor((X.scrollLeft + X.clientWidth / 2) / COL));
        showDay(state.cols[i].dayIdx);
      });
    }
    X.addEventListener('scroll', onScroll, { passive: true });

    // ---------- 打开页面 ----------
    async function open(key) {
      const sp = SPOTS[key]; if (!sp) return;
      $('fc-title').textContent = sp.name + ' · 天气潮汐';
      state = null;
      ['fc-time', 'fc-wx', 'fc-wind', 'fc-tide', 'fc-days'].forEach(id => $(id).innerHTML = '');
      $('fc-day').innerHTML = '<div class="ro-loading">正在获取天气和潮汐…</div>';
      window.openDetail('detail-fc');
      const myKey = key; page.dataset.spot = key;
      const [n, t] = await Promise.allSettled([loadNWS(sp), loadTide(sp)]);
      if (page.dataset.spot !== myKey) return;          // 用户已经切到别的钓点
      const nws = n.status === 'fulfilled' ? n.value : null;
      const tide = t.status === 'fulfilled' ? t.value : null;
      build(sp, nws, tide);
      state.tideErr = !tide; if (!tide) { drawTide(); state.dayShown = -1; showDay(0); }
      const ago = nws ? Math.round((Date.now() - nws.at) / 60000) : null;
      const upd = nws ? (ago < 1 ? '刚刚更新' : ago + ' 分钟前更新' + (nws.stale ? '，联网失败，显示的是之前的数据' : '')) : '暂时获取不到';
      $('fc-src').innerHTML = `天气来自美国国家气象局（NWS，${upd}）。最近 3 天的预报通常比较准，第 4 天起仅供参考。<br>`
        + `潮汐来自 NOAA ${sp.stName} 潮汐站${tide ? '' : '（暂时获取不到）'}，按天文规律推算，不受预报天数影响，7 天都一样可靠；大风天实际水位可能会偏高或偏低。<br>`
        + `日出日落按钓点位置计算。`;
    }
    document.querySelectorAll('.fc-btn[data-spot]').forEach(b => b.addEventListener('click', () => open(b.dataset.spot)));
    // 卡片和详情页右上角的天气小标签，也打开同一个页面
    document.querySelectorAll('button.wx[data-lat]').forEach(b => b.addEventListener('click', () => {
      const k = Object.keys(SPOTS).find(k => SPOTS[k].lat === +b.dataset.lat && SPOTS[k].lon === +b.dataset.lon);
      if (k) open(k);
    }));
  })();

// ---------- 钓点页：海水 / 淡水开关（每次打开默认海水） ----------
(() => {
  const sw = document.querySelector('.water-switch'); if (!sw) return;
  const items = document.querySelectorAll('#spots [data-water]');
  function setWater(w, user) {
    sw.dataset.on = w;
    sw.setAttribute('aria-checked', w === 'fresh');
    items.forEach(el => { el.hidden = el.dataset.water !== w || (el.hasAttribute('data-secret') && !window.secretOn); });
    if (user && window.umami && window.umami.track) { try { window.umami.track('钓点水域', { 选择: w === 'fresh' ? '淡水' : '海水' }); } catch (_) {} }
  }
  sw.addEventListener('click', () => {
    setWater(sw.dataset.on === 'fresh' ? 'sea' : 'fresh', true);
    sw.classList.remove('nudge'); sw.classList.add('used');
    try { localStorage.setItem('waterUsed', String(Date.now())); } catch (_) {}
  });
  // 没点过（或上次点已超过 3 天）的用户：每次看到开关时，圆钮往另一边"探"两下，提示可以点
  let used = false; try { const t = +localStorage.getItem('waterUsed'); used = t > 1 && Date.now() - t < 3 * 864e5; } catch (_) {}
  if (used) sw.classList.add('used');
  else if ('IntersectionObserver' in window) {
    // 看得到开关时先探一次，之后只要还没点，每隔 8 秒再探一次；滑走或切页就停
    let timer = 0;
    const peek = () => {
      if (sw.classList.contains('used')) { clearInterval(timer); timer = 0; return; }
      sw.classList.remove('nudge'); void sw.offsetWidth; sw.classList.add('nudge');
    };
    new IntersectionObserver(es => es.forEach(e => {
      clearInterval(timer); timer = 0;
      if (!e.isIntersecting || sw.classList.contains('used')) return;
      peek(); timer = setInterval(peek, 8000);
    }), { threshold: 1 }).observe(sw);
  }
  setWater('sea', false); // 每次打开都默认海水
  window.setWater = w => setWater(w === 'fresh' ? 'fresh' : 'sea', false);
})();

// ---------- 萨默维尔湖：放水记录链接，每次打开都拼成"过去 3 个月到今天" ----------
(() => {
  const a = document.getElementById('usgs-flow'); if (!a) return;
  const d = x => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  const set = () => {
    const end = new Date(), start = new Date(end); start.setMonth(start.getMonth() - 3);
    a.href = 'https://waterservices.usgs.gov/nwis/dv/?format=rdb&sites=08110000&parameterCd=00060&startDT=' + d(start) + '&endDT=' + d(end);
  };
  set(); a.addEventListener('pointerdown', set); a.addEventListener('click', set);
  // 统计：点了 放水记录 还是 当前水位
  document.querySelectorAll('.usgs-link').forEach(l => l.addEventListener('click', () => {
    const t = l.querySelector('.addr-text'), name = t ? t.firstChild.textContent.trim() : '';
    if (window.umami && window.umami.track) { try { window.umami.track('萨默维尔湖水情', { 链接: name }); } catch (_) {} }
  }));
})();

// ---------- 分享链接直接打开某个钓点 / 钓组：比如 texashook.com/#spots/somerville ----------
(() => {
  const h = location.hash.slice(1); if (!h.includes('/')) return;
  const id = 'detail-' + h.split('/')[1], d = document.getElementById(id);
  if (!d || id === 'detail-fc') { try { history.replaceState(null, '', '#' + h.split('/')[0]); } catch (_) {} return; }
  // 淡水钓点：列表也切到淡水，返回时能看到它
  const card = document.querySelector('[data-detail="' + id + '"][data-water]');
  if (card && card.hasAttribute('data-secret')) window.secretOn = true; // 拿到隐藏钓点链接的人也能在列表里看到它
  if (card && window.setWater) window.setWater(card.dataset.water);
  // 先把当前这一条历史改成列表页，再推入详情页：这样点返回会回到列表，而不是离开网站
  try { history.replaceState(null, '', '#' + h.split('/')[0]); } catch (_) {}
  window.openDetail(id);
  if (window.statEvent) { const t = d.querySelector('.detail-bar-title'); window.statEvent('钓点详情', { 钓点: t ? t.textContent.trim() : id, 方式: '分享链接' }); }
})();

// ---------- 隐藏钓点：连续点 8 次「钓点」页签解锁（刷新后重新隐藏） ----------
(() => {
  const tab = document.querySelector('.tabbar a[data-tab="spots"]'), card = document.querySelector('.secret-spot');
  if (!tab || !card) return;
  let n = 0, last = 0;
  document.querySelectorAll('.tabbar a').forEach(t => t.addEventListener('click', () => {
    if (t !== tab) { n = 0; return; }
    const now = Date.now(); n = now - last < 1500 ? n + 1 : 1; last = now;
    if (n < 8 || window.secretOn) return;
    window.secretOn = true; n = 0;
    if (window.setWater) window.setWater('fresh');
    card.classList.add('secret-reveal');
    setTimeout(() => card.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    if (window.statEvent) window.statEvent('隐藏钓点', { 操作: '解锁' });
    try { toast('🎣 发现隐藏钓点！'); } catch (_) {}
  }));
})();

// ---------- Instagram 官方内嵌视频：打开详情页时才加载，关掉就移除；高度跟着 Instagram 自己报的内容高度走 ----------
document.querySelectorAll('.ig-embed[data-ig]').forEach(box => {
  const page = box.closest('.detail'); if (!page) return;
  new MutationObserver(() => {
    const f = box.querySelector('iframe');
    if (page.classList.contains('open')) {
      if (f) return;
      const n = document.createElement('iframe');
      n.src = 'https://www.instagram.com/reel/' + box.dataset.ig + '/embed/';
      n.title = 'Instagram 视频'; n.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      n.allowFullscreen = true; n.setAttribute('scrolling', 'no');
      n.addEventListener('load', () => box.classList.add('loaded'));
      box.appendChild(n);
    } else if (f) setTimeout(() => { if (!page.classList.contains('open')) { f.remove(); box.classList.remove('loaded'); box.style.height = ''; } }, 400);
  }).observe(page, { attributes: true, attributeFilter: ['class'] });
});
window.addEventListener('message', e => {
  if (!/^https:\/\/www\.instagram\.com$/.test(e.origin)) return;
  let d = e.data; try { if (typeof d === 'string') d = JSON.parse(d); } catch (_) { return; }
  if (!d || d.type !== 'MEASURE' || !d.details || !(d.details.height > 100)) return;
  document.querySelectorAll('.ig-embed iframe').forEach(f => { if (f.contentWindow === e.source) f.parentNode.style.height = Math.ceil(d.details.height) + 'px'; });
});

// ---------- 淡水钓点的天气按钮：直接去 weather.com（没有潮汐站），也记一下点击 ----------
document.querySelectorAll('a.sp-wx').forEach(a => a.addEventListener('click', () => {
  const card = a.closest('[data-detail]'), t = card && card.querySelector('h3');
  if (window.statEvent) window.statEvent('天气潮汐', { 钓点: t ? t.textContent.trim() : '未知', 位置: '钓点卡片' });
}));

// ---------- 暂时不可用的摄像头（288 新堤）：点了不跳转，弹窗说明 ----------
(() => {
  let box;
  function close() { if (!box) return; box.classList.remove('show'); setTimeout(() => { box.hidden = true; }, 200); }
  function open() {
    if (!box) {
      box = document.createElement('div');
      box.className = 'cam-off'; box.hidden = true;
      box.innerHTML = '<div class="cam-off-card" role="alertdialog" aria-modal="true" aria-labelledby="cam-off-t">' +
        '<div class="cam-off-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5"/><path d="M3 3l18 18"/></svg></div>' +
        '<h3 id="cam-off-t">实时监控暂时不可用</h3>' +
        '<p>这个摄像头目前看不了，恢复后我们会第一时间更新。</p>' +
        '<button type="button" class="cam-off-ok">知道了</button></div>';
      document.body.appendChild(box);
      box.addEventListener('click', e => { if (e.target === box || e.target.closest('.cam-off-ok')) close(); });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && box && !box.hidden) close(); });
    }
    box.hidden = false; requestAnimationFrame(() => box.classList.add('show'));
    box.querySelector('.cam-off-ok').focus();
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('a.cam[data-unavailable]'); if (!a) return;
    e.preventDefault(); e.stopPropagation(); open();
  });
})();
