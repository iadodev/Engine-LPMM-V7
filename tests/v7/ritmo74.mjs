import { revisarRitmo74 } from '../../engine/inspetor.js';
export function testarRitmo74V7(){
  const f=[];
  const sb={versao:7,promessa:'maleta',cenas:[
    {inicio:0,fim:6,nota:'Hoje vamos descobrir como ele abre a maleta.'},
    {inicio:6,fim:9,nota:'Comenta aí.'}
  ]};
  const avisos=revisarRitmo74(sb).join(' ');
  for(const x of ['gancho tardio','sem mudança','abre','promessa','genérica']) if(!avisos.includes(x)) f.push(x);
  if(revisarRitmo74({...sb,versao:6}).length) f.push('V6');
  sb.cenas[0].nota='Ele abre a maleta.';
  sb.cenas[0].objetos=[{etapa:[[0,0],[6,1]]}];
  sb.cenas[1].resposta=true;
  if(revisarRitmo74(sb).length) f.push('ação em plano longo');
  return f;
}
