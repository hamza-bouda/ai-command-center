import { describe, it, expect } from "vitest";
import { decideFailover, type FailoverInput } from "../src/failover.js";

const base: FailoverInput = { enabled: true, mode: "chat", status: "failed", errorText: "Claude usage limit reached", lastUserText: "Bonjour", alreadyFailingOver: false, other: { available: true, limited: false } };
const d = (o: Partial<FailoverInput> = {}) => decideFailover({ ...base, ...o });

describe("decideFailover", () => {
  it("cas nominal : Chat, limite, autre fournisseur libre", () => expect(d()).toEqual({ go: true, reason: "ok" }));
  it.each([
    ["réglage désactivé", { enabled: false }], ["échec qui n'est pas une limite", { errorText: "network error" }], ["exécution réussie", { status: "completed" }],
    ["mode Work", { mode: "work" }], ["mode Code", { mode: "code" }], ["pièce jointe", { lastUserText: "Résume\n\n📎 a.pdf" }], ["image jointe", { lastUserText: "Vois\n\n🖼 a.png" }],
    ["déjà une reprise", { alreadyFailingOver: true }], ["autre fournisseur absent", { other: null }], ["autre fournisseur non connecté", { other: { available: false, limited: false } }], ["autre fournisseur lui aussi limité", { other: { available: true, limited: true } }],
  ] as [string, Partial<FailoverInput>][])("refus : %s", (_n, o) => expect(d(o).go).toBe(false));
  it("raisons lisibles", () => { expect(d({ mode: "code" }).reason).toBe("réservé au Chat"); expect(d({ alreadyFailingOver: true }).reason).toBe("déjà basculé une fois"); });
});
