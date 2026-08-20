
DO $$
DECLARE
  v_org uuid := '11111111-1111-1111-1111-111111111111';
  v_b1 uuid; v_b2 uuid; v_t1 uuid; v_t2 uuid; v_pipe uuid;
  v_names text[] := ARRAY['Ana Beatriz Rocha','Carlos Menezes','Daniela Prado','Eduardo Lima','Fernanda Alves','Gustavo Terra','Helena Duarte','Igor Nascimento','Juliana Castro','Rafael Moura'];
  v_roles public.app_role[] := ARRAY['org_admin','sales_manager','broker','broker','broker','broker','sdr','sdr','marketing','assistant']::public.app_role[];
  v_stages text[] := ARRAY['Novo Lead','Primeiro Contato','Qualificando','Qualificado','Imóveis Enviados','Interessado','Visita Agendada','Visita Realizada','Negociação','Proposta','Análise','Contrato','Venda Ganha','Perdido','Inativo','Sem Perfil'];
  v_types public.stage_type[] := ARRAY['aberto','aberto','aberto','aberto','aberto','aberto','aberto','aberto','aberto','aberto','aberto','aberto','ganho','perdido','inativo','inativo']::public.stage_type[];
  v_sources text[] := ARRAY['Site próprio','Meta Ads','Google Ads','Indicação','Portal Imobiliário','WhatsApp'];
  v_hoods text[] := ARRAY['Jardins','Moema','Vila Mariana','Pinheiros','Itaim Bibi','Brooklin','Perdizes','Tatuapé','Santana','Campo Belo'];
  v_ptypes text[] := ARRAY['apartamento','casa','cobertura','studio','terreno','sala comercial'];
  v_first text[] := ARRAY['João','Maria','Pedro','Luana','Marcos','Camila','Bruno','Patrícia','Ricardo','Larissa','Thiago','Vanessa','Felipe','Aline','Rodrigo','Bianca','Leandro','Tatiana','Diego','Renata'];
  v_last text[] := ARRAY['Silva','Souza','Oliveira','Costa','Pereira','Almeida','Ferreira','Ribeiro','Gomes','Martins'];
  v_prof text[] := ARRAY['Médico','Engenheiro','Advogado','Professor','Empresário','Analista','Designer','Dentista','Contador','Servidor público'];
  v_ids uuid[]; v_owner_ids uuid[]; v_prop_ids uuid[]; v_stage_ids uuid[]; v_source_ids uuid[]; v_lead_ids uuid[];
  i int; j int; v_id uuid; v_score int; v_temp public.lead_temperature; v_reason text;
  v_price numeric; v_bed int; v_days int; v_broker uuid; v_stage uuid; v_opp uuid;
