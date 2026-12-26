// ============================================================================
//  partidas.js - Partidas de xadrez em tempo real (guardadas em memória)
//  O servidor é sempre quem manda: valida cada jogada com o motor de xadrez.
// ============================================================================
import { randomUUID } from 'node:crypto';
import { Xadrez } from '../publico/js/xadrez.js';
import { buscarUm } from '../banco.js';
import { notificarVarios, notificarTodos } from './eventos.js';
import { registrarResultado } from './torneios.js';

export const TEMPO_TOTAL_MS = 10 * 60 * 1000; // 10 minutos para cada jogador

export class ErroPartida extends Error {}

const partidas = new Map(); // id da partida -> dados da partida
const partidaDoUsuario = new Map(); // id do utilizador -> id da partida em curso

function falha(mensagem) {
  throw new ErroPartida(mensagem);
}

function corDoJogador(partida, usuarioId) {
  if (partida.brancas.id === usuarioId) return 'w';
  if (partida.pretas.id === usuarioId) return 'b';
  return null;
}

function nomeDoJogador(partida, usuarioId) {
  if (partida.brancas.id === usuarioId) return partida.brancas.nome;
  if (partida.pretas.id === usuarioId) return partida.pretas.nome;
  return '';
}

// Relógio neste instante: desconta o tempo decorrido ao jogador com a vez.
function relogioAtual(partida) {
  const relogio = { w: partida.relogio.w, b: partida.relogio.b };
  if (partida.estado === 'em_andamento') {
    const cor = partida.jogo.vez;
    relogio[cor] = Math.max(0, relogio[cor] - (Date.now() - partida.vezDesde));
  }
  relogio.w = Math.round(relogio.w);
  relogio.b = Math.round(relogio.b);
  return relogio;
}

// Junta tudo o que o navegador precisa para desenhar a partida.
function estadoPartida(partida) {
  return {
    id: partida.id,
    brancas: partida.brancas,
    pretas: partida.pretas,
    torneio: partida.torneio,
    estado: partida.estado,
    tabuleiro: partida.jogo.paraObjeto(),
    historico: partida.historico,
    mensagens: partida.mensagens,
    relogio: relogioAtual(partida),
    tempoTotal: TEMPO_TOTAL_MS,
    ofertaEmpate: partida.ofertaEmpate,
    resultado: partida.resultado,
  };
}

function textoDoResultado(partida, dados) {
  const nome = dados.vencedorId ? nomeDoJogador(partida, dados.vencedorId) : '';
  switch (dados.motivo) {
    case 'xeque-mate':
      return nome + ' venceu por xeque-mate.';
    case 'tempo':
      return nome + ' venceu porque o tempo do adversário acabou.';
    case 'desistencia':
      return nome + ' venceu porque o adversário desistiu.';
    case 'afogamento':
      return 'Empate por afogamento (o rei não tem jogadas legais e não está em xeque).';
    case 'material_insuficiente':
      return 'Empate por material insuficiente para dar xeque-mate.';
    case 'cinquenta_lancamentos':
      return 'Empate pela regra dos 50 lances.';
    case 'tres_repeticoes':
      return 'Empate porque a mesma posição se repetiu três vezes.';
    case 'empate_acordado':
      return 'Empate por acordo entre os dois jogadores.';
    default:
      return 'A partida terminou.';
  }
}

// Termina a partida, avisa os jogadores e atualiza o campeonato (se for o caso).
function terminarPartida(partida, dados) {
  if (partida.estado === 'terminada') return;

  // Guarda o relógio final antes de mudar o estado.
  const relogioFinal = relogioAtual(partida);
  partida.relogio = { w: relogioFinal.w, b: relogioFinal.b };
  partida.estado = 'terminada';
  partida.vezDesde = null;
  partida.ofertaEmpate = null;
  partida.resultado = {
    vencedorId: dados.vencedorId ?? null,
    motivo: dados.motivo,
    texto: textoDoResultado(partida, dados),
  };

  partidaDoUsuario.delete(partida.brancas.id);
  partidaDoUsuario.delete(partida.pretas.id);

  notificarVarios(
    [partida.brancas.id, partida.pretas.id],
    'partida:estado',
    estadoPartida(partida)
  );

  // Se era uma partida de campeonato, informa o serviço dos torneios.
  if (partida.torneio) {
    registrarResultado(partida.torneio.partidaId, partida.resultado.vencedorId)
      .then(() => notificarTodos('torneios:atualizar', {}))
      .catch((erro) => console.error('Erro ao registar resultado do campeonato:', erro));
  }

  // Remove a partida da memória 15 minutos depois (tempo para ver o resultado).
  const temporizador = setTimeout(() => partidas.delete(partida.id), 15 * 60 * 1000);
  temporizador.unref?.();
}

