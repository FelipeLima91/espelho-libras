import './style.css';
import { achar } from './achar';
import * as banco from './banco';
import { acertou, adivinhar, avaliar, comparar, ehCodigo, escalar, formas, lerQuadro, normalizar, novoCodigo, palavraDe, perdeuMaos, sinalDoArquivo, type Amostra, type Avaliacao, type Quadro, type QuadroBruto } from './core';
import { abrirJson, estrutura, lerMapas, MAXIMO_S, type Leitura, type Mapa } from './mapas';
import * as nuvem from './nuvem';
import { desenhar } from './desenho';
import { carregar, refazer, semPlaca, VIDEO_IDEAL, type Resultado } from './rastreador';
import { REPETICOES, TEMAS } from './temas';
import * as treinado from './treinado';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const botao = (id: string) => el<HTMLButtonElement>(id);
const campo = (id: string) => el<HTMLInputElement>(id);
const video = el<HTMLVideoElement>('video');
const tela = el<HTMLCanvasElement>('tela');
const modelo = el<HTMLCanvasElement>('modelo');
const ctx = tela.getContext('2d')!;
const ctxModelo = modelo.getContext('2d')!;

const DURACAO_S = 3;
/** No celular a pessoa toca na tela e precisa de tempo para se afastar. */
const CONTAGEM = matchMedia('(pointer: coarse)').matches ? [5, 4, 3, 2, 1] : [3, 2, 1];
const VIDEO_MAX_S = 15;
/** Vídeo longo, em Achar em vídeo. Com 12 quadros por segundo já dá para comparar, e um celular leva alguns minutos. */
const LONGO_MAX_S = 120, LONGO_QPS = 12;
const SEM_MAOS = 'Não vi mãos e ombros por tempo suficiente. Afaste um pouco e melhore a luz.';

const semMaos = () => interrompida ? 'A gravação foi interrompida, então não valeu. Faça de novo.' : SEM_MAOS;
const PERDEU = 'O app perdeu as mãos de vista em boa parte do sinal. Tente com mais luz, mais longe ou com a câmera um pouco mais alta.';

let fluxo: MediaStream | null = null;
let rodando = false;
let ocupado = false; // contagem, gravação ou extração em andamento
let gravacao: QuadroBruto[] | null = null;
let animacao = 0;
/** Cada função tem a sua tela. O nome é o do endereço (`#/sinal`) e o valor é o painel. O título vem do botão da tela inicial. */
const TELAS = { palavras: 'pS', sinal: 'pG', repetir: 'pP', adivinhar: 'pA', sinais: 'pL', banco: 'pB', videos: 'pF', achar: 'pV', mapas: 'pM' } as const;
type Tela = keyof typeof TELAS;
/** Telas que guardam gravações com o código de quem fez o sinal. */
const COM_PESSOA: readonly Tela[] = ['palavras', 'sinal', 'adivinhar', 'videos', 'achar'];
let pagina: Tela | 'inicio' = 'inicio';
/** Quantas gravações havia ao abrir a tela: se aumentou, aparece o botão de enviar. */
let aoAbrir = 0;
/** O que a pessoa pediu durante a sessão. */
let pedido: 'refazer' | 'pular' | 'parar' | null = null;
/** De onde vem o palpite em Adivinhar: gravações do aparelho ou modelo treinado. */
let fonte: 'meus' | 'treinados' = 'meus';
let vinte: treinado.Treinado | null = null;
/** A pessoa pediu para parar de ler o vídeo. O que já foi lido é aproveitado. */
let pararLeitura = false;
/** Trechos achados no vídeo, esperando confirmação. */
let trechos: { sinal: string; quadros: Quadro[]; segundo: number }[] = [];
/** Gravação aberta na tela Ver todos os sinais. */
let visto: { sinal: string; vez: number } | null = null;
/** Sinal escolhido em Repetir um sinal. */
let alvo = '';
/** Um exemplo de cada forma do sinal para praticar, e qual está na tela. */
let modelos: Quadro[][] = [], forma = 0;
/** Última tentativa em Repetir, enquanto a pessoa pode guardar. */
let tentativa: { sinal: string; quadros: Quadro[] } | null = null;
/** Sinal que acabou de ser gravado, repetindo na janela Guardado. */
let recem: Quadro[] | null = null;
/** Mapa de marcação que aparece na conferência. */
let mapaVisto: Mapa | null = null;
let noTrecho = 0, guardadosV = 0;
/** Gravação em que as mãos sumiram: só é guardada se a pessoa quiser. */
let pendente: { sinal: string; quadros: Quadro[]; origem: Amostra['origem'] } | null = null;

const espera = (ms: number) => new Promise(ok => setTimeout(ok, ms));
const msgErro = (e: unknown) => e instanceof Error ? e.message : String(e);
const progresso = (pct: number) => { el('barra').style.width = `${pct}%`; };
function dizer(t: string, erro = false) { el('status').textContent = t; el('status').className = erro ? 'erro' : ''; }
function sobrepor(t: string, numero = false) { el('sobre').textContent = t; el('sobre').className = numero ? 'num' : ''; }
/** O palco acompanha o formato do vídeo: em pé no celular, deitado no computador. */
video.addEventListener('resize', () => {
  if (video.videoWidth) el('palco').style.setProperty('--formato', String(video.videoWidth / video.videoHeight));
});
/** Apaga o boneco e volta a mostrar o vídeo por baixo. */
const limparTela = () => { ctx.clearRect(0, 0, tela.width, tela.height); el('palco').classList.remove('casado'); };
const espelharVideo = (sim: boolean) => { video.classList.toggle('espelhado', sim); tela.classList.toggle('espelhado', sim); };

function atualizarBotoes() {
  // A câmera só ocupa a tela quando está ligada ou quando um vídeo está sendo lido.
  const comImagem = !!fluxo || (ocupado && (pagina === 'videos' || pagina === 'achar'));
  el('palco').hidden = !comImagem;
  el('app').classList.toggle('com-imagem', comImagem);
  el('daCamera').hidden = !fluxo;
  if (ocupado) el('voltar').setAttribute('aria-disabled', 'true'); else el('voltar').removeAttribute('aria-disabled');
  botao('btGrav').disabled = botao('btDeNovo').disabled = ocupado;
  botao('btMesmoAssim').disabled = ocupado;
  botao('btSessao').disabled = ocupado || !palavrasMarcadas().length;
  botao('btProximo').disabled = botao('btProximoR').disabled = botao('btAlvo').disabled = ocupado;
  botao('btTent').disabled = ocupado || !banco.listar().length;
  botao('btAdiv').disabled = ocupado || (fonte === 'treinados' ? !vinte : new Set(banco.listar().map(a => a.sinal)).size < 2);
  el<HTMLSelectElement>('pessoa').disabled = botao('btPessoa').disabled = ocupado;
  botao('btAchar').disabled = ocupado || !banco.listar().length;
  botao('btMapas').disabled = botao('btGuardarM').disabled = botao('btCancelarM').disabled = ocupado;
  botao('btResetar').hidden = !fluxo;
  botao('btResetar').disabled = resetando || (ocupado && !rodando); // abrindo a câmera
  botao('btArq').disabled = botao('btCam').disabled = botao('btSair').disabled = ocupado;
}
function ocupar(sim: boolean) {
  ocupado = sim;
  for (const i of document.querySelectorAll<HTMLInputElement>('input[name=fonte]')) i.disabled = sim;
  atualizarBotoes();
}

// Rastreio -----------------------------------------------------------------

let tempoQuadro: number | null = null;

/** O celular tirou a placa de vídeo do app. O rastreador continua respondendo, mas não vê mais nada. */
let perdeuPlaca = false;

function aoResultado(r: Resultado) {
  const w = r.image?.width || video.videoWidth, h = r.image?.height || video.videoHeight;
  if (!w || (fluxo && resetando)) return;
  if (semPlaca(r)) { perdeuPlaca = true; return; }
  chegou = respondeu = true;
  if (tela.width !== w || tela.height !== h) { tela.width = w; tela.height = h; }
  const q = lerQuadro(r, fluxo ? (tempoQuadro ?? performance.now()) : video.currentTime * 1000, w / h);
  limparTela();
  // O celular vê o boneco umas 13 vezes por segundo e o vídeo corre a 30. Desenhar o quadro em que ele foi visto
  // deixa os dois sempre juntos; por cima do vídeo ao vivo o boneco ficava para trás.
  if (r.image && !campo('soPontos').checked) ctx.drawImage(r.image, 0, 0, w, h);
  if (r.image) el('palco').classList.add('casado');
  desenhar(ctx, q, p => [p[0] * h, p[1] * h], h / 480);
  gravacao?.push(q);
}

function preparar() {
  dizer('Carregando o rastreador. Na primeira vez pode demorar.');
  const refaz = perdeuPlaca;
  perdeuPlaca = false;
  return (refaz ? refazer : carregar)(aoResultado);
}

/** Número do laço de rastreio que vale. Os antigos param quando veem outro número: dois juntos dobram o atraso. */
let laco = 0;
let envio: Promise<void> = Promise.resolve();

async function rastrear() {
  const meu = ++laco, h = await carregar(aoResultado);
  let ultimoTempo = -1;
  parado = 0;
  chegou = respondeu = false;
  while (rodando && meu === laco) {
    // Em telas de 60 a 120 Hz o loop gira mais rápido que a câmera: só processa quadros novos.
    if (video.readyState >= 2 && video.currentTime !== ultimoTempo) {
      ultimoTempo = video.currentTime;
      tempoQuadro = performance.now();
      try { await (envio = h.send({ image: video })); } catch (e) {
        if (meu !== laco) return;
        if (respondeu) { void resetar(); return; }
        rodando = false;
        dizer(`O rastreador parou: ${msgErro(e)}`, true);
      }
      finally { if (meu === laco) tempoQuadro = null; }
    }
    await new Promise(requestAnimationFrame);
  }
}

// Resetar -------------------------------------------------------------------

let resetando = false;
/** A gravação em andamento não vale: a pessoa saiu do app ou pediu para resetar. */
let interrompida = false;
/** Espera o app voltar para a frente e a câmera ficar pronta. */
const cameraPronta = async () => { while (fluxo && (resetando || document.hidden)) await espera(100); };

