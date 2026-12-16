# QP Imob · CRM Imobiliário Multi-tenant

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-635BFF?logo=stripe&logoColor=white)
![Status](https://img.shields.io/badge/status-em%20desenvolvimento-c9a45c)

CRM para corretores autônomos, equipes e imobiliárias. A proposta: além de guardar contatos, o sistema diz ao corretor **o que fazer agora para aumentar a chance de fechar uma venda**.

> **Status:** back-end pronto (banco, segurança, permissões), **automação de vendas com WhatsApp + IA** em modo simulado e as primeiras telas: login, **Prioridades de hoje**, **Conversas** (com "assumir conversa" e simulador de cliente) e **cadastro de imóvel por IA**.

## Destaques técnicos

### 🏢 Multi-tenant com isolamento real de dados
Cada imobiliária tem seu ambiente isolado (`organizations → branches → teams → users`). O isolamento é feito **no próprio banco**, com **Row Level Security** do PostgreSQL: mesmo que o front-end erre, um corretor nunca lê os dados de outra imobiliária.

```sql
CREATE POLICY leads_select ON public.leads
  FOR SELECT TO authenticated
  USING (public.can_read_org(org_id));
```

### 🔐 Controle de acesso por perfil (RBAC)
7 perfis em um `ENUM` do Postgres: Super Admin, Admin da Imobiliária, Gestor Comercial, Corretor, SDR, Marketing e Assistente. Funções como `has_role()`, `can_read_org()` e `can_write_org()` centralizam as regras e são usadas por todas as políticas.

### 🗄️ Modelo de dados (22 tabelas)

```mermaid
erDiagram
  organizations ||--o{ branches : possui
  organizations ||--o{ profiles : tem
  profiles ||--o{ user_roles : recebe
  organizations ||--o{ leads : capta
  leads ||--o{ lead_events : registra
  leads ||--o{ lead_scores : pontua
  leads ||--o{ opportunities : gera
  pipelines ||--o{ pipeline_stages : contem
  pipeline_stages ||--o{ opportunities : posiciona
  owners ||--o{ properties : possui
  properties ||--o{ property_photos : exibe
  opportunities }o--|| properties : negocia
  leads ||--o{ tasks : agenda
  leads ||--o{ appointments : visita
```

Leads, contatos, clientes, proprietários, imóveis e fotos, funis customizáveis, oportunidades, atividades, tarefas, agenda, notificações e auditoria.

### 🌡️ Leads com score e temperatura
Cada lead tem score de 0 a 100 e temperatura (`frio`, `morno`, `quente`, `hot`), com histórico em `lead_scores` e eventos em `lead_events`.

### ⚖️ LGPD e auditoria
Tabela `audit_logs` registra quem fez o quê, quando e em qual registro, além de estrutura de consentimento e opt-out por lead.

### 🤖 IA de vendas no WhatsApp
O lead do anúncio do Facebook/Instagram entra no CRM, é distribuído a um corretor e recebe a primeira mensagem em segundos. A IA (Claude) conversa como uma corretora consultiva, lembra tudo o que o cliente disse, busca o imóvel ideal **só entre os imóveis reais do cadastro**, atualiza score e temperatura e passa para o corretor na hora da negociação. Toda mensagem fica registrada. Detalhes em [docs/WHATSAPP-IA.md](docs/WHATSAPP-IA.md).

- Integração oficial (WhatsApp Cloud API) atrás de um *gateway* que aceita outros provedores
- Webhooks validados por assinatura HMAC-SHA256 da Meta
- Opt-out automático, consentimento registrado (LGPD)
- Follow-up adaptativo: dias 1, 3, 7, 14, 30, 60 e 90
- Cadastro automático de imóvel a partir de texto livre

### 💳 Pagamentos
Endpoint de webhook do Stripe (`src/routes/api/public/stripe-webhook.ts`) para assinaturas do SaaS.

## Stack

| Camada | Tecnologia |
|---|---|
| Front-end | React, TypeScript, TanStack Router/Start, Tailwind CSS, shadcn/ui |
| Back-end | Supabase (PostgreSQL, Auth, RLS), funções SQL, triggers |
| Pagamentos | Stripe (checkout + webhook) |
| WhatsApp e anúncios | WhatsApp Cloud API, Meta Lead Ads (webhooks assinados) |
| IA | Claude (Anthropic), desacoplado por uma camada própria |
| Testes | node:test (`npm test`) |

## Estrutura

```
supabase/migrations/   # esquema do banco, enums, funções, RLS e triggers
src/routes/            # rotas do app e API (webhooks Stripe, WhatsApp, Meta Lead Ads, follow-up)
src/lib/vendas/        # cérebro de vendas: matching, conversa, follow-up, cadastro de imóvel
src/lib/integracoes/   # WhatsApp Gateway, Claude, Meta Lead Ads
docs/                  # especificação do produto e guia de WhatsApp + IA
src/integrations/      # cliente Supabase
src/components/ui/     # componentes de interface
```

## Roadmap

- [x] Autenticação e multi-tenant
- [x] RBAC com 7 perfis
- [x] Modelo de dados completo com RLS
- [x] Auditoria e estrutura LGPD
- [x] Checkout e webhook Stripe
- [x] Meta Lead Ads → CRM → WhatsApp em segundos
- [x] IA SDR: conversa, memória, matching de imóveis, handoff para o corretor
- [x] Follow-up automático e opt-out
- [x] Cadastro automático de imóvel por texto
- [ ] Pipeline Kanban arrastável
- [ ] Cadastro de leads e imóveis (telas)
- [x] Telas: login, Prioridades de hoje, Conversas, cadastro de imóvel por IA
- [ ] Pipeline Kanban e ficha completa do lead
- [ ] Disparo para listas com consentimento (Fase 2)

---

Desenvolvido por **Qaialla Pereira**, com apoio de IA (Lovable) no desenvolvimento.
