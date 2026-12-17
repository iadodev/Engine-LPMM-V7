import * as T from 'three';
import { MODELOS_V7 as modelos, SCENERY } from './kit.js';
import { celular, mala, mochila, aberta, caixa, grupo } from './produtos74.js';
import { display, TELAS } from './telas74.js';
import { torus } from '../characters/helpers.js';
const preto='#1c2530', cinza='#697b88', madeira='#74462f', par=[-1,1];
for(const id of ['geladeira','fogao','carro_sedan','carro_hatch','casa_simples','casa_moderna','casa_colonial','sobrado']){
  const params=SCENERY[id].params ||= {};
  params.primeiroPlano=[false,'V7 · detalhes próximos do aparelho, entrada da casa ou limpadores do carro'];
  if(id.startsWith('carro_')) params.chuva=[false,'V7 · aciona os limpadores em primeiro plano'];
}
const celulares={celular:'bloqueio',celular_site:'loja',celular_tiktok:'video',celular_compra:'pagamento'};
for(const [id,tela] of Object.entries(celulares)){
  Object.assign(SCENERY[id].params,{tela:[tela,TELAS.join(', ')],capinha:[false,'cor ou true'],luz:[false,'luz de perto'],leve:[false,'simplificado'],hora:['','hora do bloqueio'],texto:['','legenda do aplicativo'],intervalo:[.625,'segundos entre estados'],repetirTela:[true,'reinicia no último estado'],estadosTela:[null,'lista de [segundos no plano, estado de 0 a 3]'],misterio:[false,'ocultar nome do canal'],toque:[null,'[segundo no plano, x, y] em coordenadas de 0 a 1']});
  modelos[id]=(g,p)=>celular(g,{...p,tela:p.tela||tela},id!=='celular');
}
modelos.mala_viagem=mala; SCENERY.mala_viagem.params.alca=[1,'extensão da alça, de 0 a 1'];
modelos.mala_base=(g,p)=>aberta(g,p,false);
modelos.mala_tampa=(g,p)=>aberta(g,p,true);
modelos.mochila=mochila;

