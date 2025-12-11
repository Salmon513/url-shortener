/**
 * Base62 ID Generator
 *
 * Generates collision-free, URL-safe short codes using Base62 encoding.
 * Characters: 0-9, a-z, A-Z (62 characters)
 *
 * With 7 characters: 62^7 = 3.5 trillion unique combinations
 * At 100M URLs/day, this lasts ~95 years before exhaustion
 */

const CHARSET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const BASE = BigInt(CHARSET.length); // 62

/**
 * Encode a number to Base62 string
 */
export function encodeBase62(num: bigint): string {
  if (num === 0n) return CHARSET[0];

  let result = '';
  let n = num;

  while (n > 0n) {
    result = CHARSET[Number(n % BASE)] + result;
    n = n / BASE;
  }

  return result;
}

/**
 * Decode a Base62 string to number
 */
export function decodeBase62(str: string): bigint {
  let result = 0n;

  for (const char of str) {
    const index = CHARSET.indexOf(char);
    if (index === -1) {
      throw new Error(`Invalid Base62 character: ${char}`);
    }
    result = result * BASE + BigInt(index);
  }

  return result;
}

/**
 * Generate a random Base62 ID of specified length
 * Uses crypto.getRandomValues for cryptographic randomness
 */
export function generateRandomId(length: number = 7): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);

  let result = '';
  for (let i = 0; i < length; i++) {
    result += CHARSET[bytes[i] % 62];
  }

  return result;
}

/**
 * Generate a sequential ID from a counter value
 * Pads to minimum length for consistent URL lengths
 */
export function generateSequentialId(counter: bigint, minLength: number = 7): string {
  const encoded = encodeBase62(counter);
  return encoded.padStart(minLength, '0');
}

/**
 * Validate a short code
 */
export function isValidShortCode(code: string): boolean {
  if (!code || code.length === 0 || code.length > 20) {
    return false;
  }

  for (const char of code) {
    if (CHARSET.indexOf(char) === -1) {
      return false;
    }
  }

  return true;
}

/**
 * Snowflake-like ID generator for distributed systems
 * Format: timestamp (41 bits) + worker ID (10 bits) + sequence (12 bits)
 *
 * This ensures:
 * - Time-ordered IDs (older URLs have smaller IDs)
 * - No collisions across workers
 * - ~4096 IDs per millisecond per worker
 */
export class SnowflakeGenerator {
  private readonly workerId: bigint;
  private sequence: bigint = 0n;
  private lastTimestamp: bigint = -1n;

  // Custom epoch: Jan 1, 2024
  private readonly epoch = 1704067200000n;

  constructor(workerId: number = 0) {
    if (workerId < 0 || workerId > 1023) {
      throw new Error('Worker ID must be between 0 and 1023');
    }
    this.workerId = BigInt(workerId);
  }

  generate(): bigint {
    let timestamp = BigInt(Date.now()) - this.epoch;

    if (timestamp === this.lastTimestamp) {
      this.sequence = (this.sequence + 1n) & 4095n; // 12 bits
      if (this.sequence === 0n) {
        // Wait for next millisecond
        while (timestamp <= this.lastTimestamp) {
          timestamp = BigInt(Date.now()) - this.epoch;
        }
      }
    } else {
      this.sequence = 0n;
    }

    this.lastTimestamp = timestamp;

    // Compose ID: timestamp (41 bits) | workerId (10 bits) | sequence (12 bits)
    return (timestamp << 22n) | (this.workerId << 12n) | this.sequence;
  }

  generateBase62(minLength: number = 7): string {
    return generateSequentialId(this.generate(), minLength);
  }
}
