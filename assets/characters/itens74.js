// Objetos ativos em roteiros do canal. Origem no centro da palma, frente em +Z.
// O modelo original continua disponível para figurantes e perfil econômico.
import * as T from 'three';
import { cylinder, torus, sphere } from './helpers.js';
import { caixa, grupo } from '../scenery/produtos74.js';

const aco='#9aaeba', borracha='#243143', mel='#ffb123', madeira='#ad7443';
const lados=[-1,1], tau=2*Math.PI;
function montar(g,geo,cor,x,y,z,material){
  const o=new T.Mesh(geo,new T.MeshStandardMaterial({color:cor,flatShading:true,
    roughness:material==='metal'?.31:.75,metalness:material==='metal'?.67:0}));
  o.material.name=material||'plastico';
  o.castShadow=o.receiveShadow=true;
  o.position.set(x,y,z);
  g.add(o);
  return o;
}
function cilindro(g,c,r,h,x,y,z,mat){
  return montar(g,cylinder(r,r,h,10),c,x,y,z,mat);
}
function aro(g,c,r,t,x,y,z,mat){
  return montar(g,torus(r,t,tau,5,14),c,x,y,z,mat);
}
function empunhadura(g,y){
  cilindro(g,borracha,.02,.128,0,y,0);
  for(const s of lados) cilindro(g,mel,.021,.009,0,y+s*.056,0);
}
const produtos={
  hammer(g){
    g.rotation.x=-Math.PI/2;
    cilindro(g,madeira,.015,.34,0,-.085,0,'madeira');
    empunhadura(g,.012);
    caixa(g,'#556676',.1,.055,.048,0,-.22,0,.01,'metal');
    cilindro(g,aco,.032,.029,-.06,-.22,0,'metal').rotation.z=Math.PI/2;
    for(const s of lados) caixa(g,aco,.054,.017,.015,.065,-.207,s*.012,.004,'metal').rotation.z=.38;
    caixa(g,mel,.016,.005,.004,0,-.255,0);
  },
  shovel(g){
    // A extremidade acima da palma passa à frente do antebraço.
    g.rotation.x=.51;
    cilindro(g,madeira,.016,.77,0,-.205,0,'madeira');
    for(const s of lados) caixa(g,borracha,.017,.106,.026,s*.025,.179,0,.006).rotation.z=-s*.47;
    cilindro(g,mel,.017,.111,0,.223,0).rotation.z=Math.PI/2;
    cilindro(g,'#566d81',.023,.108,0,-.571,0,'metal');
    // Pá côncava com ombros, nervura central e ponta.
    const perfil=new T.Shape();
    perfil.moveTo(-.088,-.604);
    for(const [x,y] of [[-.08,-.748],[0,-.824],[.08,-.748],[.088,-.604]])perfil.lineTo(x,y);
    perfil.closePath();
    montar(g,new T.ExtrudeGeometry(perfil,{depth:.006,bevelEnabled:false}),aco,0,0,-.004,'metal');
    for(const s of lados) caixa(g,'#657b8a',.012,.14,.024,.083*s,-.675,.008,.004,'metal').rotation.z=-s*.05;
    caixa(g,'#657b8a',.019,.115,.013,0,-.661,.003,.006,'metal');
  },
  sacola(g){
    for(const s of lados){
      caixa(g,'#eac88f',.226,.254,.006,0,-.194,s*.065,0,'papel');
      caixa(g,'#bd8656',.006,.254,.126,.11*s,-.194,0,0,'papel');
      caixa(g,'#a94e39',.226,.025,.007,0,-.256,s*.066,0,'papel');
      const a=montar(g,torus(.06,.006,Math.PI,5,12),madeira,0,-.066,s*.061,'tecido');
      a.rotation.x=-s*.62;
      for(const x of lados)caixa(g,'#9c6a3e',.022,.02,.006,.06*x,-.072,s*.065,.002);
    }
    caixa(g,madeira,.22,.008,.13,0,-.317,0);
    montar(g,sphere(.052,9,6),'#cb382a',-.047,-.071,0);
    cilindro(g,madeira,.004,.03,-.047,-.015,0);
    const garrafa=grupo(g,.05,-.075,0);
    cilindro(garrafa,'#21895e',.032,.125,0,-.031,0);
    montar(garrafa,cylinder(.015,.032,.025,10),'#36a972',0,.043,0);
    cilindro(garrafa,mel,.016,.021,0,.064,0);
  },
  microfone(g){
    g.rotation.x=.6;
    cilindro(g,borracha,.018,.151,0,-.006,.027);
    cilindro(g,mel,.02,.012,0,.048,.027);
    montar(g,sphere(.038,12,7),'#4d5c6b',0,.089,.027,'metal');
    for(let i=-2;i<=2;i++)aro(g,aco,Math.sqrt(.038**2-(i*.012)**2),.0022,0,.089+i*.012,.027,'metal').rotation.x=Math.PI/2;
    caixa(g,'#e7553b',.013,.017,.006,0,.02,.045,.002);
  },
  apito(g){
    cilindro(g,mel,.024,.036,0,0,.051).rotation.z=Math.PI/2;
    caixa(g,mel,.036,.019,.057,0,.013,.09,.003);
    caixa(g,borracha,.026,.006,.003,0,.013,.119);
    caixa(g,borracha,.021,.002,.011,0,.023,.075);
    aro(g,aco,.014,.003,0,0,.018,'metal').rotation.y=Math.PI/2;
  },
  lanterna(g){
    g.rotation.x=Math.PI/2;
    empunhadura(g,.038);
    montar(g,cylinder(.042,.024,.054,10),borracha,0,.123,0);
    cilindro(g,mel,.041,.012,0,.15,0);
    const lente=cilindro(g,'#fffbd1',.036,.006,0,.158,0);
    lente.material.emissive.set('#fff4b3');
    caixa(g,'#d95128',.016,.027,.008,0,.066,-.019,.004);
  },
  mangueira(g){
    for(const z of [.014,.051,.088]) aro(g,'#2f9861',.127,.018,0,-.136,z);
    for(const x of lados) caixa(g,borracha,.04,.03,.12,x*.127,-.136,.051,.008);
    const b=grupo(g,0,-.012,.092);
    b.rotation.x=1.31;
    cilindro(b,mel,.022,.103,0,.035,0);
    for(const y of [.015,.074])cilindro(b,borracha,.024,.012,0,y,0);
    cilindro(b,aco,.014,.025,0,.098,0,'metal');
    cilindro(b,borracha,.01,.003,0,.111,0);
  },
  rolo(g){
    g.rotation.x=.77;
    empunhadura(g,0);
    cilindro(g,aco,.006,.136,0,.119,0,'metal');
    caixa(g,aco,.126,.011,.011,-.058,.185,0,.003,'metal');
    cilindro(g,aco,.006,.094,-.116,.229,0,'metal');
    for(const [cor,r,h,x] of [['#ffe59f',.04,.205,0],[aco,.012,.24,0],['#357dd4',.041,.046,.014]]){
      cilindro(g,cor,r,h,x,.27,0,cor===aco?'metal':'tecido').rotation.z=Math.PI/2;
    }
  },
  controle(g){
    const base=grupo(g,0,0,.046);
    base.rotation.x=.5;
    caixa(base,borracha,.059,.169,.023,0,0,0,.01);
    caixa(base,'#485768',.052,.159,.006,0,0,.01,.003);
    aro(base,aco,.017,.004,0,.024,.015,'metal');
    cilindro(base,'#397ad7',.01,.005,0,.024,.016).rotation.x=Math.PI/2;
    for(const s of lados)caixa(base,s===1?'#e4433a':mel,.014,.011,.006,s*.014,.059,.015,.003);
    for(let i=0;i<9;i++)caixa(base,'#e9edf2',.011,.008,.006,(i%3-1)*.015,-.013-.018*Math.floor(i/3),.015,.003);
  },
  chave(g){
    caixa(g,aco,.029,.2,.014,0,-.082,.018,.005,'metal');
    caixa(g,'#3f5463',.015,.13,.004,0,-.083,.025,.002);
    const boca=montar(g,torus(.037,.012,Math.PI*1.51,4,12),aco,0,-.21,.018,'metal');
    boca.rotation.z=-Math.PI*.25;
    g.rotation.x=.55;
    aro(g,aco,.022,.008,0,.036,.018,'metal');
  }
};
export const itensDeMao74=Object.freeze(Object.keys(produtos));
export function montarItem74(mao,tipo){
  if(!Object.hasOwn(produtos,tipo))return false;
  const g=grupo(mao,0,-.05,.02);
  g.name='item74_'+tipo;
  produtos[tipo](g);
  return true;
}
