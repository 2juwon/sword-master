/* 원탁 훌라 온라인: 방 하나 = HoolaRoom 하나, 공개 방 목록 = HoolaLobby 하나. 진행 규칙은 core.js */
import { DurableObject } from 'cloudflare:workers';
import { Core } from './core.js';

const EMPTY_MS = 30 * 60 * 1000;
const rand32 = () => crypto.getRandomValues(new Uint32Array(1))[0];
const rng = () => rand32() / 4294967296;
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ', newCode = () => Array.from({ length: 6 }, () => ABC[rand32() % 24]).join('');
const lobby = (env) => env.HOOLA_LOBBY.get(env.HOOLA_LOBBY.idFromName('main'));
const roomOf = (env, code) => env.HOOLA_ROOM.get(env.HOOLA_ROOM.idFromName(code));

export class HoolaRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.out = null; this.timer = 0;
    this.core = new Core({ now: () => Date.now(), rng, online: (pid) => this.isOn(pid) }, null);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.core.r = (await ctx.storage.get('room')) || null; if (this.core.r && this.core.r.rv !== this.core.V) this.core.r = null; /* 규칙이 바뀌기 전 방은 버림 */ });
  }
  pidOf(ws) { try { return (ws.deserializeAttachment() || {}).pid || null; } catch (e) { return null; } }
  socks() { return this.ctx.getWebSockets().filter((w) => w.readyState === 1 && w !== this.out); }
  isOn(pid) { return this.socks().some((w) => this.pidOf(w) === pid); }
  anyone() { return this.core.r.seats.some((s) => s.kind === 'human' && this.isOn(s.pid)); }

  async init(code, pub) { if (this.core.r) return false; this.core.create(code, pub, crypto.randomUUID()); await this.ctx.storage.put('room', this.core.r); await this.ctx.storage.setAlarm(Date.now() + EMPTY_MS); return true; }

  async fetch(request) {
    const u = new URL(request.url), pair = new WebSocketPair(), ws = pair[1], done = () => new Response(null, { status: 101, webSocket: pair[0] });
    const pid = (u.searchParams.get('pid') || '').toLowerCase(), r = this.core.r;
    this.ctx.acceptWebSocket(ws);
    const fail = (code, message) => { ws.serializeAttachment({ pid: null }); try { ws.send(JSON.stringify({ t: 'error', fatal: true, code, message })); ws.close(4000, code); } catch (e) { /* 이미 닫힘 */ } return done(); };
    if (!/^[a-f0-9]{32}$/.test(pid)) return fail('bad', '접속 정보가 이상해요. 새로고침해 주세요');
    if (!r) return fail('no_room', '없는 방이에요. 방 번호를 확인해 주세요');
    const alone = !this.anyone();
    ws.serializeAttachment({ pid });
    const j = this.core.join(pid, u.searchParams.get('name'), u.searchParams.get('chips'), u.searchParams.get('face'));
    if (!j.ok) return fail(j.code, j.message);
    if (alone) this.core.resume();
    await this.flush(true);
    return done();
  }

  async webSocketMessage(ws, data) {
    const pid = this.pidOf(ws), c = this.core, r = c.r; if (!r || !pid || typeof data !== 'string' || data.length > 1500 || c.idx(pid) < 0) return;
    let m; try { m = JSON.parse(data); } catch (e) { return; } if (!m) return;
    const say = (o) => { try { ws.send(JSON.stringify(o)); } catch (e) { /* 끊김 */ } };
    let lob = false, res;
    try {
      if (m.t === 'act') { res = c.act(pid, m.a); if (res.late) { if (m.a && m.a.t === 'claim') say({ t: 'late' }); return; } if (res.m) return say({ t: 'say', m: res.m }); }
      else if (m.t === 'ready') { if (c.ready(pid) === false) return; }
      else if (m.t === 'start') { res = c.start(pid); lob = true; if (res) return say({ t: 'say', m: res }); }
      else if (m.t === 'settings') { res = c.settings(pid, m.s); lob = true; if (res) say({ t: 'say', m: res }); }
      else if (m.t === 'talk') { if (!c.talk(pid, m.k)) return; }
      else if (m.t === 'me') { if (r.status !== 'waiting') return; c.join(pid, m.name, r.seats[c.idx(pid)].chips, m.face); }
      else if (m.t === 'chips') { const s = r.seats[c.idx(pid)]; if (r.status !== 'waiting') return; const n = Math.floor(+m.n); if (!(n >= 0 && n <= 1e7) || s.chips === n) return; s.chips = n; }
      else if (m.t === 'leave') { this.out = ws; c.leave(pid); try { ws.close(1000, 'left'); } catch (e) { /* 이미 닫힘 */ } lob = true; }
      else return;
    } catch (e) { console.error('hoola', m.t, e && e.stack); return say({ t: 'say', m: '서버에서 처리하지 못했어요' }); }
    await this.flush(lob);
  }
  async webSocketClose(ws, code) { try { ws.close(code); } catch (e) { /* 이미 닫힘 */ } await this.gone(ws); }
  async webSocketError(ws) { await this.gone(ws); }
  async gone(ws) { const pid = this.pidOf(ws); this.out = ws; if (this.core.r && pid && !this.isOn(pid)) { this.core.dropped(pid); await this.flush(true); } }

  async flush(lob) {
    const c = this.core, r = c.r, evs = c.evs; c.evs = []; if (!r) return;
    for (const w of this.socks()) { const i = c.idx(this.pidOf(w)); if (i < 0) continue; try { w.send(JSON.stringify({ t: 'state', ...c.view(i, evs) })); } catch (e) { /* 끊김 */ } }
    this.arm();
    await this.ctx.storage.put('room', r);
    // 정확한 시간은 setTimeout, 서버가 쉬었다 깨어난 경우는 알람이 이어 줌
    const d = c.due(); await this.ctx.storage.setAlarm(this.anyone() && d ? Math.max(d, Date.now()) + 4000 : Date.now() + EMPTY_MS);
    if (lob) { const n = r.seats.filter((s) => s.kind === 'human').length; try { await lobby(this.env).update({ code: r.code, open: r.set.public && r.status === 'waiting' && n < r.set.max, n }); } catch (e) { console.error('lobby', e); } }
  }
  arm() { clearTimeout(this.timer); const d = this.core.due(); if (d && this.anyone()) this.timer = setTimeout(() => this.run(), Math.max(0, d - Date.now())); }
  async run() {
    const was = this.core.r && this.core.r.status;
    try { if (this.core.tick()) await this.flush(was !== this.core.r.status); else this.arm(); } catch (e) { console.error('tick', e && e.stack); this.core.r.todo = []; this.core.plan(); await this.flush(); }
  }
  async alarm() {
    if (!this.core.r) return;
    if (!this.anyone()) { try { await lobby(this.env).update({ code: this.core.r.code, open: false }); } catch (e) { /* 무시 */ } this.core.r = null; await this.ctx.storage.deleteAll(); return; }
    const d = this.core.due(); if (d && d <= Date.now()) await this.run(); else await this.ctx.storage.setAlarm(d ? d + 4000 : Date.now() + EMPTY_MS);
  }
}