// Cria uma partida nova e avisa os dois jogadores.
// "torneio" é opcional: { id, partidaId, nome, faseNome }.
export async function criarPartida({ brancasId, pretasId, torneio = null }) {
  if (brancasId === pretasId) falha('Não podes jogar contra ti próprio.');
  if (partidaDoUsuario.has(brancasId) || partidaDoUsuario.has(pretasId)) {
    falha('Um dos jogadores já está noutra partida.');
  }

  const brancas = await buscarUm('SELECT id, nome, foto FROM usuarios WHERE id = ?', [brancasId]);
  const pretas = await buscarUm('SELECT id, nome, foto FROM usuarios WHERE id = ?', [pretasId]);
  if (!brancas || !pretas) falha('Jogador não encontrado.');

  const partida = {
    id: randomUUID(),
    brancas: { id: brancas.id, nome: brancas.nome, foto: brancas.foto || null },
    pretas: { id: pretas.id, nome: pretas.nome, foto: pretas.foto || null },
    torneio,
    jogo: new Xadrez(),
    estado: 'em_andamento',
    historico: [],
    mensagens: [],
    relogio: { w: TEMPO_TOTAL_MS, b: TEMPO_TOTAL_MS },
    vezDesde: Date.now(),
    ofertaEmpate: null,
    resultado: null,
  };

  partidas.set(partida.id, partida);
  partidaDoUsuario.set(brancasId, partida.id);
  partidaDoUsuario.set(pretasId, partida.id);

  notificarVarios([brancasId, pretasId], 'partida:iniciada', { partidaId: partida.id });
  return partida;
}

export function usuarioEmPartida(usuarioId) {
  return partidaDoUsuario.has(usuarioId);
}

export function partidaAtivaDoUsuario(usuarioId) {
  const id = partidaDoUsuario.get(usuarioId);
  if (!id) return null;
  const partida = partidas.get(id);
  return partida && partida.estado === 'em_andamento' ? partida : null;
}

// Devolve o estado da partida para quem está a pedir.
export function obterEstado(partidaId, usuarioId) {
  const partida = partidas.get(partidaId);
  if (!partida) falha('Partida não encontrada.');
  if (!corDoJogador(partida, usuarioId)) falha('Não participas nesta partida.');
  return estadoPartida(partida);
}

// ----------------------------------------------------------------------------
//  Jogadas
// ----------------------------------------------------------------------------

function notacaoSimples(peca, movimento) {
  const tipo = peca.toLowerCase();
  if (tipo === 'k' && movimento.especial === 'roque') {
    return movimento.para[0] === 'g' ? 'O-O' : 'O-O-O';
  }
  return (
    movimento.de + '-' + movimento.para + (movimento.promocao ? '=' + movimento.promocao.toUpperCase() : '')
  );
}

export function jogarLance(partidaId, usuarioId, lance) {
  const partida = partidas.get(partidaId);
  if (!partida) falha('Partida não encontrada.');
  if (partida.estado !== 'em_andamento') falha('Esta partida já terminou.');

  const cor = corDoJogador(partida, usuarioId);
  if (!cor) falha('Não participas nesta partida.');
  if (partida.jogo.vez !== cor) falha('Ainda não é a tua vez.');

  const de = String(lance?.de ?? '');
  const para = String(lance?.para ?? '');
  const promocao = lance?.promocao ? String(lance.promocao).toLowerCase() : 'q';

  if (!/^[a-h][1-8]$/.test(de) || !/^[a-h][1-8]$/.test(para)) falha('Jogada inválida.');
  if (!['q', 'r', 'b', 'n'].includes(promocao)) falha('Peça de promoção inválida.');

  const movimento = partida.jogo
    .movimentosLegais(de)
    .find((m) => m.para === para && (!m.promocao || m.promocao === promocao));
  if (!movimento) falha('Jogada inválida.');

  // 1) Descontar o tempo gasto neste lance. Se acabou o tempo, perde.
  const agora = Date.now();
  partida.relogio[cor] -= Math.max(0, agora - partida.vezDesde);
  if (partida.relogio[cor] <= 0) {
    partida.relogio[cor] = 0;
    terminarPartida(partida, {
      vencedorId: cor === 'w' ? partida.pretas.id : partida.brancas.id,
      motivo: 'tempo',
    });
    return;
  }

  // 2) Aplicar a jogada no motor.
  const peca = partida.jogo.pecaEm(de);
  partida.jogo.mover({ de, para, promocao: movimento.promocao ? promocao : null });
  partida.vezDesde = agora;
  partida.ofertaEmpate = null;

  partida.historico.push({
    numero: partida.historico.length + 1,
    cor,
    de,
    para,
    promocao: movimento.promocao ? promocao : null,
    notacao: notacaoSimples(peca, movimento),
  });

  // 3) Verificar se a partida acabou (xeque-mate, empate, etc.).
  const fim = partida.jogo.resultado();
  if (fim) {
    const vencedorId =
      fim.vencedor === 'w' ? partida.brancas.id : fim.vencedor === 'b' ? partida.pretas.id : null;
    terminarPartida(partida, { vencedorId, motivo: fim.tipo });
    return;
  }

  notificarVarios(
    [partida.brancas.id, partida.pretas.id],
    'partida:estado',
    estadoPartida(partida)
  );
}

