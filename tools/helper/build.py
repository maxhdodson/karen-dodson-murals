"""Makes content/helper.json from the measured photos: python tools/helper/build.py look.npz <website folder>
Only pages with at least 8 sorted photos and 70% right in the first two guesses are guessed (measured 23 Dec 2026, photos of one mural kept together).
notes.json: photos looked at one by one. The numbers in quality.py only find candidates; alone they are wrong too often to show her."""
import json,sys,os,re,base64,numpy as np
sys.path.insert(0,os.path.dirname(__file__));from quality import measure
z=np.load(sys.argv[1]);os.chdir(sys.argv[2]);P=json.load(open('tools/helper/prompts.json',encoding='utf-8'));im=list(z['images']);tx=list(z['texts'])
Qm={i:{a:round(float(b),4) for a,b in measure(i).items()} for i in im}
r=lambda n:json.load(open(f'content/{n}.json',encoding='utf-8'));cats=list(P['page'])
OK=['Restaurants', 'Animated Movie Characters', 'Nurseries', 'Superheroes', 'Skies & Stars', 'Literary Characters', 'Under the Sea', 'Castles', 'Abstract Paintings', 'Corporate', 'Jungle & Safari', 'Sports', 'Landscapes']
site={m['image']:[m['category'],*(m.get('alsoOn') or [])] for m in r('murals')['murals'] if not m.get('hidden')}
lab={**{x['image']:[x['category']] for x in r('removed')['photos'] if x.get('category') in cats and x['image'] not in site},**site};names=list(lab)
Y=np.array([[float(c in lab[n]) for c in cats] for n in names])
# --- final model on everything sorted
ix={a:i for i,a in enumerate(im)};X=z['siglip2'].astype(np.float32);T=np.stack([(lambda v:v/np.linalg.norm(v))(z['siglip2_text'][[tx.index(p) for p in P['page'][c]]].mean(0)) for c in cats])
s=X@T.T;I=np.array([ix[n] for n in names]);m=s[I].mean(0);Z=(s-m)/(s[I]-m).std()
Xt=X[I];mu=Y.mean(0);A=np.linalg.solve(Xt@Xt.T+np.eye(len(Xt)),Y-mu);F=X@Xt.T@A+mu+.1*Z;of=np.argsort(-F,1)[:,:2]
EMPTY=[k for k,c in enumerate(cats) if Y[:,k].sum()<3]      # nothing to learn from yet (Flowers): if a photo looks most like one of these, no guess
n={k:tuple(v) for k,v in json.load(open('tools/helper/notes.json',encoding='utf-8')).items()}
for k,v in Qm.items():
    L=max(v['w'],v['h'])
    if L<650:n[k]=(3,'Too small to show big')
    elif L<900 and k not in n:n[k]=(2,'Too small to show big')
# --- strength
Xc=z['clip'].astype(np.float32);g=lambda a,k:np.max(Xc@z['clip_text'][[tx.index(p) for p in P[a][k]]].T,1);sd=lambda v:(v-v.mean())/v.std()
g2=lambda k:np.max(X@z['siglip2_text'][[tx.index(p) for p in P['view'][k]]].T,1);st=.35*sd(g('view','whole')-g('view','close'))-.6*sd(g2('notart'))+.5*sd(np.array([Qm[k]['power'] for k in im])**.5)+.7*sd(g('dark','no')-g('dark','yes'))+.5*sd(g('cut','no')-g('cut','yes'));st=st.argsort().argsort()/(len(st)-1)*70+30
di=z['dino'].astype(np.float32);sim=di@di.T;np.fill_diagonal(sim,0);c=di-di.mean(0);v=c@np.linalg.svd(c,full_matrices=False)[2][:32].T;v=np.round(v/np.abs(v).max(1,keepdims=True)*127).astype(np.int8)
out={}
for i,k in enumerate(im):
    l,t=n.get(k,(1,''));e={'c':[cats[of[i][0]]] if cats[of[i][0]] in OK and F[i][of[i][0]]-F[i][of[i][1]]>.2 and Z[i].argmax() not in EMPTY else [],  # clearly ahead of the next page: right 81% of the time, for 48% of the photos
       's':int(max(0,st[i]-{1:0,2:15,3:40}[l])),'l':l,'v':base64.b64encode(v[i].tobytes()).decode()}
    if t:e['n']=t
    a=[im[j] for j in np.where(sim[i]>.91)[0]]
    if a:e['a']=a
    out[k]=e
json.dump({'made':'2026-12-23','photos':out},open('content/helper.json','w',encoding='utf-8'),separators=(',',':'))
