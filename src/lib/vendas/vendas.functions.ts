// Funções chamadas pelas telas do CRM. Exigem login: a RLS do Supabase garante
// que o corretor só acessa dados da própria imobiliária.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Cadastro automático: o corretor cola os dados do imóvel em texto livre.
export const cadastrarImovelPorTexto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { texto: string }) => {
    const texto = input?.texto?.trim() ?? "";
    if (texto.length < 20) throw new Error("Envie mais detalhes do imóvel (preço, tipo, local...).");
    if (texto.length > 8000) throw new Error("Texto muito longo: envie até 8.000 caracteres.");
    return { texto };
  })
  .handler(async ({ data, context }) => {
    const { perguntarIA } = await import("@/lib/integracoes/claude.server");
    const { PROMPT_EXTRACAO_IMOVEL, validarImovelExtraido } = await import("./cadastro-imovel");

    const { data: orgId } = await context.supabase.rpc("current_org_id");
    if (!orgId) throw new Error("Usuário sem imobiliária vinculada.");

    const resultado = validarImovelExtraido(
      await perguntarIA(PROMPT_EXTRACAO_IMOVEL, [{ role: "user", content: data.texto }], 1500),
    );
    if (!resultado.ok) throw new Error(resultado.erro);

    const codigo = `QP${Date.now().toString(36).toUpperCase()}`;
    const { data: imovel, error } = await context.supabase
      .from("properties")
      .insert({ ...resultado.imovel, org_id: orgId, code: codigo, status: "ativo" })
      .select("id, code, title, price")
      .single();
    if (error) throw new Error(`Não foi possível salvar: ${error.message}`);
    return imovel;
  });

// Testar a IA de vendas sem WhatsApp conectado: simula uma mensagem do cliente.
export const simularMensagemCliente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string; texto: string }) => {
    if (!input?.leadId || !input?.texto?.trim()) throw new Error("leadId e texto são obrigatórios");
    return { leadId: input.leadId, texto: input.texto.trim().slice(0, 2000) };
  })
  .handler(async ({ data, context }) => {
    // A consulta com o cliente do usuário passa pela RLS: confirma que o lead é da imobiliária dele.
    const { data: lead } = await context.supabase.from("leads").select("id, org_id").eq("id", data.leadId).maybeSingle();
    if (!lead) throw new Error("Lead não encontrado.");
    const { responderCliente } = await import("./motor.server");
    return responderCliente(lead.org_id, lead.id, data.texto, null);
  });

// O corretor responde o cliente pelo CRM. Fica registrado como "corretor".
export const enviarMensagemCorretor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string; texto: string }) => {
    if (!input?.leadId || !input?.texto?.trim()) throw new Error("leadId e texto são obrigatórios");
    return { leadId: input.leadId, texto: input.texto.trim().slice(0, 4000) };
  })
  .handler(async ({ data, context }) => {
    const { data: lead } = await context.supabase
      .from("leads").select("id, org_id, whatsapp, opted_out, last_inbound_at").eq("id", data.leadId).maybeSingle();
    if (!lead) throw new Error("Lead não encontrado.");
    if (!lead.whatsapp) throw new Error("Lead sem WhatsApp cadastrado.");
    if (lead.opted_out) throw new Error("O cliente pediu para não receber mensagens.");
    // Regra da Meta: texto livre só até 24h após a última mensagem do cliente.
    if (!lead.last_inbound_at || Date.now() - Date.parse(lead.last_inbound_at) > 86_400_000) {
      throw new Error("Fora da janela de 24h do WhatsApp: o cliente precisa responder antes, ou use um modelo aprovado.");
    }
    const { enviarEMemorizar } = await import("./motor.server");
    const envio = await enviarEMemorizar(lead.org_id, lead.id, lead.whatsapp, data.texto, "corretor");
    if (envio.status === "falhou") throw new Error(`WhatsApp recusou o envio: ${envio.erro ?? "erro desconhecido"}`);
    return envio;
  });
