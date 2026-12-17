// Texturas estáticas de estados discretos. O exportador registra a troca de material,
// sem gerar uma imagem RGBA por quadro. O relógio depende só do tempo do plano.
import * as T from 'three';
export const TELAS = ['bloqueio','conversa','video','mapa','chamada','pagamento','camera','loja','jogo','bateria','controle'];
const azul='#162354', gelo='#eef7ff', aqua='#32e1c0', amarelo='#ffcb5d', coral='#f45760';
function imagem(tela, i, p, paisagem) {
  if (typeof document==='undefined') return new T.MeshBasicMaterial({color:p.cor||azul});
  const c=document.createElement('canvas');
  c.width=paisagem?480:240; c.height=paisagem?270:500;
  const g=c.getContext('2d'), w=c.width, h=c.height;
  const bloco=(x,y,l,a,cor,r=0)=>{
    g.fillStyle=cor; g.beginPath(); g.roundRect(x,y,l,a,r); g.fill();
  };
  const ponto=(x,y,r,cor)=>{g.fillStyle=cor;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();};
  const tracar=(pts,cor,l=5)=>{
    g.strokeStyle=cor;g.lineWidth=l;g.beginPath();
    pts.forEach(([x,y],k)=>k?g.lineTo(x,y):g.moveTo(x,y));g.stroke();
  };
  const txt=(s,x,y,t,cor=gelo)=>{
    g.fillStyle=cor;g.font='bold '+t+'px Arial';g.textBaseline='middle';g.textAlign='center';g.fillText(s,x,y);
  };
  function paisagemAzul(y) {
    bloco(0,y,w,180,'#60bfe0');ponto(w*.69,y+54,26,amarelo);
    for(let j=0;j<8;j++) {
      const a=35+(j*53)%68;
      bloco(j*w/8,y+181-a,w/8+1,a,['#284385','#427fb9','#286289'][j%3]);
      for(let k=0;k<a-16;k+=19)bloco(j*w/8+6,y+188-a+k,8,9,k%3?amarelo:gelo);
    }
  }
  bloco(0,0,w,h,azul);
  const mostrar=p.texto||'';
  if(paisagem){
    if(p.cor!=='#111111'){
      if(tela==='tv'){
        paisagemAzul(0);bloco(0,176,480,94,azul);
        txt(mostrar||'A CIDADE ACORDOU',235,211,30);bloco(18,19,106,34,coral,6);txt('AO VIVO',71,36,22);
        bloco(28,244,424,6,gelo,3);bloco(28,244,90+i*84,6,aqua,3);
      }else{
        bloco(16,15,448,241,'#344272',12);
        for(let k=0;k<3;k++)ponto(37+k*20,36,6,[coral,amarelo,aqua][k]);
        bloco(26,55,100,190,azul,6);
        for(let k=0;k<6;k++)bloco(38,69+k*29,56+(k%3)*9,9,k===i?aqua:'#56689c',4);
        txt(mostrar||'MINHA VIAGEM',287,81,26);
        for(let k=0;k<8;k++) {const a=36+((k*53+i*19)%85);bloco(152+k*37,226-a,24,a,k===i?amarelo:aqua,6);}
      }
    }
  }else{
    const titulo=(s)=>txt(s,120,63,23);
    const botao=(s,cor=aqua)=>{bloco(23,386,194,54,cor,26);txt(s,120,413,22,azul);};
    switch(tela){
      case 'controle': {
        titulo('CONTROLE');
        const aceso=i>0;
        bloco(15,110,210,88,aceso?aqua:coral,19);
        txt(aceso?'SOM LIGADO':'MUDO',120,153,26,azul);
        bloco(15,224,210,125,i===3?amarelo:'#5264a2',20);
        txt(p.misterio?'• • •':'CANAL',120,258,19,i===3?azul:gelo);
        txt(i===3?'>>':'?',120,307,47,i===3?azul:amarelo);
        botao(i===3?(p.misterio?'OK':'TROCANDO'):'PRÓXIMO');
        break;
      }
      case 'bloqueio':
        bloco(0,0,w,h,p.cor||'#28458f');ponto(183,368,171,'#5546aa');ponto(55,411,135,'#0aaaad');
        ponto(163,354,70,amarelo);ponto(163,354,50,'#5546aa');
        txt(p.hora||'08:4'+i,120,134,68);txt('SEXTA-FEIRA',120,186,18);
        bloco(12,220,216,61,azul,15);ponto(39,251,15,aqua);txt(mostrar||'Hora de sair!',139,251,19);
        break;
      case 'conversa':
        titulo('MILA');ponto(35,62,16,amarelo);
        ['Já saiu?','Tô indo!','E a mala?','...'].slice(0,i+1).forEach((s,k)=>{
          const x=k%2?68:16;bloco(x,112+62*k,156,48,k%2?aqua:gelo,19);txt(s,x+78,136+62*k,21,azul);
        }); botao('Enviar');break;
      case 'video': case 'camera':
        paisagemAzul(45);bloco(0,225,w,130,'#197995');
        ponto(100+i*13,198,44,amarelo);ponto(86+i*13,190,5,azul);ponto(114+i*13,190,5,azul);
        tracar([[87+i*13,210],[100+i*13,217],[113+i*13,210]],azul,5);
        if(tela==='video'){
          bloco(0,314-i*15,w,52,azul);txt(mostrar||'Partiu?',120,340-i*15,29);
          txt('GIRO',47,69,20);ponto(208,282,15,coral);txt('+'+(i+1),207,319,17);
          bloco(18,410,204,5,gelo);bloco(18,410,51*(i+1),5,coral);
        }else{
          for (const x of [1,2]){bloco(x*80,45,1,310,gelo);bloco(0,45+x*103,240,1,gelo);}
          ponto(120,413,35,gelo);ponto(120,413,30,azul);ponto(120,413,i===2?17:25,gelo);
        }break;
      case 'mapa': {
        titulo('ROTA');bloco(0,96,240,260,'#b1dbc8');
        for(let j=0;j<5;j++){bloco(0,108+j*55,240,11,gelo);bloco(23+j*49,96,11,260,gelo);}
        const pts=[[28,334],[77,279],[77,169],[175,114]];
        tracar(pts,'#2150cf',12);ponto(175,114,16,coral);ponto(...pts[i],16,azul);ponto(...pts[i],9,aqua);
        botao(mostrar||'IR PRA CASA');break;
      }
      case 'chamada':
        titulo('CHAMADA');ponto(120,201,68+i*6,'#344579');ponto(120,201,61,aqua);
        ponto(120,183,21,azul);bloco(83,207,74,35,azul,17);txt(mostrar||'MILA',120,314,33);
        ponto(61,412,30,coral);txt('X',61,411,27);ponto(179,412,30,aqua);txt('OK',179,413,19,azul);break;
      case 'pagamento':
        titulo('CARTEIRA');bloco(20,115,200,223,gelo,22);
        ponto(120,198,49,i? aqua:amarelo);
        if(i)tracar([[91,201],[114,222],[151,171]],azul,10);
        else txt('...',120,188,42,azul);
        txt(i?'APROVADO':'AGUARDE',120,289,25,azul);botao('Continuar');break;
      case 'loja':
        titulo('VAI & VEM');paisagemAzul(106);bloco(0,286,240,68,gelo);txt(mostrar||'Ida e volta',120,320,26,azul);
        botao(i===3?'Na sacola':'Comprar',i===3?aqua:amarelo);break;
      case 'jogo':
        titulo('PULA!');for(let k=0;k<4;k++)bloco(12+57*k,328-k*46,49,19,aqua,5);
        ponto(35+57*i,300-46*i,18,amarelo);botao('Pular');break;
      case 'bateria':
        titulo('BATERIA');bloco(66,151,108,169,gelo,10);bloco(97,141,46,14,gelo);
        bloco(74,159,92,153,azul);bloco(79,271+9*i,82,35-9*i,coral);txt((4-i)+'%',120,223,44);botao('Economizar',amarelo);break;
    }
    bloco(0,0,240,31,'#14203d');txt('MM',29,16,15);
    for(let j=0;j<4;j++)bloco(183+j*6,21-3*j,4,4+j*3,gelo);
    bloco(211,11,19,12,gelo,2);
    if(tela==='bateria'){
      bloco(213,13,15,8,azul);
      bloco(213,13,(4-i)*3,8,coral);
    }bloco(80,478,80,5,gelo,2);
  }
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
  return new T.MeshBasicMaterial({map:tex,color:'#e6edff',toneMapped:false});
}

