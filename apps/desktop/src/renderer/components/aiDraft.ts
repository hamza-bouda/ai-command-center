import { api } from "../api";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Envoie une consigne dans une nouvelle conversation (retrouvable dans Chat) et attend la réponse complète. `alive` interrompt l'attente si la page se ferme. */
export async function askOnce(prompt: string, cfg: { provider: string; model: string | null; effort?: string | null }, title: string, alive: { current: boolean }): Promise<string | null> {
  const id = await api("conv.create", { mode: "chat", provider: cfg.provider, model: cfg.model, effort: cfg.effort, title: title.slice(0, 60) });
  await api("conv.send", id, prompt, cfg, [], []);
  for (let i = 0; i < 120 && alive.current; i++) {
    await wait(1500);
    const last = (await api("conv.messages", id)).filter((m: any) => m.role === "assistant" && m.status).pop();
    if (!last) continue;
    if (last.status !== "completed") throw new Error("La rédaction a échoué : voyez la conversation dans Chat.");
    return String(last.content ?? "");
  }
  if (alive.current) throw new Error("La rédaction prend trop de temps : retrouvez-la dans Chat.");
  return null;
}
