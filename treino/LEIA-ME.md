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
5. **Exportar:** `python treino/treinar.py exportar cumprimentos`. Gera os dois arquivos que `src/treinado.ts` lê.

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

## Bases de estudo no Supabase

A pasta privada `bases-de-estudo` (Storage) guarda só pontos, separada da tabela `gravacoes`. O app não lê essa pasta.

- `uece-v4-.../`: LIBRAS-EQT-UECE v4, 5.335 gravações, 178 palavras e frases, 5 pessoas. Licença CC BY-NC 4.0: só estudo, nunca em produto vendido. Créditos e como juntar as duas partes estão no `LEIA-ME.txt` da pasta.
- O arquivo traz os pontos brutos (`brutos`), um JSON por linha. A proporção 16:9 e os 30 quadros por segundo são suposições.