/** Abre a câmera de novo e refaz o rastreador, sem sair do que a pessoa está fazendo. */
async function resetar() {
  if (!fluxo || resetando) return;
  resetando = true;
  if (gravacao) interrompida = true;
  const meu = ++laco, saiu = () => !fluxo || meu !== laco;
  atualizarBotoes();
  limparTela();
  sobrepor('Resetando');
  dizer('Resetando a câmera e o boneco.');
  try {
    fluxo.getTracks().forEach(t => t.stop());
    const novo = await navigator.mediaDevices.getUserMedia({ video: VIDEO_IDEAL, audio: false });
    if (saiu()) { novo.getTracks().forEach(t => t.stop()); return; } // desligou a câmera enquanto abria
    usarFluxo(novo);
    await video.play();
    await Promise.race([envio.catch(() => {}), espera(1500)]);
    if (saiu()) return;
    perdeuPlaca = false;
    await refazer(aoResultado);
    if (saiu()) return;
    resetando = false;
    rodando = true;
    void rastrear();
    sobrepor('');
    dizer('Pronto, resetei. Deixe rosto, ombros e mãos visíveis.');
  } catch (e) {
    if (saiu()) return;
    desligar();
    dizer(`Não consegui resetar. Toque no botão principal para abrir a câmera de novo. ${msgErro(e)}`, true);
  } finally {
    resetando = false;
    atualizarBotoes();
  }
}
function usarFluxo(f: MediaStream) {
  fluxo = f;
  video.srcObject = f;
}
botao('btResetar').onclick = async () => {
  await resetar();
  // O botão desligado perde o foco: devolve para quem usa teclado.
  if (document.activeElement === document.body) botao('btResetar').focus({ preventScroll: true });
};

/** Meios segundos seguidos sem câmera ou sem resultado. */
let parado = 0;
/** Chegou resultado desde a última conferida. */
let chegou = false;
/** O rastreador já respondeu desde que começou. A primeira resposta demora mais. */
let respondeu = false;
setInterval(() => {
  if (!fluxo || !rodando || resetando || document.hidden) { parado = 0; return; }
  const semCamera = fluxo.getTracks().some(t => t.muted || t.readyState === 'ended');
  parado = semCamera || !chegou ? parado + 1 : 0;
  chegou = false;
  if (perdeuPlaca || parado > (respondeu || semCamera ? 6 : 40)) void resetar();
}, 500);
document.addEventListener('visibilitychange', () => {
  if (!fluxo) return;
  if (document.hidden) { if (gravacao) interrompida = true; }
  else void video.play().catch(() => {}); // alguns celulares pausam o vídeo em segundo plano
});

// Câmera -------------------------------------------------------------------

function desligar() {
  rodando = false;
  laco++;
  fluxo?.getTracks().forEach(t => t.stop());
  fluxo = null;
  video.srcObject = null;
  limparTela();
  atualizarBotoes();
}

botao('btCam').onclick = () => { desligar(); dizer('Câmera desligada.'); el('titulo').focus(); };

async function ligar(): Promise<void> {
  ocupar(true);
  sobrepor('Abrindo a câmera');
  dizer('Se o navegador perguntar, permita o uso da câmera.');
  try {
    if (!navigator.mediaDevices) throw new Error('A câmera só funciona em localhost ou HTTPS.');
    // A câmera vem primeiro: no celular o navegador só pede permissão logo depois do toque.
    usarFluxo(await navigator.mediaDevices.getUserMedia({ video: VIDEO_IDEAL, audio: false }));
    atualizarBotoes(); // mostra o palco: alguns navegadores não tocam vídeo escondido
    espelharVideo(true);
    await video.play();
    await preparar();
    sobrepor('');
    rodando = true;
    void rastrear();
    dizer('Câmera pronta. Deixe rosto, ombros e mãos visíveis.');
  } catch (e) {
    desligar();
    const nome = e instanceof DOMException ? e.name : '';
    dizer(nome === 'NotAllowedError' ? 'A câmera foi bloqueada. Libere o acesso no navegador.' : nome === 'NotFoundError' ? 'Nenhuma câmera encontrada.' : msgErro(e), true);
  }
  ocupar(false);
}
/** Liga a câmera se for preciso. Devolve false se não deu. */
async function comCamera(): Promise<boolean> {
  if (!fluxo) await ligar();
  return !!fluxo;
}

/** Contagem visual e gravação dos pontos da câmera. */
async function capturar(): Promise<Quadro[] | null> {
  esperarEscolha(null);
  ocupar(true);
  el('palco').scrollIntoView({ block: 'start' });
  for (const n of CONTAGEM) { await cameraPronta(); sobrepor(String(n), true); await espera(800); }
  const q = await gravar();
  ocupar(false);
  return normalizar(q);
}

/** Grava os pontos por alguns segundos. Para antes se a pessoa pedir algo na sessão. */
async function gravar(): Promise<QuadroBruto[]> {
  await cameraPronta();
  interrompida = false;
  sobrepor('');
  el('palco').classList.add('gravando');
  gravacao = [];
  const t0 = performance.now(), total = DURACAO_S * 1000;
  for (let t = 0; t < total && rodando && !pedido && !interrompida; t = performance.now() - t0) { progresso(100 * t / total); await espera(40); }
  const q = gravacao;
  gravacao = null;
  el('palco').classList.remove('gravando');
  progresso(0);
  return interrompida ? [] : q;
}

// Quem faz os sinais ---------------------------------------------------------

const GUARDA_PESSOAS = 'espelho-sinais-pessoas';
/** Códigos de quem já gravou neste aparelho, na ordem de chegada. A tela mostra "Pessoa 1", "Pessoa 2". */
let pessoas: string[] = [];
const pessoa = () => el<HTMLSelectElement>('pessoa').value;
const rotulo = () => `Pessoa ${pessoas.indexOf(pessoa()) + 1}`;

function mostrarPessoas(atual: string) {
  el<HTMLSelectElement>('pessoa').replaceChildren(...pessoas.map((p, k) => new Option(`Pessoa ${k + 1}`, p, false, p === atual)));
  trocarPessoa();
}
function trocarPessoa() {
  try { localStorage.setItem(GUARDA_PESSOAS, JSON.stringify({ pessoas, atual: pessoa() })); } catch { /* sem memória no navegador: vale só até fechar */ }
  botao('btSessao').textContent = `Começar como ${rotulo()}`;
  mostrarPalavras();
  atualizarBotoes();
}
function abrirPessoas() {
  let g: { pessoas?: unknown; atual?: unknown } = {};
  try {
    localStorage.removeItem('espelho-sinais-pessoa'); // apelido da versão anterior
    g = JSON.parse(localStorage.getItem(GUARDA_PESSOAS) ?? '{}');
  } catch { /* começa de novo */ }
  const salvas = Array.isArray(g.pessoas) ? g.pessoas.filter(ehCodigo) : [];
  pessoas = [...new Set([...salvas, ...banco.listar().flatMap(a => a.origem === 'camera' ? a.pessoa ?? [] : [])])];
  if (!pessoas.length) pessoas = [novoCodigo()];
  mostrarPessoas(ehCodigo(g.atual) ? g.atual : pessoas[0]);
}
el('pessoa').onchange = trocarPessoa;
botao('btPessoa').onclick = () => { pessoas.push(novoCodigo()); mostrarPessoas(pessoas[pessoas.length - 1]); el('pessoa').focus(); };
const avisarArq = (t: string, erro = false) => { el('stArq').textContent = t; el('stArq').classList.toggle('erro', erro); };

// Gravar modelo --------------------------------------------------------------

function lerNome(): string {
  const n = palavraDe(campo('nome').value.trim().toLowerCase());
  if (!n) { dizer('Escreva o nome do sinal primeiro.', true); campo('nome').focus(); }
  return n;
}

async function salvar(sinal: string, quadros: Quadro[] | null, origem: Amostra['origem']) {
  if (!quadros) { dizer(origem === 'camera' ? semMaos() : SEM_MAOS, true); return; }
  if (perdeuMaos(quadros)) {
    dizer(`${PERDEU} Ainda não guardei.`, true);
    esperarEscolha({ sinal, quadros, origem });
    return;
  }
  await guardar(sinal, quadros, origem);
}

/** Mostra a escolha entre gravar de novo e guardar, ou esconde e descarta. */
function esperarEscolha(p: typeof pendente) {
  pendente = p;
  el('perda').hidden = !p;
  botao('btDeNovo').textContent = p?.origem === 'video' ? 'Descartar' : 'Gravar de novo';
  atualizarBotoes();
  if (p) botao('btDeNovo').focus();
}
botao('btDeNovo').onclick = async () => {
  if (!pendente) return;
  const { sinal, origem } = pendente;
  if (origem === 'video') { esperarEscolha(null); dizer('Gravação descartada.'); campo('nome').focus(); return; }
  if (!await comCamera()) return;
  await salvar(sinal, await capturar(), 'camera');
  if (!pendente) botao('btGrav').focus();
};
botao('btMesmoAssim').onclick = async () => {
  if (!pendente) return;
  const { sinal, quadros, origem } = pendente;
  esperarEscolha(null);
  await guardar(sinal, quadros, origem);
  campo('nome').focus();
};

const novaAmostra = (sinal: string, quadros: Quadro[], origem: Amostra['origem']): Amostra =>
  ({ id: crypto.randomUUID(), sinal, origem, data: new Date().toISOString().slice(0, 10), quadros, pessoa: pessoa(), fonte: 'nossa' });

async function guardar(sinal: string, quadros: Quadro[], origem: Amostra['origem']) {
  try {
    await banco.guardar(novaAmostra(sinal, quadros, origem));
    dizer(`"${sinal}" guardado: ${quadros.length} quadros, ${Math.round(JSON.stringify(quadros).length / 1024)} KB. Nenhum vídeo foi salvo.`);
  } catch { dizer('Não consegui guardar. O espaço do navegador pode estar cheio.', true); atualizarLista(); return; }
  atualizarLista();
  abrirPronto(sinal, quadros);
}

// Janela Guardado ------------------------------------------------------------

