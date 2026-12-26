// ============================================================
//  torneios.js - Rotas dos campeonatos
// ============================================================
import express from 'express';
import { precisaEntrar } from '../servicos/autenticacao.js';
import * as servicoTorneios from '../servicos/torneios.js';
import { notificarTodos } from '../servicos/eventos.js';

const router = express.Router();
router.use(precisaEntrar);

function tratarErro(res, erro) {
  if (erro instanceof servicoTorneios.ErroTorneio) {
    return res.status(erro.status).json({ erro: erro.message });
  }
  console.error('Erro nos torneios:', erro);
  return res.status(500).json({ erro: 'Ocorreu um erro no campeonato.' });
}

function lerId(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ erro: 'Identificador de campeonato inválido.' });
    return null;
  }
  return id;
}

// GET /api/torneios -> campeonatos com inscrições abertas, em andamento ou em pausa
router.get('/', async (req, res) => {
  try {
    const torneios = await servicoTorneios.listarTorneios(req.usuario.id);
    res.json({ torneios });
  } catch (erro) {
    tratarErro(res, erro);
  }
});

// POST /api/torneios  { nome, tamanho, formato }
router.post('/', async (req, res) => {
  try {
    const nome = String(req.body?.nome ?? '').trim();
    const tamanho = Number(req.body?.tamanho);
    const formato = String(req.body?.formato ?? '');

    if ([...nome].length < 3 || [...nome].length > 40) {
      return res.status(400).json({ erro: 'O nome do campeonato deve ter entre 3 e 40 caracteres.' });
    }
    if (![8, 16, 32].includes(tamanho)) {
      return res.status(400).json({ erro: 'O campeonato deve ter 8, 16 ou 32 participantes.' });
    }
    if (!['grupos', 'eliminatorias'].includes(formato)) {
      return res.status(400).json({ erro: 'Formato de campeonato inválido.' });
    }

    const torneio = await servicoTorneios.criarTorneio({
      nome,
      tamanho,
      formato,
      criadorId: req.usuario.id,
    });

    notificarTodos('torneios:atualizar', {});
    res.status(201).json({ id: torneio.id });
  } catch (erro) {
    tratarErro(res, erro);
  }
});

// GET /api/torneios/:id -> detalhes completos
router.get('/:id', async (req, res) => {
  try {
    const id = lerId(req, res);
    if (!id) return;
    const detalhes = await servicoTorneios.detalhesTorneio(id, req.usuario.id);
    res.json(detalhes);
  } catch (erro) {
    tratarErro(res, erro);
  }
});

// POST /api/torneios/:id/inscrever
router.post('/:id/inscrever', async (req, res) => {
  try {
    const id = lerId(req, res);
    if (!id) return;

    await servicoTorneios.inscrever(id, req.usuario.id);
    notificarTodos('torneios:atualizar', {});

    const detalhes = await servicoTorneios.detalhesTorneio(id, req.usuario.id);
    res.json({ ok: true, ...detalhes });
  } catch (erro) {
    tratarErro(res, erro);
  }
});

// POST /api/torneios/:id/pausar
router.post('/:id/pausar', async (req, res) => {
  try {
    const id = lerId(req, res);
    if (!id) return;

    await servicoTorneios.pausarOuRetomar(id, req.usuario.id, true);
    notificarTodos('torneios:atualizar', {});

    res.json({ ok: true, ...(await servicoTorneios.detalhesTorneio(id, req.usuario.id)) });
  } catch (erro) {
    tratarErro(res, erro);
  }
});

// POST /api/torneios/:id/retomar
router.post('/:id/retomar', async (req, res) => {
  try {
    const id = lerId(req, res);
    if (!id) return;

    await servicoTorneios.pausarOuRetomar(id, req.usuario.id, false);
    notificarTodos('torneios:atualizar', {});

    res.json({ ok: true, ...(await servicoTorneios.detalhesTorneio(id, req.usuario.id)) });
  } catch (erro) {
    tratarErro(res, erro);
  }
});

export default router;
