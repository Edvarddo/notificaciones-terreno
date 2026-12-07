-- Fixture from public production schema metadata. No real data, secrets or connection strings.
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth;
create function auth.role() returns text language sql stable as $$ select current_user::text $$;
grant usage on schema auth to anon,authenticated,service_role;
create sequence public.daily_access_codes_id_seq as bigint;
create table public."auditoria_acciones" (
  "id" bigint generated always as identity not null,
  "accion" text not null,
  "origen" text not null,
  "tabla_afectada" text not null,
  "registro_id" text,
  "id_notificacion" text,
  "rit" text,
  "anio" integer,
  "carga_id" uuid,
  "motivo" text,
  "actor_user_id" uuid,
  "actor_db" text,
  "datos_anteriores" jsonb,
  "fecha_accion" timestamp with time zone default now() not null,
  "actor_initials" character varying,
  "actor_email" character varying
);
create table public."cargas_terreno" (
  "id" uuid default gen_random_uuid() not null,
  "fecha_certificacion" date not null,
  "estado" text default 'activa'::text not null,
  "creada_en" timestamp with time zone default now() not null,
  "cerrada_en" timestamp with time zone,
  "user_id" uuid
);
create table public."daily_access_codes" (
  "id" bigint default nextval('daily_access_codes_id_seq'::regclass) not null,
  "code_date" date not null,
  "code_hash" text not null,
  "expires_at" timestamp with time zone not null,
  "created_at" timestamp with time zone default now() not null,
  "created_by" text default 'system'::text,
  "user_id" uuid
);
create table public."notificaciones_terreno" (
  "id" bigint generated always as identity not null,
  "id_notificacion" text,
  "fecha_certificacion" date not null,
  "hora" character(4) not null,
  "codigo" text not null,
  "observacion" text default '.'::text not null,
  "created_at" timestamp with time zone default now() not null,
  "es_no_urbana" boolean default false not null,
  "codigo_lote" text,
  "comentarios" text default ''::text,
  "es_rebajada" boolean default false,
  "rit" character varying(20) default NULL::character varying,
  "año" integer,
  "geolocalizacion_fuente" text,
  "latitud" double precision,
  "longitud" double precision,
  "carga_id" uuid
);
create table public."users" (
  "id" uuid default gen_random_uuid() not null,
  "initials" character varying(10) not null,
  "email" character varying(255) not null,
  "active" boolean default true not null,
  "created_at" timestamp with time zone default now() not null,
  "role" text default 'user'::text not null
);
alter table public."notificaciones_terreno" add constraint "notificaciones_terreno_carga_id_chk" CHECK (((carga_id IS NULL) OR ((carga_id)::text ~ '^[0-9a-fA-F-]{36}$'::text)));
alter table public."notificaciones_terreno" add constraint "notificaciones_terreno_id_fecha_unique" UNIQUE (id_notificacion, fecha_certificacion);
alter table public."notificaciones_terreno" add constraint "notificaciones_terreno_pkey" PRIMARY KEY (id);
alter table public."cargas_terreno" add constraint "cargas_terreno_estado_check" CHECK ((estado = ANY (ARRAY['activa'::text, 'cerrada'::text])));
alter table public."cargas_terreno" add constraint "cargas_terreno_pkey" PRIMARY KEY (id);
alter table public."auditoria_acciones" add constraint "auditoria_accion_valida" CHECK ((accion = ANY (ARRAY['eliminar'::text, 'crear'::text, 'actualizar'::text])));
alter table public."auditoria_acciones" add constraint "auditoria_acciones_pkey" PRIMARY KEY (id);
alter table public."auditoria_acciones" add constraint "auditoria_origen_valido" CHECK ((origen = ANY (ARRAY['app'::text, 'supabase'::text, 'desconocido'::text])));
alter table public."daily_access_codes" add constraint "daily_access_codes_pkey" PRIMARY KEY (id);
alter table public."users" add constraint "users_email_key" UNIQUE (email);
alter table public."users" add constraint "users_initials_key" UNIQUE (initials);
alter table public."users" add constraint "users_pkey" PRIMARY KEY (id);
alter table public."users" add constraint "users_role_check" CHECK ((role = ANY (ARRAY['admin'::text, 'user'::text])));
alter table public."notificaciones_terreno" add constraint "notificaciones_terreno_carga_id_fk" FOREIGN KEY (carga_id) REFERENCES cargas_terreno(id) ON DELETE SET NULL;
alter table public."cargas_terreno" add constraint "cargas_terreno_user_id_fkey" FOREIGN KEY (user_id) REFERENCES users(id);
alter table public."daily_access_codes" add constraint "daily_access_codes_user_id_fkey" FOREIGN KEY (user_id) REFERENCES users(id);
CREATE INDEX cargas_terreno_fecha_estado_idx ON public.cargas_terreno USING btree (fecha_certificacion, estado, creada_en DESC);
CREATE UNIQUE INDEX cargas_terreno_activa_por_usuario_fecha ON public.cargas_terreno USING btree (fecha_certificacion, user_id) WHERE (estado = 'activa'::text);
CREATE INDEX daily_access_codes_code_date_idx ON public.daily_access_codes USING btree (code_date);
CREATE INDEX daily_access_codes_code_hash_idx ON public.daily_access_codes USING btree (code_hash);
alter sequence public.daily_access_codes_id_seq owned by public.daily_access_codes.id;
CREATE OR REPLACE FUNCTION public.auditar_eliminacion_notificacion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_origen text;
  v_motivo text;

  v_usuario_texto text;
  v_usuario_id uuid;

  v_initials varchar;
  v_email varchar;
