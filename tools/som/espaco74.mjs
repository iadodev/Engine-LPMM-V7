import { SR } from './sintetizador.mjs';
const camadas={
 rua:['motor','vento'],cidade_real:['motor','vento'],cidade:['motor','vento'],bairro:['motor','passaros'],
 cozinha:['sala','agua'],shopping:['sala','zumbido'],floresta:['vento','passaros'],mata:['vento','passaros'],
 campo:['vento','passaros'],escritorio:['sala','zumbido'],home_office:['sala','zumbido'],quarto:['sala'],sala_de_estar:['sala']
};
const ponto=p=>Array.isArray(p)?(p.length===2?[p[0],0,p[1]]:p):null;
export function espaco(cena,fonte,t){
 const cam=cena.camera||{}, a=cam.chaves?.findLast(k=>k.t<=t)||cam.de||cam;
 const olho=ponto(a.pos)||[0,1.6,5],alvo=ponto(a.olha)||[0,1,0];
 let pos=ponto(fonte?.pos);
 for(const m of fonte?.movimentos||[]){
   const q=ponto(m.para);
   if(q&&pos&&t>=m.de)pos=pos.map((x,i)=>x+(q[i]-x)*Math.min(1,(t-m.de)/Math.max(.001,m.ate-m.de)));
 }
 if(!pos)return {pan:0,dist:0};
 const dx=pos[0]-olho[0],dz=pos[2]-olho[2],vx=alvo[0]-olho[0],vz=alvo[2]-olho[2];
 const dist=Math.hypot(dx,pos[1]-olho[1],dz);
 const lateral=(vx*dz-vz*dx)/Math.max(.001,Math.hypot(vx,vz));
 return {pan:Math.max(-.9,Math.min(.9,lateral/Math.max(.5,dist*.29))),dist};
}
const materialPadrao={madeira:'passo_madeira',metal:'metal',vidro:'vidro',tecido:'tecido',plastico:'plastico',agua:'agua'};
export function sonorizar(sb,cena,add){
 const {inicio:ini,fim}=cena,amb={...sb.ambiente,...cena.ambiente};
 const fundo=amb.fundo||'campo',interno=/quarto|cozinha|sala|shopping|office|escritorio|loja|fabrica|cinema|museu/.test(fundo);
 const piso=amb.pisoSom||(/campo|mata|floresta|fazenda/.test(fundo)?'grama':/quarto|sala|office/.test(fundo)?'madeira':'piso');
 const som=(id,t,v,fonte,ate)=>{if(id&&t<fim)add(id,t,v,ate,{...espaco(cena,fonte,t),interno,fonte:fonte?.id});};
 for(const [i,id] of (camadas[fundo]||[]).entries())if(amb.som!==false && ini+i*.24<fim)add(id,ini+i*.24,.049,fim,{pan:i ? .42 : -.32,interno});
 for(const o of cena.objetos||[]){
   if(o.som===false)continue;
   const def=Array.isArray(sb.objetosNovos) ? sb.objetosNovos.find(d=>d.id===o.asset) : undefined;
   const mat=o.material||def?.material;
   const id=o.som||def?.som||materialPadrao[mat]||(/celular|tablet/.test(o.asset)?'toque':/mala/.test(o.asset)?'ziper':/porta|geladeira/.test(o.asset)?'porta':/mochila|roupa/.test(o.asset)?'tecido':/vidro|janela/.test(o.asset)?'vidro':def?'plastico':null);
   const t=o.etapa?.[0]?.[0]??o.aparece??o.movimentos?.[0]?.de??ini;
   if(id==='toque'){
     for(let k=1;k<=3;k++)som(id,Math.max(t,ini)+.625*k,.28,o);
     if(o.params?.tela==='pagamento')som('acerto',t+.67,.33,o);
   }else som(id,t,.36,o,id==='agua'?fim:undefined);
 }
 for(const p of cena.personagens||[]){
   for(const m of p.movimentos||[]){
     if(!['walk','run','andar_celular','walk_slow','stroll'].includes(m.clip||'walk'))continue;
     for(let t=m.de+.1;t<m.ate;t+=m.clip==='run'?.3:.52)som('passo_'+piso,t,.32,p);
   }
   for(const a of p.acoes||[])if(a.som)som(a.som,a.de??ini,a.volume??.3,p,a.ate);
 }
 if(cena.batida==='tensao')som('relogio',ini,.17,null,fim);
 if(cena.batida==='acerto')som('acerto',ini+.12,.28);
 if(cena.batida==='final')som('conclusao',ini,.26);
}
export function inserir(L,R,b,inicio,final,vol,cue){
 const p=Math.min(1,Math.max(-1,cue.pan||0)),g=vol/(1+.115*Math.max(0,(cue.dist||0)-2));
 const a=g*Math.sqrt(1-p),bDir=g*Math.sqrt(1+p);
 const eco=cue.interno?[Math.round(.027*SR),Math.round(.048*SR),Math.round(.069*SR)]:[];
 const n=Math.min(final,L.length)-inicio;
 const rampa=Math.min(.03*SR,n/2);
 for(let k=0;k<n;k++){
   const j=k+inicio;
   const s=b[k%b.length]*(cue.ate!==undefined?Math.min(1,k/rampa,(n-1-k)/rampa):1);
   L[j]+=s*a;R[j]+=s*bDir;
   for(let i=0;i<eco.length;i++)if(j+eco[i]<L.length){
     const q=s*.11/(1+i);
     L[j+eco[i]]+=q*(i%2?a:bDir);R[j+eco[i]]+=q*(i%2?bDir:a);
   }
 }
}
