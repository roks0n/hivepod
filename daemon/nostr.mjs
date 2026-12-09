// Pure Node.js BIP-340 Schnorr verification, Bech32 (npub) codec, and NIP-OA auth tag verifier.
// Zero third-party dependencies.

import crypto from "node:crypto";

const P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const GX = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n;
const GY = 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n;
const SQRT_EXP = (P + 1n) >> 2n;

const BECH32_CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32_MAP = new Map([...BECH32_CHARSET].map((c, i) => [c, i]));

const HEX64_RE = /^[0-9a-f]{64}$/;
const HEX128_RE = /^[0-9a-f]{128}$/;
const NIP_OA_CLAUSE_RE = /^(kind=|created_at<|created_at>)(0|[1-9][0-9]*)$/;

function mod(a, m = P) {
  const r = a % m;
  return r >= 0n ? r : r + m;
}

function modPow(base, exp, m = P) {
  let result = 1n;
  let b = mod(base, m);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return result;
}

function modInv(a, m = P) {
  return modPow(a, m - 2n, m);
}

function pointAdd(p1, p2) {
  if (!p1) return p2;
  if (!p2) return p1;
  const [x1, y1] = p1;
  const [x2, y2] = p2;
  if (x1 === x2 && y1 !== y2) return null;
  let lam;
  if (x1 === x2) {
    if (y1 === 0n) return null;
    lam = mod(3n * x1 * x1 * modInv(2n * y1));
  } else {
    lam = mod((y2 - y1) * modInv(mod(x2 - x1)));
  }
  const x3 = mod(lam * lam - x1 - x2);
  const y3 = mod(lam * (x1 - x3) - y1);
  return [x3, y3];
}

function pointMul(k, pt) {
  let r = null;
  let addend = pt;
  let scalar = k;
  while (scalar > 0n) {
    if (scalar & 1n) r = pointAdd(r, addend);
    addend = pointAdd(addend, addend);
    scalar >>= 1n;
  }
  return r;
}

function liftX(x) {
  if (x >= P) return null;
  const c = mod(modPow(x, 3n) + 7n);
  const y = modPow(c, SQRT_EXP);
  if (mod(y * y) !== c) return null;
  return [x, (y & 1n) === 0n ? y : P - y];
}

function bytesToBigInt(buf) {
  return BigInt(`0x${buf.toString("hex")}`);
}

function taggedHash(tag, ...parts) {
  const th = crypto.createHash("sha256").update(tag, "utf8").digest();
  const h = crypto.createHash("sha256");
  h.update(th);
  h.update(th);
  for (const part of parts) h.update(part);
  return h.digest();
}

export function verifySchnorr(msg32, pubkeyHex, sigHex) {
  const pk = String(pubkeyHex || "").toLowerCase();
  const sig = String(sigHex || "").toLowerCase();
  if (!HEX64_RE.test(pk) || !HEX128_RE.test(sig)) return false;
  if (!Buffer.isBuffer(msg32) || msg32.length !== 32) return false;

  const pkBuf = Buffer.from(pk, "hex");
  const sigBuf = Buffer.from(sig, "hex");
  const Ppt = liftX(bytesToBigInt(pkBuf));
  if (!Ppt) return false;

  const rBuf = sigBuf.subarray(0, 32);
  const sBuf = sigBuf.subarray(32, 64);
  const r = bytesToBigInt(rBuf);
  const s = bytesToBigInt(sBuf);
  if (r >= P || s >= N) return false;

  const e = bytesToBigInt(taggedHash("BIP0340/challenge", rBuf, pkBuf, msg32)) % N;
  const sG = pointMul(s, [GX, GY]);
  const negE = e === 0n ? 0n : N - e;
  const negEP = negE === 0n ? null : pointMul(negE, Ppt);
  const R = pointAdd(sG, negEP);
  if (!R) return false;
  if ((R[1] & 1n) !== 0n) return false;
  return R[0] === r;
}

export function validNipOaConditions(conditions) {
  if (conditions === "") return true;
  if (typeof conditions !== "string") return false;
  return conditions.split("&").every((clause) => {
    const match = NIP_OA_CLAUSE_RE.exec(clause);
    if (!match) return false;
    const [, name, digits] = match;
    const num = Number(digits);
    return Number.isSafeInteger(num) && num <= (name === "kind=" ? 65535 : 4294967295);
  });
}

/** Verify a NIP-OA owner authorization tag `["auth", ownerHex, conditions, sigHex]`.
 * Returns the verified lowercase owner pubkey hex, or null if invalid. */
