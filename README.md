# Mapa CWB

Mapa de Curitiba, São José dos Pinhais, Campo Largo, Criciúma e do trajeto entre elas, com visual de mapa de jogo, missões, grupo com localização em tempo real e zonas de risco.

Publicado automaticamente na Cloudflare a cada alteração na branch `main`.

- `public/` — o app (mapa, tarefas, legenda)
- `src/worker.js` — servidor: grupo, localização, tarefas compartilhadas e leitura de notícias a cada 5 minutos
- `schema.sql` — tabelas do banco de dados
- `assets/` — ícones do app em texto (convertidos em PNG por `tools/icons.mjs` na publicação)

Última verificação da publicação automática: 12/12/2026.
