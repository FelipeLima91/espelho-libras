/** Teste guiado: o app de hoje e a versão nova olham as mesmas imagens, com a câmera em duas alturas. Nada é guardado nem enviado. */
import './style.css';
import './teste.css';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { concluir, contarMaos, resumir, type Marco2D, type Resultado4 } from './contagem';
import { carregar, VIDEO_IDEAL } from './rastreador';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const botao = (id: string) => el<HTMLButtonElement>(id);
const video = el<HTMLVideoElement>('video');
const BASE = new URL(`${import.meta.env.BASE_URL}mediapipe/novo`, document.baseURI).href;
const CONTAGEM_S = 5, DESCANSO_S = 3, SINAL_MS = 5000;
/** Imagens mínimas por altura para o resultado valer. */
const MINIMO = 10;

const ETAPAS = [
  { altura: 'normal', titulo: 'Celular na altura do peito', como: 'Apoie o celular e afaste até ver os ombros e as mãos.', celular: 'translate(18 62)' },
  { altura: 'alto', titulo: 'Celular acima dos olhos', como: 'Incline para baixo, apontando para as mãos.', celular: 'translate(20 18) rotate(35)' },
] as const;
const NOMES = { normal: 'Altura do peito', alto: 'Acima dos olhos', hoje: 'App de hoje', novo: 'Versão nova' } as const;

type Medida = { maos: number; ms: number };
/** Cópia da imagem na memória, para os dois verem a mesma coisa. É trocada a cada quadro. */
const quadro = document.createElement('canvas');
let fluxo: MediaStream | null = null;
let novo: HandLandmarker | null = null;
let atual: Marco2D[][] = [];
let medidas: { hoje: Medida[]; novo: Medida[] } | null = null;
let etapa = 0, esperadas = 2, rodada = 0;
let modoNovo: 'GPU' | 'CPU' = 'CPU';
const resultado: Resultado4 = { normal: { hoje: 0, novo: 0 }, alto: { hoje: 0, novo: 0 } };

const espera = (ms: number) => new Promise(ok => setTimeout(ok, ms));
const msgErro = (e: unknown) => e instanceof Error ? e.message : String(e);
function avisar(t: string, erro = false) { el('aviso').textContent = t; el('aviso').className = erro ? 'erro' : ''; }

/** Mostra uma tela por vez e leva o foco para o título dela. */
function mostrar(tela: 'inicio' | 'fazer' | 'fim') {
  for (const t of ['inicio', 'fazer', 'fim']) el(t).hidden = t !== tela;
  scrollTo(0, 0);
  el({ inicio: 'tInicio', fazer: 'tFazer', fim: 'tFim' }[tela]).focus({ preventScroll: true });
}

