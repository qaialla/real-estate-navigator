// Rodar com: node --test src/lib/integracoes/integracoes.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { assinaturaMetaValida, gatewayPara, verificarWebhookMeta } from "./whatsapp.server.ts";
import { normalizarLeadMeta } from "./meta-leads.server.ts";

test("webhook: aceita só corpo assinado com o App Secret da Meta", async () => {
  process.env["META_APP_SECRET"] = "segredo-teste";
  const corpo = '{"entry":[]}';
  const assinatura = "sha256=" + createHmac("sha256", "segredo-teste").update(corpo).digest("hex");
  assert.equal(await assinaturaMetaValida(corpo, assinatura), true);
  assert.equal(await assinaturaMetaValida(corpo + " ", assinatura), false);
  assert.equal(await assinaturaMetaValida(corpo, null), false);
});

test("webhook: aperto de mão da Meta exige o token de verificação", () => {
  const ok = verificarWebhookMeta(new Request("https://x/w?hub.mode=subscribe&hub.verify_token=abc&hub.challenge=123"), "abc");
  const nao = verificarWebhookMeta(new Request("https://x/w?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=123"), "abc");
  assert.equal(ok.status, 200);
  assert.equal(nao.status, 403);
});

test("gateway: sem token da Meta, opera em modo simulado", async () => {
  delete process.env["WHATSAPP_TOKEN"];
  const g = gatewayPara("123");
  assert.equal(g.modo, "simulado");
  assert.equal((await g.enviarTexto("5554999990000", "Oi")).status, "simulada");
});

test("Meta Lead Ads: lê os campos e só considera consentimento explícito", () => {
  const sim = normalizarLeadMeta([
    { name: "full_name", values: ["Ana Souza"] },
    { name: "phone_number", values: ["+55 54 99999-0000"] },
    { name: "aceito_receber_whatsapp", values: ["Sim"] },
  ], "Lançamento Gramado");
  assert.equal(sim.nome, "Ana Souza");
  assert.equal(sim.telefone, "+55 54 99999-0000");
  assert.equal(sim.consentimentoWhatsApp, true);
  const nao = normalizarLeadMeta([{ name: "full_name", values: ["Beto"] }]);
  assert.equal(nao.consentimentoWhatsApp, false);
});
