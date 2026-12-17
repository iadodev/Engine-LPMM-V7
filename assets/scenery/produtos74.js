import * as T from 'three';
import { rbox, cylinder, sphere, torus } from '../characters/helpers.js';
import { perfil, display, TELAS } from './telas74.js';

const escuro='#182337', metal='#91a4b6', luz='#c4e9ff', tecido='#303958', ouro='#ffb633';
const par=[-1,1];
export function grupo(g,x=0,y=0,z=0){
  const m=new T.Group();g.add(m);m.position.set(x,y,z);return m;
}
function peca(g,geo,cor,x,y,z,tipo='plastico'){
  const m=new T.Mesh(geo,new T.MeshStandardMaterial({color:cor,roughness:tipo==='metal'?.28:tipo==='tecido'?1:.62,metalness:tipo==='metal'?.64:0,flatShading:true}));
  m.material.name=tipo;g.add(m);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;return m;
}
export const caixa=(g,c,w,h,d,x,y,z,r=0,tipo)=>peca(g,r?rbox(w,h,d,r):new T.BoxGeometry(w,h,d),c,x,y,z,tipo);
const disco=(g,c,r,d,x,y,z)=>{const a=peca(g,cylinder(r,r,d,12),c,x,y,z,'metal');a.rotation.x=Math.PI/2;return a;};
export function celular(g,p={},invertido=false) {
  const h=p.tamanho??.15, leve=p.leve;
  const f=grupo(g,0,h/2,0); f.scale.setScalar(h/150); if(invertido)f.rotation.y=Math.PI;
  const casco=(w,a,r,d,c,z)=>peca(f,perfil(w,a,r,d),c,0,0,z,'metal');
  if(p.capinha)casco(73,153,12,8,typeof p.capinha==='string'?p.capinha:'#008479',-1);
  casco(70,150,10,6.5,escuro,0);
  const tela=TELAS.includes(p.tela)?p.tela:'bloqueio';
  const painel=grupo(f);
  const {m,animar}=display(painel,p,65,144,4.2,tela,leve);
  peca(painel,perfil(18,4,2,.4),escuro,0,67,4.55);
  const costas=grupo(f,17,55,-4.8);
  peca(costas,perfil(28,32,6,3),'#374660',0,0,0,'metal');
  for(const [x,y] of [[-6,8],[6,1],[-6,-7]]){
    disco(costas,metal,6,2,x,y,-2);disco(costas,escuro,4.8,1,x,y,-3.3);
    if(!leve)disco(costas,'#577ace',2,.6,x+1,y+1,-4);
  }
  disco(costas,'#fff5c3',2.7,1,6,11,-2);
  if (!leve){
    for(const [s,y] of [[1,18],[-1,29],[-1,12]])caixa(f,escuro,2.4,13,3,s*35,y,0,.7,'metal');
    caixa(f,escuro,12,1,3,0,-74.8,0,.4);
    for(const s of par)for(let i=0;i<4;i++)caixa(f,escuro,1.6,1,2,s*(12+3*i),-74.8,0);
  if (h>.82) {
    const vidro=new T.Mesh(perfil(65,144,6),new T.MeshStandardMaterial({name:'vidro',color:luz,roughness:.1,transparent:true,opacity:.065,depthWrite:false}));
    vidro.position.z=4.35;vidro.userData.semSombra=true;painel.add(vidro);
    }
  }
  g.userData.som='toque';g.userData.tela=tela;
  if (!leve) {
    g.userData.mexem=[painel,costas,m];
    g.userData.update=animar;
  }
  if(!leve && Array.isArray(p.toque) && p.toque.length===3 && p.toque.every(Number.isFinite)){
    // Close em primeira pessoa. A ponta do dedo toca o vidro uma vez e sai do quadro.
    const [em,x,y]=p.toque, mao=grupo(f), pele='#e6a753';
    mao.rotation.z=-.48;
    const dedo=grupo(mao);
    peca(dedo,sphere(7.4),pele,0,0,0);
    peca(dedo,cylinder(7.4,9,30,10),pele,15,0,0).rotation.z=-Math.PI/2;
    caixa(dedo,'#ffd697',9,8,1.8,2,0,6.5,.8);
    caixa(mao,pele,41,39,21,45,-11,1,9);
    for(let j=0;j<3;j++) caixa(mao,pele,24-j*2,10,14,28+j*4,-10-j*9,3,4);
    caixa(mao,'#18beac',42,36,25,75,-11,1,7);
    g.userData.mexem.push(mao);
    g.userData.update=t=>{
      animar(t);
      const u=Math.min(1,Math.abs(t-em)/.46);
      mao.visible=u<1;
      mao.position.set((x-.5)*65+u*u*104,(.5-y)*144-u*12,11.9+u*34);
    };
  }
  // Encaixar as lentes antes de girar o aparelho para a montagem do vidro.
  g.userData.setProgress=q=>{
    costas.position.z=-4.8-23*Math.max(0,1-q/.35);
    painel.position.z=18*Math.min(1,(1-q)/.6);
    painel.visible=q>.38;
  };
  if(p.luz){const l=new T.PointLight(0x8bccff,.075,.85,2);l.position.z=34;f.add(l);}
  return f;
}

