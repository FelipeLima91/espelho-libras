-- O banco recusa nomes: aceita so o codigo sorteado pelo app.
alter table public.gravacoes
  drop constraint gravacoes_pessoa_check,
  add constraint gravacoes_pessoa_check check (pessoa ~ '^p[0-9a-f]{8}$');