begin
  /*
    Estos valores existirán cuando la eliminación sea realizada
    mediante la función RPC de la aplicación.
  */
  v_origen := nullif(
    current_setting('app.auditoria_origen', true),
    ''
  );

  v_motivo := nullif(
    current_setting('app.auditoria_motivo', true),
    ''
  );

  v_usuario_texto := nullif(
    current_setting('app.auditoria_usuario_id', true),
    ''
  );

  /*
    Convertimos el usuario a UUID únicamente cuando fue informado.
    En una eliminación directa desde el panel será NULL.
  */
  if v_usuario_texto is not null then
    begin
      v_usuario_id := v_usuario_texto::uuid;
    exception
      when invalid_text_representation then
        v_usuario_id := null;
    end;
  end if;

  /*
    Obtenemos iniciales y correo desde tu tabla public.users.
  */
  if v_usuario_id is not null then
    select
      u.initials,
      u.email
    into
      v_initials,
      v_email
    from public.users u
    where u.id = v_usuario_id;
  end if;

  /*
    Guardamos la auditoría antes de que desaparezca la información
    contenida en OLD.
  */
  insert into public.auditoria_acciones (
    accion,
    origen,
    tabla_afectada,
    registro_id,
    id_notificacion,
    rit,
    anio,
    carga_id,
    motivo,
    actor_user_id,
    actor_initials,
    actor_email,
    actor_db,
    datos_anteriores,
    fecha_accion
  )
  values (
    'eliminar',

    coalesce(
      v_origen,
      'supabase'
    ),

    TG_TABLE_SCHEMA || '.' || TG_TABLE_NAME,

    OLD.id::text,

    OLD.id_notificacion,

    OLD.rit,

    OLD."año",

    OLD.carga_id,

    coalesce(
      v_motivo,
      'Eliminación directa desde Supabase; motivo no informado'
    ),

    v_usuario_id,

    v_initials,

    v_email,

    current_user,

    to_jsonb(OLD),

    now()
  );

  return OLD;