function rodas(g){
  for(const x of par)for(const z of par){
    const a=grupo(g,.164*x,.032,.089*z);
    a.userData.wheelRadius=.032;
    peca(a,cylinder(.032,.032,.035,12),escuro,0,0,0).rotation.z=Math.PI/2;
    peca(a,cylinder(.015,.015,.039,8),metal,0,0,0,'metal').rotation.z=Math.PI/2;
    caixa(a,ouro,.042,.005,.018,0,.005,0);
    caixa(g,escuro,.043,.024,.053,x*.164,.064,z*.089,.006);
  }
}
export function mala(g,p={}){
  const cor=p.principal||'#e0483a',friso=p.friso||'#b52635';
  caixa(g,escuro,.397,.566,.212,0,.355,0,.047);
  for(const s of par){
    caixa(g,cor,.416,.579,.121,0,.356,.069*s,.052);
    for(let i=-2;i<=2;i++)caixa(g,friso,.023,.452,.024,i*.062,.35,.129*s,.011);
  }
  caixa(g,metal,.401,.561,.005,0,.356,0,.002,'metal');
  rodas(g);
  for(const x of par) {
    caixa(g,escuro,.049,.054,.022,.16*x,.118,.115,.01);
    caixa(g,escuro,.035,.022,.045,x*.095,.65,-.074,.009);
  }
  const alca=grupo(g,0,.66,-.074);
  for(const s of par)caixa(alca,metal,.017,.3,.019,.095*s,-.15,0,.006,'metal');
  caixa(alca,escuro,.241,.037,.04,0,0,0,.014);
  caixa(alca,metal,.059,.008,.018,0,.018,0,.003,'metal');
  caixa(g,escuro,.153,.035,.036,0,.654,.023,.012);
  caixa(g,escuro,.012,.014,.081,.116,.609,.121);
  const etiqueta=grupo(g,.1,.556,.152);etiqueta.rotation.z=-.29;
  caixa(etiqueta,escuro,.012,.118,.008,0,.06,0);
  caixa(etiqueta,ouro,.075,.103,.009,0,0,.002,.004);
  caixa(etiqueta,'#fff5ce',.064,.052,.004,0,-.009,.008);
  for(let i=0;i<6;i++)caixa(etiqueta,escuro,.003+i%2*.002,.025,.002,-.023+.009*i,-.012,.011);
  g.userData.setProgress=q=>alca.position.y=.69+.27*q;
  g.userData.ajustarAlca=altura=>{
    const y=Math.max(.67,Math.min(1.5,altura));
    alca.position.y=y;
    for(const haste of alca.children.slice(0,2)){
      haste.scale.y=Math.max(.1,(y-.65)/.3);
      haste.position.y=-haste.scale.y*.15;
    }
  };
  g.userData.setProgress(p.alca??1);g.userData.som='ziper';
  g.userData.mexem=[alca,...g.children.filter(o=>o.userData.wheelRadius)];
}
export function mochila(g,p={}){
  const c=p.cor||'#ce3f37';
  caixa(g,c,.335,.413,.176,0,.207,0,.08,'tecido');
  caixa(g,tecido,.34,.425,.023,0,.215,.031,.01,'tecido');
  caixa(g,c,.326,.409,.095,0,.207,.065,.047,'tecido');
  caixa(g,escuro,.292,.173,.076,0,.123,.124,.032,'tecido');
  caixa(g,'#5c7082',.29,.131,.066,0,.108,.135,.029,'tecido');
  caixa(g,ouro,.116,.046,.008,0,.102,.171,.003);
  caixa(g,escuro,.065,.009,.003,0,.102,.176);
  caixa(g,metal,.013,.044,.007,.084,.164,.166,.003,'metal').rotation.z=.21;
  for(const s of par) {
    const a=peca(g,torus(.083,.013,Math.PI*2,5,14),tecido,.093*s,.215,-.099,'tecido');
    a.rotation.y=Math.PI/2;a.scale.y=2;
    caixa(g,tecido,.056,.155,.11,s*.16,.11,0,.027,'tecido');
    caixa(g,metal,.057,.014,.108,s*.16,.181,0,.006);
  }
  peca(g,torus(.048,.012,Math.PI,5,10),escuro,0,.405,0);
  g.userData.som='tecido';
}
export function aberta(g,p,tampa){
  const cor=p.principal||'#df4437';
  const u=grupo(g);
  if(tampa){u.rotation.x=Math.PI/2;u.position.set(0,.33,-.065);}
  const h=tampa ? .065 : .23;
  caixa(u,cor,.46,.023,.66,0,.0115,0,.011);
  caixa(u,tecido,.432,.009,.634,0,.025,0,0,'tecido');
  for(const s of par){
    caixa(u,cor,.022,h-.01,.655,.219*s,h/2+.005,0,.01);
    caixa(u,cor,.423,h-.01,.022,0,h/2+.005,.319*s,.01);
    caixa(u,escuro,.024,.012,.65,.219*s,h-.004,0,.004);
    caixa(u,escuro,.41,.012,.024,0,h-.004,.319*s,.004);
    caixa(u,metal,.092,.02,.032,s*.133,h+.004,-.331,.005,'metal');
  }
  if(tampa) {
    caixa(u,'#70849a',.402,.014,.57,0,.038,0,.006,'tecido');
    for(let i=-4;i<=4;i++)caixa(u,'#485873',.39,.003,.004,0,.047,i*.057);
    caixa(u,escuro,.385,.005,.021,0,.051,-.18);
    caixa(u,ouro,.026,.007,.052,.136,.056,-.162,.003);
  } else {
    const roupas=[], cintas=grupo(u);
    for(const s of par)for(let i=0;i<3;i++){
      const b=grupo(u,0,.057+i*.052,s*.146);
      roupas.push({b,y:b.position.y,ordem:i*2+(s>0?1:0)});
      b.rotation.y=s*.035*i;
      caixa(b,['#e2aa31','#e9ecef',s>0?'#279c99':'#4568ae'][i],.358,.052,.259,0,0,0,.024,'tecido');
      caixa(b,tecido,.3,.005,.009,0,-.002,.128,.002,'tecido');
      if(i===2)peca(b,torus(.033,.006,Math.PI*2,4,12),'#c3d5e4',0,.026,-.081).rotation.x=Math.PI/2;
    }
    for(const s of par)caixa(cintas,escuro,.032,.009,.632,0,.201+s*.005,0,.004,'tecido').rotation.y=s*.534;
    caixa(cintas,metal,.076,.023,.06,0,.212,0,.009,'metal');
    caixa(cintas,escuro,.044,.01,.036,0,.225,0);
    g.userData.mexem=[cintas,...roupas.map(r=>r.b)];
    g.userData.setProgress=q=>{
      for(const {b,y,ordem} of roupas){
        const a=Math.max(0,Math.min(1,q*9-ordem));
        b.visible=a>0;
        b.scale.setScalar(.3+.7*a);
        b.position.y=y+.32*(1-a)**2;
      }
      const a=Math.max(0,Math.min(1,(q-.7)/.3));
      cintas.visible=a>0;
      cintas.scale.z=a;
      cintas.position.y=.1*(1-a);
    };
  }
  g.userData.som='ziper';
}

// O pulso é a origem. A face externa do polegar alcança o mesmo botão que dispara a troca da tela.
export function naMao(j,c,lado){
  const tipo=c.held[lado],s=lado==='R'?1:-1;
  if(tipo==='mala'){
    const a=grupo(j);mala(a);a.userData.puxar=true;
    return a;
  }
  if(!['celular','tablet'].includes(tipo))return;
  const a=grupo(j,0,-.091,.057);
  a.rotation.x=.075;
  a.userData.exibir=!!c.aparelho?.exibir;
  const f=celular(a,{...c.aparelho,tamanho:tipo==='tablet'?.23:.15});
  if(tipo==='tablet')f.scale.x*=1.45;
  const dedo=grupo(a,s*.044,.013,.002);
  peca(dedo,sphere(.012),c.skin,0,0,0).scale.set(1,1.55,1);
  const animar=a.userData.update;
  a.userData.update=t=>{
    animar(t);
    const toque=Math.pow(.5+.5*Math.cos(t*1.6*Math.PI*2),9);
    dedo.position.set(s*(.042-.028*toque),.033,.011+.005*toque);
  };
  return a;
}
