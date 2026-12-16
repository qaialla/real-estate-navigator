// Meta Lead Ads (Facebook e Instagram): busca os dados completos de um lead do formulário.
// Secret: META_PAGE_TOKEN (token da página com permissão leads_retrieval).

export type LeadMeta = {
  nome: string;
  telefone: string | null;
  email: string | null;
  cidade: string | null;
  campanha: string | null;
  anuncio: string | null;
  formulario: string | null;
  consentimentoWhatsApp: boolean;
  respostas: Record<string, string>;
};

type CampoMeta = { name: string; values: string[] };

export async function buscarLeadMeta(leadgenId: string): Promise<LeadMeta> {
  const token = process.env["META_PAGE_TOKEN"];
  if (!token) throw new Error("Meta Lead Ads não conectado: configure META_PAGE_TOKEN.");
  const campos = "field_data,campaign_name,ad_name,form_id";
  const res = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(leadgenId)}?fields=${campos}`,
    { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) },
  );
  const json = (await res.json()) as {
    field_data?: CampoMeta[]; campaign_name?: string; ad_name?: string; form_id?: string;
    error?: { message: string };
  };
  if (!res.ok) throw new Error(`Meta: ${json.error?.message ?? res.status}`);
  return normalizarLeadMeta(json.field_data ?? [], json.campaign_name, json.ad_name, json.form_id);
}

export function normalizarLeadMeta(
  campos: CampoMeta[], campanha?: string, anuncio?: string, formulario?: string,
): LeadMeta {
  const respostas: Record<string, string> = {};
  for (const c of campos) respostas[c.name.toLowerCase()] = (c.values[0] ?? "").trim();
  const pega = (...chaves: string[]) => {
    for (const k of chaves) if (respostas[k]) return respostas[k] ?? null;
    return null;
  };
  // pergunta personalizada de autorização no formulário, ex.: "aceito_receber_whatsapp"
  const consentimento = Object.entries(respostas).some(
    ([k, v]) => /whatsapp|consent|autoriz/.test(k) && /^(sim|yes|true|aceito|concordo)/i.test(v),
  );
  return {
    nome: pega("full_name", "nome_completo", "nome", "first_name") ?? "Lead sem nome",
    telefone: pega("phone_number", "telefone", "whatsapp", "celular"),
    email: pega("email", "e-mail"),
    cidade: pega("city", "cidade"),
    campanha: campanha ?? null,
    anuncio: anuncio ?? null,
    formulario: formulario ?? null,
    consentimentoWhatsApp: consentimento,
    respostas,
  };
}
