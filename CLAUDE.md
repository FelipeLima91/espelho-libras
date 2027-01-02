# Espelho de Sinais

Reconhecimento de sinais de Libras no navegador, base de um jogo educativo. Vite, TypeScript estrito, sem framework.

## Comandos

- `npm run dev`: servidor local (copia o MediaPipe para `public/mediapipe/` antes)
- `npm test`: testes do núcleo
- `npm run build`: checagem de tipos e build. Rode junto com os testes antes de concluir uma mudança.

## Arquitetura

- `src/core.ts`: normalização, medidas e comparação. Puro: sem DOM e sem MediaPipe.
- `src/achar.ts`: acha sinais do aparelho dentro de um vídeo longo (tela Achar sinais em vídeo longo). Cada gravação desliza pelo vídeo; a pessoa confirma cada trecho, que vira uma gravação. Puro. `LIMITE` é folgado de propósito.
- `src/mapas.ts`: lê JSON de pontos do MediaPipe feito por outros programas (tela Anexar mapas) e converte para o formato do app. Puro. Precisa do corpo, não só das mãos. Pessoa do arquivo vira código sorteado. Formato desconhecido: a tela mostra a estrutura, sem valores, para adaptar o leitor.
- `src/rastreador.ts`: carrega o MediaPipe Holistic (script global, não é módulo ES). `refazer` joga fora e cria outro.
- `src/banco.ts`: IndexedDB, exportação e importação. Na importação, repetida é a gravação com os mesmos pontos, não com o mesmo `id`. Se a repetida trouxer o rosto que faltava, ele é completado.
- `src/nuvem.ts`: conta, envio opcional ao Supabase e Baixar do banco (gravações do app e as linhas de base com `no_app`: todo o Signbank e 5 por sinal da MINDS, porque a MINDS e a UECE inteiras são grandes demais para o celular). Ao abrir, o app completa sozinho o rosto que faltar. A tela inicial avisa quantas gravações ainda não foram enviadas (`faltaEnviar`); sem internet, não mostra nada. Tabelas e regras de acesso em `supabase/migrations/`.
- `src/desenho.ts`: esqueleto no canvas.
- `teste.html`, `src/teste.ts` e `src/contagem.ts`: teste guiado que compara o rastreador atual com o novo (`@mediapipe/tasks-vision`) nas mesmas imagens, com a câmera em duas alturas. Não guarda nem envia nada. O modelo novo é baixado e conferido por `scripts/copiar-mediapipe.mjs`.
- `treino/`: extrai pontos de pastas de vídeos, junta com as exportações do app, mede com cada pessoa de fora e exporta o modelo. Hoje o app não usa modelo treinado: o Felipe pediu para tirar a opção 20 sinais treinados de Adivinhar e pôr esses sinais na lista, como os outros. O leitor está no commit fb47ff8. Passo a passo em `treino/LEIA-ME.md`. Os dados ficam em `treino/dados/`, fora do git.
- `src/temas.ts`: palavras das sessões de gravação. Só a palavra em português, nunca a descrição do sinal. O tema Completar o que falta não está aqui: `main.ts` monta com os sinais gravados com a câmera que têm menos de 3 gravações, 15 por sessão, e pede só as vezes que faltam.
- `src/main.ts`: interface. Abre no login; o app só aparece com conta aberta. Tela inicial com um botão para cada função, e cada função na sua própria tela (`TELAS`, endereço `#/sinal`), com título, Voltar sempre visível e um botão principal. Não volte a juntar funções com abas ou menus: o Felipe se perdeu na navegação. A câmera liga pelo botão principal, só aparece ligada e desliga ao sair da tela. O boneco é desenhado sobre o quadro em que foi visto, não sobre o vídeo ao vivo: o rastreio roda a umas 13 imagens por segundo e, ao vivo, o boneco ficava para trás. O botão Resetar, em cima do vídeo, reabre a câmera e refaz o rastreador; o app faz isso sozinho se o rastreio parar, se a câmera for tirada ou se o celular tirar a placa de vídeo. Gravação interrompida por isso ou por sair do app não é guardada. Depois de Gravar um sinal, a janela Guardado cresce a partir do botão e repete o que foi gravado; sem movimento para quem pediu menos animação no aparelho. Para escolher um sinal entre muitos, use `procurar()` (escrever e ver os resultados), nunca uma lista para rolar. Busca sem resultado sempre oferece adicionar ou gravar o sinal.

Fluxo: câmera ou vídeo > `lerQuadro` > `normalizar` > `avaliar`.

## Como a comparação funciona

