// ============================================================
//  chat.js - Histórico do Chat Geral
// ============================================================
import express from 'express';
import { consultar } from '../banco.js';
import { precisaEntrar } from '../servicos/autenticacao.js';

const router = express.Router();
router.use(precisaEntrar);

// GET /api/chat/geral -> últimas 50 mensagens (da mais antiga para a mais recente)
router.get('/geral', async (req, res) => {
  try {
    const linhas = await consultar(
      `SELECT * FROM (
         SELECT m.id, m.texto, m.criado_em, u.id AS usuario_id, u.nome, u.foto
           FROM mensagens_gerais m
           JOIN usuarios u ON u.id = m.usuario_id
          ORDER BY m.id DESC
          LIMIT 50
       ) AS ultimas
       ORDER BY id ASC`
    );

    const mensagens = linhas.map((linha) => ({
      id: linha.id,
      texto: linha.texto,
      criadoEm: linha.criado_em,
      usuario: {
        id: linha.usuario_id,
        nome: linha.nome,
        foto: linha.foto || null,
      },
    }));

    res.json({ mensagens });
  } catch (erro) {
    console.error('Erro ao carregar o chat geral:', erro);
    res.status(500).json({ erro: 'Não foi possível carregar as mensagens.' });
  }
});

export default router;
