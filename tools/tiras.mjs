// Tiras de quadros com o tempo escrito, para quem só enxerga imagem (os críticos de .claude/agents/critico-video.md) ver o vídeo inteiro.
//   node tools/tiras.mjs projects/<nome>          → lê render/previa.mp4 e grava render/tiras/tira-01.jpg… (2 quadros/s, 10 por tira = 5 s)
//   node tools/tiras.mjs projects/<nome> --final  → lê render/video.mp4

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const projeto = args.find((a) => !a.startsWith('--'));
if (!projeto) { console.error('Uso: node tools/tiras.mjs projects/<nome> [--final]'); process.exit(2); }
const render = path.resolve(raiz, projeto, 'render');
const video = path.join(render, args.includes('--final') ? 'video.mp4' : 'previa.mp4');
if (!fs.existsSync(video)) { console.error(`Não achei ${path.relative(raiz, video)}. Gere antes: npm run video -- ${projeto}${args.includes('--final') ? '' : ' --previa'}`); process.exit(1); }

const pasta = path.join(render, 'tiras');
fs.rmSync(pasta, { recursive: true, force: true }); // tira velha de vídeo mais longo enganaria os críticos
fs.mkdirSync(pasta, { recursive: true });
const fonte = ['C:/Windows/Fonts/arial.ttf', '/System/Library/Fonts/Supplemental/Arial.ttf', '/Library/Fonts/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'].find((f) => fs.existsSync(f));
const fontArg = fonte ? `fontfile='${fonte.replace(':', '\\:')}':` : '';
const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-vf',
  `fps=2,scale=312:-2,drawtext=${fontArg}text='%{pts} s':x=6:y=6:fontsize=22:fontcolor=yellow:box=1:boxcolor=black@0.7,tile=5x2:padding=4:color=black`,
  '-q:v', '3', path.join(pasta, 'tira-%02d.jpg')], { encoding: 'utf8' });
if (r.status !== 0) { console.error(`ffmpeg falhou nas tiras: ${r.error?.message || r.stderr.trim().split('\n').slice(-3).join(' ')}`); process.exit(1); }
console.log(`Tiras: ${fs.readdirSync(pasta).length} em ${path.relative(raiz, pasta).replace(/\\/g, '/')}/ (5 s cada, 2 quadros por segundo)`);
