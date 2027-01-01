"""Tira os pontos de uma pasta de vídeos, com o mesmo rastreador e as mesmas opções do app.

Uso: python treino/extrair.py PASTA --fonte nossa|livre|pesquisa
A pasta tem um nível por sinal e outro por pessoa: PASTA/bom dia/pessoa1/1.mp4
Não use nomes nas pastas: o nome da pasta vai junto com os pontos.
Só lê os vídeos: não copia, não altera e não apaga. Quem já foi extraído é pulado.
"""
import argparse, hashlib, json, multiprocessing as mp
from pathlib import Path

DADOS = Path(__file__).parent / 'dados'
POSE = [0, 11, 12, 13, 14, 15, 16]
# Mesma ordem de LINHAS_ROSTO em src/core.ts.
LINHAS = [[70, 63, 105, 66, 107], [300, 293, 334, 296, 336], [33, 160, 159, 158, 133, 153, 145, 144, 33], [263, 387, 386, 385, 362, 380, 374, 373, 263],
          [61, 40, 0, 270, 291, 321, 17, 91, 61], [78, 81, 13, 311, 308, 402, 14, 178, 78], [10, 297, 389, 454, 361, 365, 152, 136, 132, 234, 162, 67, 10], [168, 1]]
ROSTO = list(dict.fromkeys(i for l in LINHAS for i in l))
VIDEOS = {'.mp4', '.mov', '.webm', '.avi', '.mkv', '.m4v'}


def extrair(tarefa):
    video, saida, meta = tarefa
    try:
        import cv2, mediapipe
        c = cv2.VideoCapture(str(video))
        if not c.isOpened():
            return f'ERRO {video}: não abre'
        fps = c.get(cv2.CAP_PROP_FPS) or 30
        passo, quadros, i = max(1, round(fps / 15)), [], 0
        with mediapipe.solutions.holistic.Holistic(model_complexity=1, smooth_landmarks=True, refine_face_landmarks=False,
                                                   min_detection_confidence=.5, min_tracking_confidence=.5) as h:
            while c.grab():
                if i % passo == 0:
                    _, f = c.retrieve()
                    alt, larg = f.shape[:2]
                    p = larg / alt
                    r = h.process(cv2.cvtColor(cv2.resize(f, (round(480 * p), 480), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB))
                    ler = lambda l, ix=range(21): None if l is None else [[round(l.landmark[k].x * p, 5), round(l.landmark[k].y, 5), round(l.landmark[k].z * p, 5)] for k in ix]
                    quadros.append(dict(t=round(i * 1000 / fps), p=ler(r.pose_landmarks, POSE), d=ler(r.right_hand_landmarks),
                                        e=ler(r.left_hand_landmarks), f=ler(r.face_landmarks, ROSTO)))
                i += 1
        temp = saida.with_suffix('.tmp')
        temp.write_text(json.dumps({**meta, 'brutos': quadros}, ensure_ascii=False))
        temp.rename(saida)
        return f'{meta["sinal"]} / {meta["pessoa"]}: {len(quadros)} quadros'
    except Exception as e:
        return f'ERRO {video}: {e!r}'


if __name__ == '__main__':
    a = argparse.ArgumentParser()
    a.add_argument('pasta', type=Path)
    a.add_argument('--fonte', required=True, choices=['nossa', 'livre', 'pesquisa'], help='de quem são os vídeos')
    a.add_argument('--processos', type=int, default=max(1, mp.cpu_count() - 1))
    o = a.parse_args()
    (DADOS / 'pontos').mkdir(parents=True, exist_ok=True)
    tarefas = []
    for v in sorted(o.pasta.glob('*/*/*')):
        if v.suffix.lower() not in VIDEOS:
            continue
        nome = v.relative_to(o.pasta)
        ident = hashlib.sha256(f'{o.pasta.resolve().name}/{nome}'.encode()).hexdigest()[:24]
        saida = DADOS / 'pontos' / f'{ident}.json'
        if not saida.exists():
            tarefas.append((v, saida, dict(id=ident, sinal=nome.parts[0].lower(), pessoa=nome.parts[1].lower(), fonte=o.fonte)))
    print('vídeos novos:', len(tarefas))
    with mp.get_context('spawn').Pool(o.processos) as pool:
        for r in pool.imap_unordered(extrair, tarefas):
            print(r, flush=True)