// Frente arredondada com UV normalizada, inclusive nos cantos.
export function perfil(w,h,r,d=0) {
  const s=new T.Shape(), x=w/2,y=h/2;
  r=Math.min(r,x,y);
  s.moveTo(-x+r,-y);s.lineTo(x-r,-y);s.quadraticCurveTo(x,-y,x,-y+r);
  s.lineTo(x,y-r);s.quadraticCurveTo(x,y,x-r,y);s.lineTo(-x+r,y);
  s.quadraticCurveTo(-x,y,-x,y-r);s.lineTo(-x,-y+r);s.quadraticCurveTo(-x,-y,-x+r,-y);
  const geo=d?new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:false,curveSegments:4}).translate(0,0,-d/2):new T.ShapeGeometry(s,4);
  const {position,uv}=geo.attributes;
  for(let i=0;i<uv.count;i++)uv.setXY(i,position.getX(i)/w+.5,position.getY(i)/h+.5);
  return geo;
}
export function display(g,p,w,h,z,tela,leve=false) {
  const estados=Array.from({length:leve?1:4},(_,i)=>imagem(tela,i,p,w>h));
  const m=new T.Mesh(perfil(w,h,w*.095*(w>h?.12:1)),estados[0]);
  m.name='display';m.userData.semSombra=true;m.position.z=z;g.add(m);
  const animar=t=>{
    if(Array.isArray(p.estadosTela)){
      const estado=p.estadosTela.findLast(e=>Array.isArray(e)&&e[0]<=t)?.[1]??0;
      m.material=estados[estado]||estados[0];
      return;
    }
    const k=Math.floor(Math.max(0,t)/(p.intervalo>0?p.intervalo:.625));
    m.material=estados[p.repetirTela===false?Math.min(estados.length-1,k):k%estados.length];
  };
  return {m,animar};
}
