import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {cuesAutomaticos,prepararAudio} from '../../tools/som/audio.mjs';
import {inserir} from '../../tools/som/espaco74.mjs';
import {EFEITOS} from '../../tools/som/efeitos.mjs';
export async function testarSom74V7(){
 const f=[];
 const pasta=fs.mkdtempSync(path.join(os.tmpdir(),'som74-'));
 const arquivo=path.join(pasta,'narracao.wav');
 try {
   fs.writeFileSync(arquivo,'');
   for (const versao of [6,7]) {
     const r=await prepararAudio({pasta,sb:{versao,audio:false,musica:false,sons:false},saidaDir:pasta});
     if(versao===7 ? r!==null : r?.arquivo!==arquivo) f.push('audio false V'+versao);
   }
 } finally {
   fs.unlinkSync(arquivo);
   fs.rmdirSync(pasta);
 }
 const s={inicio:0,fim:3,ambiente:{fundo:'quarto'},objetos:[{asset:'nova_peca',id:'peca',pos:[2,0]}],personagens:[{id:'guia',pos:[-1,0],movimentos:[{de:0,ate:1,para:[0,0]}]}]};
 const sb={versao:7,cenas:[s],objetosNovos:[{id:'nova_peca',material:'metal'}]};
 const sons=cuesAutomaticos(sb),m=sons.find(c=>c.som==='metal');
 if(!m||m.pan<=0||!sons.some(c=>c.som==='passo_madeira'&&c.pan<0))f.push('posição, material ou piso');
 if(m){
   const L=new Float32Array(44100),R=L.slice(),b=EFEITOS.metal();
   inserir(L,R,b,0,b.length,1,m);
   const energia=a=>a.reduce((s,v)=>s+v*v,0);
   if(!(energia(R)>energia(L)))f.push('panorama');
 }
 if(cuesAutomaticos({...sb,versao:6}).some(c=>'pan' in c||c.som==='metal'))f.push('vazou som para V6');
 for(const id of ['passo_grama','tecido','ziper','buzina','porta','vidro','sala','passaros']){
   const a=EFEITOS[id](),b=EFEITOS[id]();
   if(!a.every((v,i)=>v===b[i]&&Number.isFinite(v)))f.push(id);
 }
 return f;
}
