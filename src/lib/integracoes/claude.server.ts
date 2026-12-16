// Chamada à IA (Claude, da Anthropic). Isolada aqui para permitir trocar de provedor
// sem mexer no resto do CRM. Secrets: ANTHROPIC_API_KEY; opcional ANTHROPIC_MODEL.

export type MensagemIA = { role: "user" | "assistant"; content: string };

export async function perguntarIA(sistema: string, mensagens: MensagemIA[], maxTokens = 800): Promise<string> {
  const chave = process.env["ANTHROPIC_API_KEY"];
  if (!chave) throw new Error("IA não conectada: configure ANTHROPIC_API_KEY.");

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": chave,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: process.env["ANTHROPIC_MODEL"] ?? "claude-sonnet-5-5",
      max_tokens: maxTokens,
      system: sistema,
      messages: mensagens,
    }),
    signal: AbortSignal.timeout(25_000),
  });
  const json = (await res.json()) as { content?: { type: string; text?: string }[]; error?: { message: string } };
  if (!res.ok) throw new Error(`IA indisponível: ${json.error?.message ?? res.status}`);
  return (json.content ?? []).map((c) => c.text ?? "").join("");
}
