"""Treina o modelo pequeno de reconhecimento com dados/amostras.json.

  python treino/treinar.py medir              acerto em cada pessoa, sempre fora do treino
  python treino/treinar.py exportar NOME      treina com todas e grava NOME.json e NOME.bin em dados/modelos

Por padrão usa só 'nossa' e 'livre', que podem ir para um produto vendido.
Com --pesquisa entram também as de estudo: esse modelo não pode ir para o jogo.
A preparação dos pontos tem de ser igual à do leitor (src/treinado.ts, no commit fb47ff8).
"""
import argparse, collections, json, random
from pathlib import Path
import numpy as np, torch, torch.nn as nn, torch.nn.functional as F

DADOS = Path(__file__).parent / 'dados'
T=48
def carregar(f, fontes, minimo):
    bruto=[x for x in json.load(open(f)) if x['fonte'] in fontes]
    gente=collections.defaultdict(set)
    for x in bruto: gente[x['sinal']].add(x['pessoa'])
    R=[]
    for x in bruto:
        if len(gente[x['sinal']])<minimo: continue
        q=x['quadros'];t=np.array([a['t'] for a in q],float);n=len(q)
        def arr(k,m):
            v=np.zeros((n,m,2),np.float32);o=np.zeros(n,np.float32)
            for i,a in enumerate(q):
                if a[k]: v[i]=np.array(a[k],np.float32)[:,:2]/1000;o[i]=1
            return v,o
        d,od=arr('d',21);e,oe=arr('e',21);p,_=arr('p',7);R.append(dict(s=x['sinal'],p=x['pessoa'],t=t,d=d,e=e,c=p,od=od,oe=oe))
    return R
def amostra(x,treino):
    d,e,c,od,oe,t=x['d'].copy(),x['e'].copy(),x['c'].copy(),x['od'].copy(),x['oe'].copy(),x['t']
    a,b=t[0],t[-1]
    vis=np.where(np.minimum(np.where(od>0,d[:,0,1],9),np.where(oe>0,e[:,0,1],9))<.7)[0]
    if len(vis)>=6: a,b=t[vis[0]],t[vis[-1]]
    if treino:
        D=b-a;a+=random.uniform(-.05,.1)*D;b-=random.uniform(-.05,.1)*D
        if random.random()<.25: (od if random.random()<.5 else oe)[:]=0           # camera perde uma mao
        for o in(od,oe):
            if random.random()<.4: o[np.random.rand(len(o))<random.uniform(0,.5)]=0 # falhas soltas
        g=random.uniform(-.15,.15);s=random.uniform(.85,1.15);R=np.array([[np.cos(g),-np.sin(g)],[np.sin(g),np.cos(g)]],np.float32)*s
        R=R@np.diag([random.uniform(.9,1.1),random.uniform(.9,1.1)]).astype(np.float32)
        z=np.random.randn(2).astype(np.float32)*.07
        d,e,c=d@R.T+z,e@R.T+z,c@R.T+z
        if random.random()<.5: # canhoto
            d,e=e*[-1,1],d*[-1,1];od,oe=oe,od;c=(c*[-1,1])[:,[0,2,1,4,3,6,5]]
    k=np.linspace(0,1,T)
    if treino: w=random.uniform(.75,1.3);k=k**w
    ix=np.abs(t[None]-(a+k*(b-a))[:,None]).argmin(1)
    def mao(h,o):
        h,o=h[ix],o[ix];r=h[:,:1];tam=np.linalg.norm(h[:,9]-h[:,0],axis=1)[:,None,None]+.05
        f=((h-r)/tam)[:,1:].reshape(T,-1);return np.concatenate([f,r[:,0]*1.0,o[:,None]],1)*o[:,None]
    c=c[ix][:,[0,3,4,5,6]].reshape(T,-1)
    X=np.concatenate([mao(d,od),mao(e,oe),c],1).astype(np.float32)
    V=np.zeros_like(X);V[1:]=X[1:]-X[:-1];return np.concatenate([X,V],1)
class Rede(nn.Module):
    def __init__(s,f,n,c=128):
        super().__init__();s.i=nn.Sequential(nn.Linear(f,c),nn.LayerNorm(c),nn.GELU())
        s.b=nn.ModuleList([nn.Sequential(nn.Conv1d(c,c,7,padding=3*d,dilation=d,groups=c),nn.BatchNorm1d(c),nn.Conv1d(c,2*c,1),nn.GELU(),nn.Dropout(.2),nn.Conv1d(2*c,c,1)) for d in(1,1,2,2)])
        s.e=nn.Sequential(nn.Dropout(.3),nn.Linear(2*c,96));s.w=nn.Parameter(torch.randn(n,96))
    def emb(s,x):
        x=s.i(x).transpose(1,2)
        for b in s.b: x=x+b(x)
        return F.normalize(s.e(torch.cat([x.mean(2),x.amax(2)],1)),dim=1)
    def forward(s,x): return 16*s.emb(x)@F.normalize(s.w,dim=1).T
