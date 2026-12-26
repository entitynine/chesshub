// ============================================================
//  autenticacao.js - Rotas para criar conta, entrar e sair
// ============================================================
import express from 'express';
import { consultar, buscarUm } from '../banco.js';
import {
  gerarHashSenha,
  senhaCorreta,
  criarSessao,
  terminarSessao,
  paraUsuarioPublico,
  precisaEntrar,
} from '../servicos/autenticacao.js';
import { notificarUsuario } from '../servicos/eventos.js';

const router = express.Router();

const REGRA_DO_NOME = /^[\p{L}\p{N}_]{3,20}$/u;

function dadosDoUsuario(id) {
  return buscarUm(
    'SELECT id, nome, foto, descricao, tema_tabuleiro, tema_pecas FROM usuarios WHERE id = ?',
    [id]
  );
}

// POST /api/autenticacao/registar  { nome, senha }
router.post('/registar', async (req, res) => {
  try {
    const nome = String(req.body?.nome ?? '').trim();
    const senha = String(req.body?.senha ?? '');

    if (!REGRA_DO_NOME.test(nome)) {
      return res.status(400).json({
        erro: 'O nome de utilizador deve ter entre 3 e 20 caracteres e só pode usar letras, números e _.',
      });
    }
    if (senha.length < 4 || senha.length > 100) {
      return res.status(400).json({ erro: 'A senha deve ter entre 4 e 100 caracteres.' });
    }

    const jaExiste = await buscarUm('SELECT id FROM usuarios WHERE nome = ?', [nome]);
    if (jaExiste) {
      return res.status(409).json({ erro: 'Este nome de utilizador já está a ser usado.' });
    }

    const resultado = await consultar(
      'INSERT INTO usuarios (nome, senha_hash) VALUES (?, ?)',
      [nome, gerarHashSenha(senha)]
    );

    await criarSessao(res, resultado.insertId);
    const usuario = paraUsuarioPublico(await dadosDoUsuario(resultado.insertId));
    res.status(201).json({ usuario });
  } catch (erro) {
    if (erro.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ erro: 'Este nome de utilizador já está a ser usado.' });
    }
    console.error('Erro ao registar:', erro);
    res.status(500).json({ erro: 'Não foi possível criar a conta.' });
  }
});

// POST /api/autenticacao/entrar  { nome, senha }
router.post('/entrar', async (req, res) => {
  try {
    const nome = String(req.body?.nome ?? '').trim();
    const senha = String(req.body?.senha ?? '');

    if (!nome || !senha) {
      return res.status(400).json({ erro: 'Preenche o nome de utilizador e a senha.' });
    }

    const linha = await buscarUm('SELECT * FROM usuarios WHERE nome = ?', [nome]);
    if (!linha || !senhaCorreta(senha, linha.senha_hash)) {
      return res.status(401).json({ erro: 'Nome de utilizador ou senha incorretos.' });
    }

    await criarSessao(res, linha.id);
    res.json({ usuario: paraUsuarioPublico(linha) });
  } catch (erro) {
    console.error('Erro ao entrar:', erro);
    res.status(500).json({ erro: 'Não foi possível iniciar sessão.' });
  }
});

// POST /api/autenticacao/sair
router.post('/sair', async (req, res) => {
  try {
    const usuarioId = await terminarSessao(req, res);
    // Avisa as outras janelas abertas deste utilizador para também saírem.
    if (usuarioId) {
      notificarUsuario(usuarioId, 'sessao:terminada', {});
    }
    res.json({ ok: true });
  } catch (erro) {
    console.error('Erro ao sair:', erro);
    res.status(500).json({ erro: 'Não foi possível terminar a sessão.' });
  }
});

// GET /api/autenticacao/eu  -> utilizador da sessão atual
router.get('/eu', precisaEntrar, (req, res) => {
  res.json({ usuario: req.usuario });
});

export default router;
