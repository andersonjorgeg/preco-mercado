-- Run once in Supabase: SQL Editor > New query > paste > Run.
create table compras (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  mercado text not null,
  cnpj text not null,
  endereco text,
  emitida_em timestamptz not null,
  chave text not null check (chave ~ '^\d{44}$'),
  total numeric(12,2) not null,
  descontos numeric(12,2) not null default 0,
  unique (user_id, chave)
);

create table itens (
  id bigint generated always as identity primary key,
  compra_id bigint not null references compras on delete cascade,
  codigo text not null,
  descricao text not null,
  quantidade numeric(12,3) not null,
  unidade text not null,
  valor_unit numeric(12,2) not null,
  valor_total numeric(12,2) not null
);
create index on itens (compra_id);

alter table compras enable row level security;
alter table itens enable row level security;

create policy "own compras" on compras for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own itens" on itens for all to authenticated
  using (exists (select 1 from compras c where c.id = compra_id and c.user_id = auth.uid()))
  with check (exists (select 1 from compras c where c.id = compra_id and c.user_id = auth.uid()));

grant select, insert, update, delete on compras, itens to authenticated;

-- Saves receipt and items in one transaction; runs as the caller, so RLS applies.
create function salvar_compra(nota jsonb) returns bigint
language plpgsql security invoker set search_path = public as $$
declare novo bigint;
begin
  insert into compras (mercado, cnpj, endereco, emitida_em, chave, total, descontos)
  select mercado, cnpj, endereco, emitida_em, chave, total, descontos
  from jsonb_populate_record(null::compras, nota)
  returning id into novo;

  insert into itens (compra_id, codigo, descricao, quantidade, unidade, valor_unit, valor_total)
  select novo, codigo, descricao, quantidade, unidade, valor_unit, valor_total
  from jsonb_populate_recordset(null::itens, nota->'itens');

  return novo;
end $$;

-- Prices the user looked up before shopping.
create table pesquisas (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  descricao text not null,
  mercado text not null check (btrim(mercado) <> ''),
  valor_unit numeric(12,2) not null check (valor_unit > 0),
  data date not null
);
alter table pesquisas enable row level security;
create policy "own pesquisas" on pesquisas for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on pesquisas to authenticated;