const carregarAtual = () => carregar(r => { atual = [r.rightHandLandmarks, r.leftHandLandmarks].filter(m => m !== undefined && m !== null); });
async function carregarNovo() {
  const arquivos = await FilesetResolver.forVisionTasks(BASE);
  // O pacote novo lê a variável global Module, que o rastreador atual já ocupa. Fica livre só durante a carga.
  const g = globalThis as { Module?: unknown }, doAtual = g.Module;
  g.Module = undefined;
  try {
    // Tenta GPU primeiro para aproveitar o aparelho; se falhar, cai para CPU.
    const criar = (delegate: 'GPU' | 'CPU') => HandLandmarker.createFromOptions(arquivos, {
      baseOptions: { modelAssetPath: `${BASE}/hand_landmarker.task`, delegate },
      runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try {
      const m = await criar('GPU');
      modoNovo = 'GPU';
      return m;
    } catch {
      const m = await criar('CPU');
      modoNovo = 'CPU';
      return m;
    }
  } finally { g.Module = doAtual; }
}

async function rastrear() {
  const h = await carregarAtual();
  let ultimoTempo = -1;
  while (fluxo && novo) {
    if (video.readyState >= 2 && video.videoWidth && video.currentTime !== ultimoTempo) {
      ultimoTempo = video.currentTime;
      if (quadro.width !== video.videoWidth || quadro.height !== video.videoHeight) { quadro.width = video.videoWidth; quadro.height = video.videoHeight; }
      quadro.getContext('2d')!.drawImage(video, 0, 0);
      const m = medidas;
      try {
        const t0 = performance.now();
        atual = [];
        await h.send({ image: quadro });
        const t1 = performance.now();
        const vistas = novo.detectForVideo(quadro, t1).landmarks;
        // Só vale a imagem que começou e terminou dentro do mesmo sinal.
        if (m && m === medidas) {
          m.hoje.push({ maos: contarMaos(atual), ms: t1 - t0 });
          m.novo.push({ maos: contarMaos(vistas), ms: performance.now() - t1 });
        }
      } catch (e) { voltarAoInicio(`O teste parou: ${msgErro(e)}`, true); }
    }
    await new Promise(requestAnimationFrame);
  }
}

function desligar() {
  rodada++;
  medidas = null;
  fluxo?.getTracks().forEach(t => t.stop());
  fluxo = null;
  video.srcObject = null;
  quadro.width = quadro.height = 0;
  limparVisor();
}
function limparVisor() {
  el('fazer').classList.remove('rodando', 'valendo');
  el('numero').textContent = el('faixa').textContent = '';
  el('tempo').style.width = '0';
}
function voltarAoInicio(t = '', erro = false) { desligar(); avisar(t, erro); mostrar('inicio'); }

video.addEventListener('resize', () => {
  if (video.videoWidth) el('visor').style.setProperty('--formato', String(video.videoWidth / video.videoHeight));
});

el<HTMLFormElement>('fInicio').onsubmit = async e => {
  e.preventDefault();
  esperadas = Number(document.querySelector<HTMLInputElement>('input[name=maos]:checked')!.value);
  botao('btComecar').disabled = true;
  botao('btComecar').textContent = 'Preparando';
  avisar('Na primeira vez pode demorar um pouco.');
  try {
    // A câmera vem primeiro: o celular só pede permissão logo depois do toque.
    fluxo = await navigator.mediaDevices.getUserMedia({ video: VIDEO_IDEAL, audio: false });
    video.srcObject = fluxo;
    await carregarAtual();
    novo ??= await carregarNovo();
    etapa = 0;
    avisar('');
    abrirEtapa();
    await video.play();
    void rastrear();
  } catch (erro) {
    voltarAoInicio(erro instanceof DOMException && erro.name === 'NotAllowedError' ? 'A câmera foi bloqueada. Libere o acesso no navegador e tente de novo.' : `Não consegui começar: ${msgErro(erro)}`, true);
  }
  botao('btComecar').disabled = false;
  botao('btComecar').textContent = 'Começar';
};

function abrirEtapa() {
  const e = ETAPAS[etapa];
  limparVisor();
  el('etapa').textContent = `Passo ${etapa + 1} de ${ETAPAS.length}`;
  el('tFazer').textContent = e.titulo;
  el('como').textContent = e.como;
  document.getElementById('celular')!.setAttribute('transform', e.celular);
  mostrar('fazer');
}

/** Contagem grande na tela. Devolve false se a pessoa cancelou. */
async function contar(segundos: number, texto: string, minha: number): Promise<boolean> {
  el('faixa').textContent = texto;
  for (let n = segundos; n > 0; n--) {
    el('numero').textContent = String(n);
    await espera(1000);
    if (minha !== rodada) return false;
  }
  el('numero').textContent = '';
  return true;
}

botao('btFazer').onclick = async () => {
  const minha = ++rodada, soma = { hoje: [] as Medida[], novo: [] as Medida[] };
  el('fazer').classList.add('rodando');
  scrollTo(0, 0);
  botao('btParar').focus({ preventScroll: true });
  // Duas vezes seguidas, para a pessoa não precisar voltar até o celular.
  for (const vez of [1, 2]) {
    if (!await contar(vez === 1 ? CONTAGEM_S : DESCANSO_S, vez === 1 ? 'Mãos na posição' : 'Mais uma vez', minha)) return;
    el('fazer').classList.add('valendo');
    el('faixa').textContent = 'Repita o sinal';
    const m = medidas = { hoje: [] as Medida[], novo: [] as Medida[] }, t0 = performance.now();
    for (let t = 0; t < SINAL_MS; t = performance.now() - t0) {
      el('tempo').style.width = `${100 * t / SINAL_MS}%`;
      await espera(50);
      if (minha !== rodada) return;
    }
    medidas = null;
    el('fazer').classList.remove('valendo');
    el('tempo').style.width = '0';
    soma.hoje.push(...m.hoje);
    soma.novo.push(...m.novo);
  }
  if (soma.hoje.length < MINIMO) { voltarAoInicio('O celular ficou lento e viu poucas imagens. Feche outros apps e tente de novo.', true); return; }
  resultado[ETAPAS[etapa].altura] = { hoje: resumir(soma.hoje, esperadas).todas, novo: resumir(soma.novo, esperadas).todas };
  if (++etapa < ETAPAS.length) abrirEtapa(); else terminar();
};
botao('btParar').onclick = () => voltarAoInicio('Teste cancelado.');

const nomeDoSinal = () => el<HTMLInputElement>('sinal').value.trim();
function terminar() {
  desligar();
  const c = concluir(resultado);
  el('resumoSinal').textContent = `Sinal: ${nomeDoSinal()}, ${esperadas === 1 ? '1 mão' : '2 mãos'}`;
  el('tFim').textContent = c.titulo;
  el('explicacao').textContent = c.texto;
  el('copiado').textContent = '';
  el('barras').replaceChildren(...(['normal', 'alto'] as const).map(altura => {
    const g = document.createElement('div'), h = document.createElement('h3');
    g.className = 'grupo';
    h.textContent = NOMES[altura];
    g.append(h);
    for (const versao of ['hoje', 'novo'] as const) {
      const linha = document.createElement('div'), pct = resultado[altura][versao];
      const melhor = pct >= 50 && c.melhor[0] === altura && c.melhor[1] === versao;
      linha.className = `barra${melhor ? ' melhor' : ''}`;
      linha.innerHTML = `<span>${NOMES[versao]}</span><span class="trilho"><i style="width:${pct}%"></i></span><b>${melhor ? '✓ ' : ''}${pct}%</b>`;
      g.append(linha);
    }
    return g;
  }));
  mostrar('fim');
}

botao('btCopiar').onclick = async () => {
  const r = resultado, linha = (a: 'normal' | 'alto') => `${NOMES[a]}: app de hoje ${r[a].hoje}%, versão nova (${modoNovo}) ${r[a].novo}%`;
  try {
    await navigator.clipboard.writeText(`Teste da câmera\n${el('resumoSinal').textContent}\n${linha('normal')}\n${linha('alto')}`);
    el('copiado').textContent = 'Copiado. Agora é só colar na conversa.';
  } catch { el('copiado').textContent = 'Não consegui copiar. Tire um print desta tela.'; }
};
botao('btDeNovo').onclick = () => voltarAoInicio();
