// Orçamentos determinísticos por plano. O PC de referência tem 8 GB compartilhados com a GPU.
export const MiB=1024*1024;
export function corpos74(segundos){
  // 7 componentes Float32 a 60 Hz. Colisão de pares cresce com n² a 240 Hz.
  const s=Math.max(1,segundos);
  return Math.max(1,Math.floor(Math.min(16*MiB/(s*60*28),Math.sqrt(60e6/(240*s)))));
}
export function vertices74(segundos,fps,objetos){
  // Posição e normal, mais espaço para índices e metadados de cada quadro.
  const bytes=160*MiB/Math.max(1,objetos);
  return Math.floor(bytes/(32*Math.max(24,Math.ceil(segundos*fps))));
}
export function quantidade74(segundos,bytesPorQuadro){
  return Math.max(1,Math.floor(96*MiB/((Math.max(1,segundos)*30*bytesPorQuadro)+128*1024)));
}
