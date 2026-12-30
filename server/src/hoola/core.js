/* 원탁 훌라 온라인 방: 진행만 맡는 순수 코드 (시계·난수를 밖에서 받아 가상 시간으로 시험할 수 있음)
 *
 * 땡큐가 티 나지 않게 하는 약속
 *  - 카드를 버리면 땡큐할 사람이 있든 없든 늘 똑같이 기다림(LOCK). 그 뒤 다음 사람이 뽑으면 끝
 *  - 뽑기를 누르면 늘 HOLD만큼 뒤에 확정. 그 사이 도착한 땡큐가 먼저(인터넷이 느린 사람 배려)
 *  - 누가 땡큐할 수 있는지, 놓쳤는지, 늦게 눌렀는지는 서버가 아무에게도 알리지 않음(본인 화면이 자기 패로 계산)
 *  - 컴퓨터도 땡큐 가능 여부와 상관없이 같은 범위의 시간에 뽑음
 */
import { HE, AI } from './engine.js';

export const LOCK = { battle: 1300, slow: 3000 };
export const HOLD = 300;
export const DEAL_MS = 2300, NEXT_MS = 25000, SHOUT_MS = 8000, AWAY_MS = 700;
export const BOT = { draw: [350, 1500], claim: [900, 2300], play: [700, 1500], more: [650, 1000] };
const BOTS = ['곰 부장', '여우 과장', '부엉 차장', '토끼 대리', '너구리 사원'];
export const DEF = { max: 4, rounds: 5, stake: 1, mode: 'battle', turnSec: 20, lv: 1, public: false };
const PICK = { max: [2, 3, 4, 5], rounds: [5, 10, 99], stake: [1, 2, 5], mode: ['battle', 'slow'], turnSec: [15, 20, 30], lv: [0, 1, 2], public: [true, false] };

