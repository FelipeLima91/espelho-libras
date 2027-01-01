-- Pasta privada para bases de estudo, só com pontos. Sem política de acesso: só o painel do Supabase abre.
insert into storage.buckets (id, name, public, file_size_limit) values ('bases-de-estudo', 'bases-de-estudo', false, 52428800);
