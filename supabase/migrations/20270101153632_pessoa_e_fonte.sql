-- Quem fez o sinal (apelido ou codigo, nunca nome completo). Sem isso nao da para testar com uma pessoa que o modelo nunca viu.
alter table public.gravacoes
  add column pessoa text check (char_length(pessoa) between 1 and 40),
  -- De onde veio: 'nossa' (gravada por nos), 'livre' (licenca permite vender, ex.: CC BY) ou 'pesquisa' (so estudo).
  add column fonte text not null default 'nossa' check (fonte in ('nossa', 'livre', 'pesquisa'));
