# Plano de captura e IA para Libras

Resumo técnico para evoluir o Espelho de Sinais sem inviabilizar o custo do jogo. As decisões de mecânica, personagem e conteúdo seguem com o Felipe.

## Custo de IA por abordagem

| Abordagem | Onde roda | Custo de servidor por uso | O que exige |
| --- | --- | --- | --- |
| DTW atual (comparação geométrica) | Navegador | Zero | 1 a 3 gravações por sinal |
| Classificador neural leve (TCN, BiGRU ou Transformer pequeno em ONNX/WebGPU/WASM) | Navegador | Zero (modelo pequeno, poucos MB) | Coleta própria dos pontos + um treino pontual (Colab/Kaggle gratuito ou GPU alugada por hora) |
| Tradução contínua estilo SL2T (Pixel 11) | Servidor com GPU | Alto (cobra por tempo de GPU e tráfego contínuo) | Dezenas de milhares de horas de Libras rotuladas + equipe de ML e infraestrutura dedicada |

Para um jogo educativo de sinais isolados, rodar tudo no aparelho mantém o custo de inferência zerado por jogador e preserva a privacidade (nenhum vídeo sai do aparelho).

## Fase 1: Melhorias de captura (feitas)

- Evitar quadros repetidos em telas de 60 a 120 Hz checando `video.currentTime` antes de enviar ao MediaPipe (`src/main.ts` e `src/teste.ts`).
- Guardar o tempo real do quadro antes da inferência em vez de `performance.now()` depois dela (`src/main.ts`).
- Pedir resolução ideal de 1280x960, em 4:3 para não cortar as laterais com o celular em pé (`VIDEO_IDEAL` em `src/rastreador.ts`), para dar mais nitidez aos dedos em câmeras frontais de ângulo aberto, com queda automática para o que o aparelho suportar.
- Pedir permissão da câmera antes de carregar o MediaPipe em `src/main.ts`, igual a `src/teste.ts`, para não perder o contexto do toque no celular.
- Tentar `delegate: 'GPU'` com queda automática para `'CPU'` em `src/teste.ts` e informar qual rodou no texto copiado.

## Fase 2: Validar o rastreador em aparelhos reais

- Rodar `teste.html` no celular com sinais de 1 e 2 mãos, incluindo mão horizontal, cruzada e perto do rosto.
- Comparar a taxa de detecção e o tempo por quadro entre `@mediapipe/holistic` e `@mediapipe/tasks-vision`.
- Se o rastreador novo vencer de forma clara, planejar a migração garantindo a compatibilidade dos pontos e índices salvos (subindo `versao` no JSON se mudar o formato).

## Fase 3: Ampliar dados reais e medidas de Libras

- Coletar gravações de pessoas fluentes em Libras pela aba Sessão, variando pessoa, iluminação e celular.
- Calibrar `TOLERANCIA` com base em gravações reais e registrar os números no commit.
- Avaliar movimento no eixo Z (profundidade) e marcações não manuais além do sorriso (sobrancelhas, abertura da boca e inclinação da cabeça), aproveitando os 56 pontos de rosto já salvos.

## Fase 4: Classificador neural leve no navegador

- Exportar as sequências de pontos do Supabase/JSON para um notebook de treino fora do app.
- Testar um classificador pequeno (ex.: rede convolucional temporal ou BiGRU) com entrada nos mesmos pontos normalizados e uma classe de rejeição ("desconhecido") para evitar palpites em sinais que o modelo não conhece.
- Converter para formato leve (ONNX Runtime Web ou LiteRT) e rodar 100% no aparelho, mantendo o DTW por parâmetro para explicar o feedback (forma, orientação, local, movimento e expressão).
