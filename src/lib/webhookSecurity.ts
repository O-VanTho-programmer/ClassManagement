import crypto from "crypto";

export interface WebhookSignatureResult {
  signature: string;
  timestamp: string;
}

export interface WebhookVerificationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Signs a raw webhook JSON payload using HMAC-SHA256 with a timestamp prefix
 * (`${timestamp}.${rawBody}`) to protect against tampering and replay attacks.
 */
export function signWebhookPayload(
  rawBody: string,
  secret: string,
  timestamp?: string
): WebhookSignatureResult {
  const ts = timestamp ?? Math.floor(Date.now() / 1000).toString();
  const payloadToSign = `${ts}.${rawBody}`;
  const signature = crypto
    .createHmac("sha256", secret)
    .update(payloadToSign, "utf8")
    .digest("hex");

  return { signature, timestamp: ts };
}

/**
 * Verifies an incoming webhook's HMAC-SHA256 signature using constant-time comparison.
 * Rejects expired timestamps when `x-webhook-timestamp` is provided.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  timestampHeader: string | null,
  secret: string,
  maxAgeSeconds = 300
): WebhookVerificationResult {
  if (!signatureHeader || !signatureHeader.trim()) {
    return { valid: false, reason: "Missing x-webhook-signature header" };
  }

  const cleanedSignature = signatureHeader.trim().replace(/^sha256=/i, "");
  if (!/^[0-9a-fA-F]+$/.test(cleanedSignature)) {
    return { valid: false, reason: "Malformed webhook signature format" };
  }

  let payloadToSign = rawBody;
  if (timestampHeader !== null && timestampHeader !== "") {
    const tsSec = Number.parseInt(timestampHeader, 10);
    if (!Number.isFinite(tsSec) || Number.isNaN(tsSec)) {
      return { valid: false, reason: "Invalid x-webhook-timestamp header" };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - tsSec) > maxAgeSeconds) {
      return { valid: false, reason: "Webhook timestamp expired" };
    }
    payloadToSign = `${timestampHeader}.${rawBody}`;
  }

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(payloadToSign, "utf8")
    .digest("hex");

  const providedBuf = Buffer.from(cleanedSignature, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  if (providedBuf.length !== expectedBuf.length) {
    return { valid: false, reason: "Invalid webhook signature" };
  }

  const isMatch = crypto.timingSafeEqual(providedBuf, expectedBuf);
  if (!isMatch) {
    return { valid: false, reason: "Invalid webhook signature" };
  }

  return { valid: true };
}
