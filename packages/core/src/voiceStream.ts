// 대표번호 실시간 통화 (WebSocket). 손님 말 → 글자 → AI 답 → 음성을 연결 하나로 주고받는다.
// 손님이 말하면 AI 가 하던 말을 멈춘다. AI · 음성 인식 · 음성 합성은 모두 OpenRouter. 소리는 저장하지 않는다.
//
// 받는 형식
//  - JSON: {event:"start"|"media"|"dtmf"|"stop"} + base64 소리 (Twilio Media Streams 와 같은 모양, 이름이 조금 달라도 읽는다)
//  - 바이너리: 소리 조각 그대로. 주소 끝에 ?codec=pcm16&rate=8000 처럼 형식을 적는다 (mulaw · alaw · pcm16 · pcm16be)
// 주소: wss://api.audest.kr/phone/stream/<PHONE_WEBHOOK_KEY>
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import { WebSocketServer, type WebSocket, type RawData } from "ws";
import { db, t, eq, and, or, lte, gt, isNull } from "@aude/db";
import { safeEqual } from "./security";
import { llmReady, transcribe, speak } from "./llm";
import { callAnswer, sendConsultSms, maskDigits } from "./phoneAi";
import { notify } from "./discord";
import { decode, encode, concat, rms, toWav, fromWav, RATE, type Codec } from "./audio";

const FRAME = RATE / 50; // 20ms
const MAX_CALLS = 20, MAX_MS = 15 * 60_000;
const VAD = { start: 5, barge: 12, end: 35, pre: 15, min: 12, max: 750 }; // 20ms 조각 수: 시작 0.1초 · 끼어들기 0.24초 · 끝 0.7초 · 최대 15초

const clips = new Map<string, Int16Array>();
/** 미리 녹음한 멘트 */
function clip(name: string): Int16Array {
  let c = clips.get(name);
  if (!c) { try { c = fromWav(readFileSync(new URL(`../assets/ars/${name}.wav`, import.meta.url))); } catch { c = new Int16Array(0); console.error("[voice] 멘트 파일이 없어요:", name); } clips.set(name, c); }
  return c;
}
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const str = (...v: unknown[]) => { for (const x of v) if (typeof x === "string" && x) return x; return ""; };
export function codecOf(s: string): Codec | null {
  const x = s.toLowerCase();
  return /mu-?law|ulaw|pcmu/.test(x) ? "mulaw" : /a-?law|pcma/.test(x) ? "alaw" : /be$/.test(x) ? "pcm16be" : /pcm|l16|linear|s16/.test(x) ? "pcm16" : null;
}

