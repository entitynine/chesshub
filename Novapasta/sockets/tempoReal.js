// ============================================================================
//  tempoReal.js - Tudo o que acontece em tempo real com Socket.IO
//  (presença, Chat Geral, convites para jogar, jogadas e chat da partida)
// ============================================================================
import { randomUUID } from 'node:crypto';
import { Server } from 'socket.io';
import { consultar, buscarUm } from '../banco.js';
import { lerCookies, usuarioPorToken } from '../servicos/autenticacao.js';
import { adicionarLigacao, removerLigacao, idsOnline, estaOnline } from '../servicos/presenca.js';
import { definirIo, notificarUsuario, notificarTodos } from '../servicos/eventos.js';
import * as partidas from '../servicos/partidas.js';
import * as torneios from '../servicos/torneios.js';
import { ErroPartida } from '../servicos/partidas.js';
import { ErroTorneio, nomeDaFase } from '../servicos/torneios.js';

// Convites de jogo que ainda esperam resposta.
// id -> { id, deId, paraId, tipo: 'amigo' | 'torneio', partidaTorneioId? }
const convites = new Map();

function responder(ack, dados) {
  if (typeof ack === 'function') ack(dados);
}

// Transforma um erro conhecido numa resposta simples para o navegador.
function respostaDeErro(erro) {
  if (erro instanceof ErroPartida || erro instanceof ErroTorneio) {
    return { ok: false, erro: erro.message };
  }
  console.error('Erro em tempo real:', erro);
  return { ok: false, erro: 'Ocorreu um erro inesperado.' };
}

// Vai buscar o nome de um utilizador (para mostrar nos avisos de convites).
async function nomeDoUsuario(id) {
  const linha = await buscarUm('SELECT nome FROM usuarios WHERE id = ?', [id]);
  return linha?.nome || '';
}

// Cria um convite novo (e apaga convites antigos iguais, para não haver duplicados).
function criarConvite({ deId, deNome = '', paraId, paraNome = '', tipo, partidaTorneioId = null }) {
  for (const [id, convite] of convites) {
    if (
      convite.deId === deId &&
      convite.paraId === paraId &&
      convite.tipo === tipo &&
      (convite.partidaTorneioId || null) === partidaTorneioId
    ) {
      convites.delete(id);
    }
  }
  const convite = {
    id: randomUUID(),
    deId,
    deNome,
    paraId,
    paraNome,
    tipo,
    partidaTorneioId,
    criadoEm: Date.now(),
  };
  convites.set(convite.id, convite);
  return convite;
}

// Avisa quem enviou um convite de que ele deixou de estar disponível.
// "motivo" pode ser { offline: true } ou { ocupado: true }.
function avisarConviteCancelado(convite, motivo) {
  notificarUsuario(convite.deId, 'desafio:recusado', {
    porId: convite.paraId,
    porNome: convite.paraNome || 'O jogador',
    tipo: convite.tipo,
    partidaTorneioId: convite.partidaTorneioId || null,
    ...motivo,
  });
}

// Quando um utilizador fica offline:
//  - os convites que ele enviou são retirados (quem os recebeu é avisado);
//  - os convites que ele tinha recebido são cancelados (quem os enviou é avisado).
function removerConvitesDe(usuarioId) {
  for (const [id, convite] of convites) {
    if (convite.deId === usuarioId) {
      convites.delete(id);
      notificarUsuario(convite.paraId, 'desafio:retirado', { conviteId: id });
    } else if (convite.paraId === usuarioId) {
      convites.delete(id);
      avisarConviteCancelado(convite, { offline: true });
    }
  }
}

// Quando uma partida começa, todos os outros convites que envolvem estes
// jogadores deixam de fazer sentido e são cancelados.
function limparConvitesDosJogadores(idsDosJogadores) {
  const envolvidos = new Set(idsDosJogadores);
  for (const [id, convite] of convites) {
    if (!envolvidos.has(convite.deId) && !envolvidos.has(convite.paraId)) continue;
    convites.delete(id);
    if (envolvidos.has(convite.paraId)) {
      // Quem enviou este convite esperava por um destes jogadores.
      avisarConviteCancelado(convite, { ocupado: true });
    } else {
      // Um destes jogadores tinha um convite pendente para outra pessoa:
      // o destinatário deixa de ver o cartão do convite e o remetente deixa de
      // ver o botão preso em "Convite enviado".
      notificarUsuario(convite.paraId, 'desafio:retirado', { conviteId: id });
      notificarUsuario(convite.deId, 'desafio:limpar', {
        tipo: convite.tipo,
        porId: convite.paraId,
        partidaTorneioId: convite.partidaTorneioId || null,
      });
    }
  }
}

