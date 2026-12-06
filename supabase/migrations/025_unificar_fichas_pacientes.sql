create table if not exists public.pacientes_fusiones (
  id uuid primary key default gen_random_uuid(),
  terapeuta_id uuid not null references auth.users(id) on delete cascade,
  paciente_queda_id uuid not null references public.pacientes(id) on delete cascade,
  paciente_absorbido_id uuid not null,
  ficha_queda_antes jsonb not null,
  ficha_absorbida jsonb not null,
  movidos jsonb not null default '{}'::jsonb,
  descartados jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists pacientes_fusiones_terapeuta_idx on public.pacientes_fusiones (terapeuta_id, created_at desc);
create index if not exists pacientes_fusiones_queda_idx on public.pacientes_fusiones (paciente_queda_id);
alter table public.pacientes_fusiones enable row level security;
revoke all on public.pacientes_fusiones from public, anon, authenticated;
grant select, insert, update, delete on public.pacientes_fusiones to service_role;

-- Mover una nota a otra ficha no es editarla
drop trigger if exists handle_updated_at_notas_clinicas on public.notas_clinicas;
create trigger handle_updated_at_notas_clinicas before update on public.notas_clinicas
  for each row when (old.paciente_id is not distinct from new.paciente_id)
  execute function public.handle_updated_at();

create or replace function public.unificar_pacientes(
  p_terapeuta_id uuid,
  p_queda_id uuid,
  p_absorbido_id uuid,
  p_elecciones jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  q public.pacientes%rowtype;
  a public.pacientes%rowtype;
  jq jsonb; ja jsonb; res jsonb;
  k text; v text; r record; cond text;
  v_rows jsonb; v_n bigint;
  v_movidos jsonb := '{}'::jsonb;
  v_desc jsonb := '{}'::jsonb;
  v_conteos jsonb := '{}'::jsonb;
  v_fusion uuid;
  v_cols text;
  g_os text[] := array['obra_social','numero_afiliado','obra_social_plan','plan_obra_social','os_config_id',
    'os_nombre_libre','os_plan_libre','os_pendiente_validacion','obra_social_autorizacion',
    'numero_autorizacion','autorizacion_vigencia_desde','autorizacion_vigencia_hasta'];
  g_diag text[] := array['diagnostico_codigo','diagnostico_descripcion','diagnostico_gravedad','codigo_diagnostico','gravedad_estimada'];
  g_avatar text[] := array['avatar_path','avatar_updated_at','avatar_origen'];
  g_wa text[] := array['whatsapp_opt_in','whatsapp_opt_in_at','whatsapp_opt_in_origen'];
  g_texto text[] := array['notas','motivo_consulta','notas_evolucion'];
  os_q text; os_a text; lado jsonb; tel_q text; tel_a text;
begin
  if p_queda_id = p_absorbido_id then raise exception 'fusion_misma_ficha'; end if;
  p_elecciones := coalesce(p_elecciones, '{}'::jsonb);

  -- Bloquea las dos fichas siempre en el mismo orden (también frena altas de registros hijos)
  perform 1 from pacientes where id in (p_queda_id, p_absorbido_id) and terapeuta_id = p_terapeuta_id order by id for update;
  select * into q from pacientes where id = p_queda_id and terapeuta_id = p_terapeuta_id;
  if not found then raise exception 'fusion_ficha_no_encontrada'; end if;
  select * into a from pacientes where id = p_absorbido_id and terapeuta_id = p_terapeuta_id;
  if not found then raise exception 'fusion_ficha_no_encontrada'; end if;

  if nullif(regexp_replace(coalesce(q.dni,''), '\D', '', 'g'), '') <> nullif(regexp_replace(coalesce(a.dni,''), '\D', '', 'g'), '') then
    raise exception 'fusion_dni_distinto';
  end if;

  jq := to_jsonb(q); ja := to_jsonb(a); res := jq;

  for k, v in select key, value from jsonb_each_text(p_elecciones) loop
    if not (jq ? k) or k in ('id','terapeuta_id','created_at','updated_at','activo') or v is null or v not in ('queda','absorbida') then
      raise exception 'fusion_eleccion_invalida: %', k;
    end if;
  end loop;

  -- Regla general: gana la elección; sin elección, gana la que queda salvo que esté vacía
  for k in select jsonb_object_keys(jq) loop
    continue when k in ('id','terapeuta_id','created_at','updated_at','activo');
    if p_elecciones->>k = 'absorbida' then
      res := jsonb_set(res, array[k], ja->k);
    elsif p_elecciones->>k is null and btrim(coalesce(jq->>k,'')) = '' then
      res := jsonb_set(res, array[k], ja->k);
    end if;
  end loop;

  -- Textos clínicos libres: si ambos tienen y difieren, se juntan (salvo elección explícita)
  foreach k in array g_texto loop
    if p_elecciones->>k is null
       and btrim(coalesce(jq->>k,'')) <> '' and btrim(coalesce(ja->>k,'')) <> ''
       and btrim(jq->>k) <> btrim(ja->>k) then
      res := jsonb_set(res, array[k], to_jsonb((jq->>k) || E'\n\n— De la ficha unificada —\n' || (ja->>k)));
    end if;
  end loop;

  -- Grupos que no se pueden mezclar campo por campo
  os_q := lower(btrim(coalesce(nullif(q.os_config_id::text,''), nullif(q.obra_social,''), nullif(q.os_nombre_libre,''), '')));
  os_a := lower(btrim(coalesce(nullif(a.os_config_id::text,''), nullif(a.obra_social,''), nullif(a.os_nombre_libre,''), '')));
  lado := null;
  if p_elecciones->>'obra_social' = 'absorbida' then lado := ja;
  elsif p_elecciones->>'obra_social' = 'queda' then if os_q <> os_a then lado := jq; end if;
  elsif os_q = '' and os_a <> '' then lado := ja;
  elsif os_q <> '' and os_a <> '' and os_q <> os_a then lado := jq;
  end if;
  if lado is not null then
    foreach k in array g_os loop res := jsonb_set(res, array[k], lado->k); end loop;
  end if;

  lado := jq;
  if not exists (select 1 from unnest(g_diag) c where btrim(coalesce(jq->>c,'')) <> '') then lado := ja; end if;
  foreach k in array g_diag loop res := jsonb_set(res, array[k], lado->k); end loop;

  lado := case when coalesce(q.avatar_path,'') = '' and coalesce(a.avatar_path,'') <> '' then ja else jq end;
  foreach k in array g_avatar loop res := jsonb_set(res, array[k], lado->k); end loop;

  -- El consentimiento de WhatsApp sigue al teléfono que queda
  tel_q := right(regexp_replace(coalesce(q.telefono,''), '\D', '', 'g'), 8);
  tel_a := right(regexp_replace(coalesce(a.telefono,''), '\D', '', 'g'), 8);
  if tel_q = tel_a then
    lado := case when not q.whatsapp_opt_in and a.whatsapp_opt_in then ja else jq end;
  elsif right(regexp_replace(coalesce(res->>'telefono',''), '\D', '', 'g'), 8) = tel_a then
    lado := ja;
  else
    lado := jq;
  end if;
  foreach k in array g_wa loop res := jsonb_set(res, array[k], lado->k); end loop;

  res := jsonb_set(res, '{activo}', to_jsonb(q.activo or a.activo));
  res := jsonb_set(res, '{created_at}', to_jsonb(least(q.created_at, a.created_at)));
  res := jsonb_set(res, '{fecha_inicio_tratamiento}', coalesce(to_jsonb(least(q.fecha_inicio_tratamiento, a.fecha_inicio_tratamiento)), 'null'::jsonb));

  -- Choques: se conserva lo de la ficha que queda y lo otro va a la copia
  for r in select * from (values
      ('habitos_generales',   'true'),
      ('distribucion_macros', 'true'),
      ('habitos_comidas',     'k.comida = t.comida'),
      ('menu_semanal',        'k.semana_inicio = t.semana_inicio and k.dia = t.dia and k.comida = t.comida'),
      ('portal_registros',    '(t.plan_comida_id is not null and k.plan_comida_id = t.plan_comida_id and k.fecha_local = t.fecha_local) or (t.plan_comida_id is null and k.plan_comida_id is null and t.tipo_comida <> ''Colación'' and k.tipo_comida = t.tipo_comida and k.fecha_local = t.fecha_local)')
    ) as x(tabla, igual)
  loop
    execute format('with d as (delete from public.%I t where t.paciente_id = $1 and exists (select 1 from public.%I k where k.paciente_id = $2 and (%s)) returning t.*) select jsonb_agg(to_jsonb(d)) from d', r.tabla, r.tabla, r.igual)
      into v_rows using p_absorbido_id, p_queda_id;
    if v_rows is not null then v_desc := v_desc || jsonb_build_object(r.tabla, v_rows); end if;
  end loop;

  -- Portal: un solo acceso; se prefiere el de la ficha que queda, salvo que solo el otro esté activo
  if exists (select 1 from paciente_accesos where paciente_id = p_queda_id)
     and exists (select 1 from paciente_accesos where paciente_id = p_absorbido_id) then
    if exists (select 1 from paciente_accesos where paciente_id = p_absorbido_id and estado = 'activo')
       and not exists (select 1 from paciente_accesos where paciente_id = p_queda_id and estado = 'activo') then
      with d as (delete from paciente_accesos where paciente_id = p_queda_id returning *) select jsonb_agg(to_jsonb(d)) into v_rows from d;
    else
      with d as (delete from paciente_accesos where paciente_id = p_absorbido_id returning *) select jsonb_agg(to_jsonb(d)) into v_rows from d;
    end if;
    v_desc := v_desc || jsonb_build_object('paciente_accesos', v_rows);
  end if;

  -- Un solo link público de antropometría activo
  if exists (select 1 from antropometria_compartidos where paciente_id = p_queda_id and revocado_en is null) then
    with u as (update antropometria_compartidos set revocado_en = now() where paciente_id = p_absorbido_id and revocado_en is null returning id)
      select jsonb_agg(id) into v_rows from u;
    if v_rows is not null then v_desc := v_desc || jsonb_build_object('antropometria_links_revocados', v_rows); end if;
  end if;

  -- Un solo plan alimentario activo
  if exists (select 1 from planes_alimentarios where paciente_id = p_queda_id and estado = 'activo') then
    with u as (update planes_alimentarios set estado = 'pasado' where paciente_id = p_absorbido_id and estado = 'activo' returning id)
      select jsonb_agg(id) into v_rows from u;
    if v_rows is not null then v_desc := v_desc || jsonb_build_object('planes_pasados_a_anteriores', v_rows); end if;
  end if;

  -- Mueve todo lo que referencia a la ficha absorbida (incluye tablas futuras con FK)
  for r in
    select n.nspname as esquema, cl.relname as tabla, att.attname as columna,
           exists (select 1 from pg_attribute i where i.attrelid = cl.oid and i.attname = 'id' and not i.attisdropped) as tiene_id
    from pg_constraint c
    join pg_class cl on cl.oid = c.conrelid
    join pg_namespace n on n.oid = cl.relnamespace
    join pg_attribute att on att.attrelid = c.conrelid and att.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'public.pacientes'::regclass and cl.relname <> 'pacientes_fusiones'
  loop
    cond := case when r.tiene_id then 'to_jsonb(u.id)' else 'to_jsonb(u.*)' end;
    execute format('with u as (update %I.%I set %I = $1 where %I = $2 returning *) select count(*), jsonb_agg(%s) from u', r.esquema, r.tabla, r.columna, r.columna, cond)
      into v_n, v_rows using p_queda_id, p_absorbido_id;
    if v_n > 0 then
      v_movidos := v_movidos || jsonb_build_object(r.tabla, v_rows);
      v_conteos := v_conteos || jsonb_build_object(r.tabla, v_n);
    end if;
  end loop;

  insert into pacientes_fusiones (terapeuta_id, paciente_queda_id, paciente_absorbido_id, ficha_queda_antes, ficha_absorbida, movidos, descartados)
  values (p_terapeuta_id, p_queda_id, p_absorbido_id, jq, ja, v_movidos, v_desc)
  returning id into v_fusion;

  -- Primero se borra la absorbida: libera su lugar del límite del plan y su enpeso_id
  delete from pacientes where id = p_absorbido_id;

  select string_agg(quote_ident(attname), ', ' order by attnum) into v_cols
    from pg_attribute
   where attrelid = 'public.pacientes'::regclass and attnum > 0 and not attisdropped and attgenerated = ''
     and attname not in ('id','terapeuta_id','updated_at');
  execute format('update public.pacientes p set (%s) = (select %s from jsonb_populate_record(null::public.pacientes, $1)) where p.id = $2', v_cols, v_cols)
    using res, p_queda_id;

  return jsonb_build_object('fusion_id', v_fusion, 'paciente_id', p_queda_id, 'movidos', v_conteos);
end
$fn$;

revoke all on function public.unificar_pacientes(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.unificar_pacientes(uuid, uuid, uuid, jsonb) to service_role;

-- Cantidad de registros por tabla de una ficha (para comparar y previsualizar)
create or replace function public.resumen_ficha_paciente(p_terapeuta_id uuid, p_paciente_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public
as $fn$
declare r record; v_n bigint; res jsonb := '{}'::jsonb;
begin
  if not exists (select 1 from pacientes where id = p_paciente_id and terapeuta_id = p_terapeuta_id) then
    raise exception 'fusion_ficha_no_encontrada';
  end if;
  for r in
    select n.nspname as esquema, cl.relname as tabla, att.attname as columna
    from pg_constraint c
    join pg_class cl on cl.oid = c.conrelid
    join pg_namespace n on n.oid = cl.relnamespace
    join pg_attribute att on att.attrelid = c.conrelid and att.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'public.pacientes'::regclass and cl.relname <> 'pacientes_fusiones'
  loop
    execute format('select count(*) from %I.%I where %I = $1', r.esquema, r.tabla, r.columna) into v_n using p_paciente_id;
    if v_n > 0 then res := res || jsonb_build_object(r.tabla, v_n); end if;
  end loop;
  return res;
end
$fn$;

revoke all on function public.resumen_ficha_paciente(uuid, uuid) from public, anon, authenticated;
grant execute on function public.resumen_ficha_paciente(uuid, uuid) to service_role;
