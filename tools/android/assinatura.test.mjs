// The Android signing page (assinatura.html), run in Node: the key and the
// certificate it makes must be what apksigner takes (--key PKCS#8 DER,
// --cert X.509 DER), self-signed, RSA-2048 and valid for decades.
import { X509Certificate, createPrivateKey, createPublicKey, createSign, createVerify } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("assinatura.html", import.meta.url), "utf8");
const lib = /<script id="android-cert-lib">([\s\S]*?)<\/script>/.exec(html)[1];
const ctx = vm.createContext({ TextEncoder, btoa, Uint8Array, Math, Date, String, Array, Number });
vm.runInContext(`${lib}\n;globalThis.api = { makeAndroidSigning, derTime };`, ctx);
const { makeAndroidSigning, derTime } = ctx.api;
const random = (b) => globalThis.crypto.getRandomValues(b);

describe("Android signing page", () => {
  it("makes a self-signed certificate for the key, valid for 30 years", async () => {
    const now = new Date("2026-12-19T12:00:00Z");
    const made = await makeAndroidSigning(globalThis.crypto.subtle, random, now);
    const cert = new X509Certificate(Buffer.from(made.certB64, "base64"));
    const key = createPrivateKey({ key: Buffer.from(made.keyB64, "base64"), format: "der", type: "pkcs8" });

    expect(cert.subject).toContain("CN=IMUNIXX");
    expect(cert.issuer).toBe(cert.subject);
    expect(cert.verify(cert.publicKey)).toBe(true);
    expect(cert.checkPrivateKey(key)).toBe(true);
    expect(cert.publicKey.asymmetricKeyDetails.modulusLength).toBe(2048);
    expect(new Date(cert.validFrom).getTime()).toBeLessThanOrEqual(now.getTime());
    expect(new Date(cert.validTo).getUTCFullYear()).toBe(2056);
    expect(made.fingerprint).toBe(cert.fingerprint256);

    // The key signs and the certificate's key verifies, as apksigner does.
    const sig = createSign("SHA256").update("apk").sign(key);
    expect(createVerify("SHA256").update("apk").verify(createPublicKey(cert.publicKey.export({ type: "spki", format: "pem" })), sig)).toBe(true);
  });

  it("uses GeneralizedTime from 2050 on, as RFC 5280 asks", () => {
    expect(derTime(new Date("2049-12-31T23:59:59Z"))[0]).toBe(0x17);
    expect(derTime(new Date("2050-01-01T00:00:00Z"))[0]).toBe(0x18);
  });

  it("makes a different key every time", async () => {
    const a = await makeAndroidSigning(globalThis.crypto.subtle, random);
    const b = await makeAndroidSigning(globalThis.crypto.subtle, random);
    expect(a.keyB64).not.toBe(b.keyB64);
    expect(a.fingerprint).not.toBe(b.fingerprint);
  });
});
