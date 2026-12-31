// 원탁 훌라 온라인 실제 서버 시험: cd server && npx wrangler dev  →  node test/hoola-online.test.mjs [방 수]
import assert from 'assert';
import { HE, AI } from '../src/hoola/engine.js';
const BASE = process.env.BASE || 'http://127.0.0.1:8787', sleep = (ms) => new Promise((r) => setTimeout(r, ms)), pid = () => crypto.randomUUID().replace(/-/g, '');
const N01 = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()), LN = (m, s) => m * Math.exp(s * N01());
const post = (p) => fetch(BASE + p, { method: 'POST' }).then((r) => r.json());
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) bad++; console.log(c ? '✓' : '✗', m); };
const S = { can: 0, got: 0, late: 0, drawAfter: [], views: 0, rounds: 0, says: {} };
class Bot {
  constructor(code, name, k = {}) { Object.assign(this, { code, name, pid: pid(), k: { c: 1450, d: 700, a: 900, l: 60, ...k }, net: 0, key: '', auto: true, errs: [] }); }
  open() { return new Promise((res) => { const w = this.ws = new WebSocket(`${BASE.replace('http', 'ws')}/hoola/ws/${this.code}?pid=${this.pid}&name=${encodeURIComponent(this.name)}&chips=${this.chips ?? 10000}&face=${this.face ?? 0}`); w.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'state') { this.v = m; this.check(m); res(m); if (this.auto) setTimeout(() => this.think(m), this.k.l); } else { this.errs.push(m); if (m.t === 'late') S.late++; if (m.t === 'say') S.says[m.m] = (S.says[m.m] || 0) + 1; if (m.fatal) res(m); } }; w.onclose = () => { this.closed = true; }; }); }
  send(o) { setTimeout(() => { try { this.ws.send(JSON.stringify(o)); } catch (e) { /* 닫힘 */ } }, this.k.l); }
  check(m) { S.views++; this.net = m.room.net; if (!m.g) return; m.g.hands.forEach((h, i) => { if (i && m.g.phase !== 'end') assert.equal(typeof h, 'number'); }); assert.equal(typeof m.g.stock, 'number'); m.ev.forEach((e) => { if (e.t === 'draw' && e.p) assert.equal(e.c, -1); }); assert(!('hold' in m) && !('todo' in m)); }
  think(m) {
    const g = m.g, key = m.step + ':'; if (!g || m.room.status !== 'playing' || this.key === key) return; this.key = key; const still = () => this.key === key && this.auto;
    const go = (ms, f) => setTimeout(() => still() && f(), ms);
    if (g.phase === 'end') { if (m.room.me === 0) S.rounds++; return go(LN(700, .3), () => this.send({ t: 'ready' })); }
    const s = { ...g, stock: Array(g.stock).fill(-1), hands: g.hands.map((h) => (Array.isArray(h) ? h : Array(h).fill(-1))), disc: g.seen };
    if (g.phase === 'claim') {
      const can = HE.claimOpts(s, 0).length > 0; if (can) { S.can++; go(LN(this.k.c, .35), () => this.send({ t: 'act', a: { t: 'claim', step: m.step, ids: AI.claim(s, 0, 2) } })); }
      if (g.turn === 0) go(m.open + LN(this.k.d, .35) + (can ? 1500 : 0), () => this.send({ t: 'act', a: { t: AI.act({ ...s, phase: 'draw' }, 0, 1).t, step: m.step } }));
    } else if (g.phase === 'draw') { if (g.turn === 0) go(2500, () => this.send({ t: 'act', a: { t: AI.act(s, 0, 1).t, step: m.step } })); } else if (g.turn === 0) go(LN(this.k.a, .4), () => this.send({ t: 'act', a: { ...AI.act(s, 0, 1), step: m.step } }));
  }
}
const until = async (f, ms = 20000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) return false; await sleep(30); } return true; };
// 방 흐름
{
  const { code } = await post('/hoola/rooms'), a = new Bot(code, '방장'), b = new Bot(code, '방장'), c = new Bot(code, '셋째');
  a.auto = b.auto = c.auto = false; a.chips = 12500; b.face = 1; ok((await new Bot('AAAAAA', 'x').open()).fatal, '없는 방은 안내');
  await a.open(); await b.open(); ok(b.v.room.seats[0].name === '방장2' && a.v.room.seats[0].chips === 12500, '같은 이름은 구분, 내 칩 가지고 앉음');
  b.send({ t: 'settings', s: { max: 5 } }); b.send({ t: 'start' }); await sleep(300); ok(b.errs.length === 2, '방장만 설정·시작');
  a.send({ t: 'settings', s: { max: 2, mode: 'battle', turnSec: 15 } }); await sleep(250); ok((await c.open()).code === 'full', '꽉 찬 방');
  a.send({ t: 'settings', s: { max: 4 } }); await sleep(200); a.send({ t: 'start' }); ok(await until(() => a.v.room.status === 'playing'), '시작');
  ok(a.v.room.seats.filter((s) => s.kind === 'ai').length === 2 && a.v.g.chips[0] === 12400 && b.v.g.chips[0] === 9900 && new Set(a.v.room.seats.map((s) => s.face)).size === 4, '빈자리는 얼굴이 겹치지 않는 컴퓨터');
  ok(a.v.g.turn === 0 && a.v.g.phase === 'draw' && a.v.g.pot === 400, '첫 판은 방장부터, 팟 400'); a.send({ t: 'talk', k: 0 }); a.send({ t: 'talk', k: 1 }); await sleep(200); ok(b.v.ev.some((e) => e.t === 'talk' && e.k === 0 && b.v.room.seats[e.p].name === '방장'), '한마디가 전해지고 연달아는 안 됨');
  b.ws.close(); await sleep(300); ok(a.v.room.seats.some((s) => s.away), '끊기면 자리 비움 표시'); b.key = ''; await b.open(); ok(b.v.g && !a.v.room.seats.some((s) => s.away), '같은 자리로 복귀');
  c.closed = false; const j = await c.open(); ok(j.g && a.v.room.seats.filter((s) => s.kind === 'ai').length === 1, '게임 중 컴퓨터 자리로 참가');
  c.send({ t: 'leave' }); await sleep(300); ok(a.v.room.seats.filter((s) => s.kind === 'ai').length === 2, '나가면 컴퓨터가 이어받음');
  const st = a.v.step; for (let i = 0; i < 30; i++) a.ws.send(JSON.stringify({ t: 'act', a: { t: 'draw', step: a.v.step } })); a.ws.send('{bad'); a.ws.send(JSON.stringify({ t: 'act', a: { t: 'meld', ids: [1, 'x'], step: st } })); await sleep(300); ok(a.ws.readyState === 1, '연타·이상한 메시지에도 멀쩡');
  a.ws.close(); b.ws.close();
}
{ const q = await post('/hoola/quick'), a = new Bot(q.code, '하나'), b = new Bot('', '둘'); a.auto = b.auto = false; await a.open(); await sleep(150); b.code = (await post('/hoola/quick')).code; ok(b.code === q.code, '빠른 참가끼리 만남'); a.ws.close(); }
// 여러 방에서 진짜 시간으로 끝까지
const ROOMS = +process.argv[2] || 6, T0 = Date.now(), all = [];
await Promise.all(Array.from({ length: ROOMS }, async (_, i) => {
  const { code } = await post('/hoola/rooms'), k = [{}, { c: 950, d: 350 }, { c: 2300, d: 1300, a: 1800 }, { l: 280 }].slice(0, 2 + i % 3), B = k.map((x, j) => new Bot(code, '사람' + j, x));
  for (const b of B) await b.open(); B[0].send({ t: 'settings', s: { mode: i % 2 ? 'classic' : 'battle', spd: 2 } }); await sleep(200); B[0].send({ t: 'start' }); const fin = await until(() => B[0].v.g && B[0].v.g.round >= 4, 560000); B.forEach((b) => { b.auto = false; }); await until(() => B[0].v.g.phase !== 'end', 3000);
  await sleep(200); all.push([fin, B.every((b) => b.net === b.v.room.seats[0].chips - 10000)]); B.forEach((b) => b.ws.close());
}));
ok(all.length === ROOMS && all.every((x) => x[0]), `${ROOMS}개 방 모두 4판째까지 (${((Date.now() - T0) / 1000).toFixed(0)}초)`); ok(all.every((x) => x[1]), '번 칩 합계가 화면 칩과 같음');
console.log('본 화면', S.views, '번 모두 남의 패·땡큐 정보 없음 / 땡큐 기회', S.can, '늦은 땡큐', S.late, '안내', S.says);
console.log(`\n${n - bad}/${n} 통과`); process.exit(bad ? 1 : 0);