function teclado(g,y,z){
  caixa(g,preto,.52,.012,.184,0,y,z,.005);
  for(let i=0;i<5;i++)for(let j=0;j<14;j++){
    if(i===4&&j>=5&&j<=8)continue;
    caixa(g,j===13&&i===3?'#fa9040':cinza,i===4&&j===4?.175:.031,.007,.028,i===4&&j===4?-.018:(j-6.5)*.036,y+.009,z+(i-2)*.034,.002);
  }
}
for(const id of ['notebook','tv','computador']){
  modelos[id]=(g,p)=>{
    const laptop=id==='notebook', tv=id==='tv', w=laptop?.58:tv?p.tamanho:.73,h=w*.57;
    const tampa=grupo(g,0,laptop?.051:tv?.59:.275,laptop?-.19:tv?0:-.1);
    caixa(tampa,preto,w+.03,h+.04,.026,0,h/2+.02,0,.012,'metal');
    const painel=grupo(tampa,0,h/2+.022,0);
    const {animar,m}=display(painel,p,w,h,.015,tv?'tv':'trabalho',p.leve);
    caixa(tampa,'#24cfaa',.012,.005,.003,.38*w,.011,.014);
    if (!p.leve) { g.userData.update=animar;g.userData.mexem=[tampa,m]; }
    g.userData.som='toque';
    if(laptop){
      caixa(g,'#b0bfcb',.61,.028,.418,0,.014,0,.012,'metal');
      teclado(g,.032,-.061);
      caixa(g,cinza,.188,.002,.119,0,.029,.122,.0008);
      for(const s of par)caixa(g,preto,.101,.029,.033,s*.21,.036,-.188,.012);
      for(let k=0;k<3;k++)caixa(g,preto,.004,.01,.032,-.305,.014,k*.062-.119);
      g.userData.setProgress=q=>tampa.rotation.x=(1-q)*Math.PI/2-.18*q;
      g.userData.setProgress(p.progress);
    } else if(tv){
      caixa(g,madeira,w*1.2,.408,.45,0,.296,0,.02);
      for(const s of par){
        caixa(g,'#aa7953',w*.37,.35,.02,s*w*.39,.296,.227,.009);
        caixa(g,preto,.1,.016,.031,s*w*.39,.379,.248);
        for(const z of par)caixa(g,preto,.048,.099,.05,s*w*.5,.0495,z*.163);
        caixa(g,preto,.038,.105,.235,s*w*.31,.55,0,.015).rotation.z=-s*.25;
      }
      caixa(g,preto,w*.37,.341,.015,0,.296,.23);
      caixa(g,madeira,w*.382,.028,.045,0,.268,.24);
      caixa(g,cinza,w*.29,.067,.046,0,.318,.247,.011);
      caixa(g,'#4be5c6',.019,.012,.003,.075,.321,.271);
    } else {
      caixa(g,cinza,.31,.029,.22,0,.0145,-.106,.01,'metal');
      caixa(g,cinza,.069,.29,.05,0,.159,-.113,.012,'metal');
      teclado(g,.007,.21);
      caixa(g,preto,.221,.483,.443,.55,.2415,-.056,.019);
      for(const y of [.133,.319]){
        const fan=new T.Mesh(torus(.074,.009,Math.PI*2,5,14),new T.MeshBasicMaterial({color:'#17bfdf'}));
        fan.position.set(.55,y,.169);g.add(fan);
        for(let i=-3;i<=3;i++)caixa(g,cinza,.122,.006,.01,.55,y+.016*i,.168);
      }
      caixa(g,'#ceecff',.021,.021,.006,.61,.431,.166,.003);
      caixa(g,preto,.076,.046,.127,.353,.023,.22,.021);
      caixa(g,cinza,.011,.011,.036,.353,.046,.196,.004);
    }
  };
}
modelos.mesa=(g,p)=>{
  const {largura:w,altura:h,profundidade:d,cor:c}=p;
  // Tampo contínuo por baixo das juntas. A louça também se apoia na emenda.
  caixa(g,c,w,.061,d,0,h-.0315,0,.006,'madeira');
  for(let i=0;i<5;i++)caixa(g,i%2?new T.Color(c).multiplyScalar(.89):c,w-.008,.002,d/5-.003,0,h-.001,(i-2)*d/5,0,'madeira');
  for(const x of par)for(const z of par){
    const perna=caixa(g,c,.074,h-.062,.074,x*(w/2-.105),(h-.062)/2,z*(d/2-.105),.009,'madeira');
    perna.rotation.z=-x*.035;
    caixa(g,preto,.079,.046,.079,x*(w/2-.117),.023,z*(d/2-.105),.007);
  }
  for(const s of par){
    caixa(g,madeira,w-.18,.083,.033,0,h-.107,s*(d/2-.105));
    caixa(g,madeira,.034,.084,d-.23,s*(w/2-.105),h-.112,0);
  }
};
modelos.cadeira=(g,p)=>{
  caixa(g,p.cor,.45,.049,.45,0,.4655,0,.02);
  for(const x of par)for(const z of par){
    caixa(g,p.cor,.042,z<0?.94:.44,.042,x*.19,z<0?.47:.22,z*.19,.009).rotation.z=x*.036;
  }
  for(const x of [-.084,0,.084])caixa(g,madeira,.047,.37,.027,x,.675,-.199,.009);
  caixa(g,p.cor,.437,.105,.055,0,.887,-.2,.021);
  travessas(g);
};
function travessas(g){for(const s of par)caixa(g,madeira,.026,.027,.384,s*.19,.187,0,.006);}
for(const id of ['sofa','cama','porta']){
  modelos[id]=(g,p)=>{
    SCENERY[id].make(g,p);
    if(id==='sofa'){
      for(const i of [-1,0,1]){
        caixa(g,p.cor,(p.largura-.45)/3-.015,.388,.135,i*(p.largura-.45)/3,.727,-.184,.06,'tecido');
        caixa(g,'#bec6df',.414,.008,.018,i*(p.largura-.5)/3,.312,.423,.003,'tecido');
      }
      for(const s of par)caixa(g,s>0?'#efad3c':'#47ad9e',.186,.216,.088,s*(p.largura/2-.23),.785,-.135,.06,'tecido').rotation.z=-s*.28;
    }else if(id==='cama'){
      for(let i=0;i<6;i++)caixa(g,'#674132',p.largura/6-.018,.51,.06,(i-2.5)*p.largura/6,.683,-.988,.018);
      for(let i=0;i<5;i++)caixa(g,'#436d90',p.largura,.008,.014,0,.582,.59+i*.055,.003,'tecido');
      caixa(g,'#f0ebde',p.largura+.028,.043,.2,0,.58,-.23,.02,'tecido');
    }else{
      const folha=g.userData.mexem[0];
      for(const y of [.25,1,1.86])caixa(g,cinza,.038,.125,.037,-.45,y,.045,.014,'metal');
      caixa(folha,preto,.052,.154,.01,.8,.958,.025,.005);
      caixa(folha,'#dfad44',.145,.019,.026,.748,1,.069,.009,'metal');
      g.userData.som='porta';
    }
  };
}
modelos.janela=(g,p)=>{
  const w=p.largura,h=p.altura;
  for(const s of par){
    const f=grupo(g,s*w/4,h/2+.06,s*.035);
    const vidro=caixa(f,'#9ed2eb',w/2-.04,h-.04,.016,0,0,0);
    Object.assign(vidro.material,{name:'vidro',transparent:true,opacity:.33,depthWrite:false});
    for(const a of par){
      caixa(f,cinza,.026,h,.04,a*(w/4-.013),0,0);
      caixa(f,cinza,w/2-.052,.025,.04,0,a*(h/2-.013),0);
    }
    if(s===1){
      caixa(f,preto,.025,.16,.047,-w/4+.017,0,.029,.009);
      g.userData.setProgress=q=>f.position.x=w/4-q*w*.48;
      g.userData.mexem=[f];
    }
    caixa(g,'#f7f3de',.06,h,.13,s*(w/2+.03),.06+h/2,0);
    caixa(g,'#f7f3de',w+.12,.06,.17,0,.06+h/2+s*(h/2+.03),0);
  }
};
