import * as T from 'three';
import {caixa,grupo} from '../assets/scenery/produtos74.js';
import {fundirEstatico} from './lotes.js';

// Amostrar o percurso inteiro na montagem evita piscar vegetação no meio de um plano.
export function faixaLivre(cena) {
  const {inicio,fim}=cena.def, zonas=[];
  if (!cena.ctx?.cameraEm) return zonas;
  for (const k of [0,.25,.5,.75,1]){
    const {pos,look}=cena.ctx.cameraEm(cena,inicio+(fim-inicio)*k) || {};
    if (!pos?.isVector3 || !look?.isVector3) continue;
    const n=Math.max(1,Math.min(24,Math.ceil(pos.distanceTo(look))));
    for(let i=0;i<=n;i++){
      const p=pos.clone().lerp(look,i/n);
      if(p.y<9)zonas.push({x:p.x,z:p.z,r:Math.min(3,1.1+pos.distanceTo(p)*.16)});
    }
  }
  return zonas;
}

// A escada do segundo piso ocupa o vão acima da primeira. Para vistas pelo
// comprimento, escolher o lado livre da escada inferior durante todo o percurso.
export function liberarAtrio({pos,look},fundo){
  if(fundo!=='shopping'||pos.x>=4||look.x<6||pos.y<5.5||look.y>=5.5||Math.abs(look.z)>3)return;
  pos.z=Math.min(pos.z,-2.4);pos.y=Math.min(pos.y,6.35);look.z=Math.min(look.z,-1.6);
}
export function acabamento(w,comp,H,azulejo,janelas,noite){
  const g=grupo(w), marfim='#eee9dc', preto='#333034';
  for(const [x,y] of [[-comp*.32,.32],[comp*.34,1.18]]){
    caixa(g,marfim,.095,.138,.019,x,y,.045,.008);
    if(y>1)caixa(g,'#b6b1a4',.058,.071,.013,x,y,.06,.005);
    else for(const s of [-1,1])caixa(g,preto,.012,.015,.004,x+s*.018,y,.055);
  }
  if(azulejo){
    for(let x=-comp/2+.38;x<comp/2;x+=.38)caixa(g,marfim,.009,H*.42,.004,x,H*.21,.032);
    for(let y=.38;y<H*.42;y+=.38)caixa(g,marfim,comp,.009,.004,0,y,.036);
  }
  if(janelas)for(const x of [-comp*.22,comp*.22]){
    const janela=grupo(g,x,1.85,.08);
    caixa(janela,noite?'#243467':'#80cfe9',1.49,1.19,.008,0,0,0);
    for(let i=0;i<6;i++){
      const h=.21+(i*41%56)/100;
      caixa(janela,i%2?'#607b90':'#97aab2',.245,h,.01,(i-2.5)*.245,h/2-.59,.009);
      for(let k=0;k<h-.1;k+=.14)caixa(janela,noite?'#ffcb70':'#d0e4ea',.108,.071,.004,(i-2.5)*.245,k-.52,.017);
    }
    caixa(janela,marfim,.046,1.24,.035,0,0,.035);
    caixa(janela,marfim,1.66,.051,.19,0,-.61,.036);
    caixa(janela,preto,1.88,.033,.033,0,.756,.068);
    for(const s of [-1,1])for(let i=0;i<4;i++)
      caixa(janela,i%2?'#efc69c':'#fcdeb7',.089,1.58,.059,s*(.65+.069*i),-.046,.071+.021*(i%2),.018,'tecido');
  }
  fundirEstatico(g);
}

export function desgaste(g,o){
  if(o.asset!=="forma" || !Array.isArray(o.params?.tamanho))return;
  const [w,h,d]=o.params.tamanho;
  if(o.params?.tipo!=='caixa'||!(w>=4&&d>=15&&h<=.25)||!(/asf(alto)?|pista|estrada/i.test(o.id)||o.params.material==='asfalto'))return;
  const z0=-d/2;
  for(let i=0;i<Math.min(48,Math.floor(d/6));i++){
    const x=((i*17)%9-4)*w*.087,z=z0+3+i*6;
    caixa(g,i%2?'#43484e':'#55595f',.87+i%3,.004,1.45,x,h+.002,z).rotation.y=.06*Math.sin(i);
    if(i%3)continue;
    const m=new T.Mesh(new T.CylinderGeometry(.32,.32,.009,12),new T.MeshStandardMaterial({color:'#252933'}));
    m.position.set(x,h+.007,z);g.add(m);
    for(let j=-2;j<=2;j++)caixa(g,'#686b70',.45,.005,.027,x,h+.014,z+j*.09);
  }
}
