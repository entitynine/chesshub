// ============================================================
//  amigos.js - Emparelhamentos (pedidos de amizade) e lista de amigos
// ============================================================
import express from 'express';
import { consultar, buscarUm } from '../banco.js';
import { precisaEntrar } from '../servicos/autenticacao.js';
import { estaOnline } from '../servicos/presenca.js';
import { notificarUsuario } from '../servicos/eventos.js';

const router = express.Router();
router.use(precisaEntrar);

// Procura a única linha de amizade entre dois utilizadores (em qualquer direção).
async function amizadeEntre(a, b) {
  return buscarUm(
    `SELECT * FROM amizades
      WHERE (solicitante_id = ? AND destinatario_id = ?)
         OR (solicitante_id = ? AND destinatario_id = ?)
      LIMIT 1`,
    [a, b, b, a]
  );
}

// Diz qual é a relação entre "eu" e a outra pessoa.
function classificarRelacao(linha, euId) {
  if (!linha) return 'nenhuma';
  if (linha.estado === 'aceite') return 'amigo';
  if (linha.estado === 'pendente') {
    return linha.solicitante_id === euId ? 'enviado' : 'recebido';
  }
  return 'nenhuma'; // pedido recusado: pode voltar a ser enviado
}

// GET /api/amigos -> lista de amigos já emparelhados
router.get('/', async (req, res) => {
  try {
    const eu = req.usuario.id;
    const linhas = await consultar(
      `SELECT u.id, u.nome, u.foto
         FROM amizades a
         JOIN usuarios u
           ON u.id = IF(a.solicitante_id = ?, a.destinatario_id, a.solicitante_id)
        WHERE a.estado = 'aceite'
          AND (a.solicitante_id = ? OR a.destinatario_id = ?)`,
      [eu, eu, eu]
    );

    const amigos = linhas
      .map((linha) => ({
        id: linha.id,
        nome: linha.nome,
        foto: linha.foto || null,
        online: estaOnline(linha.id),
      }))
      .sort(
        (a, b) =>
          Number(b.online) - Number(a.online) || a.nome.localeCompare(b.nome, 'pt')
      );

    res.json({ amigos });
  } catch (erro) {
    console.error('Erro ao listar amigos:', erro);
    res.status(500).json({ erro: 'Não foi possível carregar os amigos.' });
  }
});

// GET /api/amigos/procurar?q=nome
router.get('/procurar', async (req, res) => {
  try {
    const eu = req.usuario.id;
    const texto = String(req.query.q ?? '').trim();
    if (!texto) {
      return res.json({ resultados: [] });
    }

    // Escapamos % e _ para o LIKE não os tratar como "curinga".
    const textoLike = '%' + texto.replace(/[\\%_]/g, '\\$&') + '%';
    const utilizadores = await consultar(
      `SELECT id, nome, foto
         FROM usuarios
        WHERE nome LIKE ? AND id <> ?
        ORDER BY nome
        LIMIT 20`,
      [textoLike, eu]
    );

    const resultados = [];
    for (const utilizador of utilizadores) {
      const linha = await amizadeEntre(eu, utilizador.id);
      resultados.push({
        id: utilizador.id,
        nome: utilizador.nome,
        foto: utilizador.foto || null,
        online: estaOnline(utilizador.id),
        relacao: classificarRelacao(linha, eu),
        amizadeId: linha ? linha.id : null,
      });
    }

    res.json({ resultados });
  } catch (erro) {
    console.error('Erro ao procurar utilizadores:', erro);
    res.status(500).json({ erro: 'Não foi possível procurar utilizadores.' });
  }
});

