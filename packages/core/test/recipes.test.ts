import { describe, it, expect } from "vitest";
import { BUILTIN_RECIPES, fillRecipe, fieldKeys, missingFields, parseCustomRecipes, recipeCategories, RECIPE_MAX_CUSTOM } from "../src/recipes.js";
import { routeIntent } from "../src/intent.js";

describe("recettes livrées", () => {
  it("identifiants uniques, modes valides, champs déclarés = champs du texte", () => {
    expect(new Set(BUILTIN_RECIPES.map((r) => r.id)).size).toBe(BUILTIN_RECIPES.length);
    for (const r of BUILTIN_RECIPES) {
      expect(["chat", "work", "code"]).toContain(r.mode); expect(r.title.length).toBeGreaterThan(2); expect(r.prompt.length).toBeGreaterThan(20);
      expect([...fieldKeys(r.prompt)].sort()).toEqual((r.fields ?? []).map((f) => f.key).sort());
      if (r.mode === "code") expect(r.needs).toBe("project"); if (r.needs === "document") expect(r.mode).toBe("work");
    }
  });
  it("chaque recette de code est bien routée vers Code, chaque recette Work avec document vers Work", () => {
    for (const r of BUILTIN_RECIPES) {
      const d = routeIntent({ text: fillRecipe(r.prompt, Object.fromEntries((r.fields ?? []).map((f) => [f.key, "x"]))), hasDocuments: r.needs === "document", projects: [{ id: "p", name: "Projet" }], lastProjectId: "p" });
      if (r.mode === "code" || r.needs === "document") expect(d.mode, r.id).toBe(r.mode);
    }
  });
  it("catégories non vides", () => expect(recipeCategories(BUILTIN_RECIPES).length).toBeGreaterThanOrEqual(4));
});

describe("fillRecipe", () => {
  it("remplace les champs, repère lisible si vide, espaces autour des accolades tolérés", () => {
    expect(fillRecipe("Sujet : {{ sujet }} / {{public}}", { sujet: " Q3 " })).toBe("Sujet : Q3 / [public]");
    expect(fillRecipe("Sans champ")).toBe("Sans champ");
  });
  it("une valeur contenant des accolades n'est pas réinterprétée", () => expect(fillRecipe("{{a}} {{b}}", { a: "{{b}}", b: "ok" })).toBe("{{b}} ok"));
  it("champs manquants détectés", () => { const r = BUILTIN_RECIPES.find((x) => x.id === "presentation")!; expect(missingFields(r, { sujet: "a" }).map((f) => f.key)).toEqual(["public"]); });
});

describe("recettes personnelles", () => {
  it("ignore le mal formé, les doublons, tronque, force la catégorie", () => {
    const out = parseCustomRecipes([null, 3, { id: "a", title: "T", prompt: "p", mode: "chat" }, { id: "a", title: "Doublon", prompt: "p", mode: "chat" }, { id: "b", title: "", prompt: "p", mode: "chat" }, { id: "c", title: "X", prompt: "  ", mode: "chat" }, { id: "d", title: "X", prompt: "p", mode: "autre" }, { id: "e", title: "Code", prompt: "p", mode: "code", category: "Hack" }]);
    expect(out.map((r) => r.id)).toEqual(["a", "e"]); expect(out[1]).toMatchObject({ category: "Mes recettes", needs: "project", custom: true });
  });
  it("pas un tableau → vide ; plafond", () => {
    expect(parseCustomRecipes("x")).toEqual([]); expect(parseCustomRecipes(undefined)).toEqual([]);
    expect(parseCustomRecipes(Array.from({ length: 100 }, (_, i) => ({ id: "r" + i, title: "t", prompt: "p", mode: "chat" }))).length).toBe(RECIPE_MAX_CUSTOM);
  });
});
