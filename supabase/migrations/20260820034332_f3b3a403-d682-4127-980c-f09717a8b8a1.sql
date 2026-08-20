
-- ENUMS
CREATE TYPE public.app_role AS ENUM ('super_admin','org_admin','sales_manager','broker','sdr','marketing','assistant');
CREATE TYPE public.lead_temperature AS ENUM ('frio','morno','quente','hot');
CREATE TYPE public.lead_purpose AS ENUM ('compra','investimento','locacao','temporada');
CREATE TYPE public.property_status AS ENUM ('ativo','reservado','negociando','vendido','alugado','inativo');
CREATE TYPE public.property_purpose AS ENUM ('venda','locacao','temporada','venda_locacao');
CREATE TYPE public.stage_type AS ENUM ('aberto','ganho','perdido','inativo');
CREATE TYPE public.task_status AS ENUM ('pendente','concluida','cancelada');

-- ORGANIZATIONS
CREATE TABLE public.organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  plan text NOT NULL DEFAULT 'trial',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  city text,
  state text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE,
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  email text,
  phone text,
  avatar_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (profile_id, role)
);

-- HELPER FUNCTIONS
CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.profiles WHERE user_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_org_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT org_id FROM public.profiles WHERE user_id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.profile_id
    WHERE p.user_id = _user_id AND ur.role = _role
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'super_admin');
$$;

-- can the current user see this org?
CREATE OR REPLACE FUNCTION public.can_read_org(_org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_super_admin() OR _org = public.current_org_id();
$$;

-- can the current user write in this org? (assistant = read only)
CREATE OR REPLACE FUNCTION public.can_write_org(_org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_super_admin() OR (
    _org = public.current_org_id() AND EXISTS (
      SELECT 1 FROM public.user_roles ur
      JOIN public.profiles p ON p.id = ur.profile_id
      WHERE p.user_id = auth.uid()
        AND ur.role IN ('org_admin','sales_manager','broker','sdr','marketing')
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_super_admin() OR public.has_role(auth.uid(),'org_admin');
$$;

-- CORE DATA
CREATE TABLE public.lead_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.pipelines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.pipeline_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  pipeline_id uuid NOT NULL REFERENCES public.pipelines(id) ON DELETE CASCADE,
  name text NOT NULL,
  position int NOT NULL DEFAULT 0,
  color text,
  stage_type public.stage_type NOT NULL DEFAULT 'aberto',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.owners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text,
  phone text,
  document text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text,
  phone text,
  whatsapp text,
  kind text NOT NULL DEFAULT 'contato',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  name text NOT NULL,
  email text,
  phone text,
  document text,
  city text,
  broker_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code text NOT NULL,
  title text NOT NULL,
  description text,
  property_type text NOT NULL DEFAULT 'apartamento',
  purpose public.property_purpose NOT NULL DEFAULT 'venda',
  status public.property_status NOT NULL DEFAULT 'ativo',
  price numeric(14,2) NOT NULL DEFAULT 0,
  condo_fee numeric(12,2),
  iptu numeric(12,2),
  address text,
  number text,
  neighborhood text,
  city text,
  state text,
  zipcode text,
  latitude numeric(10,7),
  longitude numeric(10,7),
  total_area numeric(10,2),
  usable_area numeric(10,2),
  bedrooms int DEFAULT 0,
  suites int DEFAULT 0,
  bathrooms int DEFAULT 0,
  parking_spots int DEFAULT 0,
  features text[] DEFAULT '{}',
  owner_id uuid REFERENCES public.owners(id) ON DELETE SET NULL,
  broker_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_featured boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, code)
);

CREATE TABLE public.property_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  url text NOT NULL,
  position int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  name text NOT NULL,
  phone text,
  whatsapp text,
  email text,
  city text,
  profession text,
  source_id uuid REFERENCES public.lead_sources(id) ON DELETE SET NULL,
  campaign text,
  interest_property_id uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  development text,
  budget_min numeric(14,2),
  budget_max numeric(14,2),
  down_payment numeric(14,2),
  purpose public.lead_purpose NOT NULL DEFAULT 'compra',
  buy_horizon_days int,
  desired_region text,
  desired_bedrooms int,
  desired_features text[] DEFAULT '{}',
  notes text,
  score int NOT NULL DEFAULT 0,
  temperature public.lead_temperature NOT NULL DEFAULT 'frio',
  temperature_reason text,
  stage_id uuid REFERENCES public.pipeline_stages(id) ON DELETE SET NULL,
  broker_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  sdr_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_interaction_at timestamptz,
  next_action text,
  next_action_at timestamptz,
  consent_whatsapp boolean NOT NULL DEFAULT false,
  consent_email boolean NOT NULL DEFAULT false,
  opted_out boolean NOT NULL DEFAULT false,
  consent_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.lead_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  score int NOT NULL,
  temperature public.lead_temperature NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.lead_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  pipeline_id uuid NOT NULL REFERENCES public.pipelines(id) ON DELETE CASCADE,
  stage_id uuid REFERENCES public.pipeline_stages(id) ON DELETE SET NULL,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  property_id uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  broker_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  title text NOT NULL,
  value numeric(14,2) NOT NULL DEFAULT 0,
  probability int NOT NULL DEFAULT 30,
  expected_close_date date,
  lost_reason text,
  position int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id uuid REFERENCES public.leads(id) ON DELETE CASCADE,
  opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE CASCADE,
  property_id uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  activity_type text NOT NULL DEFAULT 'nota',
  content text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  due_at timestamptz,
  status public.task_status NOT NULL DEFAULT 'pendente',
  priority text NOT NULL DEFAULT 'media',
  is_automatic boolean NOT NULL DEFAULT false,
  recurrence text,
  lead_id uuid REFERENCES public.leads(id) ON DELETE CASCADE,
  property_id uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE CASCADE,
  assignee_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title text NOT NULL,
  kind text NOT NULL DEFAULT 'visita',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  location text,
  status text NOT NULL DEFAULT 'agendado',
  lead_id uuid REFERENCES public.leads(id) ON DELETE CASCADE,
  property_id uuid REFERENCES public.properties(id) ON DELETE SET NULL,
  opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE CASCADE,
  broker_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  profile_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text,
  link text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name text,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id uuid,
  changes jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- INDEXES
CREATE INDEX ON public.leads (org_id, stage_id);
CREATE INDEX ON public.leads (org_id, temperature);
CREATE INDEX ON public.leads (org_id, created_at DESC);
CREATE INDEX ON public.properties (org_id, status);
CREATE INDEX ON public.opportunities (org_id, stage_id);
CREATE INDEX ON public.tasks (org_id, due_at);
CREATE INDEX ON public.appointments (org_id, starts_at);

-- GRANTS + RLS
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['organizations','branches','teams','profiles','user_roles','lead_sources','pipelines','pipeline_stages','owners','contacts','customers','properties','property_photos','leads','lead_scores','lead_events','opportunities','activities','tasks','appointments','notifications','audit_logs']
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated;', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role;', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
  END LOOP;

  -- generic org-scoped policies
  FOREACH t IN ARRAY ARRAY['branches','teams','lead_sources','pipelines','pipeline_stages','owners','contacts','customers','properties','property_photos','leads','lead_scores','lead_events','opportunities','activities','tasks','appointments']
  LOOP
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.can_read_org(org_id));', t||'_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.can_write_org(org_id));', t||'_insert', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.can_write_org(org_id)) WITH CHECK (public.can_write_org(org_id));', t||'_update', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.can_write_org(org_id));', t||'_delete', t);
  END LOOP;
