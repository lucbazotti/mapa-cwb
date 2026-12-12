// Gera os ícones PNG do app a partir dos arquivos de texto em assets/ (executado antes de cada publicação).
import fs from 'node:fs';
fs.mkdirSync('public/icons', { recursive: true });
for (const f of fs.readdirSync('assets').filter(n => n.endsWith('.png.b64'))) {
  fs.writeFileSync('public/icons/' + f.replace(/\.b64$/, ''), Buffer.from(fs.readFileSync('assets/' + f, 'utf8').trim(), 'base64'));
}
console.log('ícones prontos');
