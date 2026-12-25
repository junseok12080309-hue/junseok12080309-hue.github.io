/* ComboGuard 웹 모니터 : 화면 */
(() => {
'use strict';
const $ = id => document.getElementById(id), C = window.CG, MAX = 100000, COL = ['--c0', '--c1', '--c2'];
const fix = (v, d) => Number.isFinite(v) ? v.toFixed(d) : '–', css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
let poller = null, demo = false, st = '', cur = null, slow = {}, rows = [], port = null, dirty = false, unsaved = false, fw = null, fl = null, busy = false, setsKey = '';

/* ---------- 알림 ---------- */
let tt; const toast = s => { $('toast').textContent = s; $('toast').classList.add('show'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('show'), 4000); };
let answer = null; const reply = v => { const r = answer; answer = null; if ($('dlg').open) $('dlg').close(); if (r) r(v); };
$('dY').onclick = () => reply(true); $('dN').onclick = () => reply(false); $('dlg').oncancel = e => { e.preventDefault(); reply(false); };
const tell = (t, s, yes) => { reply(false); $('dT').textContent = t; $('dS').textContent = s; $('dY').hidden = !yes; $('dY').textContent = yes || ''; $('dN').textContent = yes ? '취소' : '닫기'; $('dlg').showModal(); return new Promise(r => answer = r); };

/* ---------- 탭 ---------- */
const tabs = [0, 1, 2].map(i => $('t' + i));
const tab = k => { tabs.forEach((t, i) => { t.setAttribute('aria-selected', i === k); t.tabIndex = i === k ? 0 : -1; $('p' + i).hidden = i !== k; }); if (k === 0) draw(); };
tabs.forEach((t, i) => { t.onclick = () => tab(i); t.onkeydown = e => { const m = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? 2 : 0; if (m) { const k = (i + m) % 3; tab(k); tabs[k].focus(); } }; });

/* ---------- 채널 ---------- */
const arc = (a, b) => { const P = t => { const r = (t - 210) * Math.PI / 180; return [110 + 84 * Math.sin(r + Math.PI / 2 - Math.PI / 2), 100 - 84 * Math.cos(r)]; }, [x, y] = P(a), [u, v] = P(b); return `M${x.toFixed(2)} ${y.toFixed(2)}A84 84 0 ${b - a > 180 ? 1 : 0} 1 ${u.toFixed(2)} ${v.toFixed(2)}`; };
const A0 = 75, SW = 270;                                  // 270도 눈금
$('chs').innerHTML = [0, 1, 2].map(i => `<section class="ch" style="--c:var(${COL[i]})"><div class="top"><span class="nm">CH${i + 1}</span><span class="pill">–</span><span class="sw"><button class="b" data-on="1" aria-label="CH${i + 1} 켜기">ON</button><button class="b" data-on="0" aria-label="CH${i + 1} 끄기">OFF</button></span></div>
<svg viewBox="0 0 220 172" aria-hidden="true"><path d="${arc(A0, A0 + SW)}" fill="none" stroke="#39424b" stroke-width="10" stroke-linecap="round"/><path class="v" fill="none" stroke="var(--c)" stroke-width="10" stroke-linecap="round"/><text x="110" y="112" font-size="42" font-weight="500" class="n">–</text><text x="110" y="138" font-size="14" class="sub">–</text></svg>
<div class="foot"><span>차단 설정 <b class="lim">–</b> A</span><span>최대 <b class="pk">–</b> A</span></div></section>`).join('');
const chs = [...document.querySelectorAll('.ch')].map((e, i) => {
  e.querySelectorAll('[data-on]').forEach(b => b.onclick = () => write(0xB6 + i, [+b.dataset.on], `CH${i + 1} ${b.dataset.on === '1' ? '켜기' : '끄기'}`));
  return { e, q: s => e.querySelector(s) };
});

/* ---------- 표시 ---------- */
const at = (c, i) => slow[c] ? C.f32(slow[c], i) : NaN;
function say(k, icon, t, s) { $('state').className = 'state ' + k; $('stI').textContent = icon; if ($('stT').textContent !== t) $('stT').textContent = t; $('stS').textContent = s; $('stS').hidden = !s; }
function show() {
  const c = cur, live = !!poller && st === 'ok' && !!c, hurt = slow[0xE2] && slow[0xE2][0];
  if (fl) say('', '↓', $('fwT').textContent || '펌웨어 다운로드', '모니터링을 멈추고 부트 모드 통신을 하고 있습니다.');
  else if (!poller) say('', '–', '연결되지 않음', navigator.serial ? 'USB-RS422 변환기를 꽂고 [제품 연결]을 누른 뒤 통신 포트를 고르세요.' : '데모로 화면을 먼저 볼 수 있습니다.');
  else if (st === 'silent') say('warn', '!', '제품의 응답이 없습니다', '제품 전원, 통신선, 제품 주소를 확인해 주세요. 응답이 오면 자동으로 이어집니다.');
  else if (st === 'unplugged') say('bad', '!', '통신선이 빠졌습니다', '변환기를 다시 꽂으면 자동으로 이어집니다. 다른 프로그램이 포트를 쓰고 있으면 꺼 주세요.');
  else if (!c) say('', '…', '제품의 응답을 기다리는 중', '');
  else if (c.err) say('bad', '!', C.errName(c.err), '제품이 세 채널의 출력을 모두 차단했습니다. 표시된 값은 에러가 난 순간의 값입니다.' + (hurt ? ' 출력 소자 파손도 의심됩니다.' : ''));
  else if (hurt) say('bad', '!', '출력 소자 파손 의심', '채널을 켜기 전에 전류가 흘렀습니다. 제품을 점검해 주세요.');
  else say('good', '✓', '정상', '마지막 갱신 ' + new Date(c.t).toLocaleTimeString('ko-KR', { hour12: false }));
  $('demoTag').hidden = !(demo && (poller || rows.length));
  chs.forEach((k, i) => {
    const hit = live && C.hits(c.err, i), cut = live && c.err, on = live && c.on[i], v = live ? c.i[i] : NaN, m = at(0xD2, i), r = v / m;
    k.e.classList.toggle('bad', !!hit);
    const p = k.q('.pill'); p.className = 'pill' + (cut ? ' cut' : on ? ' on' : ''); p.textContent = !live ? '–' : cut ? (hit ? (c.err >= 4 && c.err <= 6 ? '과전류' : '단락') : '차단됨') : on ? '켜짐' : '꺼짐';
    k.q('.n').textContent = live ? fix(v, 2) : '–'; k.q('.sub').textContent = Number.isFinite(r) ? `A · 설정의 ${Math.round(r * 100)} %` : 'A';
    k.q('.v').setAttribute('d', r > 0.005 ? arc(A0, A0 + SW * Math.min(1, r)) : ''); k.q('.lim').textContent = fix(m, 2); k.q('.pk').textContent = fix(at(0xDF, i), 2);
    k.q('[data-on="1"]').disabled = !live || busy || !!on || !!c.err; k.q('[data-on="0"]').disabled = !live || busy || !on;
  });
  $('nV').textContent = live ? fix(c.v, 1) : '–'; $('nT').textContent = live ? fix(c.temp, 1) : '–'; $('nH').textContent = slow[0xD6] ? C.u32(slow[0xD6]).toLocaleString() : '–';
  $('nM').textContent = slow[0xDE] ? C.msgName(slow[0xDE][0]) : '–'; $('nP').textContent = slow[0xE1] ? C.model(slow[0xE1][0]) : '–';
  sets(live); ['save', 'reset', 'peak'].forEach(x => $(x).disabled = !live || busy);
  $('conn').textContent = poller && !demo ? '연결 끊기' : '제품 연결'; $('conn').disabled = !navigator.serial || demo && !!poller || !!fl; $('demo').textContent = demo && poller ? '데모 끝내기' : '데모 보기'; $('demo').disabled = !!fl || !!poller && !demo; $('addr').disabled = !!poller;
  $('csv').disabled = !rows.length; $('count').textContent = `측정 기록 ${rows.length.toLocaleString()}건. 이 창을 닫으면 사라집니다.`;
  $('go').disabled = !fw || !!fl || !navigator.serial; $('ob').disabled = $('ver').disabled = !!fl || !navigator.serial; $('fw').disabled = $('fwL').disabled = $('fwD').disabled = !!fl; $('stop').hidden = !fl || fl.touched;
}

/* ---------- 설정 ---------- */
function sets(live) {
  const id = slow[0xE1] ? slow[0xE1][0] : 0, list = C.PARAMS.filter(p => !p.only || p.only === id), key = list.map(p => p.set).join();
  if (key !== setsKey) {
    setsKey = key; const g = [...new Set(list.map(p => p.g))];
    $('sets').innerHTML = g.map(n => `<section class="card"><h2>${n}</h2>${list.filter(p => p.g === n).map(p => `<form class="row" data-c="${p.set}"><span>${p.n}</span><span><output>–</output><br><small>${p.min.toFixed(p.d)} ~ ${p.max.toFixed(p.d)}</small></span><input type="number" step="${10 ** -p.d}" min="${p.min}" max="${p.max}" aria-label="${n} ${p.n}" placeholder="새 값" required><button class="b">적용</button></form>`).join('')}</section>`).join('');
    document.querySelectorAll('.row').forEach(f => f.onsubmit = async e => { e.preventDefault(); const p = C.PARAMS.find(x => x.set === +f.dataset.c), v = f.querySelector('input').valueAsNumber; if (await write(p.set, C.enc(+v.toFixed(p.d)), `${p.g} ${p.n} ${v.toFixed(p.d)}${p.u}`)) { dirty = true; f.querySelector('input').value = ''; } });
  }
  document.querySelectorAll('.row').forEach(f => { const p = C.PARAMS.find(x => x.set === +f.dataset.c); f.querySelector('output').textContent = slow[p.get] ? `${fix(at(p.get, p.i), p.d)} ${p.u}` : '–'; f.querySelector('button').disabled = f.querySelector('input').disabled = !live || busy; });
}
async function write(cmd, data, name) {
  if (!poller || busy) return false; busy = true; show(); let r;
  try { r = await poller.send(cmd, data); } catch (e) { r = 'fail'; name = e.message; }
  busy = false; toast(name + ': ' + { pass: '적용했습니다', fail: '제품이 거절했습니다', none: '제품의 응답이 없습니다. 적용됐는지 확인해 주세요', unsure: '저장됐는지 확인하지 못했습니다' }[r]); show(); return r === 'pass';
}
$('save').onclick = async () => { if (await write(0xC6, [], '제품에 저장')) dirty = false; };
$('reset').onclick = () => write(0xC7, [], '에러 리셋'); $('peak').onclick = () => write(0xCA, [], '최대 전류 기록 지우기');

/* ---------- 연결 ---------- */
const pick = async () => { try { port = await navigator.serial.requestPort(); return true; } catch (e) { return false; } };
const same = (a, b) => { const x = a.getInfo(), y = b.getInfo(); return x.usbVendorId === y.usbVendorId && x.usbProductId === y.usbProductId; };
/* 변환기를 뺐다 꽂으면 브라우저가 새 포트로 알려 주므로 같은 변환기를 다시 찾는다 */
const reopen = async () => { const l = await navigator.serial.getPorts(); if (!l.includes(port)) { const p = l.find(x => same(x, port)); if (!p) throw new Error('no port'); port = p; } return C.WebLink.open(port); };
function begin(link, open) {
  cur = null; slow = {}; st = 'wait'; rows = []; dirty = unsaved = false; const p = poller = new C.Poller(open, Math.min(32, Math.max(1, +$('addr').value || 1)), {
    state: s => { if (poller !== p) return; st = s; if (s !== 'ok' && s !== 'wait') { slow = {}; if (rows.length && !rows[rows.length - 1].gap) rows.push({ t: Date.now(), gap: true }); } show(); draw(); },
    sample: (s, sl) => { if (poller !== p) return; st = 'ok'; cur = s; slow = sl; rows.push(s); unsaved = !demo; if (rows.length > MAX) rows.splice(0, MAX / 10); show(); draw(); } });
  p.every = +$('rate').value; p.start(link); show(); draw();
}
async function end() { const p = poller; if (!p) return; await p.stop(); poller = null; cur = null; slow = {}; st = ''; busy = false; show(); }
const leave = async () => !(dirty && !demo) || await tell('저장하지 않은 설정이 있습니다', '전원을 끄면 이전 값으로 돌아갑니다. 그래도 연결을 끊을까요?', '연결 끊기');
$('conn').onclick = async () => {
  if (poller) { if (await leave()) await end(); return; }
  if (rows.length && unsaved && !await tell('측정 기록이 지워집니다', 'CSV로 저장하지 않은 기록이 있습니다. 새로 연결할까요?', '새로 연결')) return;
  if (!await pick()) return;
  try { const l = await C.WebLink.open(port); demo = false; begin(l, reopen); }
  catch (e) { tell('포트를 열지 못했습니다', '이 포트를 쓰는 다른 프로그램(PC용 모니터 등)이 있으면 끄고 다시 연결해 주세요.'); }
};
$('demo').onclick = async () => { if (poller) { await end(); rows = []; demo = false; show(); draw(); return; } if (rows.length && unsaved && !await tell('측정 기록이 지워집니다', 'CSV로 저장하지 않은 기록이 있습니다. 데모를 시작할까요?', '데모 시작')) return; demo = true; begin(new C.DemoLink(), async () => new C.DemoLink()); };
$('rate').onchange = () => { if (poller) poller.every = +$('rate').value; };
addEventListener('beforeunload', e => { if (fl && fl.touched || dirty && !demo || unsaved && rows.length) e.preventDefault(); });

/* ---------- 그래프 ---------- */
let mx = -1; const cv = $('cv');
cv.onpointermove = e => { mx = e.offsetX; draw(); }; cv.onpointerleave = () => { mx = -1; draw(); }; $('what').onchange = $('span').onchange = () => draw(); new ResizeObserver(() => draw()).observe(cv);
function draw() {
  if ($('p0').hidden) return; const W = cv.clientWidth, H = cv.clientHeight, D = devicePixelRatio || 1; if (!W) return;
  if (cv.width !== Math.round(W * D) || cv.height !== Math.round(H * D)) { cv.width = Math.round(W * D); cv.height = Math.round(H * D); }
  const g = cv.getContext('2d'); g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H); g.font = '13px "IBM Plex Sans KR",sans-serif';
  const w = $('what').value, multi = w === 'i', ser = multi ? [0, 1, 2].map(k => ({ n: 'CH' + (k + 1), c: css(COL[k]), f: s => s.i[k] })) : [{ n: '', c: css('--c0'), f: s => s[w] }], dec = multi ? 2 : 1, unit = { i: 'A', v: 'V', temp: '℃' }[w];
  const L = multi ? ser.map((s, i) => `<span><i style="background:var(${COL[i]})"></i>${s.n}</span>`).join('') : ''; if ($('legend').innerHTML !== L) $('legend').innerHTML = L;
  const span = +$('span').value * 1000, t1 = rows.length ? rows[rows.length - 1].t : Date.now(), t0 = t1 - span; let k0 = rows.length; while (k0 > 0 && rows[k0 - 1].t >= t0) k0--;
  const v = rows.slice(k0), good = v.filter(s => !s.gap); let lo = Infinity, hi = -Infinity; for (const s of good) for (const q of ser) { const y = q.f(s); if (Number.isFinite(y)) { lo = Math.min(lo, y); hi = Math.max(hi, y); } }
  if (!Number.isFinite(lo)) { lo = 0; hi = 4; g.fillStyle = css('--soft'); g.textAlign = 'center'; g.fillText('연결하면 여기에 그래프가 나옵니다', W / 2, H / 2); }
  if (multi) { lo = Math.min(0, lo); hi = Math.max(1, hi * 1.1); } else { const m = Math.max(.5, (hi - lo) * .2); lo -= m; hi += m; }
  const raw = (hi - lo) / 4, e = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map(x => x * e).find(x => x >= raw - 1e-9); lo = Math.floor(lo / step + 1e-9) * step; hi = Math.ceil(hi / step - 1e-9) * step;
  const x0 = 44, x1 = W - 8, y0 = 10, y1 = H - 26, X = t => x0 + (t - t0) / span * (x1 - x0), Y = q => y1 - (q - lo) / (hi - lo) * (y1 - y0);
  g.strokeStyle = css('--line'); g.fillStyle = css('--soft'); g.lineWidth = 1; g.textAlign = 'right'; for (let q = lo; q <= hi + step / 2; q += step) { const y = Math.round(Y(q)) + .5; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); g.fillText(q.toFixed(step < 1 ? 1 : 0), x0 - 8, y + 4); }
  const N = W < 520 ? 2 : 4; for (let i = 0; i <= N; i++) { g.textAlign = i === 0 ? 'left' : i === N ? 'right' : 'center'; g.fillText(new Date(t0 + span * i / N).toLocaleTimeString('ko-KR', { hour12: false }), X(t0 + span * i / N), H - 6); }
  g.lineWidth = 2; g.lineJoin = 'round';
  for (const q of ser) {          // 한 픽셀 안의 최소와 최대를 모두 그려 순간값이 사라지지 않게 한다
    g.strokeStyle = q.c; g.beginPath(); let down = false, px = null, mn, mxx, en; const to = y => { down ? g.lineTo(px, Y(y)) : g.moveTo(px, Y(y)); down = true; }, flush = () => { if (px === null) return; if (mn !== mxx) { to(mn); to(mxx); } to(en); px = null; };
    for (const s of v) { const y = s.gap ? NaN : q.f(s); if (!Number.isFinite(y)) { flush(); down = false; continue; } const x = Math.round(X(s.t)); if (x !== px) { flush(); px = x; mn = mxx = y; } mn = Math.min(mn, y); mxx = Math.max(mxx, y); en = y; } flush(); g.stroke();
  }
  if (mx >= x0 && good.length) {
    const s = good.reduce((a, b) => Math.abs(X(b.t) - mx) < Math.abs(X(a.t) - mx) ? b : a), x = X(s.t), lines = [new Date(s.t).toLocaleTimeString('ko-KR', { hour12: false }), ...ser.map(q => `${q.n} ${fix(q.f(s), dec)} ${unit}`.trim())], bw = 112, bx = x + 12 + bw > W ? x - 12 - bw : x + 12;
    g.strokeStyle = css('--soft'); g.lineWidth = 1; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke(); g.fillStyle = '#0c0e10ee'; g.fillRect(bx, y0, bw, 12 + lines.length * 20); g.textAlign = 'left'; lines.forEach((l, i) => { if (i && multi) { g.fillStyle = ser[i - 1].c; g.fillRect(bx + 10, y0 + 12 + i * 20, 10, 3); } g.fillStyle = i ? css('--ink') : css('--soft'); g.fillText(l, bx + (i && multi ? 26 : 10), y0 + 18 + i * 20); });
  }
}
$('csv').onclick = () => {
  const p = (n, l = 2) => String(n).padStart(l, '0'), T = t => { const d = new Date(t); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`; };
  const out = [...(demo ? ['데모 모의 데이터 (실제 제품의 값이 아님)'] : []), '시각,CH1 전류(A),CH2 전류(A),CH3 전류(A),입력 전압(V),온도(℃),CH1 ON 설정,CH2 ON 설정,CH3 ON 설정,에러 코드,상태', ...rows.map(s => s.gap ? T(s.t) + ',,,,,,,,,,통신 끊김' : [T(s.t), ...s.i.map(x => fix(x, 3)), fix(s.v, 2), fix(s.temp, 1), ...s.on.map(x => +x), s.err, '"' + C.errName(s.err) + '"'].join(','))];
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + out.join('\r\n')], { type: 'text/csv' })); a.download = `ComboGuard_${T(Date.now()).slice(0, 16).replace(/[-: ]/g, '')}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); unsaved = false;
};