END $$;

-- organizations
CREATE POLICY organizations_select ON public.organizations FOR SELECT TO authenticated USING (public.can_read_org(id));
CREATE POLICY organizations_update ON public.organizations FOR UPDATE TO authenticated USING (public.is_org_admin() AND public.can_read_org(id)) WITH CHECK (public.can_read_org(id));

-- profiles
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated USING (public.can_read_org(org_id) OR user_id = auth.uid());
CREATE POLICY profiles_insert ON public.profiles FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() OR public.is_org_admin());
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated USING (user_id = auth.uid() OR (public.is_org_admin() AND public.can_read_org(org_id))) WITH CHECK (user_id = auth.uid() OR public.is_org_admin());

-- user_roles (admins manage; everyone in org can read)
CREATE POLICY user_roles_select ON public.user_roles FOR SELECT TO authenticated USING (public.can_read_org(org_id));
CREATE POLICY user_roles_insert ON public.user_roles FOR INSERT TO authenticated WITH CHECK (public.is_org_admin() AND public.can_read_org(org_id));
CREATE POLICY user_roles_update ON public.user_roles FOR UPDATE TO authenticated USING (public.is_org_admin() AND public.can_read_org(org_id)) WITH CHECK (public.is_org_admin());
CREATE POLICY user_roles_delete ON public.user_roles FOR DELETE TO authenticated USING (public.is_org_admin() AND public.can_read_org(org_id));

-- notifications
CREATE POLICY notifications_select ON public.notifications FOR SELECT TO authenticated USING (public.can_read_org(org_id) AND (profile_id IS NULL OR profile_id = public.current_profile_id() OR public.is_org_admin()));
CREATE POLICY notifications_insert ON public.notifications FOR INSERT TO authenticated WITH CHECK (public.can_write_org(org_id));
CREATE POLICY notifications_update ON public.notifications FOR UPDATE TO authenticated USING (public.can_read_org(org_id)) WITH CHECK (public.can_read_org(org_id));

-- audit logs: read for managers, insert for any org member
CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT TO authenticated USING (public.can_read_org(org_id) AND (public.is_org_admin() OR public.has_role(auth.uid(),'sales_manager')));
CREATE POLICY audit_logs_insert ON public.audit_logs FOR INSERT TO authenticated WITH CHECK (public.can_read_org(org_id));

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
CREATE TRIGGER trg_properties_updated BEFORE UPDATE ON public.properties FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_leads_updated BEFORE UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_opps_updated BEFORE UPDATE ON public.opportunities FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
