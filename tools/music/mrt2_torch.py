# Magenta RealTime 2 (the MIDI models) in PyTorch: several pieces at once on a CPU with AMX, without a GPU.
# Rewritten from magenta_rt.jax.{model,depthformer,transformer} 3.0.0, Copyright 2026 Google LLC, Apache License 2.0. Inference only.
import torch, math, time, torch.nn.functional as F
from safetensors import safe_open
P='params/depthformer/'
BF=torch.bfloat16
class Lin:
    def __init__(s,k,b=None,bs=1):           # k: [in,out]
        w=k.t().contiguous().to(BF); s.b=None if b is None else b.to(BF)
        s.w=torch.ops.mkldnn._reorder_linear_weight(w,bs); 
    def __call__(s,x): return torch.ops.mkldnn._linear_pointwise(x,s.w,s.b,'none',[],'')
def rms(x,sc):
    f=x.float(); return (f*torch.rsqrt(f.square().mean(-1,keepdim=True)+1e-6)*sc).to(BF)
def ln(x,sc,b,eps=1e-6):
    f=x.float(); f=f-f.mean(-1,keepdim=True); return (f*torch.rsqrt(f.square().mean(-1,keepdim=True)+eps)*sc+b).to(BF)
SP=1.442695041
class Att:
    def __init__(s,g,pre,bs,cross):
        a=pre+'attention/'; q=g(a+'query_projection/kernel'); s.H,s.D=q.shape[1:]
        f=lambda k:k.reshape(k.shape[0],-1)
        s.q=Lin(f(q),bs=bs); s.k=Lin(f(g(a+'key_projection/kernel')),bs=bs); s.v=Lin(f(g(a+'value_projection/kernel')),bs=bs)
        o=g(pre+'output_projection/kernel'); s.o=Lin(o.reshape(o.shape[0],-1).t(),bs=bs)
        s.sc=SP/math.sqrt(s.D)*F.softplus(g(a+'per_dim_scale'))
        s.pn=g(pre+'pre_norm/scale'); s.qn=g(pre+'post_norm/scale')
        try: s.sk=g(a+'sink_key_embeddings')[0].to(BF); s.sv=g(a+'sink_value_embeddings')[0].to(BF)
        except Exception: s.sk=None
    def start(s,B,W): s.K=torch.zeros(B,s.H,W,s.D,dtype=BF); s.V=torch.zeros(B,s.H,W,s.D,dtype=BF); s.n=0; s.W=W; s.B=B
    def __call__(s,x,src=None):              # x [B,D]
        y=rms(x,s.pn); z=y if src is None else src; B=s.B
        q=s.q(y).view(B,s.H,1,s.D); i=s.n%s.W; s.n+=1; m=min(s.n,s.W)
        s.K[:,:,i]=s.k(z).view(B,s.H,s.D); s.V[:,:,i]=s.v(z).view(B,s.H,s.D)
        L=torch.matmul((q.float()*s.sc).to(BF),s.K[:,:,:m].transpose(-1,-2)).float()
        if s.sk is not None: L=torch.cat([(q.float()*s.sk.float()[None,:,None]).sum(-1,keepdim=True),L],-1)
        p=L.softmax(-1).to(BF)
        if s.sk is not None: c=torch.matmul(p[...,1:],s.V[:,:,:m])+p[...,:1]*s.sv[None,:,None]
        else: c=torch.matmul(p,s.V[:,:,:m])
        return x+rms(s.o(c.reshape(B,-1)),s.qn)
class FF:
    def __init__(s,g,pre,bs):
        s.a=Lin(g(pre+'ffn_layer1/kernel'),g(pre+'ffn_layer1/bias'),bs); s.b=Lin(g(pre+'ffn_layer2/kernel'),g(pre+'ffn_layer2/bias'),bs)
        s.pn=g(pre+'pre_norm/scale'); s.qn=g(pre+'post_norm/scale')
    def __call__(s,x): return x+rms(s.b(F.gelu(s.a(rms(x,s.pn)),approximate='tanh')),s.qn)
