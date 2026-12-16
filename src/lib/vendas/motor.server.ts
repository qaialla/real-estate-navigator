// Motor de vendas: liga Meta Lead Ads + WhatsApp + IA + CRM.
// Usa o cliente administrativo do Supabase (ignora RLS), por isso TODA consulta filtra por org_id.
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { gatewayPara, somenteDigitos } from "@/lib/integracoes/whatsapp.server";
import { perguntarIA, type MensagemIA } from "@/lib/integracoes/claude.server";
import type { LeadMeta } from "@/lib/integracoes/meta-leads.server";
import { melhoresImoveis, type Imovel } from "./matching";
import { detectarIntencao, lerRespostaIA, montarPromptSistema, MENSAGEM_HANDOFF, MENSAGEM_SAIDA } from "./conversa";

type Autor = "cliente" | "ia" | "corretor" | "sistema";

async function canalDaOrg(orgId: string) {
  const { data } = await db.from("whatsapp_channels").select("*").eq("org_id", orgId).limit(1).maybeSingle();
  return data;
}

async function registrarMensagem(
  orgId: string, leadId: string, direction: "entrada" | "saida", author: Autor,
  body: string, waMessageId: string | null, status: string,
): Promise<{ duplicada: boolean }> {
  const { error } = await db.from("whatsapp_messages").insert({
    org_id: orgId, lead_id: leadId, direction, author, body, wa_message_id: waMessageId, status,
  });
  if (error?.code === "23505") return { duplicada: true }; // a Meta reenviou a mesma mensagem
  if (error) throw error;
  return { duplicada: false };
}

export async function enviarEMemorizar(orgId: string, leadId: string, para: string, texto: string, autor: Autor) {
  const canal = await canalDaOrg(orgId);
  const envio = await gatewayPara(canal?.phone_number_id ?? null).enviarTexto(para, texto);
  await registrarMensagem(orgId, leadId, "saida", autor, texto, envio.waMessageId, envio.status);
  await db.from("leads").update({ last_interaction_at: new Date().toISOString() }).eq("id", leadId).eq("org_id", orgId);
  return envio;
}

// Distribuição: corretor ativo com menos leads recebidos nos últimos 30 dias.
async function escolherCorretor(orgId: string): Promise<string | null> {
  const { data: papeis } = await db.from("user_roles").select("profile_id").eq("org_id", orgId).eq("role", "broker");
  const ids = (papeis ?? []).map((p) => p.profile_id);
  if (!ids.length) return null;
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data: recentes } = await db.from("leads").select("broker_id").eq("org_id", orgId).gte("created_at", desde).in("broker_id", ids);
  const carga = new Map(ids.map((id) => [id, 0]));
  for (const l of recentes ?? []) if (l.broker_id) carga.set(l.broker_id, (carga.get(l.broker_id) ?? 0) + 1);
  return [...carga.entries()].sort((a, b) => a[1] - b[1])[0]?.[0] ?? null;
}

export async function acharLeadPorTelefone(orgId: string, telefone: string) {
  const digitos = somenteDigitos(telefone);
  if (digitos.length < 8) return null;
  // shortcut: busca pelos 8 últimos dígitos (o WhatsApp às vezes omite o 9º dígito); trocar por coluna normalizada se a base crescer muito
  const { data } = await db.from("leads").select("*").eq("org_id", orgId).ilike("whatsapp", `%${digitos.slice(-8)}%`).limit(5);
  return (data ?? []).find((l) => somenteDigitos(l.whatsapp ?? "").endsWith(digitos.slice(-8))) ?? null;
}

async function notificar(orgId: string, profileId: string | null, kind: string, title: string, body: string, leadId: string) {
  await db.from("notifications").insert({ org_id: orgId, profile_id: profileId, kind, title, body, link: `/leads/${leadId}` });
}