- Origem no meio dos ombros; 1000 = largura dos ombros. Mudar isso, ou a lista de pontos, quebra as gravações existentes: suba `versao` no JSON e escreva a migração.
- `d` e `e` são a mão direita e a esquerda da pessoa, não da tela.
- A mão parada embaixo não conta como usada se a outra faz o sinal (`REPOUSO`, ajustado com 16 gravações reais). O começo e o fim em que nenhuma mão subiu são cortados (`ESPERA_Y`) só na hora de comparar; a gravação fica inteira.
- Cada mão é avaliada sozinha e pesa pelo quanto foi vista. Se a câmera só viu uma das mãos de um sinal de duas, no modelo ou na tentativa, essa mão basta. Por isso o app não cobra a segunda mão: `maos` só informa.
- `perdeuMaos` avisa quando nenhuma das mãos aparece bem. Em Gravar um sinal, a pessoa escolhe entre gravar de novo e guardar; em Repetir um sinal, a tentativa não conta como erro.
- Em Repetir, `acertou` pede a nota mínima e aceita outro sinal até `FOLGA` pontos na frente. Jeito diferente do modelo não é chamado de erro: a pessoa pode guardar a tentativa como gravação do sinal. `formas` separa os jeitos de fazer o mesmo sinal, e Ver outra forma troca o modelo. O sinal é sorteado ao abrir e em Próximo sinal, e só repete depois que todos saírem: a tela já ficou presa no primeiro da lista.
- DTW alinha ritmos diferentes. Depois sai uma nota para cada parâmetro da Libras: configuração (`cfg`), orientação (`ori`), local (`loc`), movimento (`mov`) e expressão (`exp`).
- `adivinhar` ordena os sinais do aparelho pela nota, sem saber qual a pessoa quis fazer. A nota não separa sinal conhecido de desconhecido (testado com 25 gravações), então a tela diz "Acho que é" e pergunta. A resposta guarda a gravação com o nome confirmado. Sinal que o app não tinha como conhecer não entra no placar.
- `total` mistura a média e o pior parâmetro, porque um parâmetro errado já muda o sinal.
- `exp` é experimental e não entra em `total`. É a pior entre a média do rosto e o sorriso (largura e cantos da boca). `TOLERANCIA.boca` e `SORRISO_CLARO` vêm de 18 gravações reais de uma pessoa; só o sorriso foi testado, sobrancelhas ainda não.
- `TOLERANCIA` foi ajustada com dados sintéticos, menos `boca`. Só mude com base em gravações reais e registre o motivo no commit.

## Pessoa e fonte

- Cada gravação guarda `pessoa`, um código sorteado no aparelho (`p` e 8 caracteres). Nunca guarde nome, apelido ou iniciais: o banco recusa. O código só serve para testar com pessoas que o modelo nunca viu. Guarda também `fonte`: `nossa`, `livre` (licença permite vender) ou `pesquisa` (só estudo). As antigas não têm `pessoa`. A tela não pergunta a fonte: o Felipe decidiu que tudo o que entra pelo app (câmera, vídeo e mapa) é `nossa`. Bases de outros autores entram só pelo banco, com `base` e a licença.
- No banco, a tabela `gravacoes` tem tudo. `base` vazia é do app; `minds`, `uece` e `signbank` são bases de estudo, com créditos e licenças em `bases`. O Signbank (CC BY-NC-SA) é `pesquisa`: nunca em produto vendido, e sem os sinais pessoais (nomes de gente). O app só envia e apaga linhas com `base` vazia. Os créditos do Signbank e da MINDS (CC BY 4.0) têm de aparecer na tela Todos os sinais.
- As 100 gravações da MINDS que vão para o app são de 5 pessoas por sinal, as mais parecidas com as das outras pessoas. Em pessoas fora da escolha, contra tudo o que há no aparelho, acertou 191 de 231 de primeira; com 3 por sinal, 184, e com 6, 193. Os sinais do Felipe não pioraram (83 de 98).
- Modelo que vai para produto vendido só usa `nossa` e `livre`. `treino/treinar.py` já separa.
- Não misture a mesma pessoa no treino e no teste: o acerto sai maior do que é.

## Regras

- Nunca salvar nem enviar vídeo ou imagem. Só pontos.
- Nunca versionar gravações de pessoas.
- Os pontos só vão para o banco quando a pessoa toca em Enviar. Toda tabela tem RLS. A chave secreta do Supabase nunca entra no código.
- Nada depende de som. Todo aviso é visual, com texto e não só cor.
- Interface em português simples, acessível por teclado, WCAG 2.1 AA. Não usar travessões nos textos.
- Uma palavra pode ter mais de um sinal (variação regional), e duas palavras podem ter o mesmo sinal. Nenhum dos casos é erro da pessoa. `gato`, `lobo` e `cobra` têm duas formas nas gravações do Felipe, e ele confirmou que todas estão certas: não apague nem trate uma delas como erro. `por favor` e `com licença` são o mesmo sinal para o Felipe, mas ficam como palavras separadas, porque outra pessoa pode fazer diferente: não junte as gravações. Ao medir acertos, trocar uma pela outra só é erro para quem faz sinais diferentes.
- O Signbank numera os sinais diferentes da mesma palavra (`quem-2`, `quem-3`). `palavraDe` junta todos como formas de `quem` só na memória: no aparelho e no banco o nome original não muda.
- Não inventar nem descrever sinais de Libras. Os sinais vêm de gravações de pessoas surdas fluentes.
- A concepção do jogo é do Felipe. Ofereça ideias, mas não decida mecânica, personagem ou conteúdo sem perguntar.

## Limites conhecidos

- Reconhece sinais isolados. Em vídeo longo, só procura sinais que já conhece: não lê a frase. Em frases de uma base de estudo, com 5 pessoas e 14 palavras, separou a frase que tem a palavra da que não tem em 85% dos pares.
- O rastreio falha com pouca luz, mãos cruzadas ou mão na frente do rosto.
- `@mediapipe/holistic` é o pacote antigo do Google, usado porque já traz os modelos. O atual é `@mediapipe/tasks-vision`; trocar exige conferir os índices dos pontos.
