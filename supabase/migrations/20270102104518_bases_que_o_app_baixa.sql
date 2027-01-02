-- Diz quais linhas de base o app baixa. As do app (base vazia) ele baixa sempre.
-- MINDS e UECE inteiras são grandes demais para o celular: da MINDS vão só 5 gravações por sinal.
alter table public.gravacoes add column no_app boolean not null default false;
update public.gravacoes set no_app = true where base = 'signbank';
-- A MINDS usa nomes de arquivo sem acento. Aqui o nome é o do sinal.
update public.gravacoes set sinal = 'maçã' where base = 'minds' and sinal = 'maca';
update public.gravacoes set sinal = 'américa' where base = 'minds' and sinal = 'america';
