import CryptoJS from "crypto-js";

/**
 * VaultChain Cryptographic Utilities
 *
 * Flow (v2):
 * 1. Client generates 128-bit CSPRNG salt.
 * 2. Master Password + Salt -> PBKDF2-HMAC-SHA256 -> 256-bit Master Key.
 * 3. Domain-separated keys:
 *    - loginHash = SHA-256("vaultchain:auth:" + masterKeyHex) (sent to server, bcrypt-hashed server-side)
 *    - encKey    = SHA-256("vaultchain:enc:" + masterKeyHex)  (AES-256-CBC encryption)
 *    - macKey    = SHA-256("vaultchain:mac:" + masterKeyHex)  (HMAC-SHA256 authentication)
 * 4. Encrypt-then-MAC: { version: 2, ciphertext, iv, mac }
 *
 * Note: OWASP recommends 600,000 iterations for PBKDF2-HMAC-SHA256 on native/WebCrypto engines.
 * Pure-JS CryptoJS defaults to 100,000 here to avoid blocking React Native's JS thread; override
 * `iterations` upward once migrating to native WebCrypto / Argon2id.
 */

export const DEFAULT_PBKDF2_ITERATIONS = 100000;
export const UPPER_CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const LOWER_CHARSET = "abcdefghijklmnopqrstuvwxyz";
export const NUMBER_CHARSET = "0123456789";
export const SYMBOL_CHARSET = "!@#$%^&*()_+~`|}{[]:;?><,./-=";

const ETH_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

const requireCsprngBytes = (byteLength: number): Uint8Array => {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== "function") {
    throw new Error(
      "Cryptographically secure RNG unavailable. Install and import react-native-get-random-values."
    );
  }
  const bytes = new Uint8Array(byteLength);
  cryptoObj.getRandomValues(bytes);
  return bytes;
};

export const getRandomBytesHex = (byteLength: number): string => {
  const bytes = requireCsprngBytes(byteLength);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
};

export const generateSaltHex = (byteLength = 16): string => {
  return getRandomBytesHex(byteLength);
};

export const constantTimeEqual = (a: string, b: string): boolean => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
};

export const hashSHA256 = (text: string): string => {
  return CryptoJS.SHA256(text).toString(CryptoJS.enc.Hex);
};

export const deriveMasterKey = (
  password: string,
  salt: string,
  iterations = DEFAULT_PBKDF2_ITERATIONS
): string => {
  if (!password) {
    throw new Error("Master password is required");
  }
  if (!salt) {
    throw new Error("Salt is required");
  }
  const keySize = 256 / 32; // 8 words = 256 bits
  const derivedBytes = CryptoJS.PBKDF2(password, salt, {
    keySize,
    iterations,
    hasher: CryptoJS.algo.SHA256,
  });
  return derivedBytes.toString(CryptoJS.enc.Hex);
};

export const deriveLoginHash = (masterKeyHex: string): string => {
  return hashSHA256(`vaultchain:auth:${masterKeyHex}`);
};

const deriveSubkeys = (masterKeyHex: string) => ({
  encKey: CryptoJS.enc.Hex.parse(hashSHA256(`vaultchain:enc:${masterKeyHex}`)),
  macKey: CryptoJS.enc.Hex.parse(hashSHA256(`vaultchain:mac:${masterKeyHex}`)),
});

const computePayloadMac = (ivHex: string, ciphertextB64: string, macKey: CryptoJS.lib.WordArray) => {
  return CryptoJS.HmacSHA256(`v2:${ivHex}:${ciphertextB64}`, macKey).toString(CryptoJS.enc.Hex);
};

export const hashPin = (pin: string, salt: string): string => {
  if (!/^\d{4,8}$/.test(pin)) {
    throw new Error("PIN must be 4 to 8 digits");
  }
  if (!salt) {
    throw new Error("Salt is required to hash PIN");
  }
  return CryptoJS.PBKDF2(`vaultchain:pin:${pin}`, salt, {
    keySize: 256 / 32,
    iterations: 10000,
    hasher: CryptoJS.algo.SHA256,
  }).toString(CryptoJS.enc.Hex);
};

export const encryptLocal = (plaintext: string, hexKey: string): string => {
  if (typeof plaintext !== "string") {
    throw new Error("Plaintext must be a string");
  }
  if (!/^[a-fA-F0-9]{64}$/.test(hexKey)) {
    throw new Error("Encryption key must be a 64-character hex string");
  }

  const { encKey, macKey } = deriveSubkeys(hexKey);
  const ivHex = getRandomBytesHex(16);
  const iv = CryptoJS.enc.Hex.parse(ivHex);

  const encrypted = CryptoJS.AES.encrypt(plaintext, encKey, {
    iv,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  });

  const ciphertext = encrypted.ciphertext.toString(CryptoJS.enc.Base64);
  const mac = computePayloadMac(ivHex, ciphertext, macKey);

  return JSON.stringify({
    version: 2,
    ciphertext,
    iv: ivHex,
    mac,
  });
};

