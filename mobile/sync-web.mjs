import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const mobileDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(mobileDir, '..');
const outDir = path.join(mobileDir, 'www');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const filesToCopy = ['index.html', 'manifest.json', 'offline.html', 'service-worker.js', 'store-config.js', 'privacidade.html', 'termos.html', 'suporte.html'];
const dirsToCopy = ['styles', 'vendor', 'icons', 'scripts', 'assets'];

for (const file of filesToCopy) {
  const src = path.join(rootDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(outDir, file));
  }
}

for (const dir of dirsToCopy) {
  const src = path.join(rootDir, dir);
  if (fs.existsSync(src)) {
    fs.cpSync(src, path.join(outDir, dir), { recursive: true });
  }
}

console.log(`Arquivos do app CLV · Clave sincronizados em ${outDir} com sucesso.`);