/* ---------- 펌웨어 ---------- */
let fwAll = [];                                            // 홈페이지에 저장된 펌웨어 + 이 브라우저에 추가한 펌웨어, 최신 버전부터
const ver = x => (x.version.match(/^V(\d+)\.(\d+)\.(\d+)$/) || [0, 0, 0, 0]).slice(1).reduce((s, v) => s * 1000 + +v, 0), fwDay = n => { const m = n.match(/_(\d\d)(\d\d)(\d\d)(?!\d)/); return m ? `20${m[1]}.${m[2]}.${m[3]}` : ''; };
const sameFw = (a, b) => a.size === b.size && a.data.every((x, i) => x === b.data[i]);
const box = (mode, run) => new Promise((ok, no) => {       // 추가한 파일을 이 브라우저에 보관
  const o = indexedDB.open('comboguard', 1); o.onupgradeneeded = () => o.result.createObjectStore('fw', { autoIncrement: true }); o.onerror = () => no(o.error);
  o.onsuccess = () => { const d = o.result, t = d.transaction('fw', mode), r = run(t.objectStore('fw')); t.oncomplete = () => { d.close(); ok(r.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error); }; };
});
function fwPut(x) { const old = fwAll.find(y => sameFw(x, y)); if (old) return old; fwAll.push(x); fwAll.sort((a, b) => ver(b) - ver(a) || b.day.localeCompare(a.day)); return x; }
function fwShow() {
  $('fwL').replaceChildren(...fwAll.map((x, i) => new Option([x.version, x.day, x.added && '추가한 파일'].filter(Boolean).join(' · '), i))); $('fwL').value = fwAll.indexOf(fw); $('fwL').hidden = !fwAll.length; $('fwD').hidden = !fw || !fw.added;
  const top = fwAll.find(x => !x.added);
  $('fwN').textContent = !fw ? '저장된 펌웨어를 불러오지 못했습니다. 인터넷 연결을 확인하거나 파일을 추가해 주세요.' : `${fw.model} · ${fw.version} · ${fw.size.toLocaleString()} 바이트` + (top && ver(fw) < ver(top) ? ` · 이전 버전입니다 (최신 ${top.version})` : ''); show();
}
const MIN = 'V1.0.5';                                     // 이보다 이전 버전은 목록에 넣지 않고 다운로드도 막는다
const fwMake = (data, name, added) => { const x = Object.assign(C.parseFw(data, name), { day: fwDay(name), added, name }); if (ver(x) < ver({ version: MIN })) throw new Error(`${MIN} 이상의 펌웨어만 쓸 수 있습니다.\n고른 파일: ${x.version}`); return x; };
async function fwLoad() {
  let list = []; try { const r = await fetch('firmware/list.json', { cache: 'no-cache' }); if (r.ok) list = await r.json(); } catch (e) { }
  await Promise.all(list.map(async x => { try { const r = await fetch('firmware/' + x.file, { cache: 'no-cache' }), d = new Uint8Array(await r.arrayBuffer()); if (r.ok && d.length === x.size) fwPut(fwMake(d, x.file, false)); } catch (e) { } }));
  const first = fwAll[0];                                  // 처음에는 홈페이지의 최신 버전
  try { const k = await box('readonly', s => s.getAllKeys()), v = await box('readonly', s => s.getAll()); v.forEach((x, i) => { try { const y = fwMake(x.data, x.name, true); y.key = k[i]; fwPut(y); } catch (e) { } }); } catch (e) { }
  if (!fw) fw = first || fwAll[0] || null; fwShow();
}
$('fwL').onchange = () => { fw = fwAll[+$('fwL').value]; fwShow(); };
$('fw').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const x = fwMake(new Uint8Array(await f.arrayBuffer()), f.name, true); fw = fwPut(x);
    if (fw === x) try { x.key = await box('readwrite', s => s.add({ name: f.name, data: x.data.slice(0, x.size) })); } catch (q) { toast('이 브라우저에 저장하지 못했습니다. 이 창을 닫으면 목록에서 사라집니다.'); }
  } catch (x) { tell('이 파일은 쓸 수 없습니다', x.message); }
  e.target.value = ''; fwShow();
};
$('fwD').onclick = async () => {
  const x = fw; if (!x || !x.added || !await tell('목록에서 뺄까요?', `${x.name}\n이 브라우저에 저장된 파일만 지웁니다. 원래 파일은 그대로 있습니다.`, '빼기')) return;
  try { if (x.key !== undefined) await box('readwrite', s => s.delete(x.key)); } catch (e) { tell('지우지 못했습니다', '잠시 뒤 다시 해 주세요.'); return; }
  fwAll = fwAll.filter(y => y !== x); fw = fwAll.find(y => !y.added) || fwAll[0] || null; fwShow();
};
const fws = (t, s, p) => { $('fwBox').hidden = false; $('fwT').textContent = t; $('fwS').textContent = s; const b = $('fwP'); b.hidden = p === undefined; if (p < 0) b.removeAttribute('value'); else if (p !== undefined) b.value = p; };
function obs(o) { const d = $('obs'); d.hidden = !o; if (o) d.innerHTML = `<dd class="v">${o.ok ? '✓' : '⚠'} ${o.text}</dd>` + (o.prot ? '' : `<dt>nBOOT_SEL</dt><dd>${o.sel}</dd><dt>nBOOT1</dt><dd>${o.b1}</dd><dt>nBOOT0</dt><dd>${o.b0}</dd><dt>RDP</dt><dd>0x${o.rdp.toString(16).toUpperCase()}</dd>`); }
function vers(o, img) {          // 제품 안의 버전과 고른 파일의 버전
  $('vers').hidden = !o; if (!o) return; const cmp = img && img.model === o.model && /^V/.test(img.version) && /^V/.test(o.version) ? img.version.slice(1).localeCompare(o.version.slice(1), 'en', { numeric: true }) : null;
  $('vers').textContent = `제품: ${o.model} ${o.version}` + (img ? ` / 파일: ${img.version}` + (cmp === null ? '' : cmp > 0 ? ' (파일이 더 새 버전)' : cmp < 0 ? ' (파일이 더 이전 버전)' : ' (같은 버전)') : '');
}
async function flash(img, any, version) {
  if (fl) return; if (poller) { if (!await leave()) return; await end(); }
  if (!any && !await pick()) return;
  let last = ''; const f = fl = new C.Flasher({ anyModel: any, version, step: (t, p) => { const x = p > 0 ? `${t} ${Math.round(p * 100)}%` : t; if (x === last) return; last = x; fws(x, p < 0 ? '지금 제품의 Reset 버튼을 누른 채 AC 전원을 켜 주세요. 이미 부트 모드라면 전원을 껐다가 다시 켜 주세요.' : f.touched ? '전원과 통신선, 이 창을 그대로 두세요.' : '', p); show(); } });
  obs(null); vers(null); fws('제품을 기다리는 중', '', -1); show(); let ok = false, err = null, link = null, again = false;
  try { link = await C.WebLink.open(port, 'even'); ok = await f.run(link, img); } catch (e) { err = e; } finally { if (link) await link.close(); }
  fl = null; obs(version ? null : f.options); vers(f.old, img || version && fw);
  if (ok && version) fws(f.old ? '제품의 버전을 읽었습니다' : '제품에 펌웨어가 없습니다', (f.old ? '' : '펌웨어가 비어 있거나 다운로드가 완성되지 않았습니다. ') + '제품은 아직 부트 모드입니다. 전원을 껐다가 켜면 평소대로 동작합니다.');
  else if (ok && !img) fws('옵션 바이트를 읽었습니다', '제품은 아직 부트 모드입니다. 전원을 껐다가 켜면 평소대로 동작합니다.');
  else if (ok) fws('완료되었습니다', `${img.version}을 쓰고 전체를 검증했습니다. LCD에서 버전을 확인해 주세요.`, 1);
  else if (f.written) fws('쓰기와 검증은 끝났습니다', '새 펌웨어가 실행됐는지 확인하지 못했습니다. 제품의 전원을 껐다가 켜 주세요.', 1);
  else if (!err) fws('취소했습니다', '제품의 펌웨어는 바뀌지 않았습니다.');
  else if (err instanceof C.Mismatch) { fws('모델이 달라 멈췄습니다', '제품의 펌웨어는 바뀌지 않았습니다.'); show(); again = await tell('제품과 펌웨어의 모델이 다릅니다', `제품에 들어 있는 펌웨어: ${err.old}\n쓰려는 펌웨어: ${img.model}\n\n입력 전압이 다른 모델의 펌웨어를 쓰면 제품이 잘못 동작할 수 있습니다.`, '그래도 쓰기'); }
  else { const why = err instanceof C.FlashError ? err.message : '포트를 열지 못했거나 통신선이 빠졌습니다. 이 포트를 쓰는 다른 프로그램이 있으면 꺼 주세요.', t = img ? '다운로드하지 못했습니다' : version ? '제품의 버전을 읽지 못했습니다' : '옵션 바이트를 읽지 못했습니다'; fws(t, f.touched ? '펌웨어가 완성되지 않아 제품이 지금은 동작하지 않습니다. 전원을 끄고 처음부터 다시 다운로드하면 됩니다.' : '제품의 펌웨어는 바뀌지 않았습니다.'); show(); tell(t, why); }
  show(); if (again) return flash(img, true);
}
$('go').onclick = () => flash(fw, false); $('ob').onclick = () => flash(null, false); $('ver').onclick = () => flash(null, false, true); $('stop').onclick = () => { if (fl) fl.cancel = true; };

$('nosup').hidden = !!navigator.serial; show(); draw(); fwLoad();
})();
