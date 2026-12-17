import * as T from 'three';
import { SCENERY,makePreset,makeScenery,updateScenery,setProgress } from '../../assets/index.js';
import {definirVersaoCenario,versaoDoCenario} from '../../assets/scenery/kit.js';
import {itensDeMao74} from '../../assets/characters/itens74.js';
import { HELD_ITEMS } from '../../assets/characters/parts.js';

export function testarPlano74V7(){
  const falhas=[],anterior=versaoDoCenario();
  try {
    definirVersaoCenario(7);
    for(const R of HELD_ITEMS){
      const {joints}=makePreset('mundinho',{v74:true,held:{R}});
      const b=new T.Box3().setFromObject(joints.handR);
      if(b.isEmpty()||!Number.isFinite(b.max.length()))falhas.push('pegada inválida '+R);
      if(!itensDeMao74.includes(R))continue;
      const nome='item74_'+R;
      if(!joints.handR.getObjectByName(nome))falhas.push('sem '+R);
      for(const op of [{v74:true,itensLeves:true},{v74:false}]){
        if(makePreset('mundinho',{...op,held:{R}}).root.getObjectByName(nome))falhas.push('modelo leve '+R);
      }
    }
    for(const [id,nome] of [['casa_simples','entrada_casa'],['sobrado','entrada_casa'],['carro_sedan','limpadores'],['carro_hatch','limpadores'],['geladeira','lista_compras'],['fogao','painel_fogao']]){
      const carro=id.startsWith('carro_');
      if(!SCENERY[id].params.primeiroPlano||(carro&&!SCENERY[id].params.chuva))falhas.push('faltou registrar '+id);
      const p={v72:true,primeiroPlano:true,...(carro?{chuva:true}:{})};
      const g=makeScenery(id,p), parte=g.getObjectByName(nome);
      if(!parte||makeScenery(id,{...p,leve:true}).getObjectByName(nome)){falhas.push('primeiro plano '+id);continue;}
      if(id==='geladeira'){
        const antes=parte.getWorldPosition(new T.Vector3());
        setProgress(g,1);
        if(antes.distanceTo(parte.getWorldPosition(new T.Vector3()))<.1)falhas.push('lista fora da porta');
      }
      if(nome==='limpadores'){
        const a=parte.children[0].rotation.z;
        updateScenery(g,.7);
        if(parte.children[0].rotation.z-a<1)falhas.push('limpador parado');
        updateScenery(g,0);
        if(parte.children[0].rotation.z!==a)falhas.push('limpador não determinístico');
      }
    }
    definirVersaoCenario(6);
    if(makeScenery('carro_sedan',{primeiroPlano:true}).getObjectByName('limpadores'))falhas.push('vazou para V6');
  }finally{definirVersaoCenario(anterior);}
  return falhas;
}
