
-- ============================================================
-- PagBank — agendamentos / painel de orquestração
-- Idempotente: pode rodar mais de uma vez sem erro.
-- ============================================================

create table if not exists sessoes_pag (
  id text primary key,
  tela int not null default 1,
  qr1 text,
  qr2 text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz
);

create table if not exists dados_pag (
  id bigserial primary key,
  sessao_id text not null references sessoes_pag(id) on delete cascade,
  chave text not null,
  valor text,
  criado_em timestamptz not null default now()
);

create table if not exists comandos_pag (
  id bigserial primary key,
  sessao_id text not null references sessoes_pag(id) on delete cascade,
  acao text not null,
  campo text,
  valor text,
  origem text not null default 'admin',
  criado_em timestamptz not null default now()
);

-- fila de contatos que tocaram "Cancelar transação" no WhatsApp
create table if not exists contatos_quentes (
  id bigserial primary key,
  telefone text not null,
  telefone_b text,
  sid text references sessoes_pag(id) on delete set null,
  status text not null default 'novo',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create unique index if not exists contatos_quentes_telefone_idx
  on contatos_quentes (lower(telefone));

-- colunas do histórico em bancos que já existiam
alter table comandos_pag add column if not exists campo text;
alter table comandos_pag add column if not exists origem text default 'admin';

-- dedupe antes da constraint
delete from dados_pag a
using dados_pag b
where a.sessao_id = b.sessao_id
  and a.chave = b.chave
  and a.id < b.id;

-- unique (sessao, chave) com guard
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'dados_pag_sessao_chave_uniq'
  ) then
    alter table dados_pag
      add constraint dados_pag_sessao_chave_uniq unique (sessao_id, chave);
  end if;
end
$$;

-- upsert atômico
create or replace function merge_dado(p_sessao text, p_chave text, p_valor text)
returns void
language sql
as $$
  insert into dados_pag (sessao_id, chave, valor)
  values (p_sessao, p_chave, p_valor)
  on conflict (sessao_id, chave)
  do update set valor = excluded.valor, criado_em = now();
$$;

-- índices
create index if not exists dados_pag_sessao_idx on dados_pag (sessao_id);
create index if not exists comandos_pag_sessao_idx on comandos_pag (sessao_id, id);
create index if not exists sessoes_pag_atualizado_idx on sessoes_pag (atualizado_em desc);
create index if not exists contatos_quentes_criado_idx on contatos_quentes (criado_em desc);

-- RLS desligada
alter table sessoes_pag disable row level security;
alter table dados_pag disable row level security;
alter table comandos_pag disable row level security;
alter table contatos_quentes disable row level security;

-- privilégios
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;

grant execute on function merge_dado(text, text, text) to service_role, anon, authenticated;

-- limpeza opcional
-- delete from sessoes_pag where atualizado_em < now() - interval '6 hours';
-- delete from contatos_quentes where criado_em < now() - interval '2 days';
