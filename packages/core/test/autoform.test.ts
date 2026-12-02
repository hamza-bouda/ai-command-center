import { describe, it, expect } from "vitest";
import { openDb } from "../src/db.js";
import { AutoStore, SCAN_SCRIPT, rectScript, OPTIONS_SCRIPT, valueScript, checkDecision, nextButton } from "../src/autoform.js";

describe("candidature automatique", () => {
  it("coche seulement le consentement obligatoire de la candidature, jamais le marketing", () => {
    const c = (label: string, required: boolean, checked = false) => ({ id: "x", label, required, checked });
    expect(checkDecision(c("By checking this box, I agree to allow Dataiku to store and process my data*", true))).toBe("tick");
    expect(checkDecision(c("J'accepte la politique de confidentialité", true))).toBe("tick");
    expect(checkDecision(c("Malt has my consent to contact me about future job opportunities.", false))).toBe("leave");
    expect(checkDecision(c("Subscribe to our newsletter", true))).toBe("park");
    expect(checkDecision(c("I am a robot hater", true))).toBe("park");
    expect(checkDecision(c("Quelque chose", false))).toBe("leave"); expect(checkDecision(c("I agree", true, true))).toBe("leave");
  });
  it("choisit le bouton d'envoi avant « suivant », et ignore les boutons d'aide ou de connexion", () => {
    const b = (id: string, text: string) => ({ id, text });
    expect(nextButton([b("1", "Back"), b("2", "Next"), b("3", "Submit application")])).toEqual({ id: "3", kind: "submit" });
    expect(nextButton([b("1", "Apply with LinkedIn"), b("2", "Continuer")])).toEqual({ id: "2", kind: "next" });
    expect(nextButton([b("1", "Postuler")])).toEqual({ id: "1", kind: "submit" }); expect(nextButton([b("1", "Autofill from resume"), b("2", "Cancel")])).toBeNull();
  });
  it("les scripts de page sont valides et ne cliquent ni n'envoient rien", () => {
    for (const s of [SCAN_SCRIPT, rectScript("btn1"), OPTIONS_SCRIPT, valueScript("opt2")]) { expect(() => new Function("return " + s)).not.toThrow(); expect(s).not.toMatch(/\.click\s*\(|\.submit\s*\(|requestSubmit|dispatchEvent/); }
    expect(rectScript('a"];alert(1);//')).toContain('"aalert1"');
  });
  it("interrupteur, aucune limite de nombre, pas de renvoi d'une offre envoyée", () => {
    const a = new AutoStore(openDb(":memory:"));
    expect(a.settings()).toEqual({ enabled: false }); expect(a.canRun("o1").ok).toBe(false);
    a.save({ enabled: true }); expect(a.canRun("o1").ok).toBe(true);
    for (let k = 0; k < 60; k++) a.record({ offerId: "s" + k, state: "sent", reason: "" });
    expect(a.canRun("nouvelle").ok).toBe(true); expect(a.canRun("s3")).toMatchObject({ ok: false, why: "Cette offre est déjà envoyée." });
    a.record({ offerId: "p", state: "park", reason: "captcha" }); expect(a.canRun("p").ok).toBe(true);
    a.save({ enabled: false }); expect(a.canRun("p").ok).toBe(false);
  });
});
