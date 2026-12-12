// Publica o Mapa CWB na sua conta gratuita da Cloudflare (app + servidor + banco de dados).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const run = (c, opts = {}) => execSync(c, { stdio: opts.capture ? 'pipe' : 'inherit', encoding: 'utf8' });
const say = (m) => console.log('\n=== ' + m + ' ===\n');

say('1/4 Entrando na sua conta Cloudflare');
try { run('npx wrangler whoami', { capture: true }).includes('You are logged in') || run('npx wrangler login'); }
catch { run('npx wrangler login'); }

let toml = fs.readFileSync('wrangler.toml', 'utf8');
if (toml.includes('00000000-0000-0000-0000-000000000000')) {
  say('2/4 Criando o banco de dados');
  const out = run('npx wrangler d1 create mapa-cwb', { capture: true });
  const m = out.match(/"?database_id"?\s*[=:]\s*"([0-9a-f-]{36})"/);
  if (!m) { console.log(out); throw new Error('Não consegui ler o código do banco criado. Copie o database_id acima para o arquivo wrangler.toml e rode de novo.'); }
  toml = toml.replace('00000000-0000-0000-0000-000000000000', m[1]);
  fs.writeFileSync('wrangler.toml', toml);
} else say('2/4 Banco de dados já criado');

say('3/4 Preparando as tabelas');
run('npx wrangler d1 execute mapa-cwb --remote --file schema.sql --yes');

say('4/4 Publicando o app');
const dep = run('npx wrangler deploy', { capture: true });
console.log(dep);
const url = (dep.match(/https:\/\/[^\s]+\.workers\.dev/) || [])[0];
say('Pronto!');
console.log(url ? 'Seu app está em: ' + url + '\nAbra esse link no celular e instale (veja o LEIA-ME).' : 'Publicado. O link aparece acima, terminando em .workers.dev');