class Call {
  codec: Codec; rate: number; from: string; id = `ws-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  json = false; sidKey = "streamSid"; sid = ""; started = false; closed = false;
  // 보내기
  out: Int16Array[] = []; outPos = 0; sentUntil = 0; ending = false;
  // 듣기
  rest = new Int16Array(0); floor = 120; loud = 0; quiet = 0; talking = false; pre: Int16Array[] = []; heard: Int16Array[] = [];
  turn = 0; thinking = false; misses = 0; lastSound = Date.now(); recording = false;
  timer: ReturnType<typeof setInterval>; born = Date.now(); warned = false;

  constructor(private ws: WebSocket, q: URLSearchParams) {
    this.codec = codecOf(q.get("codec") ?? "") ?? "mulaw"; this.rate = Number(q.get("rate")) || RATE; this.from = q.get("from") ?? "";
    this.timer = setInterval(() => this.tick(), 20);
    ws.on("message", (d, bin) => { try { if (bin) this.binary(d); else this.message(JSON.parse(d.toString()) as Obj); } catch { /* 모르는 내용은 넘긴다 */ } });
    ws.on("close", () => this.end()); ws.on("error", () => this.end());
    // 바이너리만 보내는 서비스는 시작 신호가 없다
    setTimeout(() => { if (!this.started && !this.json) this.begin(); }, 600);
  }
  end() { if (this.closed) return; this.closed = true; this.turn++; clearInterval(this.timer); if (this.recording) void this.saveMessage(); }
  hangup() { this.end(); this.ws.close(1000); }

  // ── 받기 ──
  binary(d: RawData) { if (!this.json) this.begin(); this.audio(Buffer.isBuffer(d) ? d : Buffer.concat(Array.isArray(d) ? d : [Buffer.from(d)])); }
  message(m: Obj) {
    this.json = true;
    const ev = str(m.event, m.type).toLowerCase(), st = obj(m.start), media = obj(m.media);
    for (const k of ["streamSid", "stream_sid", "streamId", "stream_id"]) { const v = str(m[k], st[k]); if (v) { this.sidKey = k; this.sid = v; } }
    if (ev.includes("start") && !ev.includes("speech")) {
      const p = { ...obj(st.customParameters), ...obj(st.custom_parameters) }, f = { ...obj(st.mediaFormat), ...obj(st.media_format), ...obj(m.mediaFormat) };
      this.from = str(p.from, st.from, m.from, st.caller, m.caller, this.from);
      this.id = str(st.callSid, st.call_sid, st.callId, st.call_id, m.callId, m.call_id) || this.id;
      this.codec = codecOf(str(f.encoding, f.codec, m.encoding)) ?? this.codec; this.rate = Number(f.sampleRate ?? f.sample_rate ?? m.sampleRate) || this.rate;
      return this.begin();
    }
    if (ev.includes("dtmf")) return this.key(str(obj(m.dtmf).digit, m.digit));
    if (ev === "stop" || ev.includes("hangup") || ev === "closed") return this.hangup();
    const dir = str(media.track, m.track), audio = str(media.payload, media.data, m.payload, m.audio, m.data);
    if (audio && !dir.startsWith("outbound")) { this.begin(); return this.audio(Buffer.from(audio, "base64")); }
    // 처음 보는 형식이면 이름만 한 번 남긴다 (소리나 번호는 남기지 않는다)
    if (!this.warned && !["connected", "mark", "ping", "pong"].includes(ev)) { this.warned = true; console.warn("[voice] 처음 보는 메시지:", ev || "(event 없음)", Object.keys(m).join(",")); }
  }
  begin() {
    if (this.started || this.closed) return;
    this.started = true; this.lastSound = Date.now();
    if (llmReady()) this.play("greeting", "ai-intro"); else this.play("greeting", "menu");
  }

  // ── 보내기: 실제 시간에 맞춰 조금씩 (한꺼번에 보내면 끼어들어도 멈출 수 없다) ──
  push(s: Int16Array) { if (s.length) this.out.push(s); }
  play(...names: string[]) { for (const n of names) this.push(clip(n)); }
  get playing() { return this.out.length > 0 || this.sentUntil > Date.now(); }
  /** 하던 말 멈추기 */
  hush() {
    const was = this.playing; this.out = []; this.outPos = 0; this.sentUntil = 0;
    if (was && this.json) this.send({ event: "clear", ...(this.sid ? { [this.sidKey]: this.sid } : {}) });
  }
  send(m: Obj) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  next(): Int16Array | null {
    if (!this.out.length) return null;
    const f = new Int16Array(FRAME); let n = 0;
    while (n < FRAME && this.out.length) { const h = this.out[0]!, k = Math.min(FRAME - n, h.length - this.outPos); f.set(h.subarray(this.outPos, this.outPos + k), n); n += k; this.outPos += k; if (this.outPos >= h.length) { this.out.shift(); this.outPos = 0; } }
    return f;
  }
  tick() {
    const now = Date.now();
    if (this.closed) return;
    if (now - this.born > MAX_MS) return this.hangup();
    if (this.sentUntil < now) this.sentUntil = now;
    while (this.sentUntil - now < 100) { // 0.1초만 앞서 보낸다
      const f = this.next(); if (!f) break;
      const b = encode(f, this.codec, this.rate); this.sentUntil += 20; this.lastSound = this.sentUntil;
      if (this.json) this.send({ event: "media", ...(this.sid ? { [this.sidKey]: this.sid } : {}), media: { payload: b.toString("base64") } }); else if (this.ws.readyState === 1) this.ws.send(b);
    }
    if (this.playing || this.thinking || this.talking || !this.started || this.recording) { if (!this.playing) this.lastSound = now; return; }
    if (this.ending) return this.hangup();
    // 오래 조용하면 한 번 묻고, 그래도 조용하면 끊는다
    if (now - this.lastSound > 9000) { this.lastSound = now; if (this.misses++ === 0) this.play("not-heard"); else this.bye(); }
  }
  bye() { this.play("bye"); this.ending = true; }

  // ── 듣기: 언제 말을 시작하고 끝냈는지 찾는다 ──
  audio(b: Buffer) {
    let s = concat([this.rest, decode(b, this.codec, this.rate)]);
    for (; s.length >= FRAME; s = s.subarray(FRAME)) this.frame(s.slice(0, FRAME));
    this.rest = s.slice();
  }
  frame(f: Int16Array) {
    if (this.ending || this.closed) return;
    const e = rms(f), playing = this.playing && !this.recording;
    const loud = e > Math.max(this.floor * 3, 350) * (playing ? 1.6 : 1); // AI 가 말할 때는 되돌아온 소리에 속지 않게 더 큰 소리만
    if (!loud) this.floor = this.floor * 0.98 + Math.min(e, 600) * 0.02;
    if (!this.talking) {
      this.pre.push(f); if (this.pre.length > VAD.pre + VAD.barge) this.pre.shift();
      this.loud = loud ? this.loud + 1 : Math.max(0, this.loud - 2);
      if (this.loud < (playing ? VAD.barge : VAD.start)) return;
      this.talking = true; this.quiet = 0; this.heard = this.pre; this.pre = []; this.loud = 0;
      if (!this.recording) { this.turn++; this.thinking = false; this.hush(); } // 끼어들면 하던 말과 생각을 멈춘다
      return;
    }
    this.heard.push(f); this.quiet = loud ? 0 : this.quiet + 1;
    if (this.recording) { if (this.quiet > 150 || this.heard.length > 3000) void this.saveMessage(); return; }
    if (this.quiet < VAD.end && this.heard.length < VAD.max) return;
    const said = this.heard, voiced = said.length - this.quiet - VAD.pre; this.talking = false; this.heard = [];
    if (voiced >= VAD.min) void this.reply(concat(said));
  }

  // ── 답하기 ──
  async reply(pcm: Int16Array) {
    if (!llmReady()) return;
    const turn = ++this.turn, live = () => turn === this.turn && !this.closed;
    this.thinking = true;
    const hold = setTimeout(() => { if (live() && !this.playing) this.play("hold"); }, 3500);
    try {
      const said = (await transcribe(toWav(pcm))).trim();
      if (!live()) return;
      if (!/[\p{L}\p{N}]/u.test(said)) return; // 숨소리 · 잡음
      this.misses = 0;
      const a = await callAnswer(this.from, said, this.id);
      if (!live()) return;
      if (!a.ok) { this.play("ai-down", "menu"); return; }
      await this.say(a.text, live);
    } catch (e) { console.error("[voice]", e instanceof Error ? e.message : e); if (live()) this.play("ai-down", "menu"); }
    finally { clearTimeout(hold); if (turn === this.turn) { this.thinking = false; this.lastSound = Math.max(Date.now(), this.sentUntil); } }
  }
  /** 만들어지는 대로 바로 들려준다 */
  async say(text: string, live: () => boolean) {
    let keep: Buffer = Buffer.alloc(0), hz = 24_000;
    for await (const { data, rate } of speak(text)) {
      if (!live()) return;
      hz = rate;
      const b = Buffer.concat([keep, data]), unit = (rate / 100) * 2, n = b.length - (b.length % unit); // 10ms 단위로 잘라 이음매가 튀지 않게
      this.push(decode(b.subarray(0, n), "pcm16", rate)); keep = b.subarray(n);
    }
    if (live() && keep.length > 1) this.push(decode(keep, "pcm16", hz));
  }

  // ── 버튼 ──
  key(d: string) {
    if (this.recording) { if (d === "#") void this.saveMessage(); return; }
    if (!/^[0-9*#]$/.test(d)) return;
    this.turn++; this.thinking = false; this.talking = false; this.heard = []; this.hush(); this.misses = 0;
    switch (d) {
      case "1": return this.play("service", "back");
      case "2": return this.play("billing", "back");
      case "3": return void this.notices();
      case "4": return this.play("sms-control", "back");
      case "5": { this.play("record"); const at = this.turn; const wait = () => { if (this.closed || at !== this.turn) return; if (this.playing) return void setTimeout(wait, 100); this.recording = true; this.talking = true; this.quiet = 0; this.heard = []; }; return wait(); }
      case "7": return this.play(llmReady() ? "ai-intro" : "ai-down");
      case "8": void sendConsultSms(this.from); return this.play("sms-consult", "back");
      case "9": case "*": return this.play("menu");
      default: return this.play("wrong", "menu");
    }
  }
  async notices() {
    const turn = this.turn, live = () => turn === this.turn && !this.closed, now = new Date();
    const list = await db.select({ message: t.announcements.message }).from(t.announcements)
      .where(and(eq(t.announcements.active, true), lte(t.announcements.startsAt, now), or(isNull(t.announcements.endsAt), gt(t.announcements.endsAt, now)))).limit(3).catch(() => []);
    if (!live()) return;
    if (!list.length) return this.play("no-notice", "back");
    this.thinking = true;
    await this.say(`알려 드릴 공지가 ${list.length}개 있어요. ${list.map((a, i) => `${i + 1}번. ${a.message}`).join(" ")}`, live).catch(() => this.play("ai-down")); if (live()) { this.thinking = false; this.play("back"); }
  }
  /** 남긴 메시지: 소리는 버리고 글자로 바꿔 관리자 채널로 */
  async saveMessage() {
    const pcm = concat(this.heard); this.recording = false; this.talking = false; this.heard = [];
    const ok = pcm.length > RATE && llmReady();
    if (!this.closed) { this.play(ok ? "recorded" : "not-recorded"); this.ending = true; }
    if (!ok) return;
    const said = await transcribe(toWav(pcm)).catch(() => "(글자로 바꾸지 못했어요)");
    await notify("admin", "전화 음성 메시지", `끝자리 ${this.from.replace(/\D/g, "").slice(-4) || "알 수 없음"}\n${maskDigits(said).slice(0, 1500)}`).catch(() => undefined);
  }
}

export function startVoiceServer(port = Number(process.env.VOICE_PORT ?? 3010)): Server {
  const http = createServer((q, r) => { r.writeHead(q.url === "/health" ? 200 : 404).end(q.url === "/health" ? "ok" : ""); });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024, perMessageDeflate: false });
  http.on("upgrade", (q, socket, head) => {
    const u = new URL(q.url ?? "/", "http://x"), key = process.env.PHONE_WEBHOOK_KEY ?? "";
    const given = /^\/phone\/stream\/([^/]+)$/.exec(u.pathname)?.[1] ?? u.searchParams.get("key") ?? /^Bearer (.+)$/i.exec(q.headers.authorization ?? "")?.[1] ?? "";
    const no = (s: string) => socket.end(`HTTP/1.1 ${s}\r\nConnection: close\r\n\r\n`);
    if (!/^\/phone\/stream(\/|$)/.test(u.pathname)) return no("404 Not Found");
    if (!key || !safeEqual(given, key)) return no("403 Forbidden");
    if (wss.clients.size >= MAX_CALLS) return no("503 Service Unavailable");
    wss.handleUpgrade(q, socket, head, (ws) => { new Call(ws, u.searchParams); });
  });
  return http.listen(port, () => console.log(`[voice] 실시간 통화 ws://localhost:${port}/phone/stream`));
}
