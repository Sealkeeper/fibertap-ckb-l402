import crypto from 'node:crypto';
import { computeSha256Hex, normalizeHex32 } from './fiber_rpc.mjs';

function toBase64Url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64url');
}

function fromBase64Url(b64) {
  return Buffer.from(String(b64), 'base64url').toString('utf8');
}

/**
 * L402 服务：负责 HMAC-SHA256 Macaroon 签发、解析、过期/Caveat 校验、
 * `sha256(preimage) === payment_hash` 密码学核验，以及一次性防重放花费表。
 */
export class L402Service {
  constructor(options = {}) {
    this.rootSecret = options.rootSecret
      || process.env.L402_ROOT_SECRET
      || crypto.randomBytes(32).toString('hex');
    this.spentHashes = new Map();
    this.defaultTtlSeconds = options.defaultTtlSeconds ?? 300;
  }

  _signPayload(payloadB64) {
    return crypto
      .createHmac('sha256', this.rootSecret)
      .update(payloadB64)
      .digest('base64url');
  }

  /**
   * 签发绑定 payment_hash 与 Caveats (service, price_ckb, expires_at) 的 Macaroon。
   */
  mintMacaroon({ paymentHash, service, priceCkb, ttlSeconds = this.defaultTtlSeconds }) {
    const normalizedHash = normalizeHex32(paymentHash);
    const nowSec = Math.floor(Date.now() / 1000);
    const expSec = nowSec + Number(ttlSeconds);

    const tokenData = {
      v: 1,
      id: crypto.randomUUID(),
      payment_hash: normalizedHash,
      iat: nowSec,
      exp: expSec,
      caveats: {
        service: String(service),
        price_ckb: Number(priceCkb),
      },
    };

    const payloadB64 = toBase64Url(JSON.stringify(tokenData));
    const sigB64 = this._signPayload(payloadB64);
    return `${payloadB64}.${sigB64}`;
  }

  /**
   * 生成标准 WWW-Authenticate: L402 头。
   */
  buildChallengeHeader({ macaroon, invoice }) {
    return `L402 macaroon="${macaroon}", invoice="${invoice}"`;
  }

  /**
   * 解析并校验 HMAC-SHA256 Macaroon（恒定时间对比防时序侧信道）。
   */
  verifyMacaroon(macaroon, expected = {}) {
    if (!macaroon || typeof macaroon !== 'string' || !macaroon.includes('.')) {
      return { ok: false, code: 'invalid_macaroon_format', message: 'Malformed macaroon' };
    }

    const parts = macaroon.split('.');
    if (parts.length !== 2) {
      return { ok: false, code: 'invalid_macaroon_format', message: 'Unexpected macaroon segments' };
    }

    const [payloadB64, providedSig] = parts;
    const expectedSig = this._signPayload(payloadB64);

    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (
      providedBuf.length !== expectedBuf.length
      || !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return { ok: false, code: 'invalid_macaroon_signature', message: 'Macaroon HMAC signature mismatch' };
    }

    let decoded;
    try {
      decoded = JSON.parse(fromBase64Url(payloadB64));
    } catch {
      return { ok: false, code: 'invalid_macaroon_payload', message: 'Corrupt macaroon payload' };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(decoded.exp) || nowSec > decoded.exp) {
      return { ok: false, code: 'macaroon_expired', message: 'Macaroon has expired' };
    }

    if (expected.service && decoded?.caveats?.service !== expected.service) {
      return {
        ok: false,
        code: 'caveat_service_mismatch',
        message: `Macaroon scoped for "${decoded?.caveats?.service}", not "${expected.service}"`,
      };
    }

    if (
      expected.priceCkb !== undefined
      && Number(decoded?.caveats?.price_ckb) < Number(expected.priceCkb)
    ) {
      return {
        ok: false,
        code: 'caveat_price_insufficient',
        message: `Macaroon price_ckb (${decoded?.caveats?.price_ckb}) below required (${expected.priceCkb})`,
      };
    }

    return { ok: true, decoded };
  }

  /**
   * 解析 Authorization: L402 <macaroon>:<preimage> 头并执行全链路校验：
   * 1) Macaroon HMAC + 过期 + Caveats
   * 2) sha256(preimage) === payment_hash
   * 3) 防重放一次性花费校验（不可双花复用）
   */
  verifyAndConsume(authHeader, expected = {}) {
    if (!authHeader || typeof authHeader !== 'string') {
      return { ok: false, code: 'missing_authorization', message: 'Missing Authorization header' };
    }

    const trimmed = authHeader.trim();
    if (!/^L402\s+/i.test(trimmed)) {
      return { ok: false, code: 'invalid_auth_scheme', message: 'Expected L402 authorization scheme' };
    }

    const credential = trimmed.replace(/^L402\s+/i, '').trim();
    const colonIdx = credential.indexOf(':');
    if (colonIdx <= 0 || colonIdx === credential.length - 1) {
      return {
        ok: false,
        code: 'invalid_l402_credential',
        message: 'Expected L402 <macaroon>:<preimage>',
      };
    }

    const macaroon = credential.slice(0, colonIdx).trim();
    const preimageRaw = credential.slice(colonIdx + 1).trim();

    const macCheck = this.verifyMacaroon(macaroon, expected);
    if (!macCheck.ok) {
      return macCheck;
    }

    let normalizedPreimage;
    let derivedHash;
    try {
      normalizedPreimage = normalizeHex32(preimageRaw);
      derivedHash = computeSha256Hex(normalizedPreimage);
    } catch {
      return {
        ok: false,
        code: 'invalid_preimage_format',
        message: 'Preimage must be a 32-byte hex value',
      };
    }

    const targetHash = normalizeHex32(macCheck.decoded.payment_hash);
    if (derivedHash !== targetHash) {
      return {
        ok: false,
        code: 'preimage_hash_mismatch',
        message: 'SHA-256(preimage) does not match invoice payment_hash',
      };
    }

    if (this.spentHashes.has(targetHash)) {
      return {
        ok: false,
        code: 'replay_detected',
        message: `Payment hash ${targetHash} already consumed (double-spend prevented)`,
        first_spent_at: this.spentHashes.get(targetHash).spent_at,
      };
    }

    const spendRecord = {
      payment_hash: targetHash,
      service: macCheck.decoded.caveats.service,
      price_ckb: macCheck.decoded.caveats.price_ckb,
      spent_at: new Date().toISOString(),
    };
    this.spentHashes.set(targetHash, spendRecord);

    return {
      ok: true,
      payment_hash: targetHash,
      preimage: normalizedPreimage,
      caveats: macCheck.decoded.caveats,
      spent_record: spendRecord,
    };
  }

  getSpentCount() {
    return this.spentHashes.size;
  }
}
