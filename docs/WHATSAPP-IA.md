# WhatsApp + IA de Vendas (Fase 1)

Automação que atende o lead em segundos, conversa como uma corretora consultiva, registra tudo no CRM e passa para o corretor humano na hora certa.

```mermaid
sequenceDiagram
  participant A as Anúncio Meta
  participant C as CRM (QP Imob)
  participant W as WhatsApp Cloud API
  participant IA as IA (Claude)
  participant K as Corretor
  A->>C: webhook leadgen (assinado)
  C->>C: cria/atualiza lead, distribui corretor
  C->>W: modelo de boas-vindas (segundos)
  W-->>C: cliente responde
  C->>C: registra mensagem, busca imóveis compatíveis
  C->>IA: histórico + memória + imóveis do cadastro
  IA-->>C: resposta + resumo + score + temperatura
  C->>W: resposta ao cliente
  C->>K: tarefa "assumir conversa" (negociação, pedido, objeção)
```

## O que já funciona

| Função | Onde |
|---|---|
| Lead do Facebook/Instagram entra no CRM e recebe a primeira mensagem em segundos | `src/routes/api/public/meta-leads-webhook.ts` |
| Toda mensagem (cliente, IA, corretor, sistema) fica registrada | tabela `whatsapp_messages` |
| IA responde, qualifica, atualiza score/temperatura e memória do cliente | `src/lib/vendas/motor.server.ts` |
| Busca do imóvel ideal, só entre imóveis ativos do cadastro | `src/lib/vendas/matching.ts` |
| Passagem para o corretor com resumo e tarefa de alta prioridade | `passarParaCorretor` |
| Opt-out: "parar", "sair" etc. bloqueiam novos envios | `detectarIntencao` |
| Follow-up nos dias 1, 3, 7, 14, 30, 60 e 90 sem resposta | `src/routes/api/public/followup-cron.ts` |
| Cadastro automático de imóvel a partir de texto livre | `cadastrarImovelPorTexto` |
| Testar a IA sem WhatsApp conectado | `simularMensagemCliente` |

## Regras que a IA segue

- Nunca inventa imóvel, preço, disponibilidade, metragem, rentabilidade ou condição comercial.
- Urgência e prova social só quando são fatos do cadastro ou das notas de mercado.
- Se perguntarem, diz com sinceridade que é a assistente virtual da imobiliária.
- Passa para o corretor em negociação, proposta, objeção complexa, reclamação, assunto jurídico ou cliente irritado.

## Modo simulado

Sem `WHATSAPP_TOKEN`, o sistema funciona inteiro e registra as mensagens com status `simulada`, mas **nada é enviado ao cliente**. É o modo atual até a API oficial ser ativada.

## Configuração

### 1. Aplicar a migration
`supabase/migrations/20261216150000_whatsapp_ia_vendas.sql` (tabelas `whatsapp_channels`, `whatsapp_messages` e colunas de IA em `leads`).

### 2. Secrets (nunca no código)

| Secret | Para quê |
|---|---|
| `ANTHROPIC_API_KEY` | IA de vendas e cadastro automático |
| `WHATSAPP_TOKEN` | envio real pela WhatsApp Cloud API |
| `WHATSAPP_VERIFY_TOKEN` | cadastro do webhook do WhatsApp na Meta |
| `META_APP_SECRET` | validar a assinatura de todos os webhooks |
| `META_VERIFY_TOKEN` | cadastro do webhook de Lead Ads |
| `META_PAGE_TOKEN` | buscar os dados dos leads (permissão `leads_retrieval`) |
| `CRON_SECRET` | proteger a rota de follow-up |

### 3. Meta
1. Criar app em developers.facebook.com, com os produtos **WhatsApp** e **Webhooks**.
2. Verificar a empresa no Meta Business.
3. Webhook do WhatsApp: `https://SEU-DOMINIO/api/public/whatsapp-webhook` (campo `messages`).
4. Webhook da página: `https://SEU-DOMINIO/api/public/meta-leads-webhook` (campo `leadgen`).
5. Aprovar o modelo `boas_vindas_lead` (categoria Marketing, pt_BR), com uma variável para o nome. Exemplo:
   > Oi, {{1}}! Vi que você demonstrou interesse em um dos nossos imóveis. Para te mandar só opções que façam sentido: você está buscando para morar ou para investir?
6. Nos formulários de Lead Ads, incluir a pergunta de autorização, por exemplo `aceito_receber_whatsapp` (Sim/Não).

### 4. Vincular a imobiliária
Inserir uma linha em `whatsapp_channels` com `org_id`, `phone_number_id`, `meta_page_id`, `agent_name` (ex.: "Sofia") e `market_notes` (conhecimento do mercado local que a IA pode usar).

### 5. Follow-up diário
Agendar um `POST /api/public/followup-cron` por dia com o cabeçalho `x-cron-secret`.

## LGPD e regras do WhatsApp

- Mensagem automática só para quem autorizou: no formulário do anúncio ou chamando a imobiliária primeiro.
- Opt-out é registrado em `leads.opted_out` e bloqueia qualquer envio futuro.
- O primeiro contato usa modelo aprovado pela Meta; texto livre só dentro da janela de 24h após a última mensagem do cliente.
- Disparo para listas (Fase 2) só para contatos com consentimento registrado.

## Próximas fases

- Caixa de entrada no CRM com a conversa e o botão "assumir"
- Disparo para listas com etiquetas, somente para contatos com consentimento
- Central de conhecimento (RAG) com PDFs e tabelas de empreendimentos
- Fila de processamento para alto volume de mensagens
