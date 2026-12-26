// ============================================================
//  perfil.js - Atualizar o próprio perfil
//  Importante: as alterações são guardadas apenas na conta de quem
//  as fez e NUNCA são enviadas para outros utilizadores.
// ============================================================
import express from 'express';
import { consultar } from '../banco.js';
import { precisaEntrar } from '../servicos/autenticacao.js';

const router = express.Router();

const FORMATO_FOTO = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
const TAMANHO_MAXIMO_FOTO = 2_500_000; // caracteres (≈ 1,8 MB de imagem)

// PUT /api/perfil  { foto?, temaTabuleiro?, temaPecas?, descricao? }
router.put('/', precisaEntrar, async (req, res) => {
  try {
    const corpo = req.body || {};

    const temaTabuleiro = Number(corpo.temaTabuleiro ?? req.usuario.temaTabuleiro);
    const temaPecas = Number(corpo.temaPecas ?? req.usuario.temaPecas);
    if (![1, 2, 3].includes(temaTabuleiro) || ![1, 2, 3].includes(temaPecas)) {
      return res.status(400).json({ erro: 'Estilo de tabuleiro ou de peças inválido.' });
    }

    let descricao = req.usuario.descricao || '';
    if (corpo.descricao !== undefined) {
      descricao = String(corpo.descricao ?? '').trim();
      if ([...descricao].length > 255) {
        return res.status(400).json({ erro: 'A descrição pode ter no máximo 255 caracteres.' });
      }
    }

    let foto = req.usuario.foto || null;
    if (Object.prototype.hasOwnProperty.call(corpo, 'foto')) {
      if (corpo.foto === null || corpo.foto === '') {
        foto = null;
      } else if (
        typeof corpo.foto === 'string' &&
        FORMATO_FOTO.test(corpo.foto) &&
        corpo.foto.length <= TAMANHO_MAXIMO_FOTO
      ) {
        foto = corpo.foto;
      } else {
        return res.status(400).json({
          erro: 'A foto tem de ser uma imagem PNG, JPG ou WEBP com no máximo 1,5 MB.',
        });
      }
    }

    await consultar(
      `UPDATE usuarios
          SET foto = ?, tema_tabuleiro = ?, tema_pecas = ?, descricao = ?
        WHERE id = ?`,
      [foto, temaTabuleiro, temaPecas, descricao, req.usuario.id]
    );

    res.json({
      usuario: {
        ...req.usuario,
        foto,
        temaTabuleiro,
        temaPecas,
        descricao,
      },
    });
  } catch (erro) {
    console.error('Erro ao atualizar o perfil:', erro);
    res.status(500).json({ erro: 'Não foi possível guardar as alterações.' });
  }
});

export default router;