export function cleanName(s) {
  s = String(s || '').replace(/[\u0000-\u001f\u007f<>&"'`]/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, 6).join('') || '손님';
}
const seat = (o) => ({ kind: 'empty', pid: null, name: '', away: false, tos: 0, ready: false, chips: 100, former: null, ...o });
const clampChips = (n) => (Number.isFinite(+n) ? Math.max(0, Math.min(1e7, Math.floor(+n))) : 100);

export class Core {
  // env: { now(), rng(), online(pid) → 접속 중인지 }
  constructor(env, room) { this.env = env; this.r = room || null; this.evs = []; }
  between([a, b]) { return a + this.env.rng() * (b - a); }

  create(code, pub, sid) {
    this.r = { v: 1, rv: HE.V, code, sid, host: null, status: 'waiting', set: { ...DEF, public: !!pub }, seats: Array.from({ length: DEF.max }, () => seat()), nets: {}, g: null, step: 0, todo: [], openAt: 0, turnEnd: 0, hold: null, shout: -1 };
  }
  idx(pid) { return pid ? this.r.seats.findIndex((s) => s.pid === pid) : -1; }
  live(i) { const s = this.r.seats[i]; return s.kind === 'human' && !s.away && this.env.online(s.pid); }
  unique(name, i) {
    const used = new Set(this.r.seats.filter((s, k) => k !== i && s.kind !== 'empty').map((s) => s.name));
    if (!used.has(name)) return name;
    for (let k = 2; ; k++) { const n = Array.from(name).slice(0, 5).join('') + k; if (!used.has(n)) return n; }
  }
  fixHost() { const r = this.r; if (this.idx(r.host) >= 0 && this.env.online(r.host)) return; const s = r.seats.find((x) => x.kind === 'human' && this.env.online(x.pid)); if (s) r.host = s.pid; }

  join(pid, name, chips) {
    const r = this.r; let i = this.idx(pid); name = cleanName(name);
    if (i >= 0) { const s = r.seats[i]; s.away = false; s.tos = 0; if (r.status === 'waiting') { s.name = this.unique(name, i); s.chips = clampChips(chips); } }
    else if (r.status === 'waiting') {
      i = r.seats.findIndex((s) => s.kind === 'empty');
      if (i < 0) return { code: 'full', message: '방이 꽉 찼어요' };
      r.seats[i] = seat({ kind: 'human', pid, name: this.unique(name, i), chips: clampChips(chips) });
    } else {
      i = r.seats.findIndex((s) => s.kind === 'ai' && s.former === pid);
      if (i < 0) i = r.seats.findIndex((s) => s.kind === 'ai');
      if (i < 0 || r.status !== 'playing') return { code: 'busy', message: '게임이 진행 중이고 빈자리가 없어요' };
      r.seats[i] = seat({ kind: 'human', pid, name: this.unique(name, i), chips: r.g.chips[i] });
      this.ev({ t: 'sit', p: i });
    }
    this.fixHost(); this.plan();
    return { ok: true, seat: i };
  }
  leave(pid) {
    const r = this.r, i = this.idx(pid); if (i < 0) return;
    if (r.status === 'waiting') r.seats[i] = seat();
    else r.seats[i] = seat({ kind: 'ai', name: BOTS.find((n) => !r.seats.some((s) => s.name === n)) || '컴퓨터', former: pid });
    if (r.host === pid) { r.host = null; this.fixHost(); }
    this.plan();
  }
  dropped(pid) { const r = this.r, i = this.idx(pid); if (i < 0) return; if (r.status === 'waiting') r.seats[i] = seat(); this.fixHost(); this.plan(); }

  settings(pid, s) {
    const r = this.r; if (r.host !== pid || r.status !== 'waiting' || !s) return '방장만 바꿀 수 있어요';
    const n = { ...r.set }; for (const k in PICK) if (PICK[k].includes(s[k])) n[k] = s[k];
    const people = r.seats.filter((x) => x.kind === 'human');
    if (n.max < people.length) return '지금 있는 사람보다 적게 줄일 수 없어요';
    r.set = n; r.seats = people.concat(Array.from({ length: n.max - people.length }, () => seat()));
  }
  start(pid) {
    const r = this.r; if (r.host !== pid) return '방장만 시작할 수 있어요'; if (r.status !== 'waiting') return;
    const names = BOTS.filter((n) => !r.seats.some((s) => s.name === n));
    r.seats = r.seats.map((s) => (s.kind === 'human' ? { ...s, ready: false, away: false, tos: 0, chips: s.chips < 1 ? 100 : s.chips } : seat({ kind: 'ai', name: names.shift() })));
    r.status = 'playing'; const chips = r.seats.map((s) => s.chips);
    this.deal({ chips, base: [...chips], dealer: this.env.rng() * r.seats.length | 0, round: 1 });
  }
  deal(o) {
    const r = this.r; r.seats.forEach((s) => { s.ready = false; });
    r.g = HE.deal({ n: r.seats.length, chips: o.chips, stake: r.set.stake, dealer: o.dealer, round: o.round }, this.env.rng); r.g.base = o.base;
    this.ev({ t: 'deal' }); this.enter(DEAL_MS);
  }
  next() { const g = this.r.g; this.deal({ chips: g.chips, base: g.base, dealer: g.res.win, round: g.round + 1 }); }
  again(pid) {
    const r = this.r; if (r.host !== pid || r.status !== 'ended') return;
    const people = r.seats.filter((s) => s.kind === 'human' && this.env.online(s.pid)).map((s) => seat({ kind: 'human', pid: s.pid, name: s.name, chips: s.chips }));
    r.seats = people.concat(Array.from({ length: Math.max(0, r.set.max - people.length) }, () => seat())); r.status = 'waiting'; r.g = null; r.todo = [];
  }

  ev(e) { this.evs.push(e); }
  // 새 국면에 들어감: 언제부터 뽑을 수 있는지와 제한 시간
  enter(extra = 0) {
    const r = this.r, g = r.g, now = this.env.now(); r.step++; r.hold = null; r.shout = -1;
    if (g.phase === 'claim') { r.openAt = now + extra + LOCK[r.set.mode]; r.turnEnd = r.openAt + r.set.turnSec * 1000; } else { r.openAt = 0; r.turnEnd = now + r.set.turnSec * 1000; }
    if (g.phase === 'end') this.ended();
    r.todo = []; this.plan(extra);
  }
  ended() {
    const r = this.r, g = r.g, n = g.n;
    g.res.rows.forEach((x) => { const s = r.seats[x.p]; if (s.kind === 'human') r.nets[s.pid] = (r.nets[s.pid] || 0) + x.delta; s.chips = g.chips[x.p]; s.ready = false; });
    if (g.chips.some((c) => c <= 0) || r.set.rounds < 99 && g.round >= r.set.rounds) r.status = 'ended';
    r.turnEnd = r.status === 'ended' ? 0 : this.env.now() + NEXT_MS; void n;
  }
  // 지금 국면에서 앞으로 일어날 일 예약 (이미 있는 예약은 그대로 두어 시간이 늘어나지 않게)
  plan(extra = 0) {
    const r = this.r, g = r.g; if (!g || r.status === 'waiting') return;
    const now = this.env.now(), has = (k, s) => r.todo.some((t) => t.k === k && t.s === s), add = (k, at, s = -1, x) => { if (!has(k, s)) r.todo.push({ k, at, s, ...x }); };
    const drop = (k, s) => { r.todo = r.todo.filter((t) => !(t.k === k && (s == null || t.s === s))); };
    if (r.status !== 'playing') { r.todo = []; return; }
    if (g.phase === 'end') { add('next', r.turnEnd); return; }
    if (g.phase === 'claim') {
      if (r.shout >= 0) return;
      for (let p = 0; p < g.n; p++) {
        if (this.live(p)) { drop('botClaim', p); continue; }
        if (has('botClaim', p) || r.botDone === r.step + ':' + p) continue;
        const ids = HE.claimOpts(g, p).length ? AI.claim(g, p, this.lv(p), this.env.rng) : null;
        if (ids) add('botClaim', now + extra + this.between(BOT.claim), p, { ids });
      }
    }
    const t = g.turn;
    if (this.live(t)) { drop('bot', t); add('timeout', r.turnEnd, t); } else {
      drop('timeout', t);
      const wait = r.seats[t].kind === 'human' ? AWAY_MS : 0;
      add('bot', (g.phase === 'claim' ? Math.max(now, r.openAt) + this.between(BOT.draw) : now + this.between(g.fast ? BOT.more : BOT.play)) + wait, t);
    }
    if (r.hold) add('commit', r.hold.at, t);
  }
  lv(p) { return this.r.seats[p].kind === 'ai' ? this.r.set.lv : 1; }

  apply(a, e) {
    const r = this.r, g = r.g; HE.apply(g, a); this.ev(e || a); this.enter();
    if (g.phase !== 'end') g.fast = a.t === 'meld' || a.t === 'attach';
  }
  // 사람이 보낸 행동. 돌려주는 글은 본인에게만 보냄
  act(pid, a) {
    const r = this.r, p = this.idx(pid), g = r.g; if (p < 0 || r.status !== 'playing' || !g || !a) return { m: '지금은 할 수 없어요' };
    const s = r.seats[p]; s.tos = 0; if (s.away) { s.away = false; this.plan(); }
    const ints = (x, n) => (Array.isArray(x) && x.length <= n && x.every((c) => Number.isInteger(c)) ? x : null);
    if (a.t === 'claim') {
      if (g.phase !== 'claim' || a.step !== r.step || r.shout >= 0 && r.shout !== p) return { late: true };
      const o = HE.claimOpts(g, p); if (!o.length) return { m: '땡큐할 수 없는 카드예요' };
      const ids = ints(a.ids, 13), pick = ids && o.find((x) => x.length === ids.length && x.every((c) => ids.includes(c)));
      if (!pick && o.length > 1) { if (r.shout < 0) { r.shout = p; r.hold = null; r.todo = [{ k: 'shout', at: this.env.now() + SHOUT_MS, s: p }]; this.ev({ t: 'shout', p }); } return {}; }
      this.apply({ t: 'claim', p, ids: pick || o[0] }); return {};
    }
    if (a.step !== r.step) return { late: true }; // 그 사이 판이 움직였음: 조용히 무시하고 새 상태만 다시 보냄
    if (g.turn !== p) return { m: '아직 내 차례가 아니에요' };
    if (a.t === 'draw' || a.t === 'call') {
      if (g.phase === 'claim') {
        if (r.shout >= 0) return {};
        if (a.t === 'call' && !HE.special({ ...g, phase: 'draw' }, p)) return { m: '지금은 외칠 수 없어요' };
        if (!r.hold) { r.hold = { t: a.t, at: Math.max(this.env.now(), r.openAt) + HOLD }; r.todo = r.todo.filter((t) => t.k !== 'timeout'); this.plan(); }
        return {};
      }
      if (a.t === 'call' && HE.special(g, p)) { const k = HE.special(g, p); this.apply({ t: 'call', p }, { t: 'call', p, k }); return {}; }
      return { m: '지금은 할 수 없어요' };
    }
    if (g.phase !== 'play') return { m: '지금은 할 수 없어요' };
    try {
      if (a.t === 'meld') { const ids = ints(a.ids, 13); if (!ids) return { m: '카드를 다시 골라 주세요' }; this.apply({ t: 'meld', p, ids }); }
      else if (a.t === 'attach') this.apply({ t: 'attach', p, c: a.c | 0, m: a.m | 0 });
      else if (a.t === 'discard') this.apply({ t: 'discard', p, c: a.c | 0 });
      else return { m: '모르는 행동이에요' };
    } catch (e) { return { m: '낼 수 없는 카드예요' }; }
    return {};
  }
  drawNow(p, kind) {
    const g = this.r.g; HE.apply(g, { t: 'pass' });
    if (g.phase === 'end') { this.ev({ t: 'dry', p }); return this.enter(); }
    if (kind === 'call') { const k = HE.special(g, p); if (k) return this.apply({ t: 'call', p }, { t: 'call', p, k }); }
    const c = g.stock.at(-1); this.apply({ t: 'draw', p }, { t: 'draw', p, c });
  }
  ready(pid) { const r = this.r, i = this.idx(pid); if (i < 0 || r.status !== 'playing' || r.g.phase !== 'end' || r.seats[i].ready) return false; r.seats[i].ready = true; r.seats[i].away = false; if (r.seats.every((s, k) => !this.live(k) || s.ready)) this.next(); return true; }

  // 모두 나가 멈췄던 방에 누가 돌아오면 지금 국면을 처음부터 다시 셈
  resume() {
    const r = this.r, g = r.g, now = this.env.now(); if (!g || r.status !== 'playing') return; r.todo = []; r.hold = null; r.shout = -1; r.step++;
    if (g.phase === 'claim') r.openAt = now + LOCK[r.set.mode]; r.turnEnd = (g.phase === 'claim' ? r.openAt : now) + (g.phase === 'end' ? NEXT_MS : r.set.turnSec * 1000); this.plan();
  }

  due() { return this.r && this.r.todo.length ? Math.min(...this.r.todo.map((t) => t.at)) : 0; }
  // 때가 된 일 하나 처리. 했으면 true
  tick() {
    const r = this.r; if (!r || !r.todo.length) return false; const now = this.env.now();
    const t = r.todo.reduce((a, b) => (b.at < a.at ? b : a)); if (t.at > now) return false;
    r.todo = r.todo.filter((x) => x !== t); const g = r.g, p = t.s;
    if (t.k === 'next') { this.next(); return true; }
    if (t.k === 'commit') { const h = r.hold; r.hold = null; this.drawNow(p, h ? h.t : 'draw'); return true; }
    if (t.k === 'shout') { const ids = AI.claim(g, p, 2, this.env.rng); this.apply({ t: 'claim', p, ids }); return true; }
    if (t.k === 'botClaim') { r.botDone = r.step + ':' + p; this.apply({ t: 'claim', p, ids: t.ids }); return true; }
    if (t.k === 'timeout') {
      const s = r.seats[p]; s.tos++; if (s.tos >= 2) s.away = true;
      if (g.phase === 'claim') this.drawNow(p, 'draw');
      else { const cv = AI.cover(g.hands[p]), h = cv.rest.length ? cv.rest : g.hands[p], c = [...h].sort((x, y) => (HE.rank(x) === 7) - (HE.rank(y) === 7) || HE.rank(y) - HE.rank(x))[0]; this.apply({ t: 'discard', p, c }); }
      return true;
    }
    if (t.k === 'bot') {
      if (g.phase === 'claim') { const a = AI.act({ ...g, phase: 'draw' }, p, this.lv(p), this.env.rng); this.drawNow(p, a.t); } else { const a = AI.act(g, p, this.lv(p), this.env.rng); this.apply(a, a.t === 'call' ? { ...a, k: HE.special(g, p) } : a); }
      return true;
    }
    return true;
  }

  // 자리 me에서 보이는 것만. 내가 0번이 되게 돌림
  view(me, evs) {
    const r = this.r, g = r.g, now = this.env.now(), n = r.seats.length, rot = (i) => (i < 0 ? i : (i - Math.max(0, me) + n) % n), turnArr = (a) => a.map((_, i) => a[(i + Math.max(0, me)) % n]);
    const room = { code: r.code, sid: r.sid, rv: r.rv, status: r.status, set: r.set, host: rot(this.idx(r.host)), me, net: me >= 0 ? r.nets[r.seats[me].pid] || 0 : 0,
      seats: turnArr(r.seats).map((s) => ({ kind: s.kind, name: s.name, away: s.kind === 'human' && (s.away || !this.env.online(s.pid)), ready: s.ready, chips: s.chips })) };
    if (!g || me < 0) return { room, g: null, step: r.step, ev: [] };
    const end = g.phase === 'end';
    const v = { n, chips: turnArr(g.chips), base: turnArr(g.base), stake: g.stake, round: g.round, hands: turnArr(g.hands).map((h, i) => (i === 0 || end ? h : h.length)), disc: g.disc.slice(-3), seen: g.disc, stock: g.stock.length,
      melds: g.melds.map((m) => ({ id: m.id, o: rot(m.o), cs: m.cs })), reg: turnArr(g.reg), turns: turnArr(g.turns), turn: rot(g.turn), phase: g.phase, from: rot(g.from), fresh: g.fresh, claimed: g.claimed, mid: g.mid,
      res: end ? { ...g.res, win: rot(g.res.win), by: rot(g.res.by), bak: rot(g.res.bak), rows: turnArr(g.res.rows).map((x, i) => ({ ...x, p: i })) } : null };
    const e = evs.map((x) => { const y = { ...x, p: x.p == null ? null : rot(x.p) }; if (x.t === 'draw' && x.p !== me) y.c = -1; return y; });
    return { room, g: v, step: r.step, ev: e, open: r.openAt ? Math.max(0, r.openAt - now) : 0, left: r.turnEnd ? Math.max(0, r.turnEnd - now) : 0, shout: rot(r.shout), held: !!r.hold && g.turn === me };
  }
}
