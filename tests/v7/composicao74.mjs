import * as T from 'three';
import { liberarAtrio, faixaLivre, desgaste } from '../../engine/composicao74.js';
import { inspecionar } from '../../engine/inspetor.js';
export function testarComposicao74V7(){
  const f=[],pos=new T.Vector3(-8,8.5,0),look=new T.Vector3(14,3,0);
  for(const parcial of [null,{pos}]) if(faixaLivre({def:{inicio:0,fim:1},ctx:{cameraEm:()=>parcial}}).length)f.push('câmera incompleta');
  liberarAtrio({pos,look},'shopping');
  if(pos.z>=-1.6||pos.y>=7||look.z>=0)f.push('vista bloqueada pela escada superior');
  desgaste(new T.Group(),{asset:'coracao',params:{tamanho:1.3}});
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(40,9/16,.1,900);
  const holder=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial());
  const obstaculo=holder.clone();
  scene.add(holder,obstaculo);holder.position.y=1.5;obstaculo.position.set(0,1.5,3);
  camera.position.set(0,1.5,6);camera.updateMatrixWorld();scene.updateMatrixWorld();
  const cena={ctx:{versao:7,cameraEm:()=>({pos,look})},def:{inicio:0,fim:2,foco:'a'},ents:{a:{id:'a',holder,def:{asset:'mesa'},tipo:'objeto'}}};
  const avisos=inspecionar({cena,camera,scene,W:270,H:480,t:1,geometria:true});
  for(const tipo of ['oculto','flutua'])if(!avisos.some(a=>a.tipo===tipo))f.push('faltou '+tipo);
  if(!faixaLivre(cena).length)f.push('poda do trajeto');
  return f;
}
