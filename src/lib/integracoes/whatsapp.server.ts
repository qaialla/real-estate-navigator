// WhatsApp Gateway: camada única de envio, para o CRM não ficar preso a um fornecedor.
// Hoje: WhatsApp Cloud API (oficial da Meta). Sem credenciais, roda em modo SIMULADO:
// a mensagem é registrada no CRM, mas não sai para o cliente.
// Secrets: WHATSAPP_TOKEN (token permanente da Meta), META_APP_SECRET (assinatura dos webhooks).

export type ResultadoEnvio = {
  status: "enviada" | "simulada" | "falhou";
  waMessageId: string | null;
  erro?: string;
};

export interface WhatsAppGateway {
  readonly modo: "cloud_api" | "simulado";
  enviarTexto(para: string, texto: string): Promise<ResultadoEnvio>;
  enviarModelo(para: string, modelo: string, idioma: string, parametros: string[]): Promise<ResultadoEnvio>;
}

const GRAPH = "https://graph.facebook.com/v21.0";

export const somenteDigitos = (telefone: string) => telefone.replace(/\D/g, "");

function cloudApi(phoneNumberId: string, token: string): WhatsAppGateway {
  async function enviar(corpo: Record<string, unknown>): Promise<ResultadoEnvio> {
    try {
      const res = await fetch(`${GRAPH}/${phoneNumberId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", ...corpo }),
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await res.json()) as { messages?: { id: string }[]; error?: { message: string } };
      if (!res.ok) return { status: "falhou", waMessageId: null, erro: json.error?.message ?? `HTTP ${res.status}` };
      return { status: "enviada", waMessageId: json.messages?.[0]?.id ?? null };
    } catch (e) {
      return { status: "falhou", waMessageId: null, erro: e instanceof Error ? e.message : "erro de rede" };
    }
  }
  return {
    modo: "cloud_api",
    enviarTexto: (para, texto) =>
      enviar({ to: somenteDigitos(para), type: "text", text: { body: texto, preview_url: true } }),
    enviarModelo: (para, modelo, idioma, parametros) =>
      enviar({
        to: somenteDigitos(para),
        type: "template",
        template: {
          name: modelo,
          language: { code: idioma },
          components: parametros.length
            ? [{ type: "body", parameters: parametros.map((text) => ({ type: "text", text })) }]
            : [],
        },
      }),
  };
}

const simulado: WhatsAppGateway = {
  modo: "simulado",
  enviarTexto: async (para, texto) => {
    console.info(`[WhatsApp simulado] para ${para}: ${texto}`);
    return { status: "simulada", waMessageId: null };
  },
  enviarModelo: async (para, modelo, _idioma, parametros) => {
    console.info(`[WhatsApp simulado] modelo "${modelo}" para ${para}`, parametros);
    return { status: "simulada", waMessageId: null };
  },
};

export function gatewayPara(phoneNumberId: string | null): WhatsAppGateway {
  const token = process.env["WHATSAPP_TOKEN"];
  return token && phoneNumberId ? cloudApi(phoneNumberId, token) : simulado;
}

// Webhooks da Meta vêm assinados com HMAC-SHA256 do corpo usando o App Secret.
// Sem essa checagem, qualquer pessoa poderia injetar mensagens ou leads falsos.
export async function assinaturaMetaValida(corpo: string, cabecalho: string | null): Promise<boolean> {
  const segredo = process.env["META_APP_SECRET"];
  if (!segredo || !cabecalho?.startsWith("sha256=")) return false;
  const chave = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const assinatura = await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(corpo));
  const esperado = Array.from(new Uint8Array(assinatura), (b) => b.toString(16).padStart(2, "0")).join("");
  const recebido = cabecalho.slice("sha256=".length);
  if (recebido.length !== esperado.length) return false;
  let diff = 0; // comparação em tempo constante
  for (let i = 0; i < esperado.length; i++) diff |= esperado.charCodeAt(i) ^ recebido.charCodeAt(i);
  return diff === 0;
}

// Resposta ao "aperto de mão" (GET) que a Meta faz ao cadastrar o webhook.
export function verificarWebhookMeta(request: Request, segredoVerificacao: string | undefined): Response {
  const url = new URL(request.url);
  const ok =
    url.searchParams.get("hub.mode") === "subscribe" &&
    !!segredoVerificacao &&
    url.searchParams.get("hub.verify_token") === segredoVerificacao;
  return ok
    ? new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 })
    : new Response("Forbidden", { status: 403 });
}
