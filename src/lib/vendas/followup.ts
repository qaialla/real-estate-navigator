// FOLLOW-UP AI: nenhum lead desaparece. Cadência da especificação (seção 19):
// dia 1, 3, 7, 14, 30, 60 e 90 sem resposta do cliente.

export const CADENCIA_DIAS = [1, 3, 7, 14, 30, 60, 90] as const;

export type LeadFollowUp = {
  opted_out: boolean;
  consent_whatsapp: boolean;
  last_inbound_at: string | null;      // última mensagem do cliente
  last_interaction_at: string | null;  // último contato de qualquer lado
  created_at: string;
  stage_type: "aberto" | "ganho" | "perdido" | "inativo" | null;
};

export type Lembrete = { diasSemResposta: number; titulo: string; prioridade: "alta" | "media" | "baixa" };

const DIA = 86_400_000;

// Retorna o lembrete que deve ser criado hoje para o corretor, ou null.
export function proximoFollowUp(lead: LeadFollowUp, agora: Date): Lembrete | null {
  if (lead.opted_out || !lead.consent_whatsapp) return null; // recusou contato: respeitar
  if (lead.stage_type && lead.stage_type !== "aberto") return null; // comprou, perdeu ou inativo

  const referencia = Date.parse(lead.last_inbound_at ?? lead.created_at);
  const dias = Math.floor((agora.getTime() - referencia) / DIA);
  if (!CADENCIA_DIAS.includes(dias as (typeof CADENCIA_DIAS)[number])) return null;

  // se já houve contato nosso hoje, não empilhar outro
  if (lead.last_interaction_at && agora.getTime() - Date.parse(lead.last_interaction_at) < DIA / 2) {
    return null;
  }

  const titulo =
    dias <= 1 ? "Follow-up: retomar a conversa"
    : dias <= 3 ? "Follow-up: enviar nova opção de imóvel"
    : dias <= 7 ? "Follow-up: enviar conteúdo relevante"
    : dias <= 14 ? "Follow-up: apresentar nova oportunidade"
    : "Reativação: contato de relacionamento";
  const prioridade = dias <= 3 ? "alta" : dias <= 14 ? "media" : "baixa";
  return { diasSemResposta: dias, titulo, prioridade };
}
