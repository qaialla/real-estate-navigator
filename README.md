# Real Estate Navigator

Quero construir o "QP Imob" — um CRM imobiliário multi-tenant com IA (AI Real Estate Sales OS), inspirado funcionalmente no Jetimob (sem copiar visual/texto/código deles), para corretores autônomos, equipes de vendas e imobiliárias.

Princípio central do produto: o sistema não é só um banco de dados de contatos — ele deve dizer ao corretor "o que fazer agora para aumentar a chance de fechar uma venda", com um dashboard de prioridades diárias e ações executáveis diretamente.

IMPORTANTE — construa a fundação primeiro, não telas bonitas soltas. Nesta primeira etapa, quero SOMENTE:

1. **Autenticação + multi-tenant**: cada imobiliária/corretor autônomo tem seu próprio ambiente isolado (organizations → filiais → equipes → usuários). Use Supabase Auth + Postgres com Row Level Security para isolar dados por organização.

2. **RBAC granular** com estes perfis: Super Admin (plataforma toda), Admin da Imobiliária, Gestor Comercial, Corretor, SDR, Marketing, Assistente (acesso limitado). Cada perfil vê só o que suas permissões liberam.

3. **Modelo de dados core** (Postgres/Supabase) para: leads, contacts, customers (clientes compradores), owners (proprietários), properties (imóveis — código, título, tipo, finalidade, preço, condomínio, IPTU, localização/lat-long, área, dormitórios, suítes, vagas, características, fotos, status: ativo/reservado/negociando/vendido/alugado/inativo), pipelines e pipeline_stages (Kanban customizável por organização, com estágios padrão: Novo Lead → Primeiro Contato → Qualificando → Qualificado → Imóveis Enviados → Interessado → Visita Agendada → Visita Realizada → Negociação → Proposta → Análise → Contrato → Venda Ganha, mais Perdido/Inativo/Sem Perfil), opportunities (negociações), activities, tasks, appointments (agenda), lead_sources, lead_scores, lead_events, audit_logs.

4. **CRM de Leads completo**: cadastro com nome, telefone/WhatsApp, e-mail, cidade, profissão, origem, campanha, empreendimento/imóvel de interesse, faixa de preço, entrada disponível, finalidade (compra/investimento/locação/temporada), prazo para comprar, região desejada, dormitórios, características desejadas, observações, score (0-100), temperatura (frio/morno/quente/hot — calculada, não fixa, com campo de explicação textual tipo "classificado como QUENTE porque informou orçamento compatível e intenção de compra em até 90 dias"), estágio, corretor/SDR responsável, última interação, próxima ação e data.

5. **Banco de Imóveis** completo com todos os campos acima, vinculado a proprietário e corretor responsável.

6. **Pipeline Kanban** arrastável, com estágios editáveis por organização.

7. **Dashboard "Prioridades de Hoje"**: cards de leads recebidos hoje, leads quentes precisando contato imediato, leads aguardando follow-up, leads sem contato há +7 dias, visitas hoje, propostas abertas, negociações próximas de fechar, taxa de conversão, VGV — tudo com dados reais do banco, não mockados.

8. **Tarefas e Agenda**: tarefas manuais e automáticas (ex: "Ligar para João às 14h"), recorrentes, vinculadas a leads/imóveis.

9. **Central de Notificações** in-app: novo lead, lead quente, lead sem atendimento, tarefa atrasada, negociação parada.

10. **Auditoria/LGPD básico**: audit_log (quem fez o quê, quando, em qual registro) e estrutura de consentimento/opt-out por lead (sem implementar disparo de mensagens ainda).

11. **Seed de demonstração**: gere dados fake realistas — ~10 corretores, ~100 leads, ~50 imóveis, ~20 proprietários, oportunidades em vários estágios do pipeline, algumas tarefas e visitas agendadas — para o produto já abrir com cara de sistema real em uso.

Design: visual premium, minimalista, moderno, profissional — não carregado. Priorize clareza e poucos cliques. Suporte a modo claro/escuro. Mobile-first (um corretor deve conseguir usar praticamente tudo pelo celular).

NÃO implemente ainda nesta etapa: integração de WhatsApp, agente de IA conversacional, integração com Meta Ads, automações/webhooks externos, billing. Vou pedir isso nas próximas mensagens, em cima dessa fundação. Quando eu pedir essas integrações depois, elas devem nascer em estado "não conectado" com tela de configuração clara — nunca simular dados ou conexões falsas.

Depois que essa fundação estiver pronta, me dê um resumo do que foi criado (schema, telas, RBAC) para eu revisar antes de pedirmos a próxima camada (WhatsApp Gateway + Agente de IA SDR + Meta Lead Ads + Follow-up inteligente).

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/c640f3ad-8c62-4b9e-a8e6-c90d3e15b33e).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