end;
$function$;
CREATE OR REPLACE FUNCTION public.eliminar_notificacion_auditada(p_id bigint, p_motivo text, p_usuario_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_registro public.notificaciones_terreno%rowtype;
  v_usuario_existe boolean;
begin
  if p_id is null then
    raise exception 'Debe indicar el ID interno del registro';
  end if;

  if nullif(trim(p_motivo), '') is null then
    raise exception 'El motivo de eliminación es obligatorio';
  end if;

  if p_usuario_id is null then
    raise exception 'Debe indicar el usuario que realiza la eliminación';
  end if;

  select exists (
    select 1
    from public.users
    where id = p_usuario_id
      and active = true
  )
  into v_usuario_existe;

  if not v_usuario_existe then
    raise exception 'El usuario no existe o está inactivo';
  end if;

  /*
    Estos valores duran solamente durante esta transacción.
    El trigger podrá leerlos al producirse el DELETE.
  */
  perform set_config(
    'app.auditoria_origen',
    'app',
    true
  );

  perform set_config(
    'app.auditoria_motivo',
    trim(p_motivo),
    true
  );

  perform set_config(
    'app.auditoria_usuario_id',
    p_usuario_id::text,
    true
  );

  delete from public.notificaciones_terreno
  where id = p_id
  returning *
  into v_registro;

  if not found then
    raise exception 'No se encontró la notificación indicada';
  end if;

  return to_jsonb(v_registro);
end;
$function$;
CREATE TRIGGER trg_auditar_eliminacion_notificacion AFTER DELETE ON public.notificaciones_terreno FOR EACH ROW EXECUTE FUNCTION auditar_eliminacion_notificacion();
alter table public."notificaciones_terreno" enable row level security;
alter table public."cargas_terreno" enable row level security;
alter table public."auditoria_acciones" enable row level security;
alter table public."daily_access_codes" enable row level security;
alter table public."users" enable row level security;
create policy "allow update" on public."notificaciones_terreno" as PERMISSIVE for UPDATE to public using (true) with check (true);
create policy "allow_delete_public" on public."notificaciones_terreno" as PERMISSIVE for DELETE to public using (true);
create policy "allow_insert_public" on public."notificaciones_terreno" as PERMISSIVE for INSERT to public with check (true);
create policy "allow_select_public" on public."notificaciones_terreno" as PERMISSIVE for SELECT to public using (true);
create policy "authenticated_insert_cargas" on public."cargas_terreno" as PERMISSIVE for INSERT to public with check ((((auth.role() = 'authenticated'::text) OR (auth.role() = 'anon'::text)) AND (fecha_certificacion IS NOT NULL)));
create policy "authenticated_select_active_cargas" on public."cargas_terreno" as PERMISSIVE for SELECT to public using ((estado = 'activa'::text));
create policy "authenticated_select_closed_cargas" on public."cargas_terreno" as PERMISSIVE for SELECT to public using ((estado = 'cerrada'::text));
create policy "dac_delete_none" on public."daily_access_codes" as PERMISSIVE for DELETE to public using (false);
create policy "dac_insert_none" on public."daily_access_codes" as PERMISSIVE for INSERT to public with check (false);
create policy "dac_select_none" on public."daily_access_codes" as PERMISSIVE for SELECT to public using (false);
create policy "dac_update_none" on public."daily_access_codes" as PERMISSIVE for UPDATE to public using (false) with check (false);
create policy "public_read_users" on public."users" as PERMISSIVE for SELECT to public using (true);
grant INSERT on public."notificaciones_terreno" to anon;
grant SELECT on public."notificaciones_terreno" to anon;
grant UPDATE on public."notificaciones_terreno" to anon;
grant DELETE on public."notificaciones_terreno" to anon;
grant TRUNCATE on public."notificaciones_terreno" to anon;
grant REFERENCES on public."notificaciones_terreno" to anon;
grant TRIGGER on public."notificaciones_terreno" to anon;
grant INSERT on public."notificaciones_terreno" to authenticated;
grant SELECT on public."notificaciones_terreno" to authenticated;
grant UPDATE on public."notificaciones_terreno" to authenticated;
grant DELETE on public."notificaciones_terreno" to authenticated;
grant TRUNCATE on public."notificaciones_terreno" to authenticated;
grant REFERENCES on public."notificaciones_terreno" to authenticated;
grant TRIGGER on public."notificaciones_terreno" to authenticated;
grant INSERT on public."notificaciones_terreno" to service_role;
grant SELECT on public."notificaciones_terreno" to service_role;
grant UPDATE on public."notificaciones_terreno" to service_role;
grant DELETE on public."notificaciones_terreno" to service_role;
grant TRUNCATE on public."notificaciones_terreno" to service_role;
grant REFERENCES on public."notificaciones_terreno" to service_role;
grant TRIGGER on public."notificaciones_terreno" to service_role;
grant INSERT on public."cargas_terreno" to anon;
grant SELECT on public."cargas_terreno" to anon;
grant UPDATE on public."cargas_terreno" to anon;
grant DELETE on public."cargas_terreno" to anon;
grant TRUNCATE on public."cargas_terreno" to anon;
grant REFERENCES on public."cargas_terreno" to anon;
grant TRIGGER on public."cargas_terreno" to anon;
grant INSERT on public."cargas_terreno" to authenticated;
grant SELECT on public."cargas_terreno" to authenticated;
grant UPDATE on public."cargas_terreno" to authenticated;
grant DELETE on public."cargas_terreno" to authenticated;
grant TRUNCATE on public."cargas_terreno" to authenticated;
grant REFERENCES on public."cargas_terreno" to authenticated;
grant TRIGGER on public."cargas_terreno" to authenticated;
grant INSERT on public."cargas_terreno" to service_role;
grant SELECT on public."cargas_terreno" to service_role;
grant UPDATE on public."cargas_terreno" to service_role;
grant DELETE on public."cargas_terreno" to service_role;
grant TRUNCATE on public."cargas_terreno" to service_role;
grant REFERENCES on public."cargas_terreno" to service_role;
grant TRIGGER on public."cargas_terreno" to service_role;
grant INSERT on public."auditoria_acciones" to anon;
grant SELECT on public."auditoria_acciones" to anon;
grant UPDATE on public."auditoria_acciones" to anon;
grant DELETE on public."auditoria_acciones" to anon;
grant TRUNCATE on public."auditoria_acciones" to anon;
grant REFERENCES on public."auditoria_acciones" to anon;
grant TRIGGER on public."auditoria_acciones" to anon;
grant INSERT on public."auditoria_acciones" to authenticated;
grant SELECT on public."auditoria_acciones" to authenticated;
grant UPDATE on public."auditoria_acciones" to authenticated;
grant DELETE on public."auditoria_acciones" to authenticated;
grant TRUNCATE on public."auditoria_acciones" to authenticated;
grant REFERENCES on public."auditoria_acciones" to authenticated;
grant TRIGGER on public."auditoria_acciones" to authenticated;
grant INSERT on public."auditoria_acciones" to service_role;
grant SELECT on public."auditoria_acciones" to service_role;
grant UPDATE on public."auditoria_acciones" to service_role;
grant DELETE on public."auditoria_acciones" to service_role;
grant TRUNCATE on public."auditoria_acciones" to service_role;
grant REFERENCES on public."auditoria_acciones" to service_role;
grant TRIGGER on public."auditoria_acciones" to service_role;
grant INSERT on public."daily_access_codes" to anon;
grant SELECT on public."daily_access_codes" to anon;
grant UPDATE on public."daily_access_codes" to anon;
grant DELETE on public."daily_access_codes" to anon;
grant TRUNCATE on public."daily_access_codes" to anon;
grant REFERENCES on public."daily_access_codes" to anon;
grant TRIGGER on public."daily_access_codes" to anon;
grant INSERT on public."daily_access_codes" to authenticated;
grant SELECT on public."daily_access_codes" to authenticated;
grant UPDATE on public."daily_access_codes" to authenticated;
grant DELETE on public."daily_access_codes" to authenticated;
grant TRUNCATE on public."daily_access_codes" to authenticated;
grant REFERENCES on public."daily_access_codes" to authenticated;
grant TRIGGER on public."daily_access_codes" to authenticated;
grant INSERT on public."daily_access_codes" to service_role;
grant SELECT on public."daily_access_codes" to service_role;
grant UPDATE on public."daily_access_codes" to service_role;
grant DELETE on public."daily_access_codes" to service_role;
grant TRUNCATE on public."daily_access_codes" to service_role;
grant REFERENCES on public."daily_access_codes" to service_role;
grant TRIGGER on public."daily_access_codes" to service_role;
grant INSERT on public."users" to anon;
grant SELECT on public."users" to anon;
grant UPDATE on public."users" to anon;
grant DELETE on public."users" to anon;
grant TRUNCATE on public."users" to anon;
grant REFERENCES on public."users" to anon;
grant TRIGGER on public."users" to anon;
grant INSERT on public."users" to authenticated;
grant SELECT on public."users" to authenticated;
grant UPDATE on public."users" to authenticated;
grant DELETE on public."users" to authenticated;
grant TRUNCATE on public."users" to authenticated;
grant REFERENCES on public."users" to authenticated;
grant TRIGGER on public."users" to authenticated;
grant INSERT on public."users" to service_role;
grant SELECT on public."users" to service_role;
grant UPDATE on public."users" to service_role;
grant DELETE on public."users" to service_role;
grant TRUNCATE on public."users" to service_role;
grant REFERENCES on public."users" to service_role;
grant TRIGGER on public."users" to service_role;
grant usage,select on all sequences in schema public to service_role;
grant execute on function public.eliminar_notificacion_auditada(bigint,text,uuid) to service_role;
-- Supabase platform roles/gateway not reproduced; sequence permissions for service_role are fixture assumptions.

-- PostgreSQL 17 production ACL confirmed by read-only catalog query.
grant maintain on table public.notificaciones_terreno,public.cargas_terreno,public.users,public.daily_access_codes,public.auditoria_acciones to anon,authenticated,service_role;
grant usage,select,update on sequence public.notificaciones_terreno_id_seq,public.auditoria_acciones_id_seq,public.daily_access_codes_id_seq to anon,authenticated,service_role;