export class HoolaLobby extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.rooms = {}; ctx.blockConcurrencyWhile(async () => { this.rooms = (await ctx.storage.get('rooms')) || {}; }); }
  async update({ code, open, n }) { const had = !!this.rooms[code]; if (open) this.rooms[code] = { n, at: Date.now() }; else delete this.rooms[code]; if (open || had) await this.ctx.storage.put('rooms', this.rooms); }
  async quick() {
    const now = Date.now(); for (const c in this.rooms) if (now - this.rooms[c].at > 15 * 60 * 1000) delete this.rooms[c];
    const best = Object.entries(this.rooms).filter(([, r]) => r.n > 0).sort((a, b) => b[1].n - a[1].n)[0];
    if (best) return { code: best[0] };
    const code = await make(this.env, true); return code ? { code } : { error: '방을 만들지 못했어요' };
  }
}
async function make(env, pub) { for (let i = 0; i < 6; i++) { const c = newCode(); if (await roomOf(env, c).init(c, pub)) return c; } return null; }

export async function hoolaRoutes(p, request, env, json, allow) {
  if (request.method === 'POST' && (p === '/hoola/quick' || p === '/hoola/rooms')) {
    if (!(await allow())) return json({ error: '방을 너무 자주 만들었어요. 잠시 뒤에 다시 해 주세요' }, 429);
    if (p === '/hoola/quick') return json(await lobby(env).quick());
    const code = await make(env, false); return code ? json({ code }) : json({ error: '방을 만들지 못했어요' }, 500);
  }
  const m = p.match(/^\/hoola\/ws\/([A-Z0-9]{6})$/);
  if (m) return request.headers.get('Upgrade') === 'websocket' ? roomOf(env, m[1]).fetch(request) : json({ error: 'websocket only' }, 426);
  return null;
}
