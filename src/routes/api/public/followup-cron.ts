// Follow-up diário: cria lembretes para os corretores conforme a cadência (dias 1, 3, 7, 14, 30, 60, 90).
// Chamar 1x por dia (pg_cron do Supabase, n8n ou outro agendador) com o cabeçalho x-cron-secret.
// Secret: CRON_SECRET.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/followup-cron")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const segredo = process.env["CRON_SECRET"];
        if (!segredo || request.headers.get("x-cron-secret") !== segredo) {
          return new Response("Unauthorized", { status: 401 });
        }
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { proximoFollowUp } = await import("@/lib/vendas/followup");

        // shortcut: até 2000 leads por execução; paginar quando a base passar disso
        const { data: leads, error } = await db
          .from("leads")
          .select("id, org_id, name, broker_id, opted_out, consent_whatsapp, last_inbound_at, last_interaction_at, created_at, pipeline_stages(stage_type)")
          .eq("opted_out", false)
          .limit(2000);
        if (error) return new Response(error.message, { status: 500 });

        const agora = new Date();
        let criados = 0;
        for (const l of leads ?? []) {
          const etapa = l.pipeline_stages as { stage_type: "aberto" | "ganho" | "perdido" | "inativo" } | null;
          const lembrete = proximoFollowUp({ ...l, stage_type: etapa?.stage_type ?? null }, agora);
          if (!lembrete) continue;
          await db.from("tasks").insert({
            org_id: l.org_id, lead_id: l.id, assignee_id: l.broker_id, is_automatic: true,
            priority: lembrete.prioridade, title: `${lembrete.titulo}: ${l.name}`,
            description: `${lembrete.diasSemResposta} dias sem resposta do cliente.`, due_at: agora.toISOString(),
          });
          await db.from("notifications").insert({
            org_id: l.org_id, profile_id: l.broker_id, kind: "follow_up",
            title: lembrete.titulo, body: `${l.name}: ${lembrete.diasSemResposta} dias sem resposta.`, link: `/leads/${l.id}`,
          });
          criados++;
        }
        return Response.json({ lembretesCriados: criados });
      },
    },
  },
});
