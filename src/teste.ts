/** Página de teste: os dois rastreadores olham os mesmos quadros. Nada é guardado nem enviado. */
import './style.css';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { contarMaos, resumir, type Marco2D } from './contagem';
import { carregar } from './rastreador';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const btCam = el<HTMLButtonElement>('btCam'), btTestar = el<HTMLButtonElement>('btTestar');
const video = el<HTMLVideoElement>('video');
const DURACAO_MS = 5000;
const LINHAS = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 13, 17, 0], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const BASE = new URL(`${import.meta.env.BASE_URL}mediapipe/novo`, document.baseURI).href;

/** Cópia do quadro na memória, para os dois verem a mesma imagem. É trocada a cada quadro. */
const quadro = document.createElement('canvas');
let fluxo: MediaStream | null = null;
let novo: HandLandmarker | null = null;
let atual: Marco2D[][] = [];
let medidas: { atual: { maos: number; ms: number }[]; novo: { maos: number; ms: number }[] } | null = null;
let testes = 0;

const espera = (ms: number) => new Promise(ok => setTimeout(ok, ms));
function dizer(t: string, erro = false) { el('status').textContent = t; el('status').className = erro ? 'erro' : ''; }

const carregarAtual = () => carregar(r => { atual = [r.rightHandLandmarks, r.leftHandLandmarks].filter(m => m !== undefined && m !== null); });
async function carregarNovo() {
  const arquivos = await FilesetResolver.forVisionTasks(BASE);
  // O pacote novo lê a variável global Module, que o rastreador atual já ocupa. Fica livre só durante a carga.
  const g = globalThis as { Module?: unknown }, doAtual = g.Module;
  g.Module = undefined;
  try {
    // CPU: funciona igual em todos os aparelhos. Mesma confiança mínima do rastreador atual.
    return await HandLandmarker.createFromOptions(arquivos, {
      baseOptions: { modelAssetPath: `${BASE}/hand_landmarker.task`, delegate: 'CPU' },
      runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
  } finally { g.Module = doAtual; }
}

function pintar(id: string, maos: Marco2D[][]) {
  const c = el<HTMLCanvasElement>(id), x = c.getContext('2d')!, w = quadro.width, h = quadro.height;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  x.drawImage(quadro, 0, 0);
  x.lineWidth = h / 120;
  maos.forEach((m, k) => {
    x.strokeStyle = k ? '#5ad1ff' : '#ffc53d';
    for (const l of LINHAS) { x.beginPath(); for (const i of l) x.lineTo(m[i].x * w, m[i].y * h); x.stroke(); }
  });
}

async function rastrear() {
  const h = await carregarAtual();
  while (fluxo && novo) {
    if (video.readyState >= 2 && video.videoWidth) {
      if (quadro.width !== video.videoWidth || quadro.height !== video.videoHeight) { quadro.width = video.videoWidth; quadro.height = video.videoHeight; }
      quadro.getContext('2d')!.drawImage(video, 0, 0);
      try {
        const t0 = performance.now();
        atual = [];
        await h.send({ image: quadro });
        const t1 = performance.now();
        const maosNovo = novo.detectForVideo(quadro, t1).landmarks;
        const t2 = performance.now();
        medidas?.atual.push({ maos: contarMaos(atual), ms: t1 - t0 });
        medidas?.novo.push({ maos: contarMaos(maosNovo), ms: t2 - t1 });
        pintar('cAtual', atual);
        pintar('cNovo', maosNovo);
      } catch (e) { desligar(); dizer(`Um rastreador parou: ${e instanceof Error ? e.message : e}`, true); }
    }
    await new Promise(requestAnimationFrame);
  }
}

function desligar() {
  fluxo?.getTracks().forEach(t => t.stop());
  fluxo = null;
  video.srcObject = null;
  for (const id of ['cAtual', 'cNovo']) { const c = el<HTMLCanvasElement>(id); c.getContext('2d')!.clearRect(0, 0, c.width, c.height); }
  quadro.width = quadro.height = 0;
  btCam.textContent = 'Ligar câmera';
  btTestar.disabled = true;
}

btCam.onclick = async () => {
  if (fluxo) { desligar(); dizer('Câmera desligada.'); return; }
  btCam.disabled = true;
  try {
    dizer('Carregando os dois rastreadores. Na primeira vez pode demorar.');
    await carregarAtual();
    novo ??= await carregarNovo();
    fluxo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }, audio: false });
    video.srcObject = fluxo;
    await video.play();
    btCam.textContent = 'Desligar câmera';
    btTestar.disabled = false;
    dizer('Pronto. Deixe rosto, ombros e mãos visíveis.');
    void rastrear();
  } catch (e) {
    desligar();
    dizer(e instanceof DOMException && e.name === 'NotAllowedError' ? 'A câmera foi bloqueada. Libere o acesso no navegador.' : `Não consegui começar: ${e instanceof Error ? e.message : e}`, true);
  }
  btCam.disabled = false;
};

btTestar.onclick = async () => {
  const esperadas = Number(document.querySelector<HTMLInputElement>('input[name=maos]:checked')!.value);
  btTestar.disabled = btCam.disabled = true;
  for (const n of [5, 4, 3, 2, 1]) { el('contagem').textContent = `Prepare as mãos: ${n}`; await espera(1000); }
  el('contagem').textContent = 'Faça o sinal';
  dizer('Testando.');
  medidas = { atual: [], novo: [] };
  await espera(DURACAO_MS);
  const m = medidas;
  medidas = null;
  el('contagem').textContent = '';
  btCam.disabled = false;
  btTestar.disabled = !fluxo;
  if (!fluxo) return;
  const a = resumir(m.atual, esperadas), n = resumir(m.novo, esperadas);
  if (!testes++) el('res').replaceChildren();
  for (const [nome, p] of [['Atual', a], ['Novo', n]] as const) {
    const tr = document.createElement('tr');
    for (const t of [`${testes} (${esperadas === 1 ? '1 mão' : '2 mãos'})`, nome, `${p.todas}%`, esperadas === 1 ? 'não se aplica' : `${p.algumas}%`, `${p.ms} ms`]) { const td = document.createElement('td'); td.textContent = t; tr.append(td); }
    el('res').append(tr);
  }
  dizer(`Teste ${testes} pronto, com ${a.quadros} quadros. O atual viu todas as mãos em ${a.todas}%, o novo em ${n.todas}%.`);
  btTestar.focus({ preventScroll: true });
};
