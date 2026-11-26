// 마인크래프트 자바 에디션 프로토콜 중 방어에 필요한 부분만 (핸드셰이크, 상태, 로그인 시작, 끊기)

export class ProtocolError extends Error {}
/** 데이터가 아직 다 오지 않음 (더 받아야 함) */
export class NeedMore extends Error {}

export function readVarInt(buf: Buffer, off: number): { value: number; size: number } {
  let value = 0, size = 0, b: number;
  do {
    if (off + size >= buf.length) throw new NeedMore();
    b = buf[off + size]!;
    value |= (b & 0x7f) << (7 * size);
    size++;
    if (size > 5) throw new ProtocolError("VarInt 가 너무 깁니다");
  } while (b & 0x80);
  return { value: value | 0, size };
}

export function writeVarInt(v: number): Buffer {
  const out: number[] = [];
  let x = v >>> 0;
  do { let b = x & 0x7f; x >>>= 7; if (x) b |= 0x80; out.push(b); } while (x);
  return Buffer.from(out);
}

export function writeString(s: string): Buffer {
  const b = Buffer.from(s, "utf8");
  return Buffer.concat([writeVarInt(b.length), b]);
}

function readString(buf: Buffer, off: number, maxChars: number): { value: string; size: number } {
  const len = readVarInt(buf, off);
  if (len.value < 0 || len.value > maxChars * 4) throw new ProtocolError("문자열 길이가 이상합니다");
  const start = off + len.size;
  if (start + len.value > buf.length) throw new ProtocolError("문자열이 패킷보다 깁니다");
  const value = buf.toString("utf8", start, start + len.value);
  if (value.length > maxChars) throw new ProtocolError("문자열이 너무 깁니다");
  return { value, size: len.size + len.value };
}

/** 버퍼 맨 앞의 패킷 하나를 자른다. 길이 상한을 넘으면 오류 */
export function readFrame(buf: Buffer, maxLen: number): { id: number; body: Buffer; raw: Buffer } {
  const len = readVarInt(buf, 0);
  if (len.value <= 0 || len.value > maxLen) throw new ProtocolError(`패킷 길이 이상 (${len.value})`);
  const end = len.size + len.value;
  if (buf.length < end) throw new NeedMore();
  const id = readVarInt(buf, len.size);
  return { id: id.value, body: buf.subarray(len.size + id.size, end), raw: buf.subarray(0, end) };
}

export function packet(id: number, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat([writeVarInt(id), ...parts]);
  return Buffer.concat([writeVarInt(body.length), body]);
}

export type Handshake = { protocol: number; address: string; host: string; port: number; nextState: 1 | 2 | 3 };

export function parseHandshake(id: number, body: Buffer): Handshake {
  if (id !== 0x00) throw new ProtocolError("첫 패킷이 핸드셰이크가 아닙니다");
  let off = 0;
  const proto = readVarInt(body, off); off += proto.size;
  const addr = readString(body, off, 255); off += addr.size;
  if (off + 2 > body.length) throw new ProtocolError("포트가 없습니다");
  const port = body.readUInt16BE(off); off += 2;
  const next = readVarInt(body, off); off += next.size;
  if (off !== body.length) throw new ProtocolError("핸드셰이크 뒤에 남는 데이터");
  if (next.value !== 1 && next.value !== 2 && next.value !== 3) throw new ProtocolError("다음 단계 값이 이상합니다");
  // Forge 는 주소 뒤에 \0FML\0 표시를 붙이고, 일부 클라이언트는 끝에 점을 붙인다
  const host = addr.value.split("\0")[0]!.replace(/\.$/, "").toLowerCase();
  if (!/^[a-z0-9.\-:\[\]]{1,253}$/.test(host)) throw new ProtocolError("주소 형식이 이상합니다");
  return { protocol: proto.value, address: addr.value, host, port, nextState: next.value as 1 | 2 | 3 };
}

export const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;

export function parseLoginStart(id: number, body: Buffer): { name: string } {
  if (id !== 0x00) throw new ProtocolError("로그인 시작 패킷이 아닙니다");
  const name = readString(body, 0, 16);
  if (!USERNAME_RE.test(name.value)) throw new ProtocolError("닉네임 형식이 이상합니다");
  return { name: name.value };
}

export const statusResponse = (json: string) => packet(0x00, writeString(json));
export const pong = (payload: Buffer) => packet(0x01, payload);
/** 로그인 단계에서 이유를 보여주며 끊기 */
export const loginDisconnect = (text: string) => packet(0x00, writeString(JSON.stringify({ text })));

export function handshakePacket(protocol: number, address: string, port: number, nextState: number): Buffer {
  const p = Buffer.alloc(2); p.writeUInt16BE(port);
  return packet(0x00, writeVarInt(protocol), writeString(address), p, writeVarInt(nextState));
}

/** 백엔드가 진짜 접속자 IP 를 알 수 있게 붙이는 PROXY protocol v2 헤더 (Paper/Velocity 지원) */
export function proxyV2(src: { ip: string; port: number }, dst: { ip: string; port: number }): Buffer {
  const sig = Buffer.from([0x0d, 0x0a, 0x0d, 0x0a, 0x00, 0x0d, 0x0a, 0x51, 0x55, 0x49, 0x54, 0x0a]);
  const v4 = (ip: string) => ip.replace(/^::ffff:/, "");
  const s = v4(src.ip), d = v4(dst.ip);
  const isV4 = /^\d+\.\d+\.\d+\.\d+$/.test(s) && /^\d+\.\d+\.\d+\.\d+$/.test(d);
  if (isV4) {
    const body = Buffer.alloc(12);
    s.split(".").forEach((n, i) => body.writeUInt8(Number(n), i));
    d.split(".").forEach((n, i) => body.writeUInt8(Number(n), 4 + i));
    body.writeUInt16BE(src.port, 8); body.writeUInt16BE(dst.port, 10);
    return Buffer.concat([sig, Buffer.from([0x21, 0x11, 0x00, 12]), body]);
  }
  // IPv6 등은 주소 없이 LOCAL 로 보낸다 (백엔드는 프록시 주소를 보게 됨)
  return Buffer.concat([sig, Buffer.from([0x20, 0x00, 0x00, 0x00])]);
}