function obterPartidaAtiva(partidaId, usuarioId) {
  const partida = partidas.get(partidaId);
  if (!partida) falha('Partida não encontrada.');
  if (!corDoJogador(partida, usuarioId)) falha('Não participas nesta partida.');
  if (partida.estado !== 'em_andamento') falha('Esta partida já terminou.');
  return partida;
}

export function desistir(partidaId, usuarioId) {
  const partida = obterPartidaAtiva(partidaId, usuarioId);
  const cor = corDoJogador(partida, usuarioId);
  terminarPartida(partida, {
    vencedorId: cor === 'w' ? partida.pretas.id : partida.brancas.id,
    motivo: 'desistencia',
  });
}

export function oferecerEmpate(partidaId, usuarioId) {
  const partida = obterPartidaAtiva(partidaId, usuarioId);
  const cor = corDoJogador(partida, usuarioId);
  if (partida.jogo.vez !== cor) falha('Só podes oferecer empate no teu turno.');
  if (partida.ofertaEmpate) falha('Já existe uma oferta de empate pendente.');

  partida.ofertaEmpate = { deId: usuarioId, nome: nomeDoJogador(partida, usuarioId) };
  notificarVarios(
    [partida.brancas.id, partida.pretas.id],
    'partida:estado',
    estadoPartida(partida)
  );
}

export function responderEmpate(partidaId, usuarioId, aceitar) {
  const partida = obterPartidaAtiva(partidaId, usuarioId);
  if (!partida.ofertaEmpate) falha('Não há nenhuma oferta de empate.');
  if (partida.ofertaEmpate.deId === usuarioId) falha('Não podes responder à tua própria oferta.');

  if (aceitar) {
    terminarPartida(partida, { vencedorId: null, motivo: 'empate_acordado' });
    return;
  }

  partida.ofertaEmpate = null;
  notificarVarios(
    [partida.brancas.id, partida.pretas.id],
    'partida:estado',
    estadoPartida(partida)
  );
}

export function enviarMensagem(partidaId, usuarioId, textoBruto) {
  const partida = partidas.get(partidaId);
  if (!partida) falha('Partida não encontrada.');
  if (!corDoJogador(partida, usuarioId)) falha('Não participas nesta partida.');

  const texto = String(textoBruto ?? '').trim();
  if (!texto) falha('Escreve uma mensagem.');
  if (texto.length > 300) falha('A mensagem pode ter no máximo 300 caracteres.');

  partida.mensagens.push({
    id: randomUUID(),
    deId: usuarioId,
    nome: nomeDoJogador(partida, usuarioId),
    texto,
    hora: Date.now(),
  });
  if (partida.mensagens.length > 100) partida.mensagens.shift();

  notificarVarios(
    [partida.brancas.id, partida.pretas.id],
    'partida:estado',
    estadoPartida(partida)
  );
}

// ----------------------------------------------------------------------------
//  Relógios: verifica a cada meio segundo se algum tempo acabou
// ----------------------------------------------------------------------------

export function iniciarRelogios() {
  const intervalo = setInterval(() => {
    for (const partida of partidas.values()) {
      if (partida.estado !== 'em_andamento') continue;
      const cor = partida.jogo.vez;
      const restante = partida.relogio[cor] - (Date.now() - partida.vezDesde);
      if (restante <= 0) {
        partida.relogio[cor] = 0;
        terminarPartida(partida, {
          vencedorId: cor === 'w' ? partida.pretas.id : partida.brancas.id,
          motivo: 'tempo',
        });
      }
    }
  }, 500);

  intervalo.unref?.();
  return intervalo;
}