// Regra dos 5 segundos: lead do anúncio → CRM → corretor → primeira mensagem.
export async function receberNovoLead(orgId: string, dados: LeadMeta, origem: string) {
  const canal = await canalDaOrg(orgId);
  const whatsapp = dados.telefone ? somenteDigitos(dados.telefone) : null;
  const consentimento = dados.consentimentoWhatsApp || !!canal?.leadform_optin;
  const agora = new Date().toISOString();

  const existente = whatsapp ? await acharLeadPorTelefone(orgId, whatsapp) : null;
  let leadId: string;
  let brokerId: string | null;
  if (existente) {
    leadId = existente.id;
    brokerId = existente.broker_id;
    await db.from("leads").update({ campaign: dados.campanha ?? existente.campaign, last_interaction_at: agora }).eq("id", leadId).eq("org_id", orgId);
    await db.from("lead_events").insert({ org_id: orgId, lead_id: leadId, event_type: "lead_retornou", payload: { origem, campanha: dados.campanha } });
  } else {
    brokerId = await escolherCorretor(orgId);
    const { data: etapa } = await db.from("pipeline_stages").select("id").eq("org_id", orgId).order("position").limit(1).maybeSingle();
    const { data: novo, error } = await db.from("leads").insert({
      org_id: orgId, name: dados.nome, phone: whatsapp, whatsapp, email: dados.email, city: dados.cidade,
      campaign: dados.campanha, development: dados.anuncio, broker_id: brokerId, stage_id: etapa?.id ?? null,
      notes: `Origem: ${origem}. Respostas do formulário: ${JSON.stringify(dados.respostas)}`,
      consent_whatsapp: consentimento, consent_updated_at: consentimento ? agora : null, last_interaction_at: agora,
    }).select("id").single();
    if (error) throw error;
    leadId = novo.id;
    await db.from("lead_events").insert({ org_id: orgId, lead_id: leadId, event_type: "lead_criado", payload: { origem, campanha: dados.campanha, formulario: dados.formulario } });
  }
  await notificar(orgId, brokerId, "novo_lead", `Novo lead: ${dados.nome}`, `Chegou via ${origem}${dados.campanha ? ` (${dados.campanha})` : ""}.`, leadId);

  // Sem autorização, nada é enviado: o corretor decide o contato.
  if (!whatsapp || !consentimento || existente?.opted_out) return { leadId, primeiraMensagem: "não enviada (sem autorização de WhatsApp)" };

  // Primeira mensagem para um contato novo precisa ser um modelo aprovado pela Meta.
  const primeiroNome = dados.nome.split(" ")[0] ?? dados.nome;
  const modelo = canal?.welcome_template ?? "boas_vindas_lead";
  const envio = await gatewayPara(canal?.phone_number_id ?? null).enviarModelo(whatsapp, modelo, canal?.template_language ?? "pt_BR", [primeiroNome]);
  await registrarMensagem(orgId, leadId, "saida", "sistema", `[modelo ${modelo}] para ${primeiroNome}`, envio.waMessageId, envio.status);
  return { leadId, primeiraMensagem: envio.status };
}

async function passarParaCorretor(orgId: string, lead: { id: string; name: string; broker_id: string | null }, motivo: string, resumo: string) {
  await db.from("leads").update({ ai_enabled: false, next_action: "Corretor assumir a conversa", next_action_at: new Date().toISOString() }).eq("id", lead.id).eq("org_id", orgId);
  await db.from("tasks").insert({
    org_id: orgId, lead_id: lead.id, assignee_id: lead.broker_id, is_automatic: true, priority: "alta",
    title: `Assumir conversa: ${lead.name}`, description: `Motivo: ${motivo}\n\nResumo da IA:\n${resumo}`, due_at: new Date().toISOString(),
  });
  await notificar(orgId, lead.broker_id, "lead_quente", `Assuma agora: ${lead.name}`, motivo, lead.id);
  await db.from("lead_events").insert({ org_id: orgId, lead_id: lead.id, event_type: "handoff", payload: { motivo } });
}

