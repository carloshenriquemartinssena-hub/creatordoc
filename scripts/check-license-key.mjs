// Checks that the app carries the seller's license public key (ADR 0010,
// docs/LICENCAS.md): not empty, not the test key, RSA of 2048 bits or more.
// Without it, a key bought on Hotmart, Kiwify or Ticto cannot be activated.
// Exit 0 when it is there, 1 otherwise. Used by the release and by the
// Microsoft Store package build.
import { createPublicKey } from "node:crypto";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\s+/g, "");
const text = read("src-tauri/license/public-key.txt");
const test = read("src-tauri/src/license/fixtures/test-public-key.txt");
const fail = (m) => {
  console.error(m);
  process.exit(1);
};
if (!text) fail("src-tauri/license/public-key.txt is empty: without the seller's public key no license key can be activated (docs/LICENCAS.md).");
if (text === test) fail("src-tauri/license/public-key.txt holds the test key, not the seller's.");
let key;
try {
  key = createPublicKey({ key: Buffer.from(text, "base64"), format: "der", type: "spki" });
} catch (e) {
  fail(`src-tauri/license/public-key.txt is not a public key: ${e.message}`);
}
const bits = key.asymmetricKeyDetails?.modulusLength ?? 0;
if (key.asymmetricKeyType !== "rsa" || bits < 2048) fail("the license public key must be RSA of 2048 bits or more");
console.log(`license public key: RSA ${bits} bits`);