def treinar(tr,cls,ep,semente=0):
    random.seed(semente);np.random.seed(semente);torch.manual_seed(semente)
    X=amostra(tr[0],False);r=Rede(X.shape[1],len(cls));o=torch.optim.AdamW(r.parameters(),2e-3,weight_decay=.05);B=64
    N=ep*(len(tr)//B+1);sc=torch.optim.lr_scheduler.OneCycleLR(o,4e-3,total_steps=N);r.train()
    for _ in range(ep):
        ix=np.random.permutation(len(tr))
        for i in range(0,len(ix),B):
            if len(ix[i:i+B])<2: sc.step();continue
            x=torch.tensor(np.stack([amostra(tr[j],True) for j in ix[i:i+B]]));y=torch.tensor([cls.index(tr[j]['s']) for j in ix[i:i+B]])
            l=F.cross_entropy(r(x),y,label_smoothing=.1);o.zero_grad();l.backward();nn.utils.clip_grad_norm_(r.parameters(),1);o.step();sc.step()
    return r.eval()
def notas(r,a):
    with torch.no_grad(): return r(torch.tensor(np.stack([amostra(x,False) for x in a]))).numpy()
def medir(a,ep):
    """Uma pessoa de fora por vez. Gravação sem pessoa não entra: poderia ser da pessoa testada."""
    a=[x for x in a if x['p']];certo=dois=total=0
    for fora in sorted({x['p'] for x in a}):
        tr=[x for x in a if x['p']!=fora];cls=sorted({x['s'] for x in tr});te=[x for x in a if x['p']==fora and x['s'] in cls]
        if len(cls)<2 or not te: print(fora,'sem sinais em comum com as outras pessoas');continue
        o=np.argsort(-notas(treinar(tr,cls,ep),te),1);um=sum(cls[i[0]]==x['s'] for i,x in zip(o,te));d=sum(x['s'] in [cls[k] for k in i[:2]] for i,x in zip(o,te))
        certo+=um;dois+=d;total+=len(te);print(f'{fora}: {um} de {len(te)} de primeira, {d} entre os 2 primeiros',flush=True)
    if total: print(f'total: {certo} de {total} ({100*certo/total:.0f}%), {dois} entre os 2 primeiros')
def exportar(a,ep,nome,fontes):
    """Pesos em 16 bits, no formato que o leitor lê (src/treinado.ts, no commit fb47ff8)."""
    cls=sorted({x['s'] for x in a});r=treinar(a,cls,ep)
    P={'i.w':r.i[0].weight,'i.b':r.i[0].bias,'n.w':r.i[1].weight,'n.b':r.i[1].bias}
    for n,b in enumerate(r.b):
        bn=b[1];g=bn.weight/torch.sqrt(bn.running_var+bn.eps)
        P[f'{n}.t.w']=b[0].weight[:,0]*g[:,None];P[f'{n}.t.b']=(b[0].bias-bn.running_mean)*g+bn.bias
        P[f'{n}.a.w']=b[2].weight[:,:,0];P[f'{n}.a.b']=b[2].bias;P[f'{n}.f.w']=b[5].weight[:,:,0];P[f'{n}.f.b']=b[5].bias
    P['e.w']=r.e[1].weight;P['e.b']=r.e[1].bias;P['s.w']=F.normalize(r.w,dim=1)
    tens=[];b=b''
    for k,v in P.items():
        v=v.detach().numpy().ravel();e=float(np.abs(v).max()/32767) or 1.;tens.append(dict(nome=k,n=int(v.size),escala=e));b+=np.round(v/e).astype('<i2').tobytes()
    s=DADOS/'modelos';s.mkdir(exist_ok=True)
    (s/f'{nome}.json').write_text(json.dumps(dict(sinais=cls,fontes=sorted(fontes),tensores=tens),ensure_ascii=False,separators=(',',':')));(s/f'{nome}.bin').write_bytes(b)
    print('gravado em',s/nome,'| sinais',len(cls),'|',len(b)//1024,'KB')
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('acao',choices=['medir','exportar']);p.add_argument('nome',nargs='?')
    p.add_argument('--pesquisa',action='store_true',help='inclui dados só para estudo');p.add_argument('--epocas',type=int,default=40)
    p.add_argument('--minimo',type=int,default=2,help='pessoas que cada sinal precisa ter');o=p.parse_args()
    if o.acao=='exportar' and not o.nome: p.error('diga o nome do modelo')
    if o.pesquisa and o.nome and 'pesquisa' not in o.nome: p.error("modelo com dados de estudo precisa ter 'pesquisa' no nome")
    fontes={'nossa','livre'}|({'pesquisa'} if o.pesquisa else set());a=carregar(DADOS/'amostras.json',fontes,o.minimo)
    if not a: p.error(f'nenhum sinal com {o.minimo} pessoas ou mais')
    print('gravações:',len(a),'| fontes:',', '.join(sorted(fontes)))
    medir(a,o.epocas) if o.acao=='medir' else exportar(a,o.epocas,o.nome,fontes)
