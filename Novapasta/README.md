# ChessHub

Plataforma web de xadrez online com chat em tempo real, amizades,
campeonatos e edição de perfil. Feito com **Node.js**, **Express**, **Socket.IO**,
**MySQL/MariaDB** (conexão configurada em `banco.js` a partir do `.env`) e JavaScript
vanilla no navegador (sem frameworks).

## Como começar

1. Instala as dependências:

   ```powershell
   pnpm install
   ```

2. Cria/arranca a base de dados (o `banco.js` cria a base `chesshub` se não existir).

3. Arranca o servidor:

   ```powershell
   pnpm start
   ```

   O servidor ouve em `http://localhost:3000`.

Variáveis de ambiente (`.env`): `PORT`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`.

## Testes

- Unitários (xadrez, torneios, API, tempo real): `pnpm test`
- Teste ponta a ponta (dois utilizadores reais no Edge headless + CDP) é executado a partir da pasta onde estão os scripts de teste (`e2e.mjs`, `parte1.mjs`, `parte2.mjs`, `parte3.mjs`, `ajudantes.mjs`, `cdp.mjs`). Exemplo:

  ```powershell
  node e2e.mjs tudo
  ```

## Estrutura

- `servidor.js` — arranque do servidor.
- `banco.js` — conexão com o MySQL/MariaDB e criação das tabelas.
- `servicos/` — regras de xadrez, partidas, torneios, autenticação, presença e eventos.
- `rotas/` — API REST (autenticação, perfil, amigos, torneios, chat).
- `sockets/tempoReal.js` — tempo real: presença, convites, jogadas, chat.
- `publico/` — páginas, estilos e JavaScript do cliente (ES modules).
- `testes/` — testes unitários.

## Funcionalidades principais

- Conta por nome de utilizador único + senha (login/criação).
- Amigos: procurar, pedir emparelhamento, aceite/recusa.
- Partidas de xadrez: seleção de casas, promoção, relógio, empate por acordo, afogamento, material, repetição e xeque-mate.
- Chat Geral em tempo real (mensagens escapadas).
- Campeonatos: 8/16/32 participantes, formatos “grupos + eliminatórias” ou “só eliminatórias”, pausa/retomar, fases, classificação e final.
- Perfil: foto, 3 temas de tabuleiro, 3 temas de peças (visíveis apenas para o autor) e descrição.
- Layout adaptável (desktop e ecrã móvel).
