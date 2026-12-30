-- Quem pode usar o banco. So se altera pelo painel: o app apenas le a propria linha.
create table public.autorizados (
  user_id uuid primary key references auth.users on delete cascade,
  criado_em timestamptz not null default now()
);
alter table public.autorizados enable row level security;
revoke all on public.autorizados from anon, authenticated;
grant select on public.autorizados to authenticated;
create policy "ver a propria autorizacao" on public.autorizados
  for select to authenticated using (user_id = (select auth.uid()));

-- So pontos do movimento. Nunca video ou imagem.
create table public.gravacoes (
  dono uuid not null default auth.uid() references auth.users on delete cascade,
  id uuid not null,
  sinal text not null check (char_length(sinal) between 1 and 200),
  origem text not null check (origem in ('camera', 'video')),
  data date not null,
  versao smallint not null,
  quadros jsonb not null check (jsonb_typeof(quadros) = 'array' and octet_length(quadros::text) < 5000000),
  criado_em timestamptz not null default now(),
  primary key (dono, id)
);
alter table public.gravacoes enable row level security;
revoke all on public.gravacoes from anon, authenticated;
grant select, insert, delete on public.gravacoes to authenticated;
create policy "ler as proprias" on public.gravacoes for select to authenticated
  using (dono = (select auth.uid()));
create policy "apagar as proprias" on public.gravacoes for delete to authenticated
  using (dono = (select auth.uid()));
create policy "enviar se autorizado" on public.gravacoes for insert to authenticated
  with check (dono = (select auth.uid())
    and exists (select 1 from public.autorizados a where a.user_id = (select auth.uid())));