export function verifyNipOaAuthTag(agentPubkeyHex, tag) {
  const target = String(agentPubkeyHex || "").toLowerCase();
  if (!HEX64_RE.test(target) || !Array.isArray(tag) || tag.length !== 4) return null;
  const [name, ownerRaw, conditions, sigRaw] = tag;
  const owner = String(ownerRaw || "").toLowerCase();
  const sig = String(sigRaw || "").toLowerCase();
  if (
    name !== "auth" ||
    !HEX64_RE.test(owner) ||
    !HEX128_RE.test(sig) ||
    owner === target ||
    !validNipOaConditions(conditions)
  ) {
    return null;
  }
  const digest = crypto
    .createHash("sha256")
    .update(`nostr:agent-auth:${target}:${conditions}`, "utf8")
    .digest();
  return verifySchnorr(digest, owner, sig) ? owner : null;
}

// ---------------------------------------------------------------------------
// Bech32 codec for npub1...
// ---------------------------------------------------------------------------
function bech32Polymod(values) {
  const gen = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const b = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i += 1) {
      if ((b >>> i) & 1) chk ^= gen[i];
    }
  }
  return chk >>> 0;
}

function bech32HrpExpand(hrp) {
  const out = [];
  for (let i = 0; i < hrp.length; i += 1) out.push(hrp.charCodeAt(i) >>> 5);
  out.push(0);
  for (let i = 0; i < hrp.length; i += 1) out.push(hrp.charCodeAt(i) & 31);
  return out;
}

function bech32CreateChecksum(hrp, data) {
  const values = [...bech32HrpExpand(hrp), ...data, 0, 0, 0, 0, 0, 0];
  const modVal = bech32Polymod(values) ^ 1;
  const ret = [];
  for (let i = 0; i < 6; i += 1) ret.push((modVal >>> (5 * (5 - i))) & 31);
  return ret;
}

function convertBits(data, fromBits, toBits, pad = true) {
  let acc = 0;
  let bits = 0;
  const ret = [];
  const maxv = (1 << toBits) - 1;
  for (const value of data) {
    if (value < 0 || value >> fromBits !== 0) {
      throw new Error("Invalid bech32 bit value");
    }
    acc = (acc << fromBits) | value;
    bits += fromBits;
    while (bits >= toBits) {
      bits -= toBits;
      ret.push((acc >>> bits) & maxv);
    }
  }
  if (pad) {
    if (bits > 0) ret.push((acc << (toBits - bits)) & maxv);
  } else if (bits >= fromBits || ((acc << (toBits - bits)) & maxv) !== 0) {
    throw new Error("Invalid bech32 padding");
  }
  return ret;
}

export function encodeNpub(pubkeyHex) {
  const clean = String(pubkeyHex || "").trim().toLowerCase();
  if (!HEX64_RE.test(clean)) throw new Error("Invalid 64-char hex pubkey");
  const bytes = Buffer.from(clean, "hex");
  const words = convertBits(bytes, 8, 5, true);
  const combined = [...words, ...bech32CreateChecksum("npub", words)];
  return `npub1${combined.map((d) => BECH32_CHARSET[d]).join("")}`;
}

export function decodePubkeyHex(raw) {
  const s = String(raw || "").trim();
  if (!s) throw new Error("Empty Nostr public key");
  const lower = s.toLowerCase();
  if (HEX64_RE.test(lower)) return lower;
  if (lower.startsWith("npub1")) {
    const pos = lower.lastIndexOf("1");
    if (pos < 1 || pos + 7 > lower.length) throw new Error("Invalid npub format");
    const hrp = lower.slice(0, pos);
    const data = [];
    for (const ch of lower.slice(pos + 1)) {
      const val = BECH32_MAP.get(ch);
      if (val === undefined) throw new Error("Invalid npub character");
      data.push(val);
    }
    if (bech32Polymod([...bech32HrpExpand(hrp), ...data]) !== 1) {
      throw new Error("Invalid npub checksum");
    }
    const bytes = Buffer.from(convertBits(data.slice(0, -6), 5, 8, false));
    if (bytes.length !== 32) throw new Error("Invalid npub payload length");
    return bytes.toString("hex");
  }
  throw new Error(`Invalid Nostr pubkey (expected npub1... or 64-char hex): ${s.slice(0, 24)}`);
}

export function parsePubkeyList(raw) {
  const parts = Array.isArray(raw)
    ? raw.map((x) => String(x || "").trim())
    : String(raw || "")
        .split(/[\s,;]+/)
        .map((x) => x.trim());
  const out = [];
  const seen = new Set();
  for (const part of parts) {
    if (!part) continue;
    const hex = decodePubkeyHex(part);
    if (!seen.has(hex)) {
      seen.add(hex);
      out.push(hex);
    }
  }
  return out;
}
