import { describe, it, expect } from "vitest";
import { CONNECTORS, toMcpConfig, missingInputs, availableConnectors, connectorById } from "../src/connectors.js";
import { createCore } from "../src/service.js";
import { mkdtempSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";

describe("catalogue de connecteurs", () => {
  it("identifiants et noms techniques uniques et valides", () => {
    expect(new Set(CONNECTORS.map((c) => c.id)).size).toBe(CONNECTORS.length); expect(new Set(CONNECTORS.map((c) => c.slug)).size).toBe(CONNECTORS.length);
    for (const c of CONNECTORS) { expect(c.slug).toMatch(/^[a-z0-9_-]{1,40}$/); expect(c.description.length).toBeGreaterThan(10); expect(c.homepage).toMatch(/^https:\/\//); }
  });
  it("distants en https sans secret ; locaux via npx ou uvx avec prérequis annoncé ; Chat jamais activé d'office", () => {
    for (const c of CONNECTORS) {
      if (c.transport === "http") { expect(c.url).toMatch(/^https:\/\//); expect(c.url).not.toMatch(/[?&](key|token|api)/i); expect(c.command).toBeUndefined(); }
      else { expect(["npx", "uvx"]).toContain(c.command); expect(c.requires).toBeTruthy(); expect(c.url).toBeUndefined(); }
      expect(c.modes).not.toContain("chat"); expect(c.modes.length).toBeGreaterThan(0);
    }
  });
  it("toMcpConfig : distant, local, saisie ajoutée aux arguments", () => {
    expect(toMcpConfig(connectorById("notion")!)).toEqual({ transport: "http", url: "https://mcp.notion.com/mcp" });
    expect(toMcpConfig(connectorById("fetch")!)).toEqual({ transport: "stdio", command: "uvx", args: ["mcp-server-fetch"] });
    expect(toMcpConfig(connectorById("filesystem")!, { dossier: " C:\\Docs " })).toEqual({ transport: "stdio", command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "C:\\Docs"] });
  });
  it("saisie manquante ou assimilable à une option refusée", () => {
    const fs = connectorById("filesystem")!; expect(missingInputs(fs, {}).map((i) => i.key)).toEqual(["dossier"]); expect(() => toMcpConfig(fs, {})).toThrow("Champ requis");
    expect(() => toMcpConfig(fs, { dossier: "--exec" })).toThrow("option");
  });
  it("availableConnectors marque ceux déjà ajoutés", () => { const a = availableConnectors(["Notion", "fetch"]); expect(a.filter((c) => c.added).map((c) => c.id).sort()).toEqual(["fetch", "notion"]); });
  it("chaque connecteur est accepté par le gestionnaire d'extensions", () => {
    const c = createCore({ dataDir: mkdtempSync(join(tmpdir(), "cn-")), dbFile: ":memory:" });
    for (const k of CONNECTORS) { const id = c.extensions.addMcp({ name: k.slug, config: toMcpConfig(k, Object.fromEntries((k.inputs ?? []).map((i) => [i.key, "C:\\x"]))), modes: k.modes }); expect(id).toBeTruthy(); }
    expect(c.extensions.list().filter((e: any) => e.kind === "mcp")).toHaveLength(CONNECTORS.length);
  });
});
