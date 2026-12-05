// 现场抓拍页面（cam/*.html）
// 合规思路：
// · 图片由用户浏览器直接向摄像头方服务器（Ozolio）请求，本站不下载、不保存、不代理、不重新托管；
// · 打开页面时只取 1 张；之后只有用户手动点「刷新画面」才再取，每次点完冷却 10 秒；没有后台自动轮询；
// · 图片上不叠加任何标签，原图里的 Logo、水印和摄像头时间戳完整保留；
// · 页面下方注明来源和权利归属，并链接回官方直播页面。
(() => {
  const SNAP = 'https://relay.ozolio.com/pub.cgi?cmd=snap&oid=';
  const COOLDOWN = 10; // 秒
  const box = document.querySelector('.snap[data-oid]'); if (!box) return;
  const img = box.querySelector('.snap-img'), msg = box.querySelector('.snap-msg'), time = box.querySelector('.snap-time');
  const btn = box.querySelector('.snap-btn'), label = btn.textContent;
  let busy = false, cd = 0;
  const pad = n => String(n).padStart(2, '0');
  function load() {
    if (busy) return; busy = true;
    const pre = new Image();
    pre.onload = () => {
      busy = false; img.src = pre.src; img.hidden = false; msg.hidden = true;
      const d = new Date();
      // 这是浏览器加载这张图的时间，不是摄像头拍摄时间（拍摄时间以原图上的时间戳为准）
      time.textContent = '加载时间 ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    };
    pre.onerror = () => { busy = false; if (img.hidden) { msg.textContent = '画面暂时取不到，稍后再试'; msg.hidden = false; } };
    if (img.hidden) { msg.textContent = '正在加载画面…'; msg.hidden = false; }
    pre.src = SNAP + box.dataset.oid + '&t=' + Date.now();
  }
  btn.addEventListener('click', () => {
    if (btn.disabled) return;
    load();
    let left = COOLDOWN; btn.disabled = true; btn.textContent = left + ' 秒后可再刷新';
    clearInterval(cd);
    cd = setInterval(() => {
      left -= 1;
      if (left <= 0) { clearInterval(cd); btn.disabled = false; btn.textContent = label; }
      else btn.textContent = left + ' 秒后可再刷新';
    }, 1000);
    try { if (window.umami) window.umami.track('现场抓拍', { 钓点: box.dataset.spot || '', 操作: '刷新' }); } catch (_) {}
  });
  load();
  // 返回：从本站点进来就退回上一页（回到原来的滚动位置），否则回钓点页
  const back = document.querySelector('.sp-back');
  if (back) back.addEventListener('click', e => {
    try { if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) { e.preventDefault(); history.back(); } } catch (_) {}
  });
})();
