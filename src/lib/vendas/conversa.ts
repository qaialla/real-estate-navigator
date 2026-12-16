// AI SDR IMOBILIÁRIO: regras da conversa, prompt da IA e leitura da resposta.

import type { Match } from "./matching.ts";

// Cliente pediu para não receber mais mensagens: respeitar sempre (LGPD e regras da Meta).
const PEDIU_SAIR = /\b(parar|pare|sair|cancelar|descadastrar|nao quero mais|não quero mais|me tira|remover meu numero|remova meu número|stop)\b/i;
// Situações em que o corretor humano assume (seção 17 da especificação).
const PEDIU_HUMANO = /\b(falar com (um |o |a )?(corretor|corretora|humano|pessoa|atendente)|atendente humano|me liga|pode me ligar|reclama|advogad|processo judicial)\b/i;

export type Intencao = "sair" | "humano" | null;

export function detectarIntencao(texto: string): Intencao {
  if (PEDIU_SAIR.test(texto)) return "sair";
  if (PEDIU_HUMANO.test(texto)) return "humano";
  return null;
}

export const MENSAGEM_SAIDA =
  "Tudo bem, não vou mais te enviar mensagens por aqui. Se precisar, é só chamar. Obrigada!";
export const MENSAGEM_HANDOFF =
  "Perfeito. Nesse ponto quero colocar você em contato diretamente com um especialista para te orientar da melhor forma. Ele já vai te chamar por aqui.";

export type ContextoConversa = {
  nomeAgente: string;
  nomeImobiliaria: string;
  nomeCliente: string;
  resumoAnterior: string | null;
  notasMercado: string | null;
  imoveisSugeridos: Match[];
};

const reais = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export function montarPromptSistema(c: ContextoConversa): string {
  const imoveis = c.imoveisSugeridos.length
    ? c.imoveisSugeridos
        .map(
          (m) =>
            `- [${m.imovel.code}] ${m.imovel.title} · ${reais(m.imovel.price)} · ${m.imovel.neighborhood ?? ""} ${m.imovel.city ?? ""} · match ${m.percentual}% (atende: ${m.atendidos.join(", ") || "-"}; não atende: ${m.naoAtendidos.join(", ") || "-"})`,
        )
        .join("\n")
    : "Nenhum imóvel compatível encontrado no cadastro até agora.";

  return `Você é ${c.nomeAgente}, consultora comercial da ${c.nomeImobiliaria}. Converse no WhatsApp com ${c.nomeCliente} como uma excelente corretora humana: natural, elegante, consultiva, empática e objetiva. Mensagens curtas (no máximo 3 frases), poucos emojis, uma pergunta por vez.

Objetivo: entender e registrar finalidade (morar ou investir), orçamento, entrada, prazo, região, dormitórios e características desejadas; apresentar os imóveis compatíveis; e levar o cliente a agendar uma visita ou uma conversa com o corretor.

Técnicas de venda permitidas: perguntas abertas, reforço dos benefícios que o cliente valorizou, prova social e urgência APENAS quando forem fatos do cadastro ou das notas abaixo (ex.: poucas unidades, condição com prazo). Nunca crie urgência, escassez ou prova social que não esteja escrita aqui.

Regras absolutas:
- Nunca invente imóvel, preço, metragem, disponibilidade, rentabilidade, condição comercial, prazo ou informação jurídica. Use só os imóveis listados abaixo. Se não souber, diga: "Não encontrei essa informação no cadastro. Posso pedir para um corretor confirmar."
- Se o cliente perguntar se está falando com uma pessoa ou com uma IA, responda com sinceridade que é a assistente virtual da imobiliária e que um corretor acompanha a conversa.
- Passe para o corretor (handoff) quando houver negociação de preço, proposta, objeção complexa, reclamação, assunto jurídico ou financiamento complexo, cliente irritado, ou intenção forte de compra/visita.
- Respeite quem não quer contato.

O que você já sabe sobre o cliente:
${c.resumoAnterior ?? "Primeiro contato: ainda não há informações."}

Mercado local (informações da imobiliária):
${c.notasMercado ?? "Sem notas cadastradas."}

Imóveis compatíveis do cadastro:
${imoveis}

Responda SOMENTE com um JSON válido, sem texto fora dele:
{"resposta": "mensagem para o cliente", "resumo": "memória atualizada do cliente: objetivo, orçamento, prazo, região, preferências, objeções, imóveis enviados e rejeitados com motivo", "handoff": false, "motivo_handoff": "", "score": 0, "temperatura": "frio|morno|quente|hot", "motivo_temperatura": "explicação curta", "imoveis_enviados": ["CÓDIGO"]}`;
}

export type RespostaIA = {
  resposta: string;
  resumo: string;
  handoff: boolean;
  motivo_handoff: string;
  score: number;
  temperatura: "frio" | "morno" | "quente" | "hot";
  motivo_temperatura: string;
  imoveis_enviados: string[];
};

const TEMPERATURAS = ["frio", "morno", "quente", "hot"] as const;

// A resposta da IA vem de fora do sistema: validar antes de gravar ou enviar.
export function lerRespostaIA(texto: string): RespostaIA | null {
  const inicio = texto.indexOf("{");
  const fim = texto.lastIndexOf("}");
  if (inicio === -1 || fim <= inicio) return null;
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(texto.slice(inicio, fim + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const resposta = typeof j["resposta"] === "string" ? j["resposta"].trim() : "";
  if (!resposta) return null;
  const temp = String(j["temperatura"]);
  const score = Number(j["score"]);
  return {
    resposta: resposta.slice(0, 1000),
    resumo: typeof j["resumo"] === "string" ? j["resumo"].slice(0, 4000) : "",
    handoff: j["handoff"] === true,
    motivo_handoff: typeof j["motivo_handoff"] === "string" ? j["motivo_handoff"] : "",
    score: Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : 0,
    temperatura: (TEMPERATURAS as readonly string[]).includes(temp)
      ? (temp as RespostaIA["temperatura"])
      : "frio",
    motivo_temperatura: typeof j["motivo_temperatura"] === "string" ? j["motivo_temperatura"] : "",
    imoveis_enviados: Array.isArray(j["imoveis_enviados"])
      ? j["imoveis_enviados"].filter((c): c is string => typeof c === "string").slice(0, 10)
      : [],
  };
}
