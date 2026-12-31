import { describe, it } from "node:test";
import assert from "node:assert/strict";
import CryptoJS from "crypto-js";
import {
  deriveMasterKey,
  deriveLoginHash,
  encryptLocal,
  decryptLocal,
  hashSHA256,
  generateSaltHex,
  hashPin,
  constantTimeEqual,
  generateSecurePassword,
  calculatePasswordEntropy,
  isEthAddress,
  validateBackupPayload,
  SYMBOL_CHARSET,
} from "./encryption.ts";

describe("Cryptographic Utilities", () => {
  const masterPassword = "SuperSecurePassword123!";
  const salt = "0123456789abcdef0123456789abcdef";
  const plainData = JSON.stringify({
    website: "https://google.com",
    username: "ronak",
    password: "mySecretGooglePassword-unicode-🔐",
  });

  it("derives deterministic 256-bit keys and separates loginHash from master key", () => {
    const key1 = deriveMasterKey(masterPassword, salt, 10000);
    const key2 = deriveMasterKey(masterPassword, salt, 10000);
    const keyWrong = deriveMasterKey("wrongPassword", salt, 10000);

    assert.equal(key1.length, 64);
    assert.equal(key1, key2);
    assert.notEqual(key1, keyWrong);

    const loginHash = deriveLoginHash(key1);
    assert.equal(loginHash.length, 64);
    assert.notEqual(loginHash, key1);
    assert.notEqual(loginHash, hashSHA256(key1));
  });

  it("rejects empty password or salt", () => {
    assert.throws(() => deriveMasterKey("", salt));
    assert.throws(() => deriveMasterKey(masterPassword, ""));
  });

  it("generates unique 128-bit hex salts with CSPRNG", () => {
    const s1 = generateSaltHex(16);
    const s2 = generateSaltHex(16);
    assert.match(s1, /^[a-f0-9]{32}$/);
    assert.notEqual(s1, s2);
  });

  it("hashes PINs with salted PBKDF2", () => {
    const p1 = hashPin("1234", salt);
    const p2 = hashPin("1234", "fedcba9876543210fedcba9876543210");
    assert.equal(p1.length, 64);
    assert.notEqual(p1, p2);
    assert.notEqual(p1, hashSHA256("1234"));
    assert.throws(() => hashPin("12", salt));
  });

  it("encrypts v2 payloads with Encrypt-then-MAC and rejects tampering", () => {
    const key = deriveMasterKey(masterPassword, salt, 10000);
    const encryptedPayload = encryptLocal(plainData, key);
    const parsed = JSON.parse(encryptedPayload);

    assert.equal(parsed.version, 2);
    assert.ok(parsed.ciphertext);
    assert.equal(parsed.iv.length, 32);
    assert.equal(parsed.mac.length, 64);

    assert.equal(decryptLocal(encryptedPayload, key), plainData);

    // Tamper with ciphertext
    const rawCt = Buffer.from(parsed.ciphertext, "base64");
    rawCt[0] ^= 0xff;
    const tampered = JSON.stringify({ ...parsed, ciphertext: rawCt.toString("base64") });
    assert.throws(() => decryptLocal(tampered, key), /Authentication tag/);

    // Wrong key
    const wrongKey = deriveMasterKey("wrongPassword", salt, 10000);
    assert.throws(() => decryptLocal(encryptedPayload, wrongKey), /Authentication tag/);

    // Missing MAC on v2 payload
    const strippedMac = JSON.stringify({ version: 2, ciphertext: parsed.ciphertext, iv: parsed.iv });
    assert.throws(() => decryptLocal(strippedMac, key), /authentication tag/i);
  });

  it("retains compatibility with legacy v1 unauthenticated CBC payloads", () => {
    const key = deriveMasterKey(masterPassword, salt, 10000);
    const iv = CryptoJS.enc.Hex.parse("00112233445566778899aabbccddeeff");
    const enc = CryptoJS.AES.encrypt(plainData, CryptoJS.enc.Hex.parse(key), {
      iv,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    });
    const v1 = JSON.stringify({
      ciphertext: enc.ciphertext.toString(CryptoJS.enc.Base64),
      iv: iv.toString(CryptoJS.enc.Hex),
    });
    assert.equal(decryptLocal(v1, key), plainData);
  });

  it("rejects malformed encrypted payloads cleanly", () => {
    const key = deriveMasterKey(masterPassword, salt, 10000);
    assert.throws(() => decryptLocal("not-json", key));
    assert.throws(() => decryptLocal(JSON.stringify({ ciphertext: "abc" }), key));
  });

  it("generates CSPRNG passwords with all requested classes and accurate entropy", () => {
    const opts = { useUpper: true, useLower: true, useNumbers: true, useSymbols: true };
    const pw = generateSecurePassword(20, opts);
    assert.equal(pw.length, 20);
    assert.match(pw, /[A-Z]/);
    assert.match(pw, /[a-z]/);
    assert.match(pw, /[0-9]/);
    assert.ok([...pw].some((ch) => SYMBOL_CHARSET.includes(ch)));

    const expectedPool = 26 + 26 + 10 + SYMBOL_CHARSET.length;
    assert.equal(calculatePasswordEntropy(20, opts), Math.round(20 * Math.log2(expectedPool)));
    assert.throws(() =>
      generateSecurePassword(10, {
        useUpper: false,
        useLower: false,
        useNumbers: false,
        useSymbols: false,
      })
    );
  });

  it("validates constantTimeEqual, isEthAddress, and backup payloads", () => {
    assert.equal(constantTimeEqual("abc", "abc"), true);
    assert.equal(constantTimeEqual("abc", "abd"), false);
    assert.equal(constantTimeEqual("abc", "ab"), false);

    assert.equal(isEthAddress("0x71C7656EC7ab88b098defB751B7401B5f6d8976F"), true);
    assert.equal(isEthAddress("0x123"), false);
    assert.equal(isEthAddress("<img src=x>"), false);

    const backup = validateBackupPayload(
      JSON.stringify([{ ipfsHash: "Qm12345678", encryptedData: "{\"ciphertext\":\"a\",\"iv\":\"b\"}" }])
    );
    assert.equal(backup.length, 1);
    assert.throws(() => validateBackupPayload("{}"));
    assert.throws(() => validateBackupPayload(JSON.stringify([{ ipfsHash: "Qm1" }])));
  });

  it("hashes SHA-256 consistently", () => {
    assert.equal(
      hashSHA256("hello"),
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
    );
  });
});
