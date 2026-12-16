// Rodar com: node --test src/lib/vendas/vendas.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { avaliarImovel, melhoresImoveis, type Imovel, type PerfilCliente } from "./matching.ts";
import { detectarIntencao, lerRespostaIA, montarPromptSistema } from "./conversa.ts";
import { proximoFollowUp } from "./followup.ts";
import { validarImovelExtraido } from "./cadastro-imovel.ts";

const cliente: PerfilCliente = {
  budget_min: 800_000, budget_max: 1_500_000, purpose: "investimento",
  desired_region: "Gramado", desired_bedrooms: 2, desired_features: ["piscina", "lareira"],
};
const imovel = (o: Partial<Imovel>): Imovel => ({
  id: "1", code: "QP0001", title: "Apto", status: "ativo", purpose: "venda", price: 1_200_000,
  neighborhood: "Centro", city: "Gramado", bedrooms: 2, features: ["Piscina aquecida", "Lareira"], ...o,
});

test("match: imóvel que atende tudo tem 100%", () => {
  const m = avaliarImovel(cliente, imovel({}));
  assert.equal(m.percentual, 100);
  assert.deepEqual(m.naoAtendidos, []);
});

test("match: nunca sugere imóvel vendido, acima do orçamento ou já enviado", () => {
  const lista = [
    imovel({ id: "a", status: "vendido" }),
    imovel({ id: "b", price: 2_000_000 }),
    imovel({ id: "c", purpose: "locacao" }),
    imovel({ id: "d" }),
    imovel({ id: "e", city: "Canela", features: [] }),
  ];
  const r = melhoresImoveis(cliente, lista, 3, ["d"]);
  assert.deepEqual(r.map((m) => m.imovel.id), ["e"]);
});

test("conversa: detecta pedido de saída e de atendimento humano", () => {
  assert.equal(detectarIntencao("Por favor, pare de me mandar mensagem"), "sair");
  assert.equal(detectarIntencao("Quero falar com o corretor"), "humano");
  assert.equal(detectarIntencao("Tenho interesse no apartamento de 2 quartos"), null);
});

test("conversa: prompt proíbe inventar e lista só imóveis do cadastro", () => {
  const p = montarPromptSistema({
    nomeAgente: "Sofia", nomeImobiliaria: "QP Imob", nomeCliente: "Ana", resumoAnterior: null,
    notasMercado: null, imoveisSugeridos: [avaliarImovel(cliente, imovel({}))],
  });
  assert.match(p, /Nunca invente imóvel/);
  assert.match(p, /\[QP0001\]/);
});

test("conversa: resposta da IA é validada e limitada", () => {
  const r = lerRespostaIA('ok {"resposta":"Oi, Ana!","score":140,"temperatura":"fervendo","handoff":true}');
  assert.ok(r);
  assert.equal(r.score, 100);
  assert.equal(r.temperatura, "frio");
  assert.equal(r.handoff, true);
  assert.equal(lerRespostaIA("sem json"), null);
  assert.equal(lerRespostaIA('{"resposta":""}'), null);
});

test("follow-up: segue a cadência e respeita opt-out e venda ganha", () => {
  const agora = new Date("2026-12-16T12:00:00Z");
  const base = {
    opted_out: false, consent_whatsapp: true, last_interaction_at: null,
    created_at: "2026-12-01T00:00:00Z", stage_type: "aberto" as const,
  };
  assert.equal(proximoFollowUp({ ...base, last_inbound_at: "2026-12-13T11:00:00Z" }, agora)?.diasSemResposta, 3);
  assert.equal(proximoFollowUp({ ...base, last_inbound_at: "2026-12-14T11:00:00Z" }, agora), null);
  assert.equal(proximoFollowUp({ ...base, opted_out: true, last_inbound_at: "2026-12-13T11:00:00Z" }, agora), null);
  assert.equal(proximoFollowUp({ ...base, stage_type: "ganho", last_inbound_at: "2026-12-13T11:00:00Z" }, agora), null);
});

test("cadastro automático: converte preço brasileiro e rejeita dados sem preço", () => {
  const ok = validarImovelExtraido('{"title":"Casa no Bavária","price":"R$ 1.250.000,00","bedrooms":"3","purpose":"venda","state":"rs","features":["lareira"]}');
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.equal(ok.imovel.price, 1_250_000);
    assert.equal(ok.imovel.bedrooms, 3);
    assert.equal(ok.imovel.state, "RS");
  }
  assert.equal(validarImovelExtraido('{"title":"Casa"}').ok, false);
});