export function configurarTempoReal(servidorHttp) {
  const io = new Server(servidorHttp);
  definirIo(io);

  // Antes de ligar, o socket tem de provar que tem uma sessão válida (cookie).
  io.use(async (socket, next) => {
    try {
      const cookies = lerCookies(socket.handshake.headers.cookie || '');
      const usuario = await usuarioPorToken(cookies.sessao);
      if (!usuario) return next(new Error('sessao_invalida'));
      socket.usuario = usuario;
      next();
    } catch (erro) {
      console.error('Erro na autenticação do socket:', erro);
      next(new Error('erro_autenticacao'));
    }
  });

  io.on('connection', (socket) => {
    const usuario = socket.usuario;
    socket.join(`usuario:${usuario.id}`);
    adicionarLigacao(usuario.id, socket.id);

    // Avisa toda a gente de quem está online.
    notificarTodos('presenca', { ids: idsOnline() });

    // Se o utilizador já tinha uma partida em curso (por exemplo, recarregou a página), reabre-a.
    const partidaAtiva = partidas.partidaAtivaDoUsuario(usuario.id);
    if (partidaAtiva) {
      socket.emit('partida:iniciada', { partidaId: partidaAtiva.id });
    }

    // ------------------------------------------------------------------
    //  Chat Geral
    // ------------------------------------------------------------------
    socket.on('chat_geral:mensagem', async (dados, ack) => {
      try {
        const texto = String(dados?.texto ?? '').trim();
        if (!texto) throw new ErroPartida('Escreve uma mensagem.');
        if (texto.length > 500) throw new ErroPartida('A mensagem pode ter no máximo 500 caracteres.');

        const resultado = await consultar(
          'INSERT INTO mensagens_gerais (usuario_id, texto) VALUES (?, ?)',
          [usuario.id, texto]
        );
        const linha = await buscarUm(
          `SELECT m.id, m.texto, m.criado_em, u.id AS usuario_id, u.nome, u.foto
             FROM mensagens_gerais m
             JOIN usuarios u ON u.id = m.usuario_id
            WHERE m.id = ?`,
          [resultado.insertId]
        );

        const mensagem = {
          id: linha.id,
          texto: linha.texto,
          criadoEm: linha.criado_em,
          usuario: { id: linha.usuario_id, nome: linha.nome, foto: linha.foto || null },
        };

        notificarTodos('chat_geral:nova', mensagem);
        responder(ack, { ok: true });
      } catch (erro) {
        responder(ack, respostaDeErro(erro));
      }
    });

    // ------------------------------------------------------------------
    //  Desafiar um amigo
    // ------------------------------------------------------------------
    socket.on('amigo:desafiar', async (dados, ack) => {
      try {
        const alvoId = Number(dados?.usuarioId);
        if (!Number.isInteger(alvoId) || alvoId === usuario.id) {
          throw new ErroPartida('Utilizador inválido.');
        }

        const amizade = await buscarUm(
          `SELECT id FROM amizades
            WHERE estado = 'aceite'
              AND ((solicitante_id = ? AND destinatario_id = ?)
                OR (solicitante_id = ? AND destinatario_id = ?))
            LIMIT 1`,
          [usuario.id, alvoId, alvoId, usuario.id]
        );
        if (!amizade) throw new ErroPartida('Só podes desafiar amigos já emparelhados.');
        if (!estaOnline(alvoId)) throw new ErroPartida('Este amigo não está online neste momento.');
        if (partidas.usuarioEmPartida(usuario.id)) throw new ErroPartida('Já estás numa partida.');
        if (partidas.usuarioEmPartida(alvoId)) throw new ErroPartida('Este amigo já está numa partida.');

        const convite = criarConvite({
          deId: usuario.id,
          deNome: usuario.nome,
          paraId: alvoId,
          paraNome: await nomeDoUsuario(alvoId),
          tipo: 'amigo',
        });

        notificarUsuario(alvoId, 'desafio:recebido', {
          convite: {
            id: convite.id,
            tipo: 'amigo',
            de: { id: usuario.id, nome: usuario.nome, foto: usuario.foto || null },
          },
        });

        responder(ack, { ok: true, mensagem: 'Convite enviado. Aguarda a resposta.' });
      } catch (erro) {
        responder(ack, respostaDeErro(erro));
      }
    });

    // ------------------------------------------------------------------
    //  Desafiar o adversário de uma partida de campeonato
    // ------------------------------------------------------------------
    socket.on('torneio:desafiar', async (dados, ack) => {
      try {
        const partidaTorneioId = Number(dados?.partidaTorneioId);
        if (!Number.isInteger(partidaTorneioId)) {
          throw new ErroTorneio('Partida do campeonato inválida.');
        }
        if (partidas.usuarioEmPartida(usuario.id)) throw new ErroPartida('Já estás numa partida.');

        const jogo = await torneios.obterPartidaParaDesafio(partidaTorneioId);
        if (!jogo) throw new ErroTorneio('Partida do campeonato não encontrada.');
        if (jogo.torneio_estado === 'pausado') throw new ErroTorneio('O campeonato está em pausa.');
        if (jogo.torneio_estado !== 'em_andamento') {
          throw new ErroTorneio('Este campeonato não está em andamento.');
        }
        if (jogo.estado === 'terminada') throw new ErroTorneio('Esta partida já terminou.');
        if (!jogo.jogador1_id || !jogo.jogador2_id) {
          throw new ErroTorneio('Os participantes desta partida ainda não estão definidos.');
        }
        if (usuario.id !== jogo.jogador1_id && usuario.id !== jogo.jogador2_id) {
          throw new ErroTorneio('Não participas nesta partida.');
        }

        const adversarioId =
          usuario.id === jogo.jogador1_id ? jogo.jogador2_id : jogo.jogador1_id;

        if (!estaOnline(adversarioId)) {
          throw new ErroTorneio('O teu adversário não está online neste momento.');
        }
        if (partidas.usuarioEmPartida(adversarioId)) {
          throw new ErroTorneio('O teu adversário já está noutra partida.');
        }

        const convite = criarConvite({
          deId: usuario.id,
          deNome: usuario.nome,
          paraId: adversarioId,
          paraNome: await nomeDoUsuario(adversarioId),
          tipo: 'torneio',
          partidaTorneioId,
        });

        notificarUsuario(adversarioId, 'desafio:recebido', {
          convite: {
            id: convite.id,
            tipo: 'torneio',
            de: { id: usuario.id, nome: usuario.nome, foto: usuario.foto || null },
            partidaTorneioId,
            torneioNome: jogo.torneio_nome,
            faseNome: nomeDaFase(jogo.fase),
          },
        });

        responder(ack, { ok: true, mensagem: 'Convite enviado ao teu adversário.' });
      } catch (erro) {
        responder(ack, respostaDeErro(erro));
      }
    });

    // ------------------------------------------------------------------
    //  Aceitar ou recusar um convite para jogar
    // ------------------------------------------------------------------
    socket.on('desafio:responder', async (dados, ack) => {
      try {
        const convite = convites.get(String(dados?.conviteId ?? ''));
        if (!convite || convite.paraId !== usuario.id) {
          throw new ErroPartida('Este convite já não está disponível.');
        }
        convites.delete(convite.id);

        if (!dados?.aceitar) {
          notificarUsuario(convite.deId, 'desafio:recusado', {
            porId: usuario.id,
            porNome: usuario.nome,
            tipo: convite.tipo,
            partidaTorneioId: convite.partidaTorneioId || null,
          });
          responder(ack, { ok: true });
          return;
        }

        try {
          if (partidas.usuarioEmPartida(usuario.id) || partidas.usuarioEmPartida(convite.deId)) {
            throw new ErroPartida('Um dos jogadores já está noutra partida.');
          }

          if (convite.tipo === 'amigo') {
            // Quem desafiou joga com as peças brancas.
            await partidas.criarPartida({ brancasId: convite.deId, pretasId: usuario.id });
          } else {
            const jogo = await torneios.obterPartidaParaDesafio(convite.partidaTorneioId);
            if (!jogo) throw new ErroTorneio('Partida do campeonato não encontrada.');
            if (jogo.estado === 'terminada') throw new ErroTorneio('Esta partida já terminou.');
            if (jogo.torneio_estado === 'pausado') throw new ErroTorneio('O campeonato está em pausa.');
            if (jogo.torneio_estado !== 'em_andamento') {
              throw new ErroTorneio('Este campeonato não está em andamento.');
            }
            if (!jogo.jogador1_id || !jogo.jogador2_id) {
              throw new ErroTorneio('Os participantes desta partida ainda não estão definidos.');
            }

            await partidas.criarPartida({
              brancasId: jogo.jogador1_id,
              pretasId: jogo.jogador2_id,
              torneio: {
                id: jogo.torneio_id,
                partidaId: jogo.id,
                nome: jogo.torneio_nome,
                faseNome: nomeDaFase(jogo.fase),
              },
            });
          }
        } catch (erro) {
          // O convite já foi apagado; avisa quem o enviou para não ficar à espera.
          avisarConviteCancelado(convite, { ocupado: true });
          throw erro;
        }

        // A partida começou: os outros convites destes jogadores são cancelados.
        limparConvitesDosJogadores([usuario.id, convite.deId]);

        // Avisa quem enviou este convite de que foi aceite, para o botão
        // "Convite enviado" voltar a "Jogar com ele" quando a partida terminar.
        notificarUsuario(convite.deId, 'desafio:aceite', {
          porId: usuario.id,
          porNome: usuario.nome,
          tipo: convite.tipo,
          partidaTorneioId: convite.partidaTorneioId || null,
        });

        responder(ack, { ok: true });
      } catch (erro) {
        responder(ack, respostaDeErro(erro));
      }
    });

    // ------------------------------------------------------------------
    //  Partida: obter estado, jogar, desistir, empate e chat
    // ------------------------------------------------------------------
    socket.on('partida:obter', (dados, ack) => {
      try {
        const estado = partidas.obterEstado(String(dados?.partidaId ?? ''), usuario.id);
        responder(ack, { ok: true, estado });
      } catch (erro) {
        responder(ack, respostaDeErro(erro));
      }
    });

    socket.on('partida:lancar', (dados, ack) => {
      try {
        partidas.jogarLance(String(dados?.partidaId ?? ''), usuario.id, dados?.lance);
        responder(ack, { ok: true });
      } catch (erro) {
        responder(ack, respostaDeErro(erro));
      }
    });

    socket.on('partida:desistir', (dados, ack) => {
      try {
        partidas.desistir(String(dados?.partidaId ?? ''), usuario.id);
        responder(ack, { ok: true });
      } catch (erro) {
        responder(ack, respostaDeErro(erro));
      }
    });

    socket.on('partida:empate:oferecer', (dados, ack) => {
      try {
        partidas.oferecerEmpate(String(dados?.partidaId ?? ''), usuario.id);
        responder(ack, { ok: true });
      } catch (erro) {
        responder(ack, respostaDeErro(erro));
      }
    });

    socket.on('partida:empate:responder', (dados, ack) => {
      try {
        partidas.responderEmpate(
          String(dados?.partidaId ?? ''),
          usuario.id,
          Boolean(dados?.aceitar)
        );
        responder(ack, { ok: true });
      } catch (erro) {
        responder(ack, respostaDeErro(erro));
      }
    });

    socket.on('partida:mensagem', (dados, ack) => {
      try {
        partidas.enviarMensagem(String(dados?.partidaId ?? ''), usuario.id, dados?.texto);
        responder(ack, { ok: true });
      } catch (erro) {
        responder(ack, respostaDeErro(erro));
      }
    });

    // ------------------------------------------------------------------
    //  Quando o socket fecha
    // ------------------------------------------------------------------
    socket.on('disconnect', () => {
      const ficouOffline = removerLigacao(usuario.id, socket.id);
      if (ficouOffline) {
        notificarTodos('presenca', { ids: idsOnline() });
        removerConvitesDe(usuario.id);
      }
    });
  });

  partidas.iniciarRelogios();
  return io;
}
