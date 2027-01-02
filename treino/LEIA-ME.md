# Treinar o modelo

Transforma vídeos e gravações do app em pontos e treina o modelo pequeno que roda no navegador. Tudo fica em `treino/dados/`, que nunca vai para o GitHub.

## Preparar

Precisa de Python 3.12 e Node 22.18 ou mais novo.

```bash
python -m venv .venv && .venv/bin/pip install -r treino/requirements.txt
```

## Passo a passo

1. **Vídeos:** organize em pastas, um sinal por vídeo: `videos/bom dia/pessoa1/1.mp4`. Não use nomes de pessoas. Depois rode `python treino/extrair.py videos --fonte nossa`.
2. **Gravações do app:** toque em Exportar JSON e ponha o arquivo em `treino/dados/exportados/`.
3. **Juntar:** `node treino/preparar.ts`
4. **Medir:** `python treino/treinar.py medir`. Cada pessoa é testada sem ter entrado no treino.
5. **Exportar:** `python treino/treinar.py exportar cumprimentos`. Gera os dois arquivos do modelo. Hoje o app não usa modelo treinado: para voltar a usar, recupere `src/treinado.ts` e o teste dele do commit `fb47ff8`.

## De quem é o vídeo

| Fonte | Quando usar | Pode ir para o jogo vendido |
| --- | --- | --- |
| `nossa` | Gravado por nós, com autorização de quem aparece | Sim |
| `livre` | De outros, com licença que permite vender (ex.: CC BY). Mostre o crédito | Sim |
| `pesquisa` | De outros, sem essa licença | Não |

Sem `--pesquisa`, o treino ignora o que é só para estudo. Com ela, o nome do modelo precisa ter "pesquisa".

Ponto não é vídeo, mas também pode ser dado pessoal: jeito de mover, proporção do corpo e pontos do rosto podem ajudar a reconhecer alguém. Por isso vale pedir autorização também para os pontos e, com criança, ao responsável.

## Quantas pessoas

No teste com a MINDS-Libras, o modelo empatou com a comparação do app com 1 ou 2 pessoas por sinal e passou na frente com 4. Mais pessoas ajudam mais do que muitas repetições da mesma.

## Tudo em uma tabela no Supabase

As gravações do app e as bases de estudo ficam juntas em `gravacoes`. A coluna `base` diz de onde veio: vazia é do app, `minds` e `uece` são as bases. Créditos e licenças estão na tabela `bases`.

- `minds`: 1.156 gravações, 20 sinais, 12 pessoas. Pode ir para produto vendido, com crédito (`fonte` = `livre`). O app baixa 100 delas, 5 por sinal, marcadas com `no_app`.
- `uece`: 5.329 gravações, 175 palavras e frases, 5 pessoas. Só estudo (`fonte` = `pesquisa`).
- `signbank`: 424 gravações, 389 sinais, quase todos com um exemplo só, com rosto. 299 entraram pelo app sem dizer a base e foram marcadas depois: a ordem alfabética e as medidas do corpo batem com as outras 125, mas a origem não foi confirmada por quem enviou. Licença CC BY-NC-SA 4.0: só estudo (`fonte` = `pesquisa`). Três sinais pessoais, com nome de gente, ficaram de fora.
- Para o jogo, filtre sempre `fonte in ('nossa', 'livre')`.
- `no_app` diz quais linhas de base o app baixa: todo o Signbank e as 100 da MINDS.
- O app não apaga nem cria linhas de base: as regras de acesso só permitem mexer onde `base` está vazia.
- A pasta privada `bases-de-estudo` (Storage) tem a cópia da UECE antes da normalização.
