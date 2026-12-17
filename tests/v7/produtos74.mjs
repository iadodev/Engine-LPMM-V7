import {makeScenery,makePreset,setProgress,updateScenery,rollWheels,sceneryBox} from '../../assets/index.js';
import {versaoDoCenario,definirVersaoCenario} from '../../assets/scenery/kit.js';
import {TELAS} from '../../assets/scenery/telas74.js';
export function testarProdutos74V7(){
  const antigo=versaoDoCenario(), f=[];
  try {
    definirVersaoCenario(7);
    const base=makeScenery('mala_base');
    for(const [q,n] of [[0,0],[.5,5],[1,7],[0,0]]){
      setProgress(base,q);
      if(base.userData.mexem.filter(o=>o.visible).length!==n)f.push('roupas '+q);
    }
    const vitrine=makeScenery('celular',{tamanho:.15,leve:true});
    if(vitrine.userData.update || vitrine.userData.mexem) f.push('vitrine sem lote');
    const montagem=makeScenery('celular',{tamanho:1.45,toque:[1,.5,.5],estadosTela:[[0,0],[3,1]]});
    setProgress(montagem,.37);
    const [vidro,lentes,visor,mao]=montagem.userData.mexem;
    if(vidro.visible || Math.abs(lentes.position.z+4.8)>.001)f.push('ordem da montagem');
    const material=visor.material;
    updateScenery(montagem,1);
    if(!mao.visible || visor.material!==material)f.push('toque fora de hora');
    updateScenery(montagem,3.1);
    if(mao.visible || visor.material===material)f.push('estado da tela');
    const fim=makeScenery('celular',{tela:'controle',repetirTela:false,intervalo:.8});
    updateScenery(fim,2.6);const final=fim.getObjectByName('display').material;
    updateScenery(fim,3.4);if(final!==fim.getObjectByName('display').material)f.push('tela reiniciou');
    const bag=makeScenery('mala_viagem');
    bag.userData.ajustarAlca(1.24);
    if(Math.abs(sceneryBox(bag).max.y-1.26)>.04)f.push('alça fora da mão');
    for(const tela of TELAS){
      const g=makeScenery('celular',{tela,tamanho:.15});
      const m=g.getObjectByName('display'), a=m.material;
      updateScenery(g,.8);if(m.material===a)f.push(tela+' parada');
      updateScenery(g,0);if(m.material!==a)f.push(tela+' não determinística');
      const b=sceneryBox(g);
      if(Math.abs(b.max.y-.15)>.001||b.max.x>.037)f.push('escala');
    }
    const m=makeScenery('mala_viagem');
    setProgress(m,0);const y=sceneryBox(m).max.y;
    setProgress(m,1);rollWheels(m,.12);
    if(sceneryBox(m).max.y<y+.23||m.children.filter(r=>r.rotation.x>1).length!==4)f.push('alça ou rodas');
    for(const v74 of [true,false]){
      const c=makePreset('mundinho',{v74,held:{R:'celular',L:'mala'}});
      if(!!c.root.getObjectByName('display')!==v74)f.push('item de mão');
    }
    definirVersaoCenario(6);
    if(makeScenery('celular').getObjectByName('display'))f.push('vazou na V6');
  } finally {definirVersaoCenario(antigo);}
  return f;
}
