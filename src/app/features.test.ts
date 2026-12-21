import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCostAudit } from "./costAudit";
import { availability, FEATURES, feature, type FeatureContext, type FeatureDef } from "./features";

const desktop: FeatureContext = { desktop: true };
const released = (def: FeatureDef): FeatureDef => ({ ...def, released: true });

describe("feature registry rules (§15.5)", () => {
  it("classifies every feature and documents what it contacts", () => {
    for (const f of FEATURES) {
      expect(f.costClasses.length, f.id).toBeGreaterThan(0);
      if (f.costClasses.some((c) => c !== "A")) expect(f.services.length, f.id).toBeGreaterThan(0);
      if (f.costClasses.includes("B")) expect(f.userCharges, f.id).toBeTruthy();
      if (!f.released) expect(f.releaseRequirements.length, f.id).toBeGreaterThan(0);
    }
    expect(new Set(FEATURES.map((f) => f.id)).size).toBe(FEATURES.length);
  });

  it("never lets a class D feature exist without cost notes and an explicit authorization", () => {
    for (const f of FEATURES.filter((f) => f.costClasses.includes("D"))) {
      expect(f.developerCharges, f.id).toBeTruthy();
      expect(f.authorization, f.id).toBeTruthy();
    }
    const unauthorized: FeatureDef = { ...feature("instagram_connect"), released: true, authorization: undefined };
    expect(availability(unauthorized, desktop, false).state).toBe("disabled");
  });
});

describe("availability (§15.7)", () => {
  it("keeps unreleased features disabled in shipped builds, whatever the computer offers", () => {
    const def = { ...feature("productivity"), released: false };
    expect(availability(def, desktop, false)).toEqual({
      state: "disabled",
      reason: "Ainda não liberado nesta versão do IMUNIXX.",
    });
    // Development builds resolve it for real.
    expect(availability(def, desktop, true).state).toBe("available");
  });

  it("ships the released local features as available", () => {
    expect(availability(feature("productivity"), desktop, false).state).toBe("available");
    expect(availability(feature("productivity"), { desktop: false }, false).state).toBe("available");
  });

  it("explains desktop-only features in the browser preview", () => {
    const a = availability(released(feature("ai_local")), { desktop: false }, false);
    expect(a.state).toBe("disabled");
    expect(a.reason).toMatch(/aplicativo desktop/);
  });

  it("asks for AI setup, prefers local, and respects the external-AI switch", () => {
    const def = released(feature("repurposer_text"));
    expect(availability(def, { desktop: true }, false).state).toBe("setup_required");
    expect(availability(def, { desktop: true, ai: { local: true, external: false } }, false).state).toBe("local_only");
    expect(availability(def, { desktop: true, ai: { local: true, external: true } }, false).state).toBe("available");
    expect(
      availability(def, { desktop: true, ai: { local: true, external: true }, externalAiAllowed: false }, false).state,
    ).toBe("local_only");
    const off = availability(def, { desktop: true, ai: { local: false, external: true }, externalAiAllowed: false }, false);
    expect(off.state).toBe("setup_required");
    expect(off.reason).toMatch(/desligada/);
  });

  it("separates 'needs an external provider' from 'external AI switched off'", () => {
    const def = released(feature("ai_external"));
    expect(availability(def, { desktop: true, ai: { local: true, external: false } }, false).state).toBe(
      "external_provider_required",
    );
    expect(availability(def, { desktop: true, ai: { local: false, external: true }, externalAiAllowed: false }, false).state).toBe(
      "disabled",
    );
    expect(availability(def, { desktop: true, ai: { local: false, external: true } }, false).state).toBe("available");
  });

  it("requires a connected account, a user key, and reports integration failures", () => {
    const analytics = released(feature("creator_analytics"));
    expect(availability(analytics, desktop, false).state).toBe("authorization_required");
    expect(availability(analytics, { desktop: true, connected: { youtube: true } }, false).state).toBe("available");
    expect(
      availability(analytics, { desktop: true, connected: { youtube: true }, failures: { creator_analytics: "Cota esgotada" } }, false),
    ).toEqual({ state: "temporarily_unavailable", reason: "Cota esgotada" });
    const radar = released(feature("trend_radar_youtube"));
    expect(availability(radar, desktop, false).state).toBe("setup_required");
    expect(availability(radar, { desktop: true, hasUserApiKey: true }, false).state).toBe("available");
  });

  it("offers the creator profile everywhere", () => {
    expect(availability(feature("creator_profile"), { desktop: false }, false).state).toBe("available");
  });
});

describe("cost audit (§15.9)", () => {
  const root = new URL("../../", import.meta.url);
  const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8")) as {
    version: string;
    dependencies: Record<string, string>;
  };
  const cargoToml = readFileSync(new URL("src-tauri/Cargo.toml", root), "utf8");
  // [dependencies] and the platform tables ([target.'cfg(windows)'.dependencies]).
  const cargoDeps = [...cargoToml.matchAll(/^\[(?:target\.[^\]]+\.)?dependencies\]([\s\S]*?)(?=\n\[|(?![\s\S]))/gm)].map((m) => m[1]).join("\n");
  const deps = {
    npm: Object.keys(pkg.dependencies).sort(),
    cargo: [...new Set([...cargoDeps.matchAll(/^([\w-]+)\s*=/gm)].map((m) => m[1]!))].sort(),
  };
  const report = buildCostAudit(FEATURES, deps, pkg.version);
  const file = new URL("docs/COST-AUDIT.md", root);

  it("states that no released feature can charge the developer", () => {
    expect(report).toContain("Não. Nenhum recurso liberado depende de infraestrutura do desenvolvedor.");
    expect(report).toContain("Despesa recorrente obrigatória do desenvolvedor: nenhuma.");
  });

  it("is up to date in docs/COST-AUDIT.md (run `pnpm audit:cost` to refresh)", () => {
    if (process.env.COST_AUDIT_WRITE === "1") writeFileSync(file, report);
    expect(readFileSync(file, "utf8")).toBe(report);
  });
});
