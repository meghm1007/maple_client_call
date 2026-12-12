import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Fathom webhook handling: Standard Webhooks signature verification and
// transcript flattening. Receive/read only — we never call any Fathom
// write/send endpoint.

// Standard Webhooks: the signature is HMAC-SHA256 over `${id}.${timestamp}.${body}`,
// base64-encoded, delivered in the `webhook-signature` header as one or more
// space-delimited `v1,<sig>` tokens. The secret is `whsec_<base64>`.
// Reject deliveries whose timestamp is outside a 5-minute window (replay guard).
const TOLERANCE_SECONDS = 5 * 60;

export interface VerifyResult {
  ok: boolean;
  reason?: string;
}

export function verifyFathomSignature(
  rawBody: string,
  headers: {
    id: string | null;
    timestamp: string | null;
    signature: string | null;
  },
  secret: string | undefined,
): VerifyResult {
  if (!secret) return { ok: false, reason: "FATHOM_WEBHOOK_SECRET not set" };
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) {
    return { ok: false, reason: "missing webhook-id/timestamp/signature header" };
  }

  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return { ok: false, reason: "bad timestamp" };
  const nowSec = Date.now() / 1000;
  if (Math.abs(nowSec - ts) > TOLERANCE_SECONDS) {
    return { ok: false, reason: "timestamp outside tolerance" };
  }

  // Secret is `whsec_<base64>`; the signing key is the decoded base64.
  const key = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret;
  const keyBuf = Buffer.from(key, "base64");

  const signedContent = `${id}.${timestamp}.${rawBody}`;
  const expected = createHmac("sha256", keyBuf)
    .update(signedContent)
    .digest("base64");
  const expectedBuf = Buffer.from(expected);

  // Header may carry several space-delimited versioned signatures; any match wins.
  for (const part of signature.split(" ")) {
    const sig = part.includes(",") ? part.split(",")[1] : part;
    const sigBuf = Buffer.from(sig);
    if (
      sigBuf.length === expectedBuf.length &&
      timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return { ok: true };
    }
  }
  return { ok: false, reason: "signature mismatch" };
}

// --- Payload shapes we read (a subset of new-meeting-content-ready) ---

interface TranscriptSegment {
  speaker?: { display_name?: string | null } | null;
  text?: string | null;
  timestamp?: string | null;
}

export interface FathomPayload {
  recording_id?: number | string;
  title?: string | null;
  meeting_title?: string | null;
  scheduled_start_time?: string | null;
  recording_start_time?: string | null;
  transcript?: TranscriptSegment[] | null;
}

// Flatten the transcript into the same `Speaker: text` string that becomes
// raw_notes — passed to BOTH the model and the coverage check, so source
// quotes always match. Timestamps are dropped.
export function flattenTranscript(segments: TranscriptSegment[] | null | undefined): string {
  if (!Array.isArray(segments)) return "";
  return segments
    .map((s) => {
      const name = s.speaker?.display_name?.trim() || "Speaker";
      const text = (s.text ?? "").trim();
      return text ? `${name}: ${text}` : "";
    })
    .filter(Boolean)
    .join("\n");
}

export interface ExtractedCall {
  recording_id: string;
  title: string | null;
  call_date: string | null;
  raw_notes: string;
}

// Pull the fields we persist out of a Fathom payload. Returns null if there's
// no recording_id or no transcript text (nothing to process).
export function extractCall(payload: FathomPayload): ExtractedCall | null {
  const rid = payload.recording_id;
  if (rid === undefined || rid === null || `${rid}`.trim() === "") return null;

  const raw_notes = flattenTranscript(payload.transcript);
  if (!raw_notes.trim()) return null;

  const start = payload.scheduled_start_time ?? payload.recording_start_time ?? null;
  const call_date = start ? start.slice(0, 10) : null;
  const title = payload.meeting_title ?? payload.title ?? null;

  return { recording_id: `${rid}`, title, call_date, raw_notes };
}