export const decryptLocal = (encryptedJson: string, hexKey: string): string => {
  try {
    if (!/^[a-fA-F0-9]{64}$/.test(hexKey)) {
      throw new Error("Encryption key must be a 64-character hex string");
    }
    const parsed = JSON.parse(encryptedJson);
    const { ciphertext, iv, mac, version } = parsed || {};
    if (typeof ciphertext !== "string" || !ciphertext || typeof iv !== "string" || !iv) {
      throw new Error("Malformed encrypted payload");
    }

    let keyWordArray: CryptoJS.lib.WordArray;
    if (version === 2 || mac !== undefined) {
      if (typeof mac !== "string" || !/^[a-fA-F0-9]{64}$/.test(mac)) {
        throw new Error("Missing or invalid authentication tag");
      }
      const { encKey, macKey } = deriveSubkeys(hexKey);
      const expectedMac = computePayloadMac(iv, ciphertext, macKey);
      if (!constantTimeEqual(expectedMac, mac)) {
        throw new Error("Authentication tag verification failed (tampered payload or wrong key)");
      }
      keyWordArray = encKey;
    } else {
      // Legacy v1 compatibility (unauthenticated CBC payload)
      keyWordArray = CryptoJS.enc.Hex.parse(hexKey);
    }

    const decrypted = CryptoJS.AES.decrypt(
      CryptoJS.lib.CipherParams.create({
        ciphertext: CryptoJS.enc.Base64.parse(ciphertext),
      }),
      keyWordArray,
      {
        iv: CryptoJS.enc.Hex.parse(iv),
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7,
      }
    );

    const plain = decrypted.toString(CryptoJS.enc.Utf8);
    if (!plain) {
      throw new Error("empty payload (possibly invalid key)");
    }
    return plain;
  } catch (error: any) {
    throw new Error(`Decryption failed: ${error.message}`);
  }
};

export interface PasswordGenOptions {
  useUpper: boolean;
  useLower: boolean;
  useNumbers: boolean;
  useSymbols: boolean;
}

const randomIntUnbiased = (max: number): number => {
  if (max <= 0) throw new Error("max must be positive");
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  let val = 0;
  do {
    globalThis.crypto.getRandomValues(buf);
    val = buf[0];
  } while (val >= limit);
  return val % max;
};

export const calculatePasswordEntropy = (length: number, options: PasswordGenOptions): number => {
  let poolSize = 0;
  if (options.useUpper) poolSize += UPPER_CHARSET.length;
  if (options.useLower) poolSize += LOWER_CHARSET.length;
  if (options.useNumbers) poolSize += NUMBER_CHARSET.length;
  if (options.useSymbols) poolSize += SYMBOL_CHARSET.length;
  if (poolSize === 0 || length <= 0) return 0;
  return Math.round(length * Math.log2(poolSize));
};

export const generateSecurePassword = (length: number, options: PasswordGenOptions): string => {
  const pools: string[] = [];
  if (options.useUpper) pools.push(UPPER_CHARSET);
  if (options.useLower) pools.push(LOWER_CHARSET);
  if (options.useNumbers) pools.push(NUMBER_CHARSET);
  if (options.useSymbols) pools.push(SYMBOL_CHARSET);

  if (pools.length === 0) {
    throw new Error("Select at least one character type");
  }
  if (length < pools.length) {
    throw new Error(`Length must be at least ${pools.length} for selected character classes`);
  }

  // Ensure CSPRNG exists before loop
  requireCsprngBytes(1);

  const combined = pools.join("");
  const chars: string[] = [];

  // Guarantee at least one character from each enabled class
  for (const pool of pools) {
    chars.push(pool.charAt(randomIntUnbiased(pool.length)));
  }
  while (chars.length < length) {
    chars.push(combined.charAt(randomIntUnbiased(combined.length)));
  }

  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIntUnbiased(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join("");
};

export const isEthAddress = (value: string): boolean => {
  return typeof value === "string" && ETH_ADDRESS_RE.test(value.trim());
};

export interface BackupEntry {
  id?: string;
  ipfsHash: string;
  encryptedData: string;
  category?: string;
  blockchainIndex?: number;
  updatedAt?: number;
}

export const validateBackupPayload = (jsonString: string): BackupEntry[] => {
  const parsed = JSON.parse(jsonString);
  if (!Array.isArray(parsed)) {
    throw new Error("Backup payload must be a JSON array");
  }
  return parsed.map((entry, idx) => {
    if (!entry || typeof entry !== "object") {
      throw new Error(`Backup entry ${idx} is invalid`);
    }
    if (typeof entry.ipfsHash !== "string" || !entry.ipfsHash.trim()) {
      throw new Error(`Backup entry ${idx} is missing ipfsHash`);
    }
    if (typeof entry.encryptedData !== "string" || !entry.encryptedData.trim()) {
      throw new Error(`Backup entry ${idx} is missing encryptedData`);
    }
    return {
      id: typeof entry.id === "string" && /^[a-zA-Z0-9_-]{8,64}$/.test(entry.id) ? entry.id : undefined,
      ipfsHash: entry.ipfsHash,
      encryptedData: entry.encryptedData,
      category: typeof entry.category === "string" ? entry.category : "Logins",
      blockchainIndex:
        typeof entry.blockchainIndex === "number" && entry.blockchainIndex >= 0
          ? entry.blockchainIndex
          : idx,
      updatedAt:
        typeof entry.updatedAt === "number" && entry.updatedAt > 0
          ? entry.updatedAt
          : Date.now(),
    };
  });
};
