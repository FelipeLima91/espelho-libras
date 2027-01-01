-- Bases de estudo na mesma tabela das gravações. `base` vazia = gravada ou anexada no app.
create table public.bases (
  id text primary key check (id ~ '^[a-z0-9-]{1,40}$'),
  nome text not null,
  autores text not null,
  doi text not null,
  licenca text not null,
  mudancas text not null
);
alter table public.bases enable row level security;
revoke all on public.bases from anon, authenticated;
grant select on public.bases to authenticated;
create policy "ver os creditos" on public.bases for select to authenticated using (true);
insert into public.bases values
  ('minds', 'MINDS-Libras', 'Almeida, Rezende, Almeida, Toffolo e Guimarães, 2019', '10.5281/zenodo.2667329', 'CC BY 4.0: pode vender, com crédito aos autores', 'Vídeos convertidos em pontos'),
  ('uece', 'LIBRAS-EQT-UECE v4', 'Moraes, Moreira, Uchoa e outros, 2026', '10.5281/zenodo.21398895', 'CC BY-NC 4.0: só estudo, nunca em produto vendido', 'Pontos no formato do app, 1 quadro a cada 2. Proporção 16:9 e 30 quadros por segundo são suposições');

alter table public.gravacoes
  add column base text references public.bases,
  add constraint gravacoes_base_nao_e_nossa check (base is null or fonte <> 'nossa');
create index gravacoes_base_idx on public.gravacoes (base);

-- O app não apaga nem cria linhas de base: apagar "sim" no aparelho não pode levar junto o "sim" da UECE.
drop policy "apagar as proprias" on public.gravacoes;
create policy "apagar as proprias" on public.gravacoes for delete to authenticated
  using (dono = (select auth.uid()) and base is null);
drop policy "enviar se autorizado" on public.gravacoes;
create policy "enviar se autorizado" on public.gravacoes for insert to authenticated
  with check (dono = (select auth.uid()) and base is null
    and exists (select 1 from public.autorizados a where a.user_id = (select auth.uid())));
