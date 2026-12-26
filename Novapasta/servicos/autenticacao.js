// ============================================================
//  autenticacao.js - Senhas, sessões e cookies
// ============================================================
import crypto from 'node:crypto';
import { consultar, buscarUm } from '../banco.js';

const NOME_DO_COOKIE = 'sessao';
const DURACAO_SESSAO_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias

// Transforma a senha num hash com sal (nunca guardamos a senha real).
export function gerarHashSenha(senha) {
  const sal = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(senha, sal, 64).toString('hex');
  return sal + ':' + hash;
}

// Compara a senha digitada com o hash guardado na base de dados.
export function senhaCorreta(senha, hashGuardado) {
  const [sal, hash] = String(hashGuardado).split(':');
  if (!sal || !hash) return false;
  const tentativa = crypto.scryptSync(senha, sal, 64);
  const original = Buffer.from(hash, 'hex');
  return tentativa.length === original.length && crypto.timingSafeEqual(tentativa, original);
}

export function gerarToken() {
  return crypto.randomBytes(32).toString('hex');
}

// Lê o cabeçalho "Cookie: a=1; sessao=abc" e devolve { a: '1', sessao: 'abc' }.
export function lerCookies(cabecalho = '') {
  const cookies = {};
  for (const parte of String(cabecalho).split(';')) {
    const posicao = parte.indexOf('=');
    if (posicao === -1) continue;
    const nome = parte.slice(0, posicao).trim();
    const valor = parte.slice(posicao + 1).trim();
    if (!nome) continue;
    try {
      cookies[nome] = decodeURIComponent(valor);
    } catch {
      cookies[nome] = valor;
    }
  }
  return cookies;
}

// Converte a linha da tabela "usuarios" no formato que o site usa.
export function paraUsuarioPublico(linha) {
  return {
    id: linha.id,
    nome: linha.nome,
    foto: linha.foto || null,
    descricao: linha.descricao || '',
    temaTabuleiro: linha.tema_tabuleiro,
    temaPecas: linha.tema_pecas,
  };
}

// Cria uma sessão na base de dados e envia o cookie para o navegador.
export async function criarSessao(resposta, usuarioId) {
  const token = gerarToken();
  await consultar('INSERT INTO sessoes (token, usuario_id) VALUES (?, ?)', [token, usuarioId]);
  resposta.cookie(NOME_DO_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: DURACAO_SESSAO_MS,
    path: '/',
  });
  return token;
}

// Descobre o utilizador dono de um token de sessão (ou null).
export async function usuarioPorToken(token) {
  if (!token) return null;
  const linha = await buscarUm(
    `SELECT u.id, u.nome, u.foto, u.descricao, u.tema_tabuleiro, u.tema_pecas
       FROM sessoes s
       JOIN usuarios u ON u.id = s.usuario_id
      WHERE s.token = ?`,
    [token]
  );
  return linha ? paraUsuarioPublico(linha) : null;
}

// Apaga a sessão do pedido e limpa o cookie.
export async function terminarSessao(req, res) {
  const cookies = lerCookies(req.headers.cookie || '');
  const token = cookies[NOME_DO_COOKIE];
  let usuarioId = null;

  if (token) {
    const linha = await buscarUm('SELECT usuario_id FROM sessoes WHERE token = ?', [token]);
    if (linha) usuarioId = linha.usuario_id;
    await consultar('DELETE FROM sessoes WHERE token = ?', [token]);
  }

  res.clearCookie(NOME_DO_COOKIE, { path: '/' });
  return usuarioId;
}

// Middleware: só deixa passar quem tem sessão válida.
// Coloca os dados do utilizador em req.usuario.
export async function precisaEntrar(req, res, next) {
  try {
    const cookies = lerCookies(req.headers.cookie || '');
    const usuario = await usuarioPorToken(cookies[NOME_DO_COOKIE]);
    if (!usuario) {
      return res.status(401).json({ erro: 'Precisas de iniciar sessão.' });
    }
    req.usuario = usuario;
    next();
  } catch (erro) {
    console.error('Erro no middleware de autenticação:', erro);
    res.status(500).json({ erro: 'Erro interno do servidor.' });
  }
}
