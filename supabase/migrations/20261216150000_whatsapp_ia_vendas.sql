-- Fase 1 da automação de vendas: WhatsApp + IA.
-- Toda conversa com o cliente fica registrada, ligada ao lead e à imobiliária (org).

-- Canal de WhatsApp de cada imobiliária: liga o número da Meta à organização.
CREATE TABLE public.whatsapp_channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  phone_number_id text NOT NULL UNIQUE,            -- id do número na WhatsApp Cloud API
  display_phone text,
  meta_page_id text UNIQUE,                         -- página do Facebook dos anúncios (Lead Ads)
  leadform_optin boolean NOT NULL DEFAULT false,    -- os formulários pedem autorização para WhatsApp?
  welcome_template text NOT NULL DEFAULT 'boas_vindas_lead', -- modelo aprovado pela Meta
  template_language text NOT NULL DEFAULT 'pt_BR',
  agent_name text NOT NULL DEFAULT 'Assistente',   -- como a IA se apresenta
  market_notes text,                                -- conhecimento do mercado local usado pela IA
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Histórico completo das conversas.
CREATE TABLE public.whatsapp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('entrada', 'saida')),
  author text NOT NULL CHECK (author IN ('cliente', 'ia', 'corretor', 'sistema')),
  body text NOT NULL,
  wa_message_id text UNIQUE,                        -- evita registrar a mesma mensagem duas vezes
  status text NOT NULL DEFAULT 'registrada',        -- registrada | enviada | simulada | falhou
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.whatsapp_messages (lead_id, created_at);

-- Memória e controle da IA por lead.
ALTER TABLE public.leads
  ADD COLUMN ai_enabled boolean NOT NULL DEFAULT true,   -- false = corretor assumiu a conversa
  ADD COLUMN ai_summary text,                            -- resumo do que o cliente já contou
  ADD COLUMN last_inbound_at timestamptz;                -- última mensagem do cliente (janela de 24h da Meta)

CREATE INDEX ON public.leads (org_id, whatsapp);

-- Mesmas regras de acesso das demais tabelas: cada imobiliária só vê os próprios dados.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['whatsapp_channels', 'whatsapp_messages']
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated;', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role;', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.can_read_org(org_id));', t || '_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.can_write_org(org_id));', t || '_insert', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.can_write_org(org_id)) WITH CHECK (public.can_write_org(org_id));', t || '_update', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.can_write_org(org_id));', t || '_delete', t);
  END LOOP;
END $$;
