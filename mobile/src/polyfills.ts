// Must be imported before anything that generates salts or IVs.
// Browsers already provide crypto.getRandomValues; React Native does not.
import * as ExpoCrypto from "expo-crypto";

const g = globalThis as any;
if (!g.crypto || typeof g.crypto.getRandomValues !== "function") {
  g.crypto = { ...(g.crypto || {}), getRandomValues: ExpoCrypto.getRandomValues };
}
