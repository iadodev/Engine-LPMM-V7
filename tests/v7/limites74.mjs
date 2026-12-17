import {analisarArgs} from '../../tools/render-rust.mjs';
import {corpos74,vertices74} from '../../engine/orcamento74.js';
import {conferirObjetoNovo,montarObjetoNovo} from '../../assets/scenery/objetos_novos.js';
import * as T from 'three';
export function testarLimites74V7(){
 const f=[];
 const cli=analisarArgs(['projeto','--perfil','alto','--qualidade','alta']);
 if(cli.perfil!=='alto'||cli.qualidade!=='alta')f.push('opções Rust');
 if(corpos74(5)<=64||corpos74(180)>=64||vertices74(2,30,1)<=vertices74(3,30,2))f.push('orçamento');
 const d={id:'vaso_teste',pecas:[
 {forma:'perfil',pontos:[[.1,0],[.3,.5],[.2,.7]]},
 {forma:'extrusao',pontos:[[0,0],[.1,0],[.05,.8]],profundidade:.05,espelhar:'x'},
 {forma:'tela',tam:[.2,.4],tela:'loja'},
 ...Array.from({length:81},(_,i)=>({forma:'chanfro',tam:[.3,.15,.15],pos:[0,i,0]}))]};
 f.push(...conferirObjetoNovo(d));
 const g=new T.Group();montarObjetoNovo(g,d,{});
 g.userData.update(.75);
 if(!g.getObjectByName('display')||new T.Box3().setFromObject(g).isEmpty())f.push('formas');
 if(!conferirObjetoNovo({...d,pecas:[{forma:'perfil',pontos:[[1,1]],lados:2000}]}).length)f.push('perfil inválido');
 return f;
}
