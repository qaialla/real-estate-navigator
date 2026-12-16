// Recebe as mensagens dos clientes pela WhatsApp Cloud API (oficial da Meta).
// Endpoint público: só confia no conteúdo depois de validar a assinatura da Meta.
// Secrets: WHATSAPP_VERIFY_TOKEN (cadastro do webhook), META_APP_SECRET (assinatura).
import { createFileRoute } from "@tanstack/react-router";

type MensagemWhatsApp = { id: string; from: string; type: string; text?: { body: string } };
type ContatoWhatsApp = { wa_id: string; profile?: { name?: string } };
type CorpoWebhook = {
  entry?: {
    changes?: {
      value?: {
        metadata?: { phone_number_id?: string };
        contacts?: ContatoWhatsApp[];
        messages?: MensagemWhatsApp[];
      };
    }[];
  }[];
};

export const Route = createFileRoute("/api/public/whatsapp-webhook")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { verificarWebhookMeta } = await import("@/lib/integracoes/whatsapp.server");
        return verificarWebhookMeta(request, process.env["WHATSAPP_VERIFY_TOKEN"]);
      },
      POST: async ({ request }) => {
        const corpo = await request.text();
        const { assinaturaMetaValida } = await import("@/lib/integracoes/whatsapp.server");
        if (!(await assinaturaMetaValida(corpo, request.headers.get("x-hub-signature-256")))) {
          return new Response("Invalid signature", { status: 401 });
        }

        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { acharLeadPorTelefone, responderCliente } = await import("@/lib/vendas/motor.server");
        const dados = JSON.parse(corpo) as CorpoWebhook;

        for (const entrada of dados.entry ?? []) {
          for (const mudanca of entrada.changes ?? []) {
            const valor = mudanca.value;
            const phoneNumberId = valor?.metadata?.phone_number_id;
            if (!phoneNumberId || !valor?.messages?.length) continue; // status de entrega etc.

            const { data: canal } = await db.from("whatsapp_channels").select("org_id").eq("phone_number_id", phoneNumberId).maybeSingle();
            if (!canal) continue;

            for (const msg of valor.messages) {
              const texto = msg.type === "text" ? msg.text?.body : `[${msg.type} recebido: abra no WhatsApp]`;
              if (!texto) continue;
              let lead = await acharLeadPorTelefone(canal.org_id, msg.from);
              if (!lead) {
                // Cliente chamou primeiro: vira lead, com autorização para receber resposta.
                const nome = valor.contacts?.find((c) => c.wa_id === msg.from)?.profile?.name ?? "Contato do WhatsApp";
                const { data: novo } = await db.from("leads").insert({
                  org_id: canal.org_id, name: nome, whatsapp: msg.from, phone: msg.from,
                  consent_whatsapp: true, consent_updated_at: new Date().toISOString(), notes: "Origem: mensagem direta no WhatsApp.",
                }).select("*").single();
                lead = novo;
              }
              if (!lead) continue;
              try {
                // shortcut: processa dentro da requisição (IA leva alguns segundos); migrar para fila se o volume crescer
                await responderCliente(canal.org_id, lead.id, texto, msg.id);
              } catch (e) {
                console.error("Falha ao processar mensagem do WhatsApp:", e);
              }
            }
          }
        }
        // 200 sempre que a assinatura é válida: evita a Meta reenviar o mesmo evento em loop.
        return new Response("ok", { status: 200 });
      },
    },
  },
});
