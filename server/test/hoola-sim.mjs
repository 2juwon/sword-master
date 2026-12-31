// 원탁 훌라 온라인 방 시뮬레이션: 가상 시간에 반응 속도·지연이 다른 사람들을 앉혀 많이 돌림.  node test/hoola-sim.mjs [판 수]
import assert from 'assert';
import { Core, LOCK } from '../src/hoola/core.js';
import { HE, AI } from '../src/hoola/engine.js';
const R = Math.random, LN = (m, s) => m * Math.exp(s * Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R()));
const KIND = { 빠름: { c: 950, d: 350, a: 900, l: 40, m: .03 }, 보통: { c: 1450, d: 700, a: 1800, l: 60, m: .08 }, 느림: { c: 2300, d: 1300, a: 3500, l: 80, m: .15 }, 지연: { c: 1450, d: 700, a: 1800, l: 280, m: .08 }, 잠수: { c: 1e9, d: 1e9, a: 1e9, l: 60, m: 1 } };
export function run(kinds, { mode = 'battle', max = 4, rounds = 5, lv = 1, flaky = 0, spd = 1 } = {}) {
  let now = 1e6; const q = [], off = new Set(); const at = (t, f) => { q.push({ t, f }); };
  const c = new Core({ now: () => now, rng: R, online: (p) => !off.has(p) }); c.create('123456', false, 'sid');
  const st = { can: 0, got: 0, by: {}, late: 0, gapNone: [], gapOther: [], gaps: [], views: 0, away: 0, dead: 0, len: 0, rounds: 0, sum: 0 };
  const pids = kinds.map((_, i) => 'p' + i), P = {};
  const flush = () => { const e = c.evs; c.evs = []; for (const p of pids) { if (off.has(p)) continue; const i = c.idx(p); const v = JSON.parse(JSON.stringify(c.view(i, e))); priv(v, i); const K = KIND[kinds[pids.indexOf(p)]]; at(now + LN(K.l, .2), () => see(p, v, K)); } };
  const priv = (v, i) => { st.views++; if (!v.g) return; const s = JSON.stringify(v); assert(!/botClaim|todo|"hold"|botDone/.test(s)); if (v.g.phase !== 'end') v.g.hands.forEach((h, k) => assert(k === 0 ? Array.isArray(h) : typeof h === 'number', '남의 패가 보임')); assert(typeof v.g.stock === 'number'); v.ev.forEach((e) => { if (e.t === 'draw' && e.p !== 0) assert(e.c === -1, '남이 뽑은 카드가 보임'); }); if (v.held) assert(c.r.g.turn === i); };
  const send = (p, K, m) => at(now + LN(K.l, .2), () => { if (off.has(p)) return; const r = m(); if (r && r.late) st.late++; if (r && r.m) { st.err = (st.err || 0) + 1; (st.why ??= {})[r.m] = (st.why[r.m] || 0) + 1; } after(); });
  // 한 사람의 화면: 상태를 받으면 자기 속도로 행동
  function see(p, v, K) {
    const key = v.step + ':', g = v.g; if (P[p] === key && g) return; P[p] = key; if (!g || v.room.status !== 'playing') { return; } const still = () => P[p] === key;
    if (g.phase === 'end') { at(now + LN(K.a * 2, .4), () => { if (still()) send(p, K, () => c.ready(p)); }); return; }
    const s = { ...g, stock: Array(g.stock).fill(-1), hands: g.hands.map((h) => (Array.isArray(h) ? h : Array(h).fill(-1))), disc: g.seen };
    if (g.phase === 'claim') {
      const can = HE.claimOpts(s, 0).length > 0; if (can && R() > K.m) at(now + LN(K.c, .35), () => { if (still()) send(p, K, () => c.act(p, { t: 'claim', step: v.step, ids: AI.claim(s, 0, 2) })); });
      if (g.turn === 0) at(now + v.open + LN(K.d, .35) + (can ? 1500 : 0), () => { if (still()) { const a = AI.act({ ...s, phase: 'draw' }, 0, 1); send(p, K, () => c.act(p, { t: a.t, step: v.step })); } });
    } else if (g.phase === 'draw') { if (g.turn === 0) at(now + 2300 + LN(K.d, .35), () => { if (still()) send(p, K, () => c.act(p, { t: AI.act(s, 0, 1).t, step: v.step })); });
    } else if (g.turn === 0) at(now + LN(K.a, .4), () => { if (still()) { const a = { ...AI.act(s, 0, 1), step: v.step }; send(p, K, () => c.act(p, a)); } });
  }
  let w = null; // 버린 순간부터 다음 일까지
  function after() {
    const r = c.r, g = r.g; if (c.evs.length) {
      if (w && r.step !== w.step) { const e = c.evs.find((x) => ['claim', 'draw', 'call', 'dry'].includes(x.t)); if (e) { const d = now - w.t; st.gaps.push(d); if (e.t === 'claim') { st.got++; const k = w.k[e.p]; if (k) (st.by[k] ??= [0, 0])[0]++; } else (w.others ? st.gapOther : st.gapNone).push(d); w = null; } }
      if (g && g.phase === 'claim' && !w && r.step) { const cl = HE.claimers(g), nameOf = (i) => { const s = r.seats[i]; return s.kind === 'human' ? kinds[pids.indexOf(s.pid)] : '컴퓨터'; }; w = { t: now + (c.evs.some((e) => e.t === 'deal') ? 2300 : 0), step: r.step, others: cl.some((p) => p !== g.turn), k: {} }; st.can += cl.length ? 1 : 0; for (const p of cl) { w.k[p] = nameOf(p); (st.by[nameOf(p)] ??= [0, 0])[1]++; } }
      if (g && g.phase === 'end') { st.rounds++; assert.equal(g.res.rows.reduce((a, x) => a + x.delta, 0), 0); assert(r.seats.every((s, i) => s.chips === g.chips[i])); if (st.rounds >= rounds) r.status = 'done'; }
      if (g) { const all = [...g.hands.flat(), ...g.stock, ...g.disc, ...g.melds.flatMap((m) => m.cs)]; assert(all.length === 52 && new Set(all).size === 52); }
    }
    flush();
  }
  pids.forEach((p, i) => { assert(c.join(p, '사람' + i, 10000, i).ok); if (!i) c.settings('p0', { max, mode, lv, spd }); }); c.start('p0'); const t0 = now; after();
  let guard = 0; while (c.r.status === 'playing') {
    if (++guard > 2e5) { console.log(kinds, { mode, max, flaky }, 'step', c.r.step, c.r.g.phase, 'turn', c.r.g.turn, JSON.stringify(c.r.todo), JSON.stringify(c.r.hold), c.r.seats.map((s) => [s.kind, s.away, off.has(s.pid)]), now, q.length); process.exit(1); } const d = c.due(); const e = q.length ? q.reduce((a, b) => (b.t < a.t ? b : a)) : null; assert(d || e, '아무 일도 예약되지 않고 멈춤');
    if (e && (!d || e.t <= d)) { q.splice(q.indexOf(e), 1); now = Math.max(now, e.t); e.f(); } else { now = Math.max(now, d); if (c.tick()) after(); }
    if (flaky && R() < flaky) { const p = pids[1 + (R() * (pids.length - 1) | 0)]; if (p) { if (off.has(p)) { off.delete(p); c.join(p, '사람', 10000); } else { off.add(p); c.dropped(p); } after(); } }
  }
  st.len = now - t0; for (const p of pids) st.sum += c.r.nets[p] || 0; return st;
}
if (process.argv[1].endsWith('hoola-sim.mjs')) {
  const N = +process.argv[2] || 150, med = (a, f = .5) => a.length ? [...a].sort((x, y) => x - y)[a.length * f | 0] : NaN, out = [];
  const cases = [['사람 4 (빠름·보통·느림·지연)', ['보통', '빠름', '느림', '지연'], {}], ['보통 4', ['보통', '보통', '보통', '보통'], {}], ['사람 2 + 컴퓨터 2', ['보통', '보통'], {}], ['사람 1 + 컴퓨터 4', ['보통'], { max: 5 }], ['보통 5', Array(5).fill('보통'), { max: 5 }], ['보통 2명', ['보통', '보통'], { max: 2 }], ['잠수 한 명', ['보통', '잠수', '보통', '빠름'], {}], ['자꾸 끊김', ['보통', '보통', '느림', '빠름'], { flaky: .01 }], ['정통', ['보통', '빠름', '느림', '지연'], { mode: 'classic' }], ['정통 1 + 컴퓨터 4', ['보통'], { mode: 'classic', max: 5 }]];
  for (const [name, k, o] of cases) {
    const a = { can: 0, got: 0, by: {}, late: 0, n: [], o: [], g: [], len: 0, r: 0, v: 0, err: 0 };
    for (let i = 0; i < N; i++) { const kk = k.map((_, j) => k[(j + i) % k.length]); const s = run(kk, o); a.can += s.can; a.got += s.got; a.late += s.late; a.n.push(...s.gapNone); a.o.push(...s.gapOther); a.g.push(...s.gaps); a.len += s.len; a.r += s.rounds; a.v += s.views; a.err += s.err || 0; for (const x in s.by) { const b = a.by[x] ??= [0, 0]; b[0] += s.by[x][0]; b[1] += s.by[x][1]; } }
    out.push({ 방: name, 땡큐: (100 * a.got / a.can).toFixed(0) + '%', 사람별: Object.entries(a.by).map(([x, b]) => x + ' ' + (100 * b[0] / b[1]).toFixed(0)).join(' / '), '늦은 땡큐/판': (a.late / a.r).toFixed(2), '버리고→다음(초) 중앙·90%': (med(a.g) / 1e3).toFixed(1) + '·' + (med(a.g, .9) / 1e3).toFixed(1), '한 판(초)': (a.len / a.r / 1e3).toFixed(0), 거절: a.err, '티(50%=모름)': (() => { let w = 0; const T = 30000; if (!a.o.length) return '-'; for (let i = 0; i < T; i++) { const x = a.o[R() * a.o.length | 0], y = a.n[R() * a.n.length | 0]; w += x > y ? 1 : x === y ? .5 : 0; } return (100 * w / T).toFixed(0) + '%'; })() });
  }
  console.table(out); console.log('잠금', LOCK);
}