class MRT:
    Q=12; C=1024; R=6
    def __init__(s,path,bs,win):
        f=safe_open(path,'pt'); keys=set(f.keys())
        def g(k):
            if P+k not in keys: raise KeyError(k)
            return f.get_tensor(P+k)
        s.bs=bs; s.win=win+1
        s.emb=g('decoder/decoder_embedding/embedding/embedding'); s.emb=(s.emb*math.sqrt(s.emb.shape[1])).to(BF)
        e='encoder/body/'
        s.mu=g(e+'layers_1/branched_mulan_embedder/mulan_embedder/mulan_dequantizer/embedding'); s.mp=g(e+'layers_1/branched_mulan_embedder/mulan_embedder/depth_input_adapter/kernel')
        s.rg=g(e+'layers_1/branched_regular_embedder/regular_embedder/embedding'); s.es,s.eb=g(e+'encoder_ln/scale'),g(e+'encoder_ln/bias')
        n=lambda b:len({k.split('x_layers_')[1].split('/')[0] for k in keys if b+'/transformer/x_layers_' in k})
        s.T=[]
        for i in range(n('temporal_body')):
            p=f'decoder/temporal_body/transformer/x_layers_{i}/'; s.T.append((Att(g,p+'self_attention/',bs,0),Att(g,p+'cross_attention/',bs,1),FF(g,p+'ffn/',bs)))
        d='decoder/depth_body/'; s.ad=Lin(g(d+'depth_input_adapter/kernel'),bs=bs) if P+d+'depth_input_adapter/kernel' in keys else (lambda x:x)
        s.Z=[]
        for i in range(n('depth_body')):
            p=d+f'transformer/x_layers_{i}/'; s.Z.append((Att(g,p+'self_attention/',bs,0),FF(g,p+'ffn/',bs)))
        s.fs,s.fb=g(d+'final_ln/scale'),g(d+'final_ln/bias'); k,b=g(d+'to_logits/kernel'),g(d+'to_logits/bias')
        s.out=[Lin(k[:,6+i*1024:6+i*1024+1024],b[6+i*1024:6+i*1024+1024],bs) for i in range(12)]
        voc=[11]*128+[9]+[47]*2+[15]; o=torch.tensor([0]+voc[:-1]).cumsum(0)
        s.ro=o+torch.tensor([7]*129+[6]*3); s.mo=torch.arange(12)*1031+7
    def start(s,seed=0):
        for a,c,_ in s.T: a.start(s.bs,s.win); c.start(s.bs,s.win)
        s.prev=torch.zeros(s.bs,12,dtype=torch.long); s.g=torch.Generator().manual_seed(seed)
    def encode(s,style,rest):                # style [B,12] (-1 = masked), rest [B,132]: 128 notes, drum, cfg style, cfg notes, cfg drums
        a=s.mu[style+s.mo].sum(1)@s.mp; b=s.rg[rest+s.ro].mean(1)
        return ln((a+b)/2,s.es,s.eb)
    @torch.inference_mode()
    def step(s,style,rest,temp,topk):        # temp [B]
        src=s.encode(style,rest); x=s.emb[s.prev].float().mean(1).to(BF)
        for a,c,f in s.T: x=f(c(a(x),src))
        for a,_ in s.Z: a.start(s.bs,12)
        out=[]
        for q in range(12):
            h=s.ad(x)
            for a,f in s.Z: h=f(a(h))
            L=s.out[q](ln(h,s.fs,s.fb)).float(); L=torch.tanh(L/30)*30
            v=L.topk(topk,-1); u=torch.rand(v.values.shape,generator=s.g).clamp_(1e-9,1-1e-7)
            j=(v.values-torch.log(-torch.log(u))*temp[:,None]).argmax(-1,keepdim=True)
            t=v.indices.gather(-1,j)[:,0]+6+q*1024; out.append(t); x=s.emb[t]
        s.prev=torch.stack(out,1); return s.prev-6-torch.arange(12)*1024
