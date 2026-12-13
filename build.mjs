// Bundles src/ (three.js included) into one self-contained page: dist/hockey.html.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const out = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, legalComments: 'none' });
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync('src/index.html', 'utf8').replace('/*CSS*/', () => readFileSync('src/style.css', 'utf8')).replace('/*JS*/', () => js);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/hockey.html', html);
console.log('dist/hockey.html', (html.length / 1024).toFixed(0) + ' KB');
