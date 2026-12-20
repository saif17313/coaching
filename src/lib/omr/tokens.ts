import { createHash, randomBytes, randomInt } from "node:crypto";

/** Characters that can't be confused with each other when typed from a screen. */
const PAIRING_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SHEET_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const PAIRING_CODE_LENGTH = 8;
export const PAIRING_CODE_TTL_MINUTES = 10;
export const DEVICE_TOKEN_PREFIX = "omr_";

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function randomFrom(alphabet: string, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[randomInt(alphabet.length)];
  return out;
}

/** e.g. "K7QM-3XRA" as shown; stored and compared without the dash. */
export function generatePairingCode(): string {
  return randomFrom(PAIRING_ALPHABET, PAIRING_CODE_LENGTH);
}

export function formatPairingCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** Upper-cases and drops spaces and dashes, so "k7qm 3xra" matches. */
export function normalizePairingCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function generateDeviceToken(): string {
  return DEVICE_TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

export function generateSheetCode(): string {
  return randomFrom(SHEET_CODE_ALPHABET, 6);
}

/** Reads "Authorization: Bearer omr_..." and returns the token, or null. */
export function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(omr_[A-Za-z0-9_-]{20,100})$/.exec(header.trim());
  return m ? m[1] : null;
}
