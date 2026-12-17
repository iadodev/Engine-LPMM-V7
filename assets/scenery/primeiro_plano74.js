// Detalhes para o objeto que conduz a cena. Usar só no primeiro plano,
// mantendo leves os eletrodomésticos dentro de prédios e as filas de veículos.
import { caixa, grupo } from './produtos74.js';

const grafite='#243344', inox='#a5b7bf', creme='#fff2cb', turquesa='#24d9c3';
function lista(g){
  const porta=g.getObjectByName('porta_baixo');
  const nota=grupo(porta,.22,.933,.005);
  nota.name='lista_compras';
  nota.rotation.z=-.085;
  caixa(nota,creme,.22,.29,.006,0,0,0,0,'papel');
  for(let i=0;i<4;i++){
    const y=.064-.047*i,w=[.104,.122,.076,.113][i];
    caixa(nota,i<2?'#478965':'#d97341',.02,.019,.002,-.075,y,.004);
    caixa(nota,'#5a7891',w,.008,.002,-.046+w/2,y,.004);
  }
  caixa(nota,'#df3e32',.063,.043,.025,0,.14,.011,.009);
  // Indicador de refrigeração e ímã presos à outra porta.
  const topo=g.getObjectByName('porta_cima');
  caixa(topo,grafite,.246,.086,.018,.409,1.595,.009,.008);
  for(let i=0;i<5;i++)caixa(topo,i<3?turquesa:'#526875',.023,.015+i*.006,.004,.332+i*.038,1.582+i*.003,.019,.001);
}
function forno(g,p){
  // Os quatro marcadores acompanham a quantidade de bocas acesas.
  const painel=grupo(g,0,.916,-.292);
  painel.name='painel_fogao';
  caixa(painel,grafite,.314,.081,.017,0,0,0,.008);
  for(let i=0;i<4;i++){
    const luz=caixa(painel,i<(p.acesas??2)?'#fa652f':'#5b7181',.044,.031,.005,(i-1.5)*.068,0,.01,.002);
    if(i<(p.acesas??2))luz.material.emissive.set('#b7310b');
  }
  for(const s of [-1,1])for(let i=0;i<3;i++){
    caixa(g,'#5d6a76',.128,.007,.003,.267*s,.888+i*.024,-.294);
  }
}
function entrada(g){
  const porta=g.userData.portas?.[0];
  if(!porta)return;
  const raiz=grupo(g,...porta.pos);
  raiz.name='entrada_casa';
  raiz.rotation.y=Math.atan2(porta.normal[0],porta.normal[2]);
  const x=porta.largura/2+.048;
  caixa(raiz,grafite,.069,.199,.034,x,1.28,.066,.009);
  for(let i=0;i<3;i++)caixa(raiz,inox,.044,.008,.005,x,1.306+i*.019,.085);
  caixa(raiz,'#fbc149',.039,.039,.013,x,1.237,.088,.005);
  const tapete=grupo(raiz,0,.007,.314);
  caixa(tapete,'#96542f',.88,.013,.45,0,0,0,.005,'tecido');
  for(const s of [-1,1])for(let i=0;i<2;i++)caixa(tapete,'#f7ba75',.854,.003,.012,0,.007,s*(.19-i*.024));
  // Arandela com proteção contra chuva, na lateral do batente.
  caixa(raiz,grafite,.064,.235,.058,-x,1.75,.076,.007);
  caixa(raiz,creme,.128,.175,.119,-x,1.75,.145,.009).material.emissive.set('#ffbd67');
  for(const s of [-1,1])caixa(raiz,grafite,.161,.025,.162,-x,1.75+s*.094,.145,.008);
}
function limpadores(g,id,p){
  const [z,alto]=id==='carro_hatch'?[1.12,2.04]:[1.27,2.04];
  const apoio=grupo(g,0,1.082,z+.036);
  apoio.name='limpadores';
  apoio.rotation.x=-Math.atan2(z-(id==='carro_hatch'?.4:.52),alto-1.05);
  const bracos=[-.75,.018].map(x=>{
    const eixo=grupo(apoio,x,0,0);
    caixa(eixo,grafite,.048,.064,.092,0,0,-.03,.01);
    caixa(eixo,inox,.398,.021,.021,.19,.024,.012,.004,'metal').rotation.z=.118;
    caixa(eixo,grafite,.546,.032,.021,.437,.047,-.005,.007);
    caixa(eixo,'#10171d',.576,.019,.021,.437,.047,-.024,.004);
    eixo.rotation.z=.052;
    return eixo;
  });
  if(p.chuva){
    g.userData.mexem=[...(g.userData.mexem||[]),...bracos];
    const anterior=g.userData.update;
    g.userData.update=t=>{
      anterior?.(t);
      for(const eixo of bracos)eixo.rotation.z=.052+.63*(1-Math.cos(2*Math.PI*t/1.4));
    };
  }
}
export function primeiroPlano(g,id,p){
  if(id==='geladeira')lista(g);
  else if(id==='fogao')forno(g,p);
  else if(id==='carro_sedan'||id==='carro_hatch')limpadores(g,id,p);
  else if(g.userData.casaV72)entrada(g);
}
