# Espelho de Sinais

Protótipo de reconhecimento de sinais de Libras para um jogo educativo. A câmera acompanha mãos, rosto e braços, salva só os pontos do movimento e compara a tentativa com um modelo gravado.

O vídeo nunca é salvo nem enviado. O rastreio roda no navegador. Os pontos só saem do aparelho se a pessoa tocar em **Enviar gravações**.

## Rodar

Precisa de Node 22 ou mais novo e do Chrome.

```bash
npm install
npm run dev
```

Abra o endereço que aparecer. A câmera só funciona em `localhost` ou HTTPS.

## No celular

A cada push na `main`, o app é publicado em https://felipelima91.github.io/espelho-libras/. As gravações ficam só no navegador do aparelho: envie ao banco ou exporte o JSON para não perder.

No plano gratuito do GitHub, o Pages só funciona com o repositório público. Se ele ficar privado, o site sai do ar e o Pages precisa ser ligado de novo em Settings > Pages > Source > GitHub Actions.

## Usar

Entre com e-mail e senha. As contas são criadas no painel do Supabase, em Authentication > Users.

Antes de gravar, confira **Quem faz os sinais?** e troque quando outra pessoa for gravar. Nenhum nome é guardado, só um código sorteado.

O app tem três páginas: **Gravar** (itens 1 a 4), **Praticar** (5 e 6) e **Todos os sinais** (7).

1. **Várias palavras:** escolha um tema. O app mostra cada palavra, grava 3 vezes e guarda sozinho. No fim, toque em Enviar ao banco. O botão **Enviar gravações** também aparece nas três páginas.
2. **Um sinal:** escreva o nome do sinal e grave pela câmera, 3 vezes ou mais. Em Sinais em vídeos, escolha um ou mais vídeos de até 15 segundos, com um sinal em cada um: o app guarda os pontos e descarta o vídeo.
3. **Achar em vídeo:** abra um vídeo de até 2 minutos. O app procura os sinais gravados no aparelho, mostra cada trecho em pontos e pergunta se acertou. O que você confirma vira gravação.
4. **Anexar mapas:** escolha arquivos JSON com pontos do MediaPipe (corpo e mãos). O app converte, mostra a animação, deixa corrigir os nomes dos sinais e guarda.
5. **Repetir um sinal:** escolha o sinal, veja o esqueleto e repita. A nota separa forma da mão, orientação, local, movimento e expressão.
6. **Adivinhar:** faça um sinal sem dizer qual e o app dá o palpite. Sua resposta guarda a gravação com o nome certo. A opção **20 sinais treinados** funciona sem gravar nada antes.
7. **Todos os sinais:** pesquise, toque em Ver para assistir ao sinal em pontos ou apague. Em **Banco e arquivos**, **Baixar do banco** traz o que falta no aparelho e **Exportar JSON** leva as gravações para outro computador ou para treinar um modelo.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Abre o app para desenvolvimento |
| `npm test` | Testa o núcleo de comparação |
| `npm run build` | Confere os tipos e gera `dist/` |

Para treinar o modelo, veja [treino/LEIA-ME.md](treino/LEIA-ME.md).

## Situação

Testado com sinais sintéticos e com dois gestos reais em vídeo. Ainda não foi calibrado com Libras nem com pessoas diferentes, então as notas são provisórias. Os próximos passos estão em [docs/proximos-passos.md](docs/proximos-passos.md).

## Privacidade

Pontos de rosto e mãos podem ser dados pessoais. Peça autorização a quem gravar e, no caso de crianças, aos responsáveis. O `.gitignore` bloqueia vídeos e exportações `sinais*.json`.

## Direitos

© 2026 Felipe Lima. Todos os direitos reservados. Não é permitido copiar nem usar sem autorização por escrito. Veja [LICENSE](LICENSE).

O modelo em `public/modelo/` foi treinado com a [MINDS-Libras](https://doi.org/10.5281/zenodo.2667329), de Sílvia G. M. Almeida, Tamires M. Rezende, Gabriela T. B. Almeida, Andreia C. R. Toffolo e Frederico G. Guimarães, licença [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.pt-br). Os vídeos foram convertidos em pontos e não fazem parte deste repositório.
