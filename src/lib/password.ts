import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

const SALT_BYTES = 16;
const KEY_BYTES = 64;
const HASH_PREFIX = "scrypt";

/**
 * Hashes a plaintext password using scrypt with a per-user random salt.
 * Stored format: scrypt$<saltHex>$<derivedKeyHex>
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const derived = (await scrypt(password, salt, KEY_BYTES)) as Buffer;
  return `${HASH_PREFIX}$${salt.toString("hex")}$${derived.toString("hex")}`;
}

/**
 * Verifies a plaintext password against a stored scrypt hash in constant time.
 */
export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== HASH_PREFIX) {
    return false;
  }

  const saltHex = parts[1];
  const keyHex = parts[2];
  if (!saltHex || !keyHex) {
    return false;
  }

  try {
    const salt = Buffer.from(saltHex, "hex");
    const expectedKey = Buffer.from(keyHex, "hex");
    if (salt.length !== SALT_BYTES || expectedKey.length !== KEY_BYTES) {
      return false;
    }

    const derived = (await scrypt(password, salt, KEY_BYTES)) as Buffer;
    return timingSafeEqual(derived, expectedKey);
  } catch {
    return false;
  }
}

// Precomputed dummy scrypt hash used to keep unknown-user login timing similar to wrong-password checks.
export const DUMMY_PASSWORD_HASH =
  "scrypt$00112233445566778899aabbccddeeff$" + "00".repeat(KEY_BYTES);