BEGIN
  INSERT INTO public.organizations (id, name, slug, plan) VALUES (v_org, 'QP Imob Demo', 'qp-imob-demo', 'pro');

  INSERT INTO public.branches (org_id, name, city, state) VALUES (v_org,'Matriz - São Paulo','São Paulo','SP') RETURNING id INTO v_b1;
  INSERT INTO public.branches (org_id, name, city, state) VALUES (v_org,'Filial - Campinas','Campinas','SP') RETURNING id INTO v_b2;
  INSERT INTO public.teams (org_id, branch_id, name) VALUES (v_org, v_b1, 'Equipe Alta Renda') RETURNING id INTO v_t1;
  INSERT INTO public.teams (org_id, branch_id, name) VALUES (v_org, v_b2, 'Equipe Lançamentos') RETURNING id INTO v_t2;

  v_ids := '{}';
  FOR i IN 1..10 LOOP
    INSERT INTO public.profiles (org_id, branch_id, team_id, full_name, email, phone)
    VALUES (v_org, CASE WHEN i%2=0 THEN v_b2 ELSE v_b1 END, CASE WHEN i%2=0 THEN v_t2 ELSE v_t1 END,
      v_names[i], lower(split_part(v_names[i],' ',1)) || i || '@qpimob.demo',
      '+55 11 9' || lpad((10000000 + i*3771)::text, 8, '0'))
    RETURNING id INTO v_id;
    v_ids := v_ids || v_id;
    INSERT INTO public.user_roles (profile_id, org_id, role) VALUES (v_id, v_org, v_roles[i]);
  END LOOP;

  v_source_ids := '{}';
  FOR i IN 1..6 LOOP
    INSERT INTO public.lead_sources (org_id, name, category) VALUES (v_org, v_sources[i], CASE WHEN i IN (2,3) THEN 'paid' ELSE 'organic' END) RETURNING id INTO v_id;
    v_source_ids := v_source_ids || v_id;
  END LOOP;

  INSERT INTO public.pipelines (org_id, name, is_default) VALUES (v_org, 'Funil de Vendas', true) RETURNING id INTO v_pipe;
  v_stage_ids := '{}';
  FOR i IN 1..16 LOOP
    INSERT INTO public.pipeline_stages (org_id, pipeline_id, name, position, stage_type)
    VALUES (v_org, v_pipe, v_stages[i], i, v_types[i]) RETURNING id INTO v_id;
    v_stage_ids := v_stage_ids || v_id;
  END LOOP;

  v_owner_ids := '{}';
  FOR i IN 1..20 LOOP
    INSERT INTO public.owners (org_id, name, email, phone)
    VALUES (v_org, v_first[1+((i*7)%20)] || ' ' || v_last[1+((i*3)%10)],
      'prop' || i || '@email.demo', '+55 11 9' || lpad((20000000 + i*1234)::text,8,'0'))
    RETURNING id INTO v_id;
    v_owner_ids := v_owner_ids || v_id;
  END LOOP;

  v_prop_ids := '{}';
  FOR i IN 1..50 LOOP
    v_bed := 1 + (i % 4);
    v_price := (350000 + (i * 47000) % 2400000)::numeric;
    INSERT INTO public.properties (org_id, code, title, description, property_type, purpose, status, price, condo_fee, iptu,
      address, number, neighborhood, city, state, zipcode, latitude, longitude, total_area, usable_area,
      bedrooms, suites, bathrooms, parking_spots, features, owner_id, broker_id, is_featured)
    VALUES (v_org, 'QP' || lpad(i::text,4,'0'),
      initcap(v_ptypes[1+(i%6)]) || ' ' || v_bed || ' dorm. no ' || v_hoods[1+(i%10)],
      'Imóvel bem localizado no bairro ' || v_hoods[1+(i%10)] || ', pronto para morar, próximo a comércio e transporte.',
      v_ptypes[1+(i%6)],
      (ARRAY['venda','venda','venda','locacao','venda_locacao']::public.property_purpose[])[1+(i%5)],
      (ARRAY['ativo','ativo','ativo','ativo','reservado','negociando','vendido','alugado','inativo']::public.property_status[])[1+(i%9)],
      v_price, 400 + (i%12)*130, 1200 + (i%9)*450,
      'Rua ' || v_last[1+(i%10)], (10+i*3)::text, v_hoods[1+(i%10)], 'São Paulo','SP','0'||lpad((1000+i*7)::text,4,'0')||'-000',
      -23.55 - (i%40)*0.004, -46.63 - (i%40)*0.005,
      55 + v_bed*32 + (i%7)*6, 48 + v_bed*28 + (i%7)*5,
      v_bed, greatest(0, v_bed-2), v_bed, 1 + (i%3),
      (ARRAY['Piscina','Academia','Portaria 24h','Varanda gourmet','Playground','Salão de festas'])[1:(1+(i%5))],
      v_owner_ids[1+(i%20)], v_ids[3+(i%4)], (i%9=0))
    RETURNING id INTO v_id;
    v_prop_ids := v_prop_ids || v_id;
    FOR j IN 1..3 LOOP
      INSERT INTO public.property_photos (org_id, property_id, url, position)
      VALUES (v_org, v_id, 'https://images.unsplash.com/photo-15' || (60000000 + i*13 + j*7)::text || '?auto=format&fit=crop&w=1200&q=60', j);
    END LOOP;
  END LOOP;

  v_lead_ids := '{}';
  FOR i IN 1..100 LOOP
    v_score := 12 + (i * 37) % 88;
    v_days := 15 + (i*11) % 300;
    v_temp := CASE WHEN v_score >= 80 THEN 'hot' WHEN v_score >= 60 THEN 'quente' WHEN v_score >= 40 THEN 'morno' ELSE 'frio' END;
    v_reason := 'Classificado como ' || upper(v_temp::text) || ' (score ' || v_score || '): orçamento informado, intenção de compra em até ' || v_days || ' dias e ' ||
      CASE WHEN v_score >= 60 THEN 'interação recente com o corretor.' ELSE 'baixo engajamento nas últimas semanas.' END;
    v_broker := v_ids[3+(i%4)];
    v_stage := v_stage_ids[1+(i%16)];
    INSERT INTO public.leads (org_id, branch_id, name, phone, whatsapp, email, city, profession, source_id, campaign,
      interest_property_id, development, budget_min, budget_max, down_payment, purpose, buy_horizon_days,
      desired_region, desired_bedrooms, desired_features, notes, score, temperature, temperature_reason,
      stage_id, broker_id, sdr_id, last_interaction_at, next_action, next_action_at,
      consent_whatsapp, consent_email, consent_updated_at, created_at)
    VALUES (v_org, CASE WHEN i%2=0 THEN v_b2 ELSE v_b1 END,
      v_first[1+(i%20)] || ' ' || v_last[1+((i*3)%10)],
      '+55 11 9' || lpad((30000000 + i*7331)::text,8,'0'),
      '+55 11 9' || lpad((30000000 + i*7331)::text,8,'0'),
      lower(v_first[1+(i%20)]) || i || '@email.demo',
      CASE WHEN i%5=0 THEN 'Campinas' ELSE 'São Paulo' END,
      v_prof[1+(i%10)], v_source_ids[1+(i%6)],
      CASE WHEN i%3=0 THEN 'Campanha Lançamento ' || v_hoods[1+(i%10)] ELSE NULL END,
      v_prop_ids[1+(i%50)], CASE WHEN i%4=0 THEN 'Residencial Vista ' || v_hoods[1+(i%10)] ELSE NULL END,
      300000 + (i%10)*80000, 600000 + (i%10)*180000, 60000 + (i%8)*25000,
      (ARRAY['compra','compra','investimento','locacao','temporada']::public.lead_purpose[])[1+(i%5)],
      v_days, v_hoods[1+(i%10)], 1+(i%4),
      (ARRAY['Varanda','Piscina','Pet friendly','Perto do metrô'])[1:(1+(i%3))],
      'Lead captado via ' || v_sources[1+(i%6)] || '.', v_score, v_temp, v_reason,
      v_stage, v_broker, v_ids[7+(i%2)],
      now() - ((i%14)||' days')::interval - ((i%9)||' hours')::interval,
      (ARRAY['Ligar para apresentar imóveis','Enviar seleção de imóveis no WhatsApp','Confirmar visita','Enviar proposta','Follow-up de decisão'])[1+(i%5)],
      now() + (((i%10)-3)||' days')::interval,
      (i%3<>0), (i%4<>0), now() - ((i%20)||' days')::interval,
      CASE WHEN i%7=0 THEN now() - ((i%6)||' hours')::interval ELSE now() - ((i%45)||' days')::interval END)
    RETURNING id INTO v_id;
    v_lead_ids := v_lead_ids || v_id;

    INSERT INTO public.lead_scores (org_id, lead_id, score, temperature, reason) VALUES (v_org, v_id, v_score, v_temp, v_reason);
    INSERT INTO public.lead_events (org_id, lead_id, event_type, payload, created_by)
    VALUES (v_org, v_id, 'lead_criado', jsonb_build_object('origem', v_sources[1+(i%6)]), v_broker);
    INSERT INTO public.activities (org_id, lead_id, activity_type, content, created_by)
    VALUES (v_org, v_id, (ARRAY['ligacao','whatsapp','email','nota'])[1+(i%4)],
      'Primeiro contato realizado. Cliente busca ' || (1+(i%4)) || ' dormitórios na região de ' || v_hoods[1+(i%10)] || '.', v_broker);
  END LOOP;

  -- oportunidades
  FOR i IN 1..45 LOOP
    v_stage := v_stage_ids[1+((i*3)%13)];
    v_broker := v_ids[3+(i%4)];
    INSERT INTO public.opportunities (org_id, pipeline_id, stage_id, lead_id, property_id, broker_id, title, value, probability, expected_close_date, position)
    VALUES (v_org, v_pipe, v_stage, v_lead_ids[1+(i%100)], v_prop_ids[1+(i%50)], v_broker,
      'Negociação ' || v_first[1+(i%20)] || ' - QP' || lpad((1+(i%50))::text,4,'0'),
      380000 + (i*57000)%2200000, 10 + (i*7)%85, (current_date + ((i%60)-10))::date, i)
    RETURNING id INTO v_opp;
    IF i % 3 = 0 THEN
      INSERT INTO public.appointments (org_id, title, kind, starts_at, ends_at, location, lead_id, property_id, opportunity_id, broker_id, status)
      VALUES (v_org, 'Visita ao imóvel QP' || lpad((1+(i%50))::text,4,'0'), 'visita',
        date_trunc('day', now()) + ((8 + (i%9))||' hours')::interval + (((i%7)-2)||' days')::interval,
        date_trunc('day', now()) + ((9 + (i%9))||' hours')::interval + (((i%7)-2)||' days')::interval,
        v_hoods[1+(i%10)] || ', São Paulo', v_lead_ids[1+(i%100)], v_prop_ids[1+(i%50)], v_opp, v_broker, 'agendado');
    END IF;
  END LOOP;

  -- tarefas
  FOR i IN 1..40 LOOP
    INSERT INTO public.tasks (org_id, title, description, due_at, status, priority, is_automatic, recurrence, lead_id, assignee_id)
    VALUES (v_org,
      (ARRAY['Ligar para o cliente','Enviar imóveis no WhatsApp','Confirmar visita','Enviar proposta','Cobrar retorno da análise'])[1+(i%5)] || ' - ' || v_first[1+(i%20)],
      'Tarefa vinculada ao lead ' || v_first[1+(i%20)] || '.',
      date_trunc('hour', now()) + (((i%9)-3)||' days')::interval + ((i%8)||' hours')::interval,
      (ARRAY['pendente','pendente','pendente','concluida']::public.task_status[])[1+(i%4)],
      (ARRAY['alta','media','baixa'])[1+(i%3)], (i%5=0),
      CASE WHEN i%10=0 THEN 'semanal' ELSE NULL END,
      v_lead_ids[1+(i%100)], v_ids[3+(i%4)]);
  END LOOP;

  -- notificações
  FOR i IN 1..10 LOOP
    INSERT INTO public.notifications (org_id, profile_id, kind, title, body)
    VALUES (v_org, NULL,
      (ARRAY['novo_lead','lead_quente','lead_sem_atendimento','tarefa_atrasada','negociacao_parada'])[1+(i%5)],
      (ARRAY['Novo lead recebido','Lead quente aguardando contato','Lead sem atendimento há 7 dias','Tarefa atrasada','Negociação parada há 10 dias'])[1+(i%5)],
      'Lead ' || v_first[1+(i%20)] || ' ' || v_last[1+(i%10)] || ' — verifique no CRM.');
  END LOOP;

  INSERT INTO public.audit_logs (org_id, actor_id, actor_name, action, entity, entity_id, changes)
  VALUES (v_org, v_ids[1], v_names[1], 'seed', 'organizations', v_org, '{"info":"dados de demonstração criados"}');
END $$;

-- provisiona perfil no primeiro acesso
CREATE OR REPLACE FUNCTION public.ensure_profile(_full_name text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_profile uuid;
  v_org uuid := '11111111-1111-1111-1111-111111111111';
  v_email text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  SELECT id INTO v_profile FROM public.profiles WHERE user_id = auth.uid();
  IF v_profile IS NOT NULL THEN RETURN v_profile; END IF;
  SELECT email INTO v_email FROM auth.users WHERE id = auth.uid();
  INSERT INTO public.profiles (user_id, org_id, full_name, email)
  VALUES (auth.uid(), v_org, COALESCE(NULLIF(_full_name,''), split_part(COALESCE(v_email,'Usuário'),'@',1)), v_email)
  RETURNING id INTO v_profile;
  INSERT INTO public.user_roles (profile_id, org_id, role) VALUES (v_profile, v_org, 'org_admin')
  ON CONFLICT DO NOTHING;
  RETURN v_profile;
END $$;

REVOKE EXECUTE ON FUNCTION public.ensure_profile(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_profile(text) TO authenticated;
