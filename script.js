(() => {
  'use strict';
  const $ = id => document.getElementById(id);

  /* content.js 내용 채우기 */
  const C = window.CONTENT || {};
  document.querySelectorAll('[data-fill]').forEach(el => {
    const v = String(C[el.dataset.fill] || '').trim();
    if (v) {
      if (el.dataset.link) {
        const a = document.createElement('a');
        a.href = el.dataset.link + (el.dataset.link === 'tel:' ? v.replace(/[^\d+]/g, '') : v);
        a.textContent = v;
        el.append(a);
      } else el.textContent = v;
    } else if (C.hideEmpty) {
      (el.closest('[data-row]') || el).remove();
    } else {
      const s = document.createElement('span');
      s.className = 'empty';
      s.textContent = '채울 곳: ' + el.dataset.name;
      el.append(s);
    }
  });

  /* 제품 구성: 버튼을 누를 때만 3D를 불러옴 */
  const stage = $('stage'), b3 = $('open3d');
  if (stage && b3) b3.onclick = () => {
    const old = stage.querySelector('iframe');
    if (old) old.remove();
    else {
      const f = document.createElement('iframe');
      f.src = 'structure.html?embed=1&open=1';
      f.title = 'ComboGuard 3D 제품 구성';
      stage.append(f);
    }
    stage.classList.toggle('on', !old);
    b3.textContent = old ? '3D로 보기' : '그림으로 보기';
  };

  /* 휴대폰 메뉴 */
  const nav = $('nav'), mb = $('menuBtn');
  const menu = open => { nav.classList.toggle('open', open); mb.setAttribute('aria-expanded', open); mb.textContent = open ? '닫기' : '메뉴'; };
  mb.onclick = () => menu(!nav.classList.contains('open'));
  nav.onclick = e => { if (e.target.closest('a')) menu(false); };
  addEventListener('keydown', e => { if (e.key === 'Escape') menu(false); });

  /* 32대 연결 그림 */
  $('chain').innerHTML = '<i></i>'.repeat(32);

  /* 차단 체험 */
  const ch = [
    { load: 2.10, set: 2.50, trip: '' },
    { load: 3.10, set: 3.50, trip: '' },
    { load: 0.84, set: 2.80, trip: '' }
  ];
  let cur = 0;
  const rows = [...document.querySelectorAll('#lcd .l-row:not(.l-head)')];
  const tabs = [...document.querySelectorAll('[data-ch]')];
  const load = $('load'), set = $('set'), msg = $('msg');

  function draw(note) {
    /* 실제 제품처럼 한 채널에서 이상이 생기면 세 채널을 모두 차단한다 */
    if (!ch.some(c => c.trip)) ch.forEach(c => { if (c.load > c.set) c.trip = '과전류'; });
    if (ch.some(c => c.trip)) ch.forEach(c => { if (!c.trip) c.trip = '함께'; });
    const src = ch.findIndex(c => c.trip && c.trip !== '함께');
    rows.forEach((r, i) => {
      const c = ch[i], s = r.querySelectorAll('span');
      r.classList.toggle('on', i === cur);
      r.classList.toggle('trip', !!c.trip);
      s[0].textContent = c.trip ? '차단' : c.load.toFixed(2);
      s[1].textContent = c.set.toFixed(2);
    });
    tabs.forEach((t, i) => t.setAttribute('aria-pressed', i === cur));
    const c = ch[cur];
    load.value = c.load; set.value = c.set;
    $('loadOut').textContent = c.load.toFixed(2) + ' A';
    $('setOut').textContent = c.set.toFixed(2) + ' A';
    const any = ch.some(x => x.trip);
    $('res').classList.toggle('need', any);
    msg.classList.toggle('bad', !!c.trip);
    const text = c.trip
      ? (note || `CH${src + 1} ${ch[src].trip === '단락' ? '단락으로' : '과전류로'} 세 채널이 모두 차단됐습니다. ${ch[src].trip === '과전류' ? `CH${src + 1} 부하를 줄인 뒤 ` : ''}RESET을 누르면 다시 켜집니다.`)
      : `CH${cur + 1} 정상 공급 중입니다. 설정값까지 ${(c.set - c.load).toFixed(2)} A 남았습니다.`;
    if (msg.textContent !== text) msg.textContent = text;
  }
  tabs.forEach((t, i) => t.onclick = () => { cur = i; draw(); });
  load.oninput = () => { ch[cur].load = +load.value; draw(); };
  set.oninput = () => { ch[cur].set = +set.value; draw(); };
  $('short').onclick = () => { if (!ch.some(c => c.trip)) ch[cur].trip = '단락'; draw(); };
  const reset = () => {
    ch.forEach(c => c.trip = '');
    const over = ch.findIndex(c => c.load > c.set);
    draw(`CH${over + 1} 부하가 아직 설정값보다 커서 다시 차단됐습니다. 부하 전류를 먼저 줄여 주세요.`);
  };
  $('reset').onclick = reset;
  $('res').onclick = reset;
  draw();
})();
