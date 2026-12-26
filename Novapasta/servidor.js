// ============================================================================
//  servidor.js - Ponto de entrada da aplicação ChessHub
//  Express (site + API) + Socket.IO (tempo real) + MySQL/MariaDB (dados)
//  Para arrancar: npm start   (ou: node servidor.js)
// ============================================================================
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import dotenv from 'dotenv';

import { prepararBanco } from './banco.js';
import rotasAutenticacao from './rotas/autenticacao.js';
import rotasPerfil from './rotas/perfil.js';
import rotasAmigos from './rotas/amigos.js';
import rotasChat from './rotas/chat.js';
import rotasTorneios from './rotas/torneios.js';
import { configurarTempoReal } from './sockets/tempoReal.js';

dotenv.config({ quiet: true });

const pastaAtual = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const servidorHttp = http.createServer(app);

// Permite receber JSON (incluindo fotos de perfil em base64, por isso o limite de 4 MB).
app.use(express.json({ limit: '4mb' }));

// Serve os ficheiros do site (HTML, CSS, JavaScript, imagens) da pasta "publico".
app.use(express.static(path.join(pastaAtual, 'publico')));

// Rotas da API
app.use('/api/autenticacao', rotasAutenticacao);
app.use('/api/perfil', rotasPerfil);
app.use('/api/amigos', rotasAmigos);
app.use('/api/chat', rotasChat);
app.use('/api/torneios', rotasTorneios);

// Qualquer outro caminho /api/... não existe.
app.use('/api', (req, res) => {
  res.status(404).json({ erro: 'Rota não encontrada.' });
});

// Tratamento de erros (JSON inválido, ficheiro demasiado grande, etc.)
app.use((erro, req, res, next) => {
  if (erro.type === 'entity.too.large') {
    return res.status(413).json({ erro: 'O ficheiro enviado é demasiado grande.' });
  }
  if (erro instanceof SyntaxError) {
    return res.status(400).json({ erro: 'Pedido inválido.' });
  }
  console.error('Erro inesperado:', erro);
  res.status(500).json({ erro: 'Erro interno do servidor.' });
});

const PORTA = Number(process.env.PORT || 8000);

try {
  await prepararBanco();
  configurarTempoReal(servidorHttp);

  servidorHttp.listen(PORTA,'0.0.0.0' () => {
    console.log('==============================================');
    console.log('  ChessHub está a funcionar!');
    console.log('  Abre no navegador: http://localhost:' + PORTA);
    console.log('==============================================');
  });
} catch (erro) {
  console.error('Não foi possível iniciar o servidor.');
  console.error('Verifica se o MySQL/MariaDB está ligado e se o ficheiro .env está correto.');
  console.error(erro.message);
  process.exit(1);
}
