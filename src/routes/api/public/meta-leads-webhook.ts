// Recebe leads dos anúncios do Facebook e Instagram (Meta Lead Ads) em tempo real.
// Fluxo: webhook → valida assinatura → busca dados do lead → CRM → corretor → WhatsApp.
// Secrets: META_VERIFY_TOKEN, META_APP_SECRET, META_PAGE_TOKEN.
import { createFileRoute } from "@tanstack/react-router";

type CorpoLeadgen = {
  object?: string;
  entry?: { id?: string; changes?: { field?: string; value?: { leadgen_id?: string; page_id?: string } }[] }[];
};

export const Route = createFileRoute("/api/public/meta-leads-webhook")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { verificarWebhookMeta } = await import("@/lib/integracoes/whatsapp.server");
        return verificarWebhookMeta(request, process.env["META_VERIFY_TOKEN"]);
      },
      POST: async ({ request }) => {
        const corpo = await request.text();
        const { assinaturaMetaValida } = await import("@/lib/integracoes/whatsapp.server");
        if (!(await assinaturaMetaValida(corpo, request.headers.get("x-hub-signature-256")))) {
          return new Response("Invalid signature", { status: 401 });
        }

        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { buscarLeadMeta } = await import("@/lib/integracoes/meta-leads.server");
        const { receberNovoLead } = await import("@/lib/vendas/motor.server");
        const dados = JSON.parse(corpo) as CorpoLeadgen;

        for (const entrada of dados.entry ?? []) {
          for (const mudanca of entrada.changes ?? []) {
            const leadgenId = mudanca.value?.leadgen_id;
            const pageId = mudanca.value?.page_id ?? entrada.id;
            if (mudanca.field !== "leadgen" || !leadgenId || !pageId) continue;

            const { data: canal } = await db.from("whatsapp_channels").select("org_id").eq("meta_page_id", pageId).maybeSingle();
            if (!canal) {
              console.warn(`Lead da página ${pageId} ignorado: página não vinculada a nenhuma imobiliária.`);
              continue;
            }
            try {
              const lead = await buscarLeadMeta(leadgenId);
              await receberNovoLead(canal.org_id, lead, "Meta Ads");
            } catch (e) {
              console.error(`Falha ao processar lead ${leadgenId}:`, e);
            }
          }
        }
        return new Response("ok", { status: 200 });
      },
    },
  },
});