const pronto = el<HTMLDialogElement>('pronto');
/** Faz a janela crescer a partir de um botão, ou encolher de volta para ele. Quem pediu menos movimento no aparelho não vê a animação. */
function mover(janela: HTMLElement, botaoDeOrigem: HTMLElement, abrindo: boolean): Promise<unknown> {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
  const b = botaoDeOrigem.getBoundingClientRect(), j = janela.getBoundingClientRect();
  const x = b.left + b.width / 2 - j.left - j.width / 2;
  const y = Math.min(Math.max(b.top + b.height / 2, 0), innerHeight) - j.top - j.height / 2; // o botão pode estar fora da tela
  const longe = { opacity: 0, transform: `translate(${x}px, ${y}px) scale(.08)` }, perto = { opacity: 1, transform: 'none' };
  return janela.animate(abrindo ? [longe, { opacity: 1, offset: .35 }, perto] : [perto, longe],
    abrindo ? { duration: 600, easing: 'cubic-bezier(.3, 1.25, .5, 1)' } : { duration: 280, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
}
function abrirPronto(sinal: string, quadros: Quadro[]) {
  const n = gravacoesDe(sinal).length;
  recem = quadros;
  el('nomePronto').textContent = sinal;
  el('quantasPronto').textContent = `${n} ${n > 1 ? 'gravações' : 'gravação'} deste sinal.${n < REPETICOES ? ` O ideal é ter ${REPETICOES} ou mais.` : ''}`;
  pronto.showModal();
  void mover(pronto, botao('btGrav'), true);
  animarModelo();
}
async function fecharPronto() {
  if (!recem) return;
  recem = null;
  await mover(pronto, botao('btGrav'), false);
  pronto.close();
  for (const a of pronto.getAnimations()) a.cancel();
  animarModelo();
  botao('btGrav').focus({ preventScroll: true });
}
pronto.oncancel = e => { e.preventDefault(); void fecharPronto(); };
pronto.onclick = e => { if (e.target === pronto) void fecharPronto(); }; // toque fora da janela
botao('btFecharPronto').onclick = fecharPronto;
botao('btMaisUma').onclick = async () => { await fecharPronto(); botao('btGrav').click(); };

botao('btGrav').onclick = async () => { const n = lerNome(); if (n && await comCamera()) await salvar(n, await capturar(), 'camera'); };
botao('btArq').onclick = () => campo('arq').click();

/** Lê um vídeo quadro a quadro, para não perder pontos em máquina lenta. O vídeo é descartado no fim. */
async function lerVideo(arquivo: File, maximo: number, porSegundo: number, muitoLongo: string, aoAvancar?: (pct: number) => void): Promise<QuadroBruto[]> {
  const url = URL.createObjectURL(arquivo);
  try {
    const h = await preparar();
    h.reset();
    espelharVideo(false);
    sobrepor('');
    dizer('');
    await new Promise<void>((ok, falha) => {
      video.onloadeddata = () => ok();
      video.onerror = () => falha(new Error('Este navegador não abre esse formato de vídeo.'));
      video.src = url;
    });
    if (!(video.duration <= maximo)) throw new Error(muitoLongo);
    gravacao = [];
    for (let t = 0; t < video.duration && !pararLeitura; t += 1 / porSegundo) {
      await new Promise<void>(ok => { video.onseeked = () => ok(); video.currentTime = t || 0.001; });
      await h.send({ image: video });
      progresso(100 * t / video.duration);
      aoAvancar?.(100 * t / video.duration);
    }
    return gravacao;
  } finally {
    gravacao = null;
    video.onerror = video.onloadeddata = video.onseeked = null;
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
    progresso(0);
    limparTela();
  }
}

campo('arq').onchange = async () => {
  const arquivos = [...campo('arq').files ?? []], nome = campo('nomeArq').value.trim().toLowerCase();
  campo('arq').value = '';
  if (!arquivos.length) return;
  const lista = arquivos.map(arquivo => ({ arquivo, sinal: nome || sinalDoArquivo(arquivo.name) }));
  if (lista.some(v => !v.sinal)) {
    avisarArq(`Não sei qual é o sinal de ${lista.filter(v => !v.sinal).map(v => v.arquivo.name).join(', ')}. Escreva o nome do sinal acima ou mude o nome do arquivo.`, true);
    return;
  }
  const quantos = new Map<string, number>();
  for (const v of lista) quantos.set(v.sinal, (quantos.get(v.sinal) ?? 0) + 1);
  if (!confirm(`${rotulo()}\nSinais: ${[...quantos].map(([s, n]) => `${s} (${n})`).join(', ')}\n\nEstá certo?`)) return;
  esperarEscolha(null);
  if (fluxo) desligar();
  ocupar(true);
  const falhas: string[] = [];
  let guardados = 0;
  for (const [k, { arquivo, sinal }] of lista.entries()) {
    avisarArq(`Lendo vídeo ${k + 1} de ${lista.length}: ${sinal}`);
    try {
      const q = normalizar(await lerVideo(arquivo, VIDEO_MAX_S, 25, `use um vídeo com um sinal só e até ${VIDEO_MAX_S} segundos`));
      if (!q || perdeuMaos(q)) throw new Error('não vi bem as mãos');
      await banco.guardar(novaAmostra(sinal, q, 'video'));
      guardados++;
    } catch (e) { falhas.push(`${arquivo.name}: ${msgErro(e)}`); }
  }
  ocupar(false);
  atualizarLista();
  avisarArq(`Gravações guardadas: ${guardados} de ${lista.length}.${falhas.length ? ` Não deu: ${falhas.join('; ')}` : ''}`, falhas.length > 0);
};

// Janela Procurar ------------------------------------------------------------

/** Para achar "maçã" digitando "maca". */
const semAcento = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
/** Sinais do aparelho, dos temas e do modelo treinado. */
const nomesConhecidos = () => [...banco.listar().map(a => a.sinal), ...TEMAS.flatMap(t => t.palavras), ...vinte?.sinais ?? []];
const janelaProcurar = el<HTMLDialogElement>('procurar');
let procura: { nomes: string[]; novo: boolean; origem: HTMLElement; responder: (s: string | null) => void } | null = null;

/** Pergunta qual é o sinal: a pessoa escreve e os resultados aparecem. Nome que não existe: com `novo`, ele é devolvido para guardar o sinal que já foi feito; sem, leva para Gravar um sinal. Devolve null se ela fechar. */
function procurar(titulo: string, nomes: string[], origem: HTMLElement, novo: boolean): Promise<string | null> {
  return new Promise(responder => {
    procura = { nomes: [...new Set(nomes)].sort((a, b) => a.localeCompare(b, 'pt-BR')), novo, origem, responder };
    el('tituloProcurar').textContent = titulo;
    campo('digitado').value = '';
    mostrarAchados();
    janelaProcurar.showModal();
    campo('digitado').focus(); // no mesmo toque, para o teclado do celular abrir
    void mover(janelaProcurar, origem, true);
  });
}
/** O que combina com o texto: primeiro os que começam com ele, depois os que têm uma palavra que começa, depois o resto. */
function achados(): { lista: string[]; exato: string | undefined; texto: string } {
  const texto = palavraDe(campo('digitado').value.trim().toLowerCase().replace(/\s+/g, ' ')), t = semAcento(texto);
  const ordem = (n: string) => { const s = semAcento(n); return s.startsWith(t) ? 0 : s.split(/[\s-]+/).some(p => p.startsWith(t)) ? 1 : s.includes(t) ? 2 : 3; };
  const lista = procura!.nomes.map(n => [n, ordem(n)] as const).filter(([, o]) => o < 3).sort((a, b) => a[1] - b[1]).map(([n]) => n);
  return { lista, exato: lista.find(n => n === texto) ?? lista.find(n => semAcento(n) === t), texto };
}
function mostrarAchados() {
  const { lista, exato, texto } = achados(), { novo, nomes } = procura!;
  el('achados').replaceChildren(...lista.map(n => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button';
    b.textContent = n;
    b.onclick = () => fecharProcurar(n);
    li.append(b);
    return li;
  }));
  el('rolagem').scrollTop = 0;
  const oferece = !!texto && !exato;
  botao('btNovoSinal').hidden = !oferece;
  botao('btNovoSinal').textContent = `${novo ? 'Adicionar' : 'Gravar'} "${texto}"`;
  el('stProcurar').textContent = !texto ? `${nomes.length} sinais` : lista.length ? `Achei ${lista.length} de ${nomes.length}.${oferece ? ` Se não for nenhum destes, toque em ${novo ? 'Adicionar' : 'Gravar'}, no fim da lista.` : ''}`
    : `"${texto}" ainda não existe aqui. ${novo ? 'Quer adicionar?' : 'Quer gravar agora?'}`;
}
/** Abre Gravar um sinal com o nome já escrito. */
function gravarNovo(nome: string) {
  campo('nome').value = nome;
  location.hash = '#/sinal';
}
async function fecharProcurar(valor: string | null) {
  if (!procura) return;
  const { origem, responder } = procura;
  procura = null;
  await mover(janelaProcurar, origem, false);
  janelaProcurar.close();
  for (const a of janelaProcurar.getAnimations()) a.cancel();
  responder(valor);
}
campo('digitado').oninput = mostrarAchados;
el('fProcurar').onsubmit = e => {
  e.preventDefault();
  if (!procura) return;
  const { lista, exato, texto } = achados();
  // O Enter só escolhe quando não há dúvida.
  const certo = exato ?? (texto && lista.length === 1 ? lista[0] : undefined);
  if (texto && certo) void fecharProcurar(certo); else (el('achados').querySelector('button') ?? botao('btNovoSinal')).focus();
};
botao('btNovoSinal').onclick = async () => {
  if (!procura) return;
  const { texto } = achados(), { novo } = procura;
  await fecharProcurar(novo ? texto : null);
  if (!novo) gravarNovo(texto);
};
botao('btFecharProcurar').onclick = () => fecharProcurar(null);
janelaProcurar.oncancel = e => { e.preventDefault(); void fecharProcurar(null); };
janelaProcurar.onclick = e => { if (e.target === janelaProcurar) void fecharProcurar(null); };
/** Com o teclado do celular aberto, a janela cabe no espaço que sobra. */
const caber = () => janelaProcurar.style.setProperty('--sobra', `${Math.round(visualViewport?.height ?? innerHeight)}px`);
visualViewport?.addEventListener('resize', caber);
caber();

const gravacoesDe = (sinal: string) => banco.listar().filter(a => a.sinal === sinal);
/** Abre a animação embaixo do nome do sinal, ou fecha. Não cria arquivo: redesenha os pontos guardados. */
function verSinal(sinal: string | null, vez = 0) {
  visto = sinal === null ? null : { sinal, vez };
  el('visor').hidden = !visto;
  for (const b of el('lista').querySelectorAll<HTMLButtonElement>('button[aria-expanded]')) {
    const aberto = b.dataset.sinal === sinal;
    b.setAttribute('aria-expanded', String(aberto));
    b.textContent = aberto ? 'Fechar' : 'Ver';
    b.setAttribute('aria-label', `${b.textContent} ${b.dataset.sinal}`);
    if (aberto) b.closest('li')!.append(el('visor'));
  }
  if (sinal !== null) {
    const n = gravacoesDe(sinal).length;
    el('visto').setAttribute('aria-label', `Animação dos pontos do sinal ${sinal}`);
    el('qualVisto').textContent = `Gravação ${vez + 1} de ${n}`;
    botao('btOutraVista').hidden = n < 2;
    el('visor').scrollIntoView({ block: 'nearest' });
  }
  animarModelo();
}
botao('btOutraVista').onclick = () => { if (visto) verSinal(visto.sinal, (visto.vez + 1) % gravacoesDe(visto.sinal).length); };

const avisarLista = (t: string, erro = false) => { el('stLista').textContent = t; el('stLista').classList.toggle('erro', erro); };
/** Mostra só os sinais que têm o texto pesquisado. */
function filtrarLista() {
  const texto = semAcento(campo('busca').value), itens = [...el('lista').children].filter((li): li is HTMLElement => li instanceof HTMLElement && li.dataset.sinal !== undefined);
  let n = 0;
  for (const li of itens) { li.hidden = !li.dataset.sinal!.includes(texto); if (!li.hidden) n++; }
  if (visto && el('visor').parentElement?.hidden) verSinal(null);
  const escrito = campo('busca').value.trim().toLowerCase();
  botao('btGravarBusca').hidden = !texto || itens.some(li => li.dataset.sinal === texto);
  botao('btGravarBusca').textContent = `Gravar "${escrito}"`;
  avisarLista(!itens.length ? '' : !texto ? `Sinais: ${itens.length}` : n ? `Achei ${n} de ${itens.length}` : `"${escrito}" ainda não existe aqui. Quer gravar agora?`);
}
campo('busca').oninput = filtrarLista;
botao('btGravarBusca').onclick = () => gravarNovo(campo('busca').value.trim().toLowerCase());

function atualizarLista() {
  // O visor mora dentro da lista quando aberto: sai antes de ela ser refeita.
  el('lista').after(el('visor'));
  el('visor').hidden = true;
  visto = null;
  const contagem = new Map<string, number>();
  for (const a of banco.listar()) contagem.set(a.sinal, (contagem.get(a.sinal) ?? 0) + 1);
  const nomes = [...contagem.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR'));

  el('lista').replaceChildren(...nomes.map(nome => {
    const li = document.createElement('li'), texto = document.createElement('span'), apagar = document.createElement('button'), ver = document.createElement('button');
    const n = contagem.get(nome)!;
    li.dataset.sinal = semAcento(nome);
    const quantas = document.createElement('small');
    quantas.className = 'mut';
    quantas.textContent = `${n} ${n > 1 ? 'gravações' : 'gravação'}`;
    texto.append(nome, quantas);
    apagar.textContent = 'Apagar';
    apagar.setAttribute('aria-label', `Apagar ${nome}`);
    apagar.onclick = async () => {
      if (!confirm(`Apagar todas as gravações de "${nome}" deste aparelho e do banco?`)) return;
      try { await nuvem.apagarSinal(nome); } catch (e) { avisarLista(`Nada foi apagado. ${msgErro(e)}`, true); return; }
      await banco.apagarSinal(nome);
      atualizarLista();
      avisarLista(`"${nome}" apagado. ${el('stLista').textContent}`);
      (el('buscar').hidden ? el('titulo') : campo('busca')).focus();
    };
    ver.textContent = 'Ver';
    ver.dataset.sinal = nome;
    ver.setAttribute('aria-label', `Ver ${nome}`);
    ver.setAttribute('aria-expanded', 'false');
    ver.setAttribute('aria-controls', 'visor');
    ver.onclick = () => verSinal(visto?.sinal === nome ? null : nome);
    li.append(texto, ver, apagar);
    return li;
  }));
  if (!nomes.length) { const li = document.createElement('li'); li.textContent = 'Nenhum neste aparelho ainda. Grave um sinal, ou volte ao início e toque em Banco e arquivos para baixar.'; el('lista').append(li); }
  el('buscar').hidden = !nomes.length;
  el('semSinais').hidden = nomes.length > 0;
  el('cartaoRepetir').hidden = !nomes.length;
  el('quantosSinais').textContent = nomes.length ? `${nomes.length} ${nomes.length > 1 ? 'sinais' : 'sinal'} neste aparelho.` : 'Nenhum neste aparelho ainda.';
  el('soAqui').hidden = false;
  el('cartaoEnviar').hidden = pagina === 'inicio' || pagina === 'palavras' || pagina === 'sinais' || pagina === 'banco' || banco.listar().length <= aoAbrir;
  filtrarLista();

  praticar(nomes.includes(alvo) ? alvo : sortear());
  botao('btProximo').hidden = botao('btProximoR').hidden = nomes.length < 2;
  botao('btExp').disabled = !nomes.length;
  avisar('stBaixar', '');
  avisar('stArquivo', '');
  avisar('stEnvio', ''); // mudou o que há para enviar: o aviso do último envio não vale mais
  el('sabeV').textContent = nomes.length ? `Procuro os ${nomes.length} sinais gravados neste aparelho e pergunto se acertei.` : 'Grave alguns sinais neste aparelho primeiro: é com eles que eu procuro.';
  mostrarFonte();
  mostrarPalavras();
  atualizarBotoes();
  animarModelo();
}

botao('btExp').onclick = () => {
  const url = URL.createObjectURL(new Blob([banco.exportar()], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'sinais.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
/** O que aconteceu com cada gravação do arquivo, com os nomes. */
function contarImportacao({ novas, repetidas, completadas, recusadas }: banco.Importacao): string {
  const nomes = (l: string[]) => { const u = [...new Set(l)]; return u.slice(0, 8).join(', ') + (u.length > 8 ? ` e mais ${u.length - 8}` : ''); };
  return [
    novas.length ? `Guardei ${novas.length}: ${nomes(novas)}. Toque em Enviar gravações para mandar ao banco.` : completadas.length ? '' : 'Nenhuma gravação nova.',
    completadas.length ? `Completei o rosto de ${completadas.length}: ${nomes(completadas)}.` : '',
    repetidas.length ? `Já estavam aqui, com os mesmos pontos: ${nomes(repetidas.map(r => r.sinal === r.como ? r.sinal : `${r.sinal} (igual a ${r.como})`))}.` : '',
    recusadas.length ? `Não consegui ler ${recusadas.length}: ${nomes(recusadas)}. Os pontos estão incompletos ou em outro formato.` : '',
    !novas.length && !repetidas.length && !completadas.length && !recusadas.length ? 'O arquivo está vazio.' : '',
  ].filter(Boolean).join(' ');
}
botao('btImp').onclick = () => campo('imp').click();
campo('imp').onchange = async () => {
  const arquivo = campo('imp').files?.[0];
  campo('imp').value = '';
  if (!arquivo) return;
  let aviso = 'Esse arquivo não é um JSON do Espelho de Sinais.', erro = true;
  try { const r = await banco.importar(await arquivo.text(), arquivo.name); aviso = contarImportacao(r); erro = r.recusadas.length > 0; } catch { /* fica o aviso de arquivo errado */ }
  atualizarLista();
  abrirPessoas();
  avisar('stArquivo', aviso, erro);
};

// Login e envio --------------------------------------------------------------

type Aviso = 'stConta' | 'stInicio' | 'stEnviarInicio' | 'stEnvio' | 'stSessao' | 'stBaixar' | 'stArquivo';
function avisar(id: Aviso, t: string, erro = false) { el(id).textContent = t; el(id).className = erro ? 'erro' : ''; }

let comConta = false;
const atalho = (t: Tela) => document.querySelector<HTMLElement>(`#inicio [data-pagina=${t}]`)!;
/** Mostra a tela do endereço: a inicial ou a de uma função. Assim o Voltar do navegador também funciona. */
function abrirPagina() {
  const pedida = location.hash.replace(/^#\/?/, ''), nova = Object.hasOwn(TELAS, pedida) ? pedida as Tela : 'inicio';
  if (ocupado && nova !== pagina) { // sair no meio perderia a gravação ou a leitura do vídeo
    history.replaceState(null, '', `#/${pagina}`);
    dizer('Espere terminar antes de sair desta tela.', true);
    return;
  }
  if (nova !== pagina) {
    if (recem) { recem = null; pronto.close(); }
    if (procura) { procura.responder(null); procura = null; janelaProcurar.close(); }
    if (fluxo) desligar();
    esperarEscolha(null);
    dizer('');
    esconderResultado();
    el('fimSessao').hidden = el('cartaoEnviar').hidden = true;
  }
  pagina = nova;
  aoAbrir = banco.listar().length;
  const t = comConta && pagina !== 'inicio' ? pagina : null, titulo = t ? atalho(t).querySelector('b')!.textContent! : '';
  el('login').hidden = comConta;
  el('inicio').hidden = !comConta || !!t;
  el('app').hidden = !t;
  el('cabecalho').hidden = !!t;
  el('titulo').textContent = titulo;
  el('cartaoPessoa').hidden = !t || !COM_PESSOA.includes(t);
  for (const [k, painel] of Object.entries(TELAS)) el(painel).hidden = k !== t;
  document.title = t ? `${titulo} | Espelho de Sinais` : 'Espelho de Sinais';
  atualizarBotoes();
  animarModelo();
  if (comConta && !t) void avisarEnvio();
}
/** Na tela inicial, diz quantas gravações estão só neste aparelho. Sem internet não dá para saber: não mostra nada. */
async function avisarEnvio() {
  const n = await nuvem.faltaEnviar(banco.listar()).catch(() => 0);
  el('avisoEnviar').hidden = !n || !comConta;
  el('pedeEnviar').hidden = false;
  el('quantasFaltam').textContent = n > 1 ? `${n} gravações estão só neste aparelho.` : '1 gravação está só neste aparelho.';
  avisar('stEnviarInicio', '');
}
botao('btEnviarInicio').onclick = async () => {
  const n = await nuvem.faltaEnviar(banco.listar()).catch(() => 0);
  await enviarTudo('btEnviarInicio', 'stEnviarInicio');
  if (el('stEnviarInicio').classList.contains('erro')) return;
  el('pedeEnviar').hidden = true;
  avisar('stEnviarInicio', '');
  el('quantasFaltam').textContent = `✓ Pronto, está tudo no banco. Gravações enviadas: ${n}.`;
  el('quantasFaltam').focus();
};
window.addEventListener('hashchange', () => {
  const antes = pagina;
  abrirPagina();
  if (!comConta || antes === pagina) return;
  if (pagina === 'inicio' && antes !== 'inicio') { atalho(antes).focus({ preventScroll: true }); atalho(antes).scrollIntoView({ block: 'center' }); return; }
  scrollTo(0, 0);
  el('titulo').focus({ preventScroll: true });
});

/** Mostra o app se há conta aberta; senão, a tela de login. O banco é protegido pelas regras dele, não por esta tela. */
async function escolherTela() {
  const email = await nuvem.conta();
  comConta = !!email;
  abrirPagina();
  el('fConta').hidden = false;
  el('quem').textContent = email ?? '';
  avisar('stConta', '');
  avisar('stInicio', '');
  if (email) void buscarRostos();
}

/** Trava o botão durante a ação e mostra o erro, se houver. */
async function comBotao(id: string, aviso: Aviso, acao: () => Promise<void>) {
  botao(id).disabled = true;
  try { await acao(); } catch (e) { avisar(aviso, msgErro(e), true); }
  botao(id).disabled = false;
}

el<HTMLFormElement>('fConta').onsubmit = e => {
  e.preventDefault();
  void comBotao('btEntrar', 'stConta', async () => {
    avisar('stConta', 'Entrando.');
    await nuvem.entrar(campo('email').value.trim(), campo('senha').value);
    campo('senha').value = '';
    await escolherTela();
    el(pagina === 'inicio' ? 'tituloInicio' : 'titulo').focus();
  });
};
botao('btSair').onclick = async () => {
  await comBotao('btSair', 'stInicio', async () => { await nuvem.sair(); await escolherTela(); avisar('stConta', 'Você saiu.'); campo('email').focus(); });
  atualizarBotoes();
};
const enviarTudo = (id: string, st: Aviso) => comBotao(id, st, async () => {
  if (!banco.listar().length) { avisar(st, 'Nenhuma gravação neste aparelho ainda.'); return; }
  avisar(st, 'Enviando.');
  const n = await nuvem.enviar(banco.listar(), pct => avisar(st, `Enviando: ${Math.round(pct)}%`));
  avisar(st, n ? `Pronto. Gravações enviadas: ${n}.` : 'Tudo já estava no banco.');
});

/** Traz do banco e guarda: completa o rosto das que estão sem ele e, com `todas`, baixa as que faltam. */
async function trazer(todas: boolean, st: Aviso): Promise<{ novas: number; rostos: number }> {
  const r = { novas: 0, rostos: 0 }, semRosto = banco.listar().filter(a => !banco.temRosto(a.quadros)).map(a => a.id);
  if (!todas && !semRosto.length) return r;
  await nuvem.baixar(new Set(banco.listar().map(a => a.id)), semRosto, todas, async a => {
    const ja = banco.listar().find(x => x.id === a.id) ?? banco.igualA(a.quadros);
    if (ja) { if (await banco.completarRosto(ja.id, a.quadros)) r.rostos++; }
    else { await banco.guardar(a); r.novas++; }
  }, pct => avisar(st, `Baixando: ${Math.round(pct)}%`));
  if (r.rostos && !r.novas) animarModelo(); // o sinal aberto na tela já ganha o rosto
  return r;
}
/** Ao abrir o app, conserta sozinho os sinais que foram anexados sem o rosto. Sem internet, tenta na próxima vez. */
async function buscarRostos() {
  const st = 'stInicio'; // não atrapalha quem já entrou em uma tela
  try {
    const { rostos } = await trazer(false, st);
    avisar(st, rostos ? `Completei o rosto de ${rostos} ${rostos > 1 ? 'sinais' : 'sinal'}.` : '');
  } catch { avisar(st, ''); }
}
botao('btBaixar').onclick = () => comBotao('btBaixar', 'stBaixar', async () => {
  avisar('stBaixar', 'Procurando no banco.');
  const { novas, rostos } = await trazer(true, 'stBaixar');
  if (novas) { atualizarLista(); abrirPessoas(); }
  avisar('stBaixar', [novas ? `Baixei ${novas} ${novas > 1 ? 'gravações' : 'gravação'}.` : '', rostos ? `Completei o rosto de ${rostos}.` : ''].filter(Boolean).join(' ') || 'Este aparelho já tem tudo.');
});
botao('btEnviar').onclick = async () => {
  await enviarTudo('btEnviar', 'stEnvio');
  if (!el('stEnvio').classList.contains('erro')) { el('soAqui').hidden = true; aoAbrir = banco.listar().length; }
};
botao('btEnviarLista').onclick = () => enviarTudo('btEnviarLista', 'stBaixar');
botao('btEnviarSessao').onclick = () => enviarTudo('btEnviarSessao', 'stSessao');

// Sessão ---------------------------------------------------------------------

/** Tempo para ler a palavra nova e para voltar à posição entre as repetições. */
const LER_S = 4, VOLTAR_S = 2;
/** Falhas seguidas da câmera até passar para a próxima palavra. */
const FALHAS_MAX = 2;

/** Palavras de uma sessão: mais do que isso cansa. */
const POR_SESSAO = 15;
const COMPLETAR = 'completar';
const temaMarcado = () => document.querySelector<HTMLInputElement>('input[name=tema]:checked')?.value ?? '0';
/** Sinais gravados com a câmera, de qualquer pessoa, com menos gravações do que o ideal. Os que faltam menos vêm primeiro. Não usa `fonte`: os primeiros do Signbank foram anexados sem ela. */
function incompletos(): [palavra: string, faltam: number][] {
  const n = new Map<string, number>();
  for (const a of banco.listar()) if (a.origem === 'camera') n.set(a.sinal, (n.get(a.sinal) ?? 0) + 1);
  return [...n].filter(([, v]) => v < REPETICOES).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR')).map(([p, v]) => [p, REPETICOES - v]);
}
function palavrasMarcadas(): [palavra: string, vezes: number][] { return [...document.querySelectorAll<HTMLInputElement>('#palavras input:checked')].map(i => [i.value, Number(i.dataset.vezes)]); }

/** Lista as palavras do tema. As que já têm gravações suficientes vêm desmarcadas. */
function mostrarPalavras() {
  const faltam = incompletos(), opcao = el('temaCompletar'), marca = opcao.querySelector('input')!;
  opcao.hidden = !faltam.length;
  opcao.querySelector('span')!.textContent = `Completar o que falta (${faltam.length} ${faltam.length > 1 ? 'sinais' : 'sinal'})`;
  if (!faltam.length && marca.checked) document.querySelector<HTMLInputElement>('input[name=tema][value="0"]')!.checked = true;
  const completar = marca.checked, lista = new Map(faltam.slice(0, POR_SESSAO));
  el('notaPalavras').textContent = `${completar ? `Você faz só as vezes que faltam para ter ${REPETICOES} de cada.${faltam.length > POR_SESSAO ? ` Aqui estão ${POR_SESSAO} dos ${faltam.length}; os outros vêm na próxima.` : ''} ` : ''}Desmarque as que você não conhece.`;
  el('palavras').replaceChildren(...(completar ? [...lista.keys()] : TEMAS[Number(temaMarcado())].palavras).map(p => {
    const l = document.createElement('label'), i = document.createElement('input');
    i.dataset.vezes = String(completar ? lista.get(p) : REPETICOES);
    const n = banco.listar().filter(a => a.sinal === p && a.pessoa === pessoa()).length;
    i.type = 'checkbox';
    i.value = p;
    i.checked = completar || n < REPETICOES;
    i.onchange = atualizarBotoes;
    l.append(i, completar ? `${p} (${lista.get(p) === 1 ? 'falta 1' : `faltam ${lista.get(p)}`})` : n ? `${p} (${n} ${n > 1 ? 'gravadas' : 'gravada'})` : p);
    return l;
  }));
}
el('temas').replaceChildren(...TEMAS.map((t, k) => {
  const l = document.createElement('label'), i = document.createElement('input');
  i.type = 'radio';
  i.name = 'tema';
  i.value = String(k);
  i.checked = !k;
  i.onchange = () => { mostrarPalavras(); atualizarBotoes(); };
  l.append(i, t.nome);
  return l;
}));
{
  const l = document.createElement('label'), i = document.createElement('input');
  l.id = 'temaCompletar';
  l.hidden = true;
  i.type = 'radio';
  i.name = 'tema';
  i.value = COMPLETAR;
  i.onchange = () => { mostrarPalavras(); atualizarBotoes(); };
  l.append(i, document.createElement('span'));
  el('temas').prepend(l);
}

/** Contagem que para assim que a pessoa pede algo ou a câmera desliga. */
async function contarSessao(segundos: number) {
  for (let n = segundos; n > 0 && rodando && !pedido; n--) {
    await cameraPronta();
    sobrepor(String(n), true);
    for (let k = 0; k < 10 && !pedido; k++) await espera(100);
  }
}
const naPlaca = (t: string) => { el('avisoSessao').textContent = t; };

/** Grava uma palavra. Devolve quantas repetições ficaram guardadas. */
async function gravarPalavra(palavra: string, vezes: number): Promise<number> {
  let ids: string[] = [], falhas = 0, segundos = LER_S;
  naPlaca('Prepare o sinal');
  while (ids.length < vezes && falhas < FALHAS_MAX && rodando) {
    await contarSessao(segundos);
    if (!pedido && rodando) {
      naPlaca(`Faça o sinal: ${ids.length + 1} de ${vezes}`);
      const q = normalizar(await gravar());
      if (!pedido && rodando) {
        if (interrompida) naPlaca('A gravação foi interrompida. Vamos repetir.');
        else if (!q || perdeuMaos(q)) { falhas++; naPlaca('Não vi bem suas mãos. Vamos repetir.'); }
        else {
          const a = novaAmostra(palavra, q, 'camera');
          await banco.guardar(a);
          ids.push(a.id);
          falhas = 0;
          naPlaca(`✓ Guardado: ${ids.length} de ${vezes}`);
        }
      }
    }
    segundos = VOLTAR_S;
    if (pedido === 'refazer') {
      await banco.apagar(ids);
      ids = [];
      falhas = 0;
      segundos = LER_S;
      pedido = null;
      naPlaca('Apaguei. Prepare o sinal de novo.');
    } else if (pedido) break;
  }
  return ids.length;
}

botao('btSessao').onclick = async () => {
  const palavras = palavrasMarcadas();
  esperarEscolha(null);
  if (!await comCamera()) return;
  ocupar(true);
  pedido = null;
  // Evita que a tela apague com a pessoa longe do celular. Nem todo navegador tem.
  const tela = await navigator.wakeLock?.request('screen').catch(() => null);
  document.body.classList.add('em-sessao');
  el('placa').hidden = el('controles').hidden = false;
  scrollTo(0, 0);
  botao('btParar').focus({ preventScroll: true });
  const faltaram: string[] = [];
  let guardadas = 0, erro = '';
  try {
    for (const [k, [palavra, vezes]] of palavras.entries()) {
      el('passoSessao').textContent = `Palavra ${k + 1} de ${palavras.length}`;
      el('palavra').textContent = palavra;
      const n = await gravarPalavra(palavra, vezes);
      guardadas += n;
      if (n < vezes) faltaram.push(palavra);
      if (pedido === 'parar' || !rodando) { faltaram.push(...palavras.slice(k + 1).map(([p]) => p)); break; }
      pedido = null;
    }
  } catch { erro = 'Não consegui guardar. O espaço do navegador pode estar cheio.'; }
  const caiu = !rodando;
  pedido = null;
  void tela?.release();
  document.body.classList.remove('em-sessao');
  el('placa').hidden = el('controles').hidden = true;
  desligar();
  dizer('');
  ocupar(false);
  atualizarLista();
  avisar('stSessao', '');
  el('fimSessao').hidden = false;
  el('tituloFim').textContent = erro || (caiu ? 'A câmera parou no meio' : faltaram.length ? 'Sessão encerrada' : 'Sessão completa');
  el('textoFim').textContent = `Gravações guardadas neste aparelho: ${guardadas}.${faltaram.length ? ` Faltou completar: ${faltaram.join(', ')}.` : ''}`;
  botao('btEnviarSessao').disabled = !banco.listar().length;
  el('fimSessao').scrollIntoView({ block: 'start' });
  void mover(el('fimSessao'), botao('btSessao'), true);
  el('fimSessao').focus({ preventScroll: true });
};
botao('btRefazer').onclick = () => { pedido = 'refazer'; };
botao('btPular').onclick = () => { pedido = 'pular'; };
botao('btParar').onclick = () => { pedido = 'parar'; };

// Praticar -------------------------------------------------------------------

const NOMES = { cfg: 'Forma da mão', ori: 'Orientação', loc: 'Local', mov: 'Movimento', exp: 'Expressão' } as const;
const DICAS = {
  cfg: 'Olhe a posição dos dedos.',
  ori: 'Olhe para onde a palma está virada.',
  loc: 'Olhe onde a mão fica em relação ao corpo.',
  mov: 'Olhe o caminho que a mão faz.',
} as const;

botao('btTent').onclick = async () => {
  const sinal = alvo;
  esconderResultado();
  if (!await comCamera()) return;
  const q = await capturar();
  if (!q) { dizer(semMaos(), true); return; }
  dizer('');
  verMaisParecida(q);
  mostrar(avaliar([...banco.listar()], q, sinal), sinal, perdeuMaos(q));
  if (!el('querGuardar').hidden) tentativa = { sinal, quadros: q };
  el('res').scrollIntoView({ block: 'nearest' });
};

function esconderResultado() {
  el('res').hidden = true;
  tentativa = null;
}

/** Guarda a tentativa como mais uma gravação do sinal. Se for um jeito diferente, vira outra forma do modelo. */
botao('btGuardarT').onclick = async () => {
  if (!tentativa) return;
  const t = tentativa;
  tentativa = null; // dois toques rápidos não guardam duas vezes
  try { await banco.guardar(novaAmostra(t.sinal, t.quadros, 'camera')); }
  catch { tentativa = t; avisarT('Não consegui guardar. O espaço do navegador pode estar cheio.', true); return; }
  atualizarLista();
  verMaisParecida(t.quadros);
  el('querGuardar').hidden = true;
  el('dica').textContent = '';
  avisarT(`Guardei como "${t.sinal}" (${rotulo()}).${modelos.length > 1 && modelos.includes(t.quadros) ? ' É outra forma do sinal, e agora ela também vale.' : ''} Só vai para o banco quando você enviar.`);
  (botao('btProximoR').hidden ? botao('btTent') : botao('btProximoR')).focus({ preventScroll: true });
};
const avisarT = (t: string, erro = false) => { el('stGuardarT').textContent = t; el('stGuardarT').classList.toggle('erro', erro); };

function mostrar(nota: Avaliacao, sinal: string, perdeu: boolean) {
  const { resultado: r, melhor } = nota;
  el('res').hidden = false;
  el('querGuardar').hidden = true;
  avisarT('');
  botao('btProximoR').classList.remove('p');
  el('medidas').replaceChildren();
  if (!r || !melhor) { el('veredito').textContent = 'Não deu para comparar'; el('dica').textContent = ''; return; }
  const minimo = Number(campo('rigor').value), ok = acertou(nota, minimo);
  if (!ok && perdeu) {
    el('veredito').textContent = 'A câmera não viu bem suas mãos';
    el('veredito').style.color = 'var(--ink)';
    el('dica').textContent = `${PERDEU} Essa tentativa não contou.`;
    return;
  }
  el('veredito').textContent = `${ok ? '✓ Acertou!' : 'Ficou diferente do modelo.'} Nota ${r.total}`;
  el('veredito').style.color = ok ? 'var(--ok)' : 'var(--ink)';
  botao('btProximoR').classList.toggle('p', ok);
  el('querGuardar').hidden = perdeu;
  el('sobreGuardar').textContent = `${ok ? 'Mais gravações ajudam o app a acertar.' : 'Seu jeito também está certo? Pode ser outra forma do mesmo sinal.'}${pessoas.length > 1 ? ` Vai como ${rotulo()}.` : ''}`;
  botao('btGuardarT').textContent = ok ? 'Guardar esta gravação' : `Está certo, guardar como "${sinal}"`;
  for (const k of Object.keys(NOMES) as (keyof typeof NOMES)[]) {
    const v = r[k];
    if (v === null) continue;
    const linha = document.createElement('div');
    linha.className = 'medida';
    linha.innerHTML = `<span>${NOMES[k]}</span><span class="trilho"><i class="${v < 45 ? 'b' : v < 65 ? 'm' : ''}" style="width:${v}%"></i></span><b>${v}</b>`;
    el('medidas').append(linha);
  }
  const pior = (Object.keys(DICAS) as (keyof typeof DICAS)[]).sort((a, b) => r[a] - r[b])[0];
  el('dica').textContent = ok ? (r.maos ? '' : 'Vi um número de mãos diferente do modelo. Comparei só as mãos que vi.') : !r.maos ? 'Confira se o sinal usa uma ou duas mãos.'
    : melhor.sinal !== sinal && melhor.total >= minimo ? `Ficou mais parecido com "${melhor.sinal}".` : DICAS[pior];
}

/** Repete os pontos como esqueleto, espelhados como a câmera. */
function animar(c: HTMLCanvasElement, quadros: Quadro[]) {
  const g = c.getContext('2d')!, { width: w, height: h } = c, t0 = performance.now(), total = quadros[quadros.length - 1].t + 600;
  const passo = () => {
    const t = (performance.now() - t0) % total;
    let i = 0;
    while (i < quadros.length - 1 && quadros[i + 1].t <= t) i++;
    g.clearRect(0, 0, w, h);
    desenhar(g, quadros[i], p => [w / 2 - p[0] * 0.115, 165 + p[1] * 0.115]);
    animacao = requestAnimationFrame(passo);
  };
  passo();
}
/** Anima o que a tela aberta mostra: o sinal escolhido na lista, o sinal para praticar ou o trecho achado no vídeo. */
function animarModelo() {
  cancelAnimationFrame(animacao);
  ctxModelo.clearRect(0, 0, modelo.width, modelo.height);
  if (el('app').hidden) return;
  if (recem) { animar(el<HTMLCanvasElement>('recem'), recem); return; }
  if (!el('pL').hidden) { if (visto) animar(el<HTMLCanvasElement>('visto'), gravacoesDe(visto.sinal)[visto.vez].quadros); }
  else if (!el('pP').hidden && modelos[forma]) animar(modelo, modelos[forma]);
  else if (!el('pM').hidden && mapaVisto) animar(el<HTMLCanvasElement>('mapa'), mapaVisto.quadros);
  else if (!el('pV').hidden && trechos[noTrecho]) animar(el<HTMLCanvasElement>('trecho'), trechos[noTrecho].quadros);
}

botao('btAlvo').onclick = async () => {
  const s = await procurar('Qual sinal praticar?', banco.listar().map(a => a.sinal), botao('btAlvo'), false);
  if (!s) return;
  esconderResultado();
  praticar(s);
};
/** Sinais que ainda não saíram no sorteio. Só repete depois que todos saírem. */
let fila: string[] = [];
function sortear(): string {
  const nomes = new Set(banco.listar().map(a => a.sinal));
  nomes.delete(alvo);
  fila = fila.filter(n => nomes.has(n));
  if (!fila.length) {
    fila = [...nomes];
    for (let i = fila.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [fila[i], fila[j]] = [fila[j], fila[i]]; }
  }
  return fila[0] ?? '';
}
botao('btProximo').onclick = botao('btProximoR').onclick = () => {
  esconderResultado();
  dizer('');
  praticar(sortear());
  el('cartaoRepetir').scrollIntoView({ block: 'start' });
  botao('btTent').focus({ preventScroll: true });
};
function praticar(sinal: string) {
  alvo = sinal;
  fila = fila.filter(n => n !== sinal);
  el('alvo').textContent = sinal;
  modelos = formas(gravacoesDe(sinal).map(a => a.quadros));
  verForma(0);
}
function verForma(n: number) {
  forma = n;
  el('qualForma').textContent = modelos.length > 1 ? `Forma ${n + 1} de ${modelos.length}, repetindo:` : 'Modelo gravado, repetindo:';
  botao('btForma').hidden = modelos.length < 2;
  animarModelo();
}
/** Mostra a forma mais parecida com a que a pessoa fez: é dela que vêm as notas. */
function verMaisParecida(q: Quadro[]) {
  const notas = modelos.map(m => comparar(m, q)?.total ?? 0);
  verForma(Math.max(0, notas.indexOf(Math.max(...notas))));
}
botao('btForma').onclick = () => verForma((forma + 1) % modelos.length);
campo('rigor').oninput = () => { el('rigorV').textContent = campo('rigor').value; };
campo('soPontos').onchange = () => el('palco').classList.toggle('so-pontos', campo('soPontos').checked);

// Adivinhar ------------------------------------------------------------------

/** Sinal feito, esperando a pessoa dizer qual era. */
let misterio: { quadros: Quadro[]; palpites: string[] } | null = null;
/** Um placar para cada fonte, para poder comparar. */
const placar = { meus: [0, 0], treinados: [0, 0] };

const avisarA = (t: string, erro = false) => { el('stAdiv').textContent = t; el('stAdiv').classList.toggle('erro', erro); };

function mostrarFonte() {
  const n = new Set(banco.listar().map(a => a.sinal)).size, t = fonte === 'treinados', [certas, feitas] = placar[fonte];
  el('sabeA').textContent = t ? (vinte ? 'Escolha um destes sinais, sem me contar qual. Você não precisa gravar antes.' : 'Baixando o modelo.')
    : n < 2 ? 'Grave pelo menos 2 sinais diferentes neste aparelho para eu poder adivinhar.'
    : `Conheço ${n} sinais gravados neste aparelho. Escolha um, sem me contar qual.`;
  el('treinados').hidden = !t || !vinte;
  el('credito').hidden = !t;
  el('placar').textContent = feitas ? `Acertei de primeira: ${certas} de ${feitas}` : '';
}
for (const i of document.querySelectorAll<HTMLInputElement>('input[name=fonte]')) i.onchange = async () => {
  fonte = i.value as typeof fonte;
  avisarA('');
  botao('btAdiv').textContent = 'Começar';
  mostrarFonte();
  atualizarBotoes();
  if (fonte !== 'treinados' || vinte) return;
  try {
    vinte = await treinado.carregar();
    el('treinados').replaceChildren(...vinte.sinais.map(s => { const li = document.createElement('li'); li.textContent = s; return li; }));
  } catch {
    if (fonte !== 'treinados') return;
    el('sabeA').textContent = '';
    avisarA('Não consegui baixar o modelo. Confira a internet, escolha a outra opção e volte para esta.', true);
    return;
  }
  mostrarFonte();
  atualizarBotoes();
};

function mostrarPalpite(m: typeof misterio) {
  misterio = m;
  el('comecoA').hidden = !!m;
  el('palpite').hidden = !m;
  if (!m) return;
  const [um, dois] = m.palpites;
  el('palpite1').textContent = um;
  botao('btSegundo').hidden = !dois;
  botao('btSegundo').textContent = `Era ${dois}`;
  el('palpite').scrollIntoView({ block: 'nearest' });
  el('palpite1').focus({ preventScroll: true });
}
botao('btAdiv').onclick = async () => {
  avisarA('');
  if (!await comCamera()) return;
  const q = await capturar();
  const problema = !q ? semMaos() : perdeuMaos(q) ? PERDEU : '';
  const palpites = !q || problema ? [] : fonte === 'treinados' ? treinado.adivinharTreinado(vinte!, q) : adivinhar([...banco.listar()], q);
  if (q && palpites.length) { dizer(''); mostrarPalpite({ quadros: q, palpites }); return; }
  avisarA(`${problema || 'Não deu para comparar.'} Essa não contou.`, true);
  el('stAdiv').scrollIntoView({ block: 'nearest' });
  botao('btAdiv').focus({ preventScroll: true });
};

/** Guarda a gravação com o nome que a pessoa confirmou e atualiza o placar. */
async function responder(sinal: string) {
  if (!misterio) return;
  const { quadros, palpites } = misterio;
  misterio = null;
  // Sinal que eu não tinha como saber não conta como erro.
  const sabia = (fonte === 'treinados' ? vinte!.sinais : banco.listar().map(a => a.sinal)).includes(sinal);
  if (sabia) placar[fonte][1]++;
  if (sinal === palpites[0]) placar[fonte][0]++;
  let erro = false;
  try { await banco.guardar(novaAmostra(sinal, quadros, 'camera')); } catch { erro = true; }
  atualizarLista();
  voltarAoComeco(erro ? 'Não consegui guardar. O espaço do navegador pode estar cheio.' : `Guardei como "${sinal}".${sabia ? '' : ' Eu ainda não conhecia esse sinal, então não contou.'} Vamos outro?`, erro);
}
function voltarAoComeco(t: string, erro = false) {
  mostrarPalpite(null);
  avisarA(t, erro);
  botao('btAdiv').textContent = 'Fazer outro sinal';
  botao('btAdiv').focus();
}
botao('btSim').onclick = () => misterio && responder(misterio.palpites[0]);
botao('btSegundo').onclick = () => misterio && responder(misterio.palpites[1]);
botao('btOutro').onclick = async () => {
  const s = await procurar('Qual era o sinal?', nomesConhecidos(), botao('btOutro'), true);
  if (s) await responder(s);
};
botao('btNada').onclick = () => voltarAoComeco('Não guardei essa, e ela não contou.');

// Achar em vídeo ------------------------------------------------------------

const avisarV = (t: string, erro = false) => { el('stAchar').textContent = t; el('stAchar').classList.toggle('erro', erro); };
/** Folga antes e depois do trecho, para não cortar o sinal. */
const FOLGA_MS = 250;

botao('btAchar').onclick = () => campo('arqV').click();
botao('btPararV').onclick = () => { pararLeitura = true; };
campo('arqV').onchange = async () => {
  const arquivo = campo('arqV').files?.[0];
  campo('arqV').value = '';
  if (!arquivo) return;
  esperarEscolha(null);
  if (fluxo) desligar();
  ocupar(true);
  pararLeitura = false;
  trechos = [];
  guardadosV = 0;
  botao('btPararV').hidden = false;
  avisarV('Lendo o vídeo. Deixe esta tela aberta.');
  const tela = await navigator.wakeLock?.request('screen').catch(() => null);
  let dezena = 0;
  try {
    const brutos = await lerVideo(arquivo, LONGO_MAX_S, LONGO_QPS, `Use um vídeo de até ${LONGO_MAX_S / 60} minutos.`, pct => {
      if (pct >= dezena + 10) { dezena = Math.floor(pct / 10) * 10; avisarV(`Lendo o vídeo: ${dezena}%. Deixe esta tela aberta.`); }
    });
    const comCorpo = brutos.filter((q): q is Quadro => q.p !== null), video = escalar(comCorpo);
    if (!video) throw new Error('Não vi uma pessoa no vídeo.');
    trechos = achar(banco.listar(), video).flatMap(a => {
      const t0 = comCorpo[0].t, quadros = normalizar(comCorpo.filter(q => q.t - t0 >= a.ini - FOLGA_MS && q.t - t0 <= a.fim + FOLGA_MS));
      return quadros && !perdeuMaos(quadros) ? [{ sinal: a.sinal, quadros, segundo: Math.round((t0 + a.ini) / 1000) }] : [];
    });
    avisarV(trechos.length ? '' : 'Não achei nenhum sinal que eu conheça nesse vídeo.');
  } catch (e) { avisarV(msgErro(e), true); }
  void tela?.release();
  pararLeitura = false;
  botao('btPararV').hidden = true;
  ocupar(false);
  if (trechos.length) mostrarTrecho(0); else botao('btAchar').focus();
};

function mostrarTrecho(k: number) {
  noTrecho = k;
  const a = trechos[k];
  el('comecoV').hidden = !!a;
  el('achado').hidden = !a;
  if (a) {
    el('passoV').textContent = `Achado ${k + 1} de ${trechos.length}, no segundo ${a.segundo}`;
    el('nomeV').textContent = `É "${a.sinal}"?`;
    el('achado').scrollIntoView({ block: 'nearest' });
    el('nomeV').focus({ preventScroll: true });
  } else {
    avisarV(`Gravações guardadas: ${guardadosV}. ${guardadosV ? 'Toque em Enviar gravações para mandar ao banco.' : ''}`);
    trechos = [];
    botao('btAchar').focus();
  }
  animarModelo();
}
async function guardarTrecho(sinal: string) {
  const a = trechos[noTrecho];
  if (!a) return;
  botao('btSimV').disabled = true;
  try {
    await banco.guardar(novaAmostra(sinal, a.quadros, 'video'));
    guardadosV++;
    atualizarLista();
    mostrarTrecho(noTrecho + 1);
  } catch { el('passoV').textContent = 'Não consegui guardar. O espaço do navegador pode estar cheio.'; }
  botao('btSimV').disabled = false;
}
botao('btSimV').onclick = () => guardarTrecho(trechos[noTrecho].sinal);
botao('btNaoV').onclick = () => mostrarTrecho(noTrecho + 1);
botao('btFimV').onclick = () => mostrarTrecho(trechos.length);
botao('btOutroV').onclick = async () => {
  const s = await procurar('Qual é o sinal?', nomesConhecidos(), botao('btOutroV'), true);
  if (s) await guardarTrecho(s);
};

// Anexar mapas de marcação ---------------------------------------------------

const avisarM = (t: string, erro = false) => { el('stMapas').textContent = t; el('stMapas').classList.toggle('erro', erro); };
const MB = 1024 * 1024;
/** Acima disso o navegador do celular costuma fechar a página. */
const MAPA_MAX_MB = 200;
/** O plano grátis do banco tem 500 MB ao todo. */
const AVISO_MB = 100;
let anexos: { nome: string; json: unknown }[] = [];
let mapas: Mapa[] = [];

botao('btMapas').onclick = () => campo('arqM').click();
campo('arqM').onchange = async () => {
  const arquivos = [...campo('arqM').files ?? []];
  campo('arqM').value = '';
  if (!arquivos.length) return;
  fecharMapas();
  ocupar(true);
  const erros: string[] = [];
  const doApp: banco.Importacao = { novas: [], repetidas: [], completadas: [], recusadas: [] };
  let houveDoApp = false, recusado: unknown = null;
  for (const [k, a] of arquivos.entries()) {
    avisarM(`Lendo arquivo ${k + 1} de ${arquivos.length}.`);
    await espera(0);
    if (a.size > MAPA_MAX_MB * MB) { erros.push(`${a.name}: passa de ${MAPA_MAX_MB} MB, divida em partes`); continue; }
    try {
      const t = await a.text(), json = abrirJson(t);
      if ((json as { formato?: unknown } | null)?.formato === 'espelho-sinais') {
        const r = await banco.importar(t, a.name);
        houveDoApp = true;
        doApp.novas.push(...r.novas); doApp.repetidas.push(...r.repetidas); doApp.completadas.push(...r.completadas); doApp.recusadas.push(...r.recusadas);
        if (r.recusadas.length) recusado = json;
      }
      else anexos.push({ nome: a.name, json });
    } catch { erros.push(`${a.name}: não consegui abrir como JSON`); }
  }
  if (doApp.novas.length || doApp.completadas.length) { atualizarLista(); abrirPessoas(); }
  ocupar(false);
  const avisos = [houveDoApp ? contarImportacao(doApp) : '', erros.length ? `Não deu: ${erros.join('; ')}.` : ''].filter(Boolean).join(' ');
  if (!anexos.length) { avisarM(avisos, erros.length > 0 || !!recusado); if (recusado) mostrarEstrutura(recusado); return; }
  const l = converter();
  if (mapas.length) {
    avisarM(avisos, erros.length > 0);
    el('conferir').hidden = false;
    el('tituloM').focus();
    el('conferir').scrollIntoView({ block: 'start' });
  } else {
    const motivo = porque(l);
    avisarM([avisos, motivo || 'Ainda não conheço esse formato. Copie o texto abaixo e me mande no chat para eu adaptar. Ele mostra só a organização, sem os valores.'].filter(Boolean).join(' '), true);
    mostrarEstrutura(anexos[0].json);
    anexos = [];
  }
};

function mostrarEstrutura(json: unknown) {
  campo('estrutura').value = estrutura(json);
  el('desconhecido').hidden = false;
}

/** O que ficou de fora e por quê. Vazio se nada foi reconhecido nem descartado. */
function porque(l: Leitura): string {
  return [
    l.semOmbros ? `Sem os ombros: ${l.semOmbros}. Preciso do corpo (pose) para medir, só as mãos não bastam.` : '',
    l.semMaos ? `Com as mãos sumidas na maior parte: ${l.semMaos}.` : '',
    l.longos ? `Com mais de ${MAXIMO_S} segundos: ${l.longos}. Cada mapa precisa ter um sinal só.` : '',
  ].filter(Boolean).join(' ');
}

/** Lê de novo os anexos com os ajustes da tela e refaz a conferência. */
function converter(): Leitura {
  const aj = { formato: Number(el<HTMLSelectElement>('formatoM').value), ritmo: Number(el<HTMLSelectElement>('ritmoM').value) };
  const t: Leitura = { mapas: [], semOmbros: 0, semMaos: 0, longos: 0, faltaFormato: false, faltaRitmo: false, semProfundidade: false, maosTrocadas: 0 };
  for (const a of anexos) {
    const l = lerMapas(a.json, a.nome, aj);
    for (const m of l.mapas) t.mapas.push(m);
    t.semOmbros += l.semOmbros; t.semMaos += l.semMaos; t.longos += l.longos; t.maosTrocadas += l.maosTrocadas;
    t.faltaFormato ||= l.faltaFormato; t.faltaRitmo ||= l.faltaRitmo; t.semProfundidade ||= l.semProfundidade;
  }
  // Troca de ajuste: mantém os nomes que a pessoa já corrigiu.
  const antes = new Map(linhasM().map(l => [l.original, l]));
  mapas = t.mapas;
  const grupos = new Map<string, Mapa[]>();
  for (const m of mapas) { const g = grupos.get(m.sinal); if (g) g.push(m); else grupos.set(m.sinal, [m]); }
  const gente = new Set(mapas.flatMap(m => m.pessoa ?? [])).size, tamanho = mapas.reduce((s, m) => s + JSON.stringify(m.quadros).length, 0) / MB;
  el('tituloM').textContent = `Mapas prontos: ${mapas.length}`;
  el('foraM').textContent = [
    gente ? `Pessoas diferentes: ${gente}. Cada uma vira um código sorteado.` : '',
    porque(t) && `Ficaram de fora. ${porque(t)}`,
    t.maosTrocadas ? `Mão direita e esquerda estavam trocadas em ${t.maosTrocadas}, e eu consertei.` : '',
    t.semProfundidade ? 'Há mapas sem profundidade: a comparação da forma da mão fica menos certa.' : '',
    `Tamanho: cerca de ${Math.max(1, Math.round(tamanho))} MB.${tamanho > AVISO_MB ? ' É muito para o plano grátis do banco, que tem 500 MB. Desmarque uma parte ou me chame no chat.' : ''}`,
  ].filter(Boolean).join(' ');
  // Um ajuste ruim pode descartar tudo: os seletores continuam na tela para desfazer.
  el('ajFormato').hidden = !t.faltaFormato && !!mapas.length;
  el('ajRitmo').hidden = !t.faltaRitmo && !!mapas.length;
  el('sinaisM').replaceChildren(...[...grupos].map(([sinal, lista], k) => {
    const li = document.createElement('li'), marca = document.createElement('input'), nome = document.createElement('input'), ver = document.createElement('button'), n = document.createElement('span');
    const velho = antes.get(sinal), rotulo = sinal || `sem nome ${k + 1}`;
    li.dataset.sinal = sinal;
    marca.type = 'checkbox';
    marca.checked = velho?.marcado ?? true;
    marca.setAttribute('aria-label', `Guardar ${rotulo}`);
    nome.type = 'text';
    nome.maxLength = 200;
    nome.autocomplete = 'off';
    nome.value = velho?.nome ?? sinal;
    nome.placeholder = 'Nome do sinal';
    nome.setAttribute('aria-label', `Nome do sinal: ${rotulo}`);
    n.className = 'mut';
    n.textContent = `${lista.length} ${lista.length > 1 ? 'mapas' : 'mapa'}`;
    ver.textContent = 'Ver';
    ver.setAttribute('aria-label', `Ver ${rotulo}`);
    let vez = 0;
    ver.onclick = () => { const i = vez++ % lista.length; verMapa(lista[i], `${nome.value || rotulo}, mapa ${i + 1} de ${lista.length}`); el('mapa').scrollIntoView({ block: 'nearest' }); };
    li.append(marca, nome, ver, n);
    return li;
  }));
  const [primeiro] = grupos;
  verMapa(primeiro ? primeiro[1][0] : null, primeiro ? `${primeiro[0] || 'sem nome 1'}, mapa 1 de ${primeiro[1].length}` : '');
  return t;
}
function verMapa(m: Mapa | null, titulo: string) {
  mapaVisto = m;
  el('vendoM').textContent = titulo && `Mostrando: ${titulo}`;
  const c = el<HTMLCanvasElement>('mapa');
  c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
  animarModelo();
}
const linhasM = () => [...el('sinaisM').children].map(li => {
  const [marca, nome] = li.querySelectorAll('input');
  return { original: (li as HTMLElement).dataset.sinal!, marcado: marca.checked, nome: nome.value, campo: nome };
});
function fecharMapas() {
  anexos = [];
  mapas = [];
  el('sinaisM').replaceChildren();
  el('conferir').hidden = el('desconhecido').hidden = true;
  verMapa(null, '');
}
el('formatoM').onchange = el('ritmoM').onchange = () => { converter(); };
botao('btCancelarM').onclick = () => { fecharMapas(); avisarM('Nada foi guardado.'); botao('btMapas').focus(); };
botao('btCopiar').onclick = async () => {
  try { await navigator.clipboard.writeText(campo('estrutura').value); botao('btCopiar').textContent = 'Copiado'; }
  catch { campo('estrutura').select(); botao('btCopiar').textContent = 'Selecionado: copie pelo menu'; }
  setTimeout(() => { botao('btCopiar').textContent = 'Copiar'; }, 3000);
};

botao('btGuardarM').onclick = async () => {
  const linhas = linhasM().filter(l => l.marcado), semNome = linhas.find(l => !l.nome.trim());
  const contar = (t: string) => { el('foraM').textContent = t; };
  if (!linhas.length) { contar('Marque pelo menos um sinal.'); return; }
  if (semNome) { contar('Escreva o nome do sinal na caixa vazia.'); semNome.campo.focus(); return; }
  const nomes = new Map(linhas.map(l => [l.original, l.nome.trim().toLowerCase()]));
  const lista = mapas.filter(m => nomes.has(m.sinal)), codigos = new Map<string, string>();
  ocupar(true);
  let guardados = 0, repetidos = 0, completados = 0, falhou = false;
  for (const [k, m] of lista.entries()) {
    if (k % 20 === 0) { botao('btGuardarM').textContent = `Guardando ${k + 1} de ${lista.length}`; await espera(0); }
    const ja = banco.igualA(m.quadros);
    if (ja) { if (await banco.completarRosto(ja.id, m.quadros)) completados++; else repetidos++; continue; }
    const id = await banco.idDosPontos(m.quadros);
    const a: Amostra = { ...novaAmostra(nomes.get(m.sinal)!, m.quadros, 'video'), id };
    if (m.pessoa) { // nunca o nome que veio no arquivo
      if (!codigos.has(m.pessoa)) codigos.set(m.pessoa, novoCodigo());
      a.pessoa = codigos.get(m.pessoa);
    } else delete a.pessoa; // não se sabe quem é: melhor vazio do que errado
    try { await banco.guardar(a); guardados++; } catch { falhou = true; break; }
  }
  botao('btGuardarM').textContent = 'Guardar';
  ocupar(false);
  atualizarLista();
  fecharMapas();
  avisarM(`Mapas guardados: ${guardados}.${completados ? ` Completei o rosto de ${completados}.` : ''}${repetidos ? ` Já estavam aqui: ${repetidos}.` : ''}${falhou ? ' Parei antes do fim: o espaço do navegador pode estar cheio.' : ''}${guardados ? ' Toque em Enviar gravações para mandar ao banco.' : ''}`, falhou);
  botao('btMapas').focus();
};

await banco.abrir();
atualizarLista();
abrirPessoas();
escolherTela().catch(e => { el('fConta').hidden = false; avisar('stConta', msgErro(e), true); });
