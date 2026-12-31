/* ComboGuard 웹 모니터 : 제품과의 통신 (화면과 분리된 부분)
   - 모니터링 : 115200 8N1, 패킷 A1 주소 명령 길이 데이터 CRC(2) 0D
   - 펌웨어   : STM32 부트로더 (ST AN3155), 115200 8E1 */
(function (root) {
'use strict';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const f32 = (b, i = 0) => new DataView(Uint8Array.from(b).buffer).getFloat32(i * 4, true);
const u32 = b => (b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24) >>> 0;
const enc = v => [...new Uint8Array(new Float32Array([v]).buffer)];

/* ---------- Web Serial ---------- */
class WebLink {
  constructor(port) { this.port = port; this.buf = []; this.wake = null; this.dead = null; this.closing = false; }
  static async open(port, parity = 'none', baudRate = 115200) {
    await port.open({ baudRate, parity, dataBits: 8, stopBits: 1, bufferSize: 8192 });
    const l = new WebLink(port); l.writer = port.writable.getWriter(); l.loop = l.pump(); return l;
  }
  async pump() {
    while (!this.closing) {
      if (!this.port.readable) { this.fail(new Error('통신선이 빠졌습니다.')); return; }
      this.reader = this.port.readable.getReader();
      try {
        for (;;) { const { value, done } = await this.reader.read(); if (done) break; for (const x of value) this.buf.push(x); this.ring(); }
      } catch (e) { /* 전원을 켜고 끌 때 생기는 잡음 오류는 새 스트림으로 이어서 받는다 */ if (e && e.name === 'NetworkError') this.lost = e; }
      finally { this.reader.releaseLock(); }
      if (this.lost) { this.fail(this.lost); return; }
      await sleep(1);
    }
  }
  ring() { if (this.wake) { const w = this.wake; this.wake = null; w(); } }
  fail(e) { if (!this.closing) this.dead = e; this.ring(); }
  discard() { this.buf.length = 0; }
  async write(b) { if (this.dead) throw this.dead; await this.writer.write(Uint8Array.from(b)); }
  /* 1바이트. 시간 안에 오지 않으면 -1 */
  async byte(ms) {
    const end = performance.now() + ms;
    while (!this.buf.length) {
      if (this.dead) throw this.dead;
      const left = end - performance.now(); if (left <= 0) return -1;
      await new Promise(r => { const t = setTimeout(() => { this.wake = null; r(); }, left); this.wake = () => { clearTimeout(t); r(); }; });
    }
    return this.buf.shift();
  }
  async close() {
    this.closing = true;
    try { if (this.reader) await this.reader.cancel(); } catch (e) { }
    try { await this.loop; } catch (e) { }
    try { this.writer.releaseLock(); } catch (e) { }
    try { await this.port.close(); } catch (e) { }
  }
}

/* ---------- 모니터링 ---------- */
const PARAMS = [
  { g: '차단 전류', n: 'CH1', u: 'A', set: 0xB1, get: 0xD2, i: 0, min: 0.1, max: 4, d: 2 },
  { g: '차단 전류', n: 'CH2', u: 'A', set: 0xB2, get: 0xD2, i: 1, min: 0.1, max: 4, d: 2 },
  { g: '차단 전류', n: 'CH3', u: 'A', set: 0xB3, get: 0xD2, i: 2, min: 0.1, max: 4, d: 2 },
  { g: '차단 전압', n: '최소', u: 'V', set: 0xB4, get: 0xE3, i: 0, min: 21, max: 23, d: 1, only: 2 },
  { g: '차단 전압', n: '최대', u: 'V', set: 0xB5, get: 0xE3, i: 1, min: 24.5, max: 25.5, d: 1, only: 2 },
  { g: '표시 필터', n: 'CH1', u: '', set: 0xB9, get: 0xD8, i: 0, min: 0.1, max: 1, d: 2 },
  { g: '표시 필터', n: 'CH2', u: '', set: 0xBA, get: 0xD8, i: 1, min: 0.1, max: 1, d: 2 },
  { g: '표시 필터', n: 'CH3', u: '', set: 0xBB, get: 0xD8, i: 2, min: 0.1, max: 1, d: 2 },
  { g: '표시 필터', n: '전압·온도', u: '', set: 0xBC, get: 0xD9, i: 0, min: 0.1, max: 1, d: 2 },
];
const READ = { 0xD1: 12, 0xD2: 12, 0xD3: 4, 0xD4: 3, 0xD5: 4, 0xD6: 4, 0xD7: 1, 0xD8: 12, 0xD9: 4, 0xDE: 1, 0xDF: 12, 0xE1: 4, 0xE2: 1, 0xE3: 8 };
const WRITE = { 0xB1: 4, 0xB2: 4, 0xB3: 4, 0xB4: 4, 0xB5: 4, 0xB6: 1, 0xB7: 1, 0xB8: 1, 0xB9: 4, 0xBA: 4, 0xBB: 4, 0xBC: 4, 0xC6: 0, 0xC7: 0, 0xCA: 0 };
/* 없는 명령이나 범위를 벗어난 값이 제품으로 나가지 않게 보내기 직전에 확인 */
function check(cmd, data) {
  const want = cmd in WRITE ? WRITE[cmd] : cmd in READ ? 0 : -1;
  if (want < 0 || data.length !== want) throw new RangeError('보낼 수 없는 명령입니다.');
  const p = PARAMS.find(x => x.set === cmd);
  if (p) { const v = f32(data); if (!(v >= p.min - 1e-6 && v <= p.max + 1e-6)) throw new RangeError('설정할 수 있는 범위를 벗어났습니다.'); }
  if (cmd >= 0xB6 && cmd <= 0xB8 && data[0] > 1) throw new RangeError('보낼 수 없는 값입니다.');
}
/* 패킷 : A1 , 주소 , 명령 , 길이 , 데이터 , CRC-16( 하위 , 상위 ) , 0D. CRC-16/Modbus , A1부터 데이터 끝까지 */
const crc16 = b => { let c = 0xFFFF; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = c & 1 ? c >> 1 ^ 0xA001 : c >> 1; } return c; };
const build = (addr, cmd, data) => { const b = [0xA1, addr, cmd, data.length, ...data], c = crc16(b); return [...b, c & 255, c >> 8, 0x0D]; };
class Protocol {
  constructor(link, addr) { this.link = link; this.addr = addr; this.rx = []; }
  async ask(cmd, data = [], ms = 300) {
    check(cmd, data);
    const req = build(this.addr, cmd, data), want = cmd in WRITE ? 1 : READ[cmd], end = performance.now() + ms;
    this.rx = []; this.link.discard(); await this.link.write(req);
    let echo = this.echo && data.length > 0;
    for (;;) {
      const left = end - performance.now();
      const b = left > 0 ? await this.link.byte(left) : -1;
      if (b >= 0) this.rx.push(b); else { if (!this.rx.length) return null; if (end - performance.now() > 0) continue; this.rx.shift(); }   // 노이즈가 시작 문자처럼 보여 응답을 가린 경우 : 끝나기 전에 나머지를 다시 살펴본다
      for (let f; (f = this.next());) {
        if (f[3] === 0) { if (f[1] === this.addr && f[2] === cmd) this.echo = true; continue; }   // 보낸 것이 되돌아오는 변환기
        if (echo && f.length === req.length && f.every((x, i) => x === req[i])) { echo = false; continue; }
        if (f[1] === this.addr && f[2] === cmd && f[3] === want) return f.slice(4, 4 + want);
      }
    }
  }
  next() {
    const r = this.rx;
    while (r.length) {
      if (r[0] !== 0xA1) { r.shift(); continue; }
      if (r.length < 4) return null;
      const n = r[3]; if (n > 32) { r.shift(); continue; }
      if (r.length < 7 + n) return null;
      if (r[6 + n] !== 0x0D || (r[4 + n] | r[5 + n] << 8) !== crc16(r.slice(0, 4 + n))) { r.shift(); continue; }
      return r.splice(0, 7 + n);
    }
    return null;
  }
}
const SLOW = [0xD2, 0xDF, 0xE2, 0xDE, 0xD6, 0xD8, 0xD9, 0xE1, 0xE3];
class Poller {
  /* open() : 새 링크를 여는 함수. 통신선이 빠지면 다시 부른다 */
  constructor(open, addr, on) { this.open = open; this.addr = addr; this.on = on; this.every = 1000; this.q = []; this.slow = {}; this.skip = {}; this.pos = 0; this.all = true; this.stopping = false; }
  start(link) { this.link = link; this.done = this.run(); }
  async stop() { this.stopping = true; if (this.nudge) this.nudge(); await this.done; }
  send(cmd, data = []) { check(cmd, data); return new Promise(r => { if (this.stopping) return r('none'); this.q.push({ cmd, data, r }); if (this.nudge) this.nudge(); }); }
  flush() { for (const w of this.q.splice(0)) w.r('none'); }
  async run() {
    let p = new Protocol(this.link, this.addr), state = 'wait', fails = 0;
    while (!this.stopping) {
      const t0 = performance.now(); let now = state, s = null, w = null;
      try {
        if (!this.link) { this.link = await this.open(); p = new Protocol(this.link, this.addr); fails = 0; state = now = 'wait'; this.on.state(now); }
        while (!this.stopping && (w = this.q.shift())) { const r = await this.write(p, w); this.all = true; const d = w; w = null; d.r(r); }
        if (this.stopping) break;
        s = await this.fast(p);
        if (s) { await this.rest(p); fails = 0; now = 'ok'; } else if (++fails >= 2) now = 'silent';
      } catch (e) {
        if (w) w.r('none');
        if (this.link) { const l = this.link; this.link = null; await l.close(); }
        s = null; now = 'unplugged';
      }
      if (now !== 'ok') this.flush();                 // 끊긴 동안 누른 명령이 나중에 나가지 않게 버림
      if (now !== state) { state = now; if (now !== 'ok') { this.all = true; this.slow = {}; this.skip = {}; } this.on.state(now); }
      if (s) this.on.sample(s, this.slow);
      if (this.stopping) break;
      const rest = this.link ? Math.max(20, this.every - (performance.now() - t0)) : 2000;
      if (!this.q.length) await new Promise(r => { const t = setTimeout(() => { this.nudge = null; r(); }, rest); this.nudge = () => { this.nudge = null; clearTimeout(t); r(); }; });
    }
    this.flush(); if (this.link) await this.link.close();
  }
  async write(p, w) {
    /* 전부 저장(C6)은 실패해도 제품이 성공으로 답하므로 알림 코드로 다시 확인 */
    const before = w.cmd === 0xC6 ? await p.ask(0xDE) : null;
    const ms = w.cmd === 0xC7 ? 4000 : w.cmd === 0xC6 ? 2500 : 600; let d = await p.ask(w.cmd, w.data, ms);
    if (!d && w.cmd < 0xC0) d = await p.ask(w.cmd, w.data, ms);   // 설정과 ON/OFF는 두 번 실행돼도 결과가 같으므로 한 번 더 보낸다
    if (!d) return 'none'; if (d[0] !== 1) return 'fail'; if (w.cmd !== 0xC6) return 'pass';
    const after = await p.ask(0xDE);
    if (!before || !after) return 'unsure';
    return after[0] !== 0x20 ? 'pass' : before[0] !== 0x20 ? 'fail' : 'unsure';
  }
  async must(p, c) { return await p.ask(c) || await p.ask(c); }
  async fast(p) {
    const s = { t: Date.now() }; let d;
    if (!(d = await this.must(p, 0xD7))) return null; s.err = d[0];
    if (!(d = await this.must(p, 0xD1))) return null; s.i = [0, 1, 2].map(k => f32(d, k));
    if (!(d = await this.must(p, 0xD3))) return null; s.v = f32(d);
    if (!(d = await this.must(p, 0xD4))) return null; s.on = d.map(x => x !== 0);
    if (!(d = await this.must(p, 0xD5))) return null; s.temp = f32(d);
    return s;
  }
  async rest(p) {
    for (let n = this.all ? SLOW.length : 3; n > 0 && !this.stopping; n--) {
      const c = SLOW[this.pos++ % SLOW.length]; if (this.skip[c] > Date.now()) continue;
      const d = await p.ask(c); if (d) this.slow[c] = d; else { delete this.slow[c]; this.skip[c] = Date.now() + 30000; }
    }
    this.all = false;
  }
}

/* 데모 : 제품을 흉내 내는 모의 장치 */
class DemoLink {
  constructor() {
    this.t0 = performance.now(); this.err = 0; this.errAt = 40; this.out = [];
    const F = (...v) => v.flatMap(enc);
    this.F = F; this.mem = { 0xD2: F(3, 2.5, 4), 0xD4: [1, 1, 0], 0xD8: F(.5, .5, .5), 0xD9: F(.7), 0xDE: [0], 0xDF: F(1.93, 2.31, 0), 0xD6: [4, 5, 0, 0], 0xE1: [2, 24, 3, 4], 0xE2: [0], 0xE3: F(22, 25.5) };
  }
  discard() { this.out = []; } async close() { }
  async byte(ms) { if (!this.out.length) { await sleep(ms); return -1; } return this.out.shift(); }
  async write(q) {
    await sleep(2);
    const t = (performance.now() - this.t0) / 1000, c = q[2], a = q.slice(4, 4 + q[3]), m = this.mem, F = this.F, N = () => (Math.random() - .5) * .04; let d;
    if (t > this.errAt && m[0xD4][1]) { this.err = 5; this.errAt = 1e9; m[0xDF] = F(1.93, 2.86, 0); }
    if (c in WRITE) {
      const p = PARAMS.find(x => x.set === c); if (p && p.get) m[p.get].splice(p.i * 4, 4, ...a);
      if (c >= 0xB6 && c <= 0xB8) m[0xD4][c - 0xB6] = a[0];
      if (c === 0xC7) { this.err = 0; this.errAt = t + 60; }
      if (c === 0xC7 || c === 0xCA) m[0xDF] = F(0, 0, 0);
      d = [1];
    } else if (c === 0xD1) d = this.err ? F(1.52, 2.74, 0) : F(m[0xD4][0] * (1.6 + .3 * Math.sin(t / 7) + N()), m[0xD4][1] * (2 + .2 * Math.sin(t / 4) + N()), m[0xD4][2] * (.8 + N()));
    else if (c === 0xD3) d = F(24.02 + N()); else if (c === 0xD5) d = F(36 + 2 * Math.sin(t / 40) + N()); else if (c === 0xD7) d = [this.err]; else d = m[c];
    this.out = build(q[1], c, d);
  }
}

/* ---------- 펌웨어 ---------- */
const FLASH = 0x10000, PAGE = 0x800, BLOCK = 256, BASE = 0x08000000, ACK = 0x79, NACK = 0x1F;
const latin = b => { let s = ''; for (let i = 0; i < b.length; i += 4096) s += String.fromCharCode(...b.slice(i, i + 4096)); return s; };
const findModel = b => { const m = /(HVSCP1-[0-9A-Z-]+)\0/.exec(latin(b)); return m ? m[1] : null; };
function parseFw(raw, name) {
  if (raw.length < 1024 || raw.length > FLASH) throw new Error(`파일 크기(${raw.length.toLocaleString()} 바이트)가 이 제품의 펌웨어와 맞지 않습니다.`);
  const sp = u32(raw), pc = u32(raw.slice(4));
  if (sp <= 0x20000000 || sp > 0x20002000 || sp & 3 || !(pc & 1) || pc < BASE || pc >= BASE + raw.length) throw new Error('이 제품에서 실행할 수 있는 펌웨어 파일(.bin)이 아닙니다.');
  const model = findModel(raw); if (!model) throw new Error('파일 안에 제품 이름(HVSCP1)이 없습니다. 다른 제품의 펌웨어일 수 있습니다.');
  const v = /\0([0-9]+\.[0-9]+\.[0-9]+)\0/.exec(latin(raw)), data = new Uint8Array(Math.ceil(raw.length / 8) * 8).fill(0xFF); data.set(raw);
  return { data, size: raw.length, model, version: v ? 'V' + v[1] : '버전 표시 없음', name };
}
function options(raw) {
  if (raw === null) return { ok: false, prot: true, text: '읽기 보호가 걸려 있어 UART로 다운로드할 수 없습니다.' };
  const sel = raw >>> 24 & 1, b1 = raw >>> 25 & 1, b0 = raw >>> 26 & 1, rdp = raw & 255;
  const text = rdp !== 0xAA ? '읽기 보호가 걸려 있어 UART로 다운로드할 수 없습니다.'
    : sel && b0 ? 'Reset 버튼으로 부트 모드에 들어갈 수 없는 설정입니다. ST-LINK로 nBOOT_SEL을 0으로 바꿔야 합니다.'
    : !b1 ? '부트 모드 대신 SRAM으로 시작하는 설정입니다. ST-LINK로 nBOOT1을 1로 바꿔야 합니다.'
    : sel ? '항상 부트 모드로 시작하는 설정입니다. ST-LINK로 nBOOT_SEL을 0으로 바꿔야 합니다.'
    : 'Reset 버튼을 누른 채 전원을 켜면 UART로 다운로드할 수 있습니다.';
  return { ok: rdp === 0xAA && !sel && !!b1, raw, sel, b1, b0, rdp, text };
}
class FlashError extends Error { }
class Mismatch extends FlashError { }
class Protected extends FlashError { }
class Flasher {
  constructor(o = {}) { this.step = o.step || (() => { }); this.anyModel = !!o.anyModel; this.waitMs = o.waitMs || 120000; this.settleMs = o.settleMs === undefined ? 300 : o.settleMs; this.cancel = this.touched = this.written = false; this.options = this.old = null; this.version = !!o.version; }
  /* fw가 null이면 옵션 바이트만, version이면 펌웨어 버전까지 읽는다. false = 사용자가 취소 */
  async run(link, fw) {
    this.link = link;
    if (!await this.sync()) return false;
    this.step('칩 확인', 0);
    try { this.options = options(u32(await this.read(0x1FFF7800, 4))); } catch (e) { if (!(e instanceof Protected)) throw e; this.options = options(null); if (fw || this.version) throw e; }
    if (!fw && !this.version) return true;
    const z = await this.read(0x1FFF75E0, 2), kb = z[0] | z[1] << 8;
    if (!fw) { this.old = await this.installed(FLASH); return !this.cancel; }
    if (kb * 1024 < fw.data.length) throw new FlashError(`칩의 저장 용량(${kb}KB)이 펌웨어보다 작습니다.`);
    const old = this.old = await this.installed(FLASH);
    if (this.cancel) return false;
    if (old && old.model !== fw.model && !this.anyModel) { const e = new Mismatch(old.model); e.old = `${old.model} ${old.version}`; throw e; }
    this.touched = true;
    const pages = Math.ceil(fw.data.length / PAGE), n = Math.ceil(fw.data.length / BLOCK), part = i => [...fw.data.slice(i * BLOCK, (i + 1) * BLOCK)];
    this.step('지우는 중', 0); await this.erase(pages);
    /* 시작 부분(벡터 테이블)은 나머지를 모두 검증한 뒤 마지막에 쓴다 */
    for (let i = 1; i < n; i++) { this.step('쓰는 중', i / n); await this.put(i * BLOCK, part(i)); }
    for (let i = 1; i < n; i++) { this.step('검증하는 중', i / n); await this.verify(i * BLOCK, part(i)); }
    this.step('시작 부분을 쓰는 중', 1); await this.put(0, part(0)); await this.verify(0, part(0));
    this.written = true;
    this.step('새 펌웨어를 실행하는 중', 1); await this.command(0x21, '실행'); await this.address(BASE, '실행');
    return true;
  }
  /* 전원이 켜진 직후의 첫 응답은 늦게 오고, 그 직후에 보낸 명령은 칩이 놓친 채 멈춘다. 1초에 한 번만 보내고 응답 뒤에 쉰다. */
  async sync() {
    const end = performance.now() + this.waitMs;
    while (!this.cancel) {
      if (performance.now() > end) throw new FlashError('제품의 부트 모드 응답이 없습니다. Reset 버튼을 누른 채 전원을 켰는지, 통신선과 포트가 맞는지 확인하고 다시 시작해 주세요.');
      this.step('제품을 기다리는 중', -1);
      this.link.discard(); await this.link.write([0x7F]);
      if (await this.answer(1000) < 0) continue;
      await sleep(this.settleMs);
      try {
        await this.command(0x02, '칩 확인'); const id = await this.bytes(3, 500); await this.ack(500, '칩 확인');
        if (id[0] !== 1) continue;
        if ((id[1] << 8 | id[2]) !== 0x466) { const e = new FlashError('칩의 종류가 이 제품의 MCU(STM32G030)와 다릅니다.'); e.fatal = true; throw e; }
        return true;
      } catch (e) { if (!(e instanceof FlashError) || e.fatal) throw e; await sleep(50); }
    }
    return false;
  }
  async answer(ms) { const end = performance.now() + ms; while (!this.cancel) { const left = end - performance.now(); if (left <= 0) break; const r = await this.link.byte(Math.min(left, 250)); if (r === ACK || r === NACK) return r; } return -1; }
  /* 제품에 들어 있는 펌웨어의 모델과 버전. 비어 있으면 null. 이름이 주로 뒤쪽에 있어 32KB 자리부터 찾는다 */
  async installed(size) {
    if ((await this.read(BASE, BLOCK)).every(x => x === 0xFF)) return null;
    let n = 0; const total = size / BLOCK + 1;
    for (const [from, to] of [[0x8000, size], [0, 0x8000 + BLOCK]]) {
      let tail = [], model = null;
      for (let a = from; a < to && !this.cancel; a += BLOCK) {
        if (n++ % 8 === 0) this.step('들어 있는 펌웨어 확인', Math.min(1, n / total));
        const s = latin(tail.concat(await this.read(BASE + a, BLOCK))), m = /(HVSCP1-[0-9A-Z-]+)\0([0-9]+\.[0-9]+\.[0-9]+)\0/.exec(s);
        if (m) return { model: m[1], version: 'V' + m[2] };
        if (model) return { model, version: '버전 표시 없음' };
        model = findModel(s); tail = [...s.slice(-48)].map(x => x.charCodeAt(0));
      }
    }
    return null;
  }
  async erase(pages) { const d = [0, pages - 1]; for (let i = 0; i < pages; i++) d.push(0, i); await this.command(0x44, '지우기'); await this.send(d); await this.ack(20000, '지우기'); }
  async put(off, d) { await this.command(0x31, '쓰기'); await this.address(BASE + off, '쓰기'); await this.send([d.length - 1, ...d]); await this.ack(3000, '쓰기'); }
  async verify(off, d) { const r = await this.read(BASE + off, d.length); if (!r.every((x, i) => x === d[i])) throw new FlashError('쓴 내용이 펌웨어 파일과 다릅니다. (주소 0x' + (BASE + off).toString(16).toUpperCase() + ')'); }
  async read(a, n) {
    this.link.discard(); await this.link.write([0x11, 0xEE]);
    const r = await this.link.byte(1000);
    if (r === NACK) throw new Protected('칩이 읽기 보호로 잠겨 있어 UART로 다운로드할 수 없습니다.');
    if (r !== ACK) throw this.lost('읽기');
    await this.address(a, '읽기'); await this.link.write([n - 1, ~(n - 1) & 255]); await this.ack(1000, '읽기');
    return this.bytes(n, 1000);
  }
  async command(c, what) { this.link.discard(); await this.link.write([c, ~c & 255]); await this.ack(1000, what); }
  async address(a, what) { await this.send([a >>> 24, a >>> 16 & 255, a >>> 8 & 255, a & 255]); await this.ack(1000, what); }
  async send(d) { await this.link.write([...d, d.reduce((x, y) => x ^ y, 0)]); }
  async ack(ms, what) { const r = await this.link.byte(ms); if (r === NACK) throw new FlashError('제품이 ' + what + ' 명령을 거절했습니다.'); if (r !== ACK) throw this.lost(what); }
  async bytes(n, ms) { const b = []; while (b.length < n) { const x = await this.link.byte(ms); if (x < 0) throw this.lost('읽기'); b.push(x); } return b; }
  lost(what) { return new FlashError('제품의 응답이 끊어졌습니다. (' + what + ')'); }
}

const ERR = ['정상', 'CH1 단락', 'CH2 단락', 'CH3 단락', 'CH1 과전류', 'CH2 과전류', 'CH3 과전류', '입력 전압 낮음', '입력 전압 높음', '온도 이상', 'CH1, CH2 단락', 'CH1, CH3 단락', 'CH2, CH3 단락', 'CH1, CH2, CH3 단락'];
const MASK = [0, 1, 2, 4, 1, 2, 4, 0, 0, 0, 3, 5, 6, 7];
const MSG = { 0x00: '없음', 0x11: '설정값 읽기 실패', 0x13: '사용 시간 저장 실패', 0x16: 'CH1 차단 전류 범위 벗어남', 0x17: 'CH2 차단 전류 범위 벗어남', 0x18: 'CH3 차단 전류 범위 벗어남', 0x19: '최소 전압 범위 벗어남', 0x1A: '최대 전압 범위 벗어남', 0x1B: 'CH1 필터 범위 벗어남', 0x1C: 'CH2 필터 범위 벗어남', 0x1D: 'CH3 필터 범위 벗어남', 0x1E: '전압 필터 범위 벗어남', 0x1F: 'CH1 게인 또는 필터 저장 확인 필요', 0x20: 'CH2 게인 또는 설정 저장 확인 필요', 0x21: 'CH3 게인 확인 필요', 0x22: '전압 게인 또는 PC 통신 확인 필요', 0x23: 'CH1 오프셋 또는 LCD 통신 확인 필요', 0x24: 'CH2 오프셋 확인 필요', 0x25: 'CH3 오프셋 확인 필요', 0x26: '전압 오프셋 확인 필요' };
root.CG = {
  WebLink, Protocol, Poller, DemoLink, Flasher, FlashError, Mismatch, PARAMS, parseFw, options, findModel, build, crc16, enc, f32, u32, sleep, check,
  errName: e => ERR[e] || '알 수 없는 에러 (' + e + ')', hits: (e, c) => (MASK[e] || 0) >> c & 1, msgName: m => MSG[m] || '알 수 없는 알림 (0x' + m.toString(16).toUpperCase() + ')',
  model: id => ({ 1: 'HVSCP1-160-12-3', 2: 'HVSCP1-300-24-3', 3: 'HVSCP1-6A-3' })[id] || '제품 ID ' + id,
};
})(typeof window === 'undefined' ? globalThis : window);