// Cliente mandou mensagem: registra, entende, consulta imóveis, responde e atualiza o CRM.
export async function responderCliente(orgId: string, leadId: string, texto: string, waMessageId: string | null) {
  const { duplicada } = await registrarMensagem(orgId, leadId, "entrada", "cliente", texto, waMessageId, "registrada");
  if (duplicada) return { acao: "ignorada (duplicada)" };

  const agora = new Date().toISOString();
  await db.from("leads").update({ last_inbound_at: agora, last_interaction_at: agora }).eq("id", leadId).eq("org_id", orgId);
  const { data: lead } = await db.from("leads").select("*").eq("id", leadId).eq("org_id", orgId).single();
  if (!lead?.whatsapp) return { acao: "sem WhatsApp cadastrado" };

  const intencao = detectarIntencao(texto);
  if (intencao === "sair") {
    await db.from("leads").update({ opted_out: true, consent_whatsapp: false, ai_enabled: false, consent_updated_at: agora }).eq("id", leadId).eq("org_id", orgId);
    await db.from("lead_events").insert({ org_id: orgId, lead_id: leadId, event_type: "opt_out", payload: { mensagem: texto } });
    await enviarEMemorizar(orgId, leadId, lead.whatsapp, MENSAGEM_SAIDA, "sistema");
    return { acao: "opt-out registrado" };
  }
  if (!lead.ai_enabled) {
    await notificar(orgId, lead.broker_id, "mensagem_recebida", `${lead.name} respondeu`, texto.slice(0, 140), leadId);
    return { acao: "corretor no controle: notificado" };
  }
  if (intencao === "humano") {
    await passarParaCorretor(orgId, lead, "Cliente pediu para falar com um corretor.", lead.ai_summary ?? "");
    await enviarEMemorizar(orgId, leadId, lead.whatsapp, MENSAGEM_HANDOFF, "sistema");
    return { acao: "passado ao corretor" };
  }

  const [{ data: imoveis }, { data: enviados }, { data: historico }, { data: org }, canal] = await Promise.all([
    db.from("properties").select("id,code,title,status,purpose,price,neighborhood,city,bedrooms,features").eq("org_id", orgId).eq("status", "ativo").limit(300),
    db.from("lead_events").select("payload").eq("org_id", orgId).eq("lead_id", leadId).eq("event_type", "imovel_enviado"),
    db.from("whatsapp_messages").select("author,body").eq("org_id", orgId).eq("lead_id", leadId).order("created_at", { ascending: false }).limit(20),
    db.from("organizations").select("name").eq("id", orgId).single(),
    canalDaOrg(orgId),
  ]);
  const jaEnviados = (enviados ?? []).map((e) => String((e.payload as { property_id?: string }).property_id));
  const matches = melhoresImoveis(lead, (imoveis ?? []).map((i) => ({ ...i, price: Number(i.price) })) as Imovel[], 3, jaEnviados);

  // Histórico no formato da IA: cliente = user; demais = assistant; papéis alternados, começando pelo cliente.
  const mensagens: MensagemIA[] = [];
  for (const m of [...(historico ?? [])].reverse()) {
    const role = m.author === "cliente" ? "user" : "assistant";
    const ultima = mensagens[mensagens.length - 1];
    if (!ultima && role === "assistant") continue;
    if (ultima?.role === role) ultima.content += `\n${m.body}`;
    else mensagens.push({ role, content: m.body });
  }

  const sistema = montarPromptSistema({
    nomeAgente: canal?.agent_name ?? "Assistente", nomeImobiliaria: org?.name ?? "imobiliária",
    nomeCliente: lead.name, resumoAnterior: lead.ai_summary, notasMercado: canal?.market_notes ?? null, imoveisSugeridos: matches,
  });

  let resposta;
  try {
    resposta = lerRespostaIA(await perguntarIA(sistema, mensagens));
  } catch (e) {
    console.error("IA falhou:", e);
  }
  if (!resposta) {
    // Se a IA falhar, o CRM não trava: o corretor é avisado para responder.
    await notificar(orgId, lead.broker_id, "mensagem_recebida", `Responda ${lead.name}`, "A IA não conseguiu responder agora. Mensagem do cliente: " + texto.slice(0, 120), leadId);
    return { acao: "IA indisponível: corretor notificado" };
  }

  await db.from("leads").update({
    ai_summary: resposta.resumo || lead.ai_summary, score: resposta.score, temperature: resposta.temperatura,
    temperature_reason: resposta.motivo_temperatura || lead.temperature_reason,
  }).eq("id", leadId).eq("org_id", orgId);
  await db.from("lead_scores").insert({ org_id: orgId, lead_id: leadId, score: resposta.score, temperature: resposta.temperatura, reason: resposta.motivo_temperatura });

  const porCodigo = new Map(matches.map((m) => [m.imovel.code, m.imovel.id]));
  const novosEnviados = resposta.imoveis_enviados.map((c) => porCodigo.get(c)).filter((id): id is string => !!id);
  if (novosEnviados.length) {
    await db.from("lead_events").insert(novosEnviados.map((property_id) => ({ org_id: orgId, lead_id: leadId, event_type: "imovel_enviado", payload: { property_id } })));
  }

  await enviarEMemorizar(orgId, leadId, lead.whatsapp, resposta.resposta, "ia");
  if (resposta.handoff) await passarParaCorretor(orgId, lead, resposta.motivo_handoff || "Momento de negociação.", resposta.resumo);
  return { acao: resposta.handoff ? "respondido e passado ao corretor" : "respondido pela IA", resposta: resposta.resposta };
}