// POST /api/amigos/pedir  { usuarioId }
router.post('/pedir', async (req, res) => {
  try {
    const eu = req.usuario.id;
    const alvoId = Number(req.body?.usuarioId);

    if (!Number.isInteger(alvoId) || alvoId === eu) {
      return res.status(400).json({ erro: 'Utilizador inválido.' });
    }

    const alvo = await buscarUm('SELECT id, nome FROM usuarios WHERE id = ?', [alvoId]);
    if (!alvo) {
      return res.status(404).json({ erro: 'Utilizador não encontrado.' });
    }

    const existente = await amizadeEntre(eu, alvoId);

    if (existente) {
      if (existente.estado === 'aceite') {
        return res.status(409).json({ erro: 'Já são amigos.' });
      }
      if (existente.estado === 'pendente') {
        if (existente.solicitante_id === eu) {
          return res.status(409).json({ erro: 'Já enviaste um pedido a este utilizador.' });
        }
        return res.status(409).json({
          erro: 'Este utilizador já te enviou um pedido. Vai a "Pedidos" para o aceitares.',
        });
      }
      // Pedido recusado anteriormente: reutilizamos a linha para um novo pedido.
      await consultar(
        `UPDATE amizades
            SET solicitante_id = ?, destinatario_id = ?, estado = 'pendente'
          WHERE id = ?`,
        [eu, alvoId, existente.id]
      );
    } else {
      await consultar(
        `INSERT INTO amizades (solicitante_id, destinatario_id, estado)
         VALUES (?, ?, 'pendente')`,
        [eu, alvoId]
      );
    }

    notificarUsuario(alvoId, 'amigos:atualizar', {});
    notificarUsuario(alvoId, 'pedido:novo', {
      de: { id: req.usuario.id, nome: req.usuario.nome },
    });

    res.status(201).json({ ok: true, mensagem: 'Pedido de emparelhamento enviado.' });
  } catch (erro) {
    console.error('Erro ao enviar pedido:', erro);
    res.status(500).json({ erro: 'Não foi possível enviar o pedido.' });
  }
});

// GET /api/amigos/pendentes -> pedidos recebidos e enviados
router.get('/pendentes', async (req, res) => {
  try {
    const eu = req.usuario.id;

    const recebidos = await consultar(
      `SELECT a.id, a.criado_em, u.id AS usuario_id, u.nome, u.foto
         FROM amizades a
         JOIN usuarios u ON u.id = a.solicitante_id
        WHERE a.destinatario_id = ? AND a.estado = 'pendente'
        ORDER BY a.criado_em DESC`,
      [eu]
    );

    const enviados = await consultar(
      `SELECT a.id, a.criado_em, u.id AS usuario_id, u.nome, u.foto
         FROM amizades a
         JOIN usuarios u ON u.id = a.destinatario_id
        WHERE a.solicitante_id = ? AND a.estado = 'pendente'
        ORDER BY a.criado_em DESC`,
      [eu]
    );

    const formatar = (linhas) =>
      linhas.map((linha) => ({
        id: linha.id,
        criadoEm: linha.criado_em,
        usuario: {
          id: linha.usuario_id,
          nome: linha.nome,
          foto: linha.foto || null,
          online: estaOnline(linha.usuario_id),
        },
      }));

    res.json({ recebidos: formatar(recebidos), enviados: formatar(enviados) });
  } catch (erro) {
    console.error('Erro ao listar pedidos:', erro);
    res.status(500).json({ erro: 'Não foi possível carregar os pedidos.' });
  }
});

// POST /api/amigos/responder  { amizadeId, aceitar }
router.post('/responder', async (req, res) => {
  try {
    const eu = req.usuario.id;
    const amizadeId = Number(req.body?.amizadeId);
    const aceitar = Boolean(req.body?.aceitar);

    const pedido = await buscarUm('SELECT * FROM amizades WHERE id = ?', [amizadeId]);
    if (!pedido) {
      return res.status(404).json({ erro: 'Pedido não encontrado.' });
    }
    if (pedido.destinatario_id !== eu) {
      return res.status(403).json({ erro: 'Este pedido não é para ti.' });
    }
    if (pedido.estado !== 'pendente') {
      return res.status(409).json({ erro: 'Este pedido já foi respondido.' });
    }

    const novoEstado = aceitar ? 'aceite' : 'recusada';
    await consultar('UPDATE amizades SET estado = ? WHERE id = ?', [novoEstado, amizadeId]);

    notificarUsuario(pedido.solicitante_id, 'amigos:atualizar', {});
    notificarUsuario(eu, 'amigos:atualizar', {});

    if (aceitar) {
      notificarUsuario(pedido.solicitante_id, 'pedido:aceite', {
        por: { id: eu, nome: req.usuario.nome },
      });
    }

    res.json({
      ok: true,
      estado: novoEstado,
      mensagem: aceitar ? 'Pedido aceite. Já são amigos!' : 'Pedido recusado.',
    });
  } catch (erro) {
    console.error('Erro ao responder ao pedido:', erro);
    res.status(500).json({ erro: 'Não foi possível responder ao pedido.' });
  }
});

export default router;
