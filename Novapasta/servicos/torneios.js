// ============================================================================
//  torneios.js - Regras dos campeonatos (grupos, eliminatórias e final)
// ============================================================================
import { consultar, buscarUm } from '../banco.js';

export class ErroTorneio extends Error {
  constructor(mensagem, status = 400) {
    super(mensagem);
    this.status = status;
  }
}

export const NOMES_DAS_FASES = {
  grupos: 'Fase de grupos',
  fase32: '16 avos de final',
  fase16: 'Oitavas de final',
  fase8: 'Quartas de final',
  fase4: 'Semifinal',
  fase2: 'Final',
};

const ORDEM_DAS_FASES = ['grupos', 'fase32', 'fase16', 'fase8', 'fase4', 'fase2'];
const LETRAS_DOS_GRUPOS = 'ABCDEFGH';

export function nomeDaFase(fase) {
  return NOMES_DAS_FASES[fase] || fase;
}

// 32 participantes -> 16 avos, 16 -> oitavas, 8 -> quartas, 4 -> meias, 2 -> final.
function fasePorParticipantes(quantidade) {
  const mapa = { 32: 'fase32', 16: 'fase16', 8: 'fase8', 4: 'fase4', 2: 'fase2' };
  if (!mapa[quantidade]) {
    throw new ErroTorneio('Não é possível criar uma eliminatória com ' + quantidade + ' participantes.');
  }
  return mapa[quantidade];
}

// Mistura uma lista (algoritmo de Fisher-Yates).
function embaralhar(lista) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

async function contarParticipantes(torneioId) {
  const linha = await buscarUm(
    'SELECT COUNT(*) AS total FROM torneio_participantes WHERE torneio_id = ?',
    [torneioId]
  );
  return Number(linha.total);
}

// ----------------------------------------------------------------------------
//  Listar e criar campeonatos
// ----------------------------------------------------------------------------

// Lista apenas campeonatos com inscrições abertas, em andamento ou em pausa.
// Campeonatos terminados NUNCA aparecem aqui.
export async function listarTorneios(usuarioId) {
  const linhas = await consultar(
    `SELECT t.*, u.nome AS criador_nome,
            (SELECT COUNT(*) FROM torneio_participantes p WHERE p.torneio_id = t.id) AS total_participantes,
            (SELECT COUNT(*) FROM torneio_participantes p WHERE p.torneio_id = t.id AND p.usuario_id = ?) AS sou_participante
       FROM torneios t
       JOIN usuarios u ON u.id = t.criador_id
      WHERE t.estado IN ('inscricoes', 'em_andamento', 'pausado')
      ORDER BY t.criado_em DESC, t.id DESC`,
    [usuarioId]
  );

  const prioridade = { em_andamento: 0, pausado: 1, inscricoes: 2 };
  linhas.sort((a, b) => prioridade[a.estado] - prioridade[b.estado]);

  return linhas.map((linha) => ({
    id: linha.id,
    nome: linha.nome,
    criadorId: linha.criador_id,
    criadorNome: linha.criador_nome,
    tamanho: linha.tamanho,
    formato: linha.formato,
    estado: linha.estado,
    criadoEm: linha.criado_em,
    totalParticipantes: Number(linha.total_participantes),
    inscrito: Number(linha.sou_participante) > 0,
  }));
}

// Cria o campeonato e inscreve automaticamente o criador.
export async function criarTorneio({ nome, tamanho, formato, criadorId }) {
  const resultado = await consultar(
    `INSERT INTO torneios (nome, criador_id, tamanho, formato, estado)
     VALUES (?, ?, ?, ?, 'inscricoes')`,
    [nome, criadorId, tamanho, formato]
  );

  await consultar(
    'INSERT INTO torneio_participantes (torneio_id, usuario_id) VALUES (?, ?)',
    [resultado.insertId, criadorId]
  );

  return { id: resultado.insertId };
}

// ----------------------------------------------------------------------------
//  Inscrições e início
// ----------------------------------------------------------------------------

export async function inscrever(torneioId, usuarioId) {
  const torneio = await buscarUm('SELECT * FROM torneios WHERE id = ?', [torneioId]);
  if (!torneio) throw new ErroTorneio('Campeonato não encontrado.', 404);
  if (torneio.estado !== 'inscricoes') {
    throw new ErroTorneio('As inscrições deste campeonato já estão fechadas.', 409);
  }

  const jaInscrito = await buscarUm(
    'SELECT id FROM torneio_participantes WHERE torneio_id = ? AND usuario_id = ?',
    [torneioId, usuarioId]
  );
  if (jaInscrito) throw new ErroTorneio('Já estás inscrito neste campeonato.', 409);

  const total = await contarParticipantes(torneioId);
  if (total >= torneio.tamanho) {
    throw new ErroTorneio('Este campeonato já está completo.', 409);
  }

  await consultar(
    'INSERT INTO torneio_participantes (torneio_id, usuario_id) VALUES (?, ?)',
    [torneioId, usuarioId]
  );

  // Quando o último participante entra, o campeonato começa automaticamente.
  if (total + 1 >= torneio.tamanho) {
    await iniciarTorneio(torneioId);
  }
}

async function inserirPartida({ torneioId, fase, rodada, grupo = null, ordem, jogador1, jogador2 }) {
  await consultar(
    `INSERT INTO torneio_partidas
       (torneio_id, fase, rodada, grupo, ordem, jogador1_id, jogador2_id, estado)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pendente')`,
    [torneioId, fase, rodada, grupo, ordem, jogador1, jogador2]
  );
}

// Cria uma fase de eliminatória a partir de uma lista ordenada de jogadores.
// Os pares são: lista[0] vs lista[1], lista[2] vs lista[3], etc.
async function criarFaseEliminatoria(torneio, listaDeJogadores, rodada) {
  const fase = fasePorParticipantes(listaDeJogadores.length);
  let ordem = 0;
  for (let i = 0; i < listaDeJogadores.length; i += 2) {
    ordem++;
    await inserirPartida({
      torneioId: torneio.id,
      fase,
      rodada,
      ordem,
      jogador1: listaDeJogadores[i],
      jogador2: listaDeJogadores[i + 1],
    });
  }
  return fase;
}

async function iniciarTorneio(torneioId) {
  const torneio = await buscarUm('SELECT * FROM torneios WHERE id = ?', [torneioId]);
  if (!torneio || torneio.estado !== 'inscricoes') return;

  const linhas = await consultar(
    'SELECT usuario_id FROM torneio_participantes WHERE torneio_id = ? ORDER BY id',
    [torneioId]
  );
  const participantes = linhas.map((linha) => linha.usuario_id);
  if (participantes.length !== torneio.tamanho) {
    throw new ErroTorneio('O campeonato ainda não tem todos os participantes.');
  }

  const sorteados = embaralhar(participantes);

  if (torneio.formato === 'grupos') {
    // Grupos de 4 jogadores: 8 -> 2 grupos, 16 -> 4 grupos, 32 -> 8 grupos.
    const quantidadeDeGrupos = sorteados.length / 4;
    const grupos = {};

    for (let g = 0; g < quantidadeDeGrupos; g++) {
      const letra = LETRAS_DOS_GRUPOS[g];
      grupos[letra] = sorteados.slice(g * 4, g * 4 + 4);
      for (const usuarioId of grupos[letra]) {
        await consultar(
          'UPDATE torneio_participantes SET grupo = ? WHERE torneio_id = ? AND usuario_id = ?',
          [letra, torneioId, usuarioId]
        );
      }
    }

    // Tabela de jogos de um grupo de 4 (todos contra todos, 3 rodadas).
    const tabela = [[0, 3], [1, 2], [0, 2], [3, 1], [0, 1], [2, 3]];
    let ordem = 0;

    for (const letra of Object.keys(grupos)) {
      const jogadores = grupos[letra];
      for (let rodada = 1; rodada <= 3; rodada++) {
        for (let jogo = 0; jogo < 2; jogo++) {
          const [a, b] = tabela[(rodada - 1) * 2 + jogo];
          ordem++;
          await inserirPartida({
            torneioId,
            fase: 'grupos',
            rodada,
            grupo: letra,
            ordem,
            jogador1: jogadores[a],
            jogador2: jogadores[b],
          });
        }
      }
    }
  } else {
    // Só eliminatórias: sorteia e cria logo a primeira fase.
    await criarFaseEliminatoria(torneio, sorteados, 1);
  }

  await consultar("UPDATE torneios SET estado = 'em_andamento' WHERE id = ?", [torneioId]);
}

// ----------------------------------------------------------------------------
//  Classificação dos grupos
// ----------------------------------------------------------------------------

function confrontoDireto(partidas, grupo, idA, idB) {
  const jogo = partidas.find(
    (p) =>
      p.fase === 'grupos' &&
      p.grupo === grupo &&
      p.estado === 'terminada' &&
      ((p.jogador1Id === idA && p.jogador2Id === idB) ||
        (p.jogador1Id === idB && p.jogador2Id === idA))
  );
  if (!jogo || !jogo.vencedorId) return 0;
  return jogo.vencedorId === idA ? -1 : 1;
}

// Devolve { A: [...classificação], B: [...] } com os melhores em primeiro.
function calcularClassificacoes(participantes, partidas) {
  const grupos = {};

  for (const participante of participantes) {
    if (!participante.grupo) continue;
    if (!grupos[participante.grupo]) grupos[participante.grupo] = {};
    grupos[participante.grupo][participante.id] = {
      id: participante.id,
      nome: participante.nome,
      foto: participante.foto || null,
      jogos: 0,
      vitorias: 0,
      empates: 0,
      derrotas: 0,
      pontos: 0,
    };
  }

  for (const partida of partidas) {
    if (partida.fase !== 'grupos' || partida.estado !== 'terminada' || !partida.grupo) continue;
    const tabela = grupos[partida.grupo];
    if (!tabela) continue;
    const a = tabela[partida.jogador1Id];
    const b = tabela[partida.jogador2Id];
    if (!a || !b) continue;

    a.jogos++;
    b.jogos++;

    if (!partida.vencedorId) {
      a.empates++;
      b.empates++;
      a.pontos++;
      b.pontos++;
    } else if (partida.vencedorId === a.id) {
      a.vitorias++;
      a.pontos += 3;
      b.derrotas++;
    } else {
      b.vitorias++;
      b.pontos += 3;
      a.derrotas++;
    }
  }

  const resultado = {};
  for (const letra of Object.keys(grupos).sort()) {
    resultado[letra] = Object.values(grupos[letra]).sort((a, b) => {
      if (b.pontos !== a.pontos) return b.pontos - a.pontos;
      if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;
      const direto = confrontoDireto(partidas, letra, a.id, b.id);
      if (direto !== 0) return direto;
      return a.nome.localeCompare(b.nome, 'pt');
    });
  }
  return resultado;
}

// ----------------------------------------------------------------------------
//  Detalhes do campeonato
// ----------------------------------------------------------------------------

export async function detalhesTorneio(torneioId, usuarioId) {
  const linha = await buscarUm(
    `SELECT t.*, u.nome AS criador_nome, c.nome AS campeao_nome
       FROM torneios t
       JOIN usuarios u ON u.id = t.criador_id
       LEFT JOIN usuarios c ON c.id = t.campeao_id
      WHERE t.id = ?`,
    [torneioId]
  );
  if (!linha) throw new ErroTorneio('Campeonato não encontrado.', 404);

  const participantesLinhas = await consultar(
    `SELECT p.usuario_id, p.grupo, u.nome, u.foto
       FROM torneio_participantes p
       JOIN usuarios u ON u.id = p.usuario_id
      WHERE p.torneio_id = ?
      ORDER BY p.id`,
    [torneioId]
  );
  const participantes = participantesLinhas.map((p) => ({
    id: p.usuario_id,
    nome: p.nome,
    foto: p.foto || null,
    grupo: p.grupo || null,
  }));

  const partidasLinhas = await consultar(
    `SELECT p.*, u1.nome AS jogador1_nome, u2.nome AS jogador2_nome
       FROM torneio_partidas p
       LEFT JOIN usuarios u1 ON u1.id = p.jogador1_id
       LEFT JOIN usuarios u2 ON u2.id = p.jogador2_id
      WHERE p.torneio_id = ?
      ORDER BY p.rodada ASC, p.ordem ASC, p.id ASC`,
    [torneioId]
  );

  const partidas = partidasLinhas.map((p) => ({
    id: p.id,
    torneioId: p.torneio_id,
    fase: p.fase,
    faseNome: nomeDaFase(p.fase),
    rodada: p.rodada,
    grupo: p.grupo || null,
    ordem: p.ordem,
    jogador1: p.jogador1_id ? { id: p.jogador1_id, nome: p.jogador1_nome } : null,
    jogador2: p.jogador2_id ? { id: p.jogador2_id, nome: p.jogador2_nome } : null,
    vencedorId: p.vencedor_id,
    resultado: p.resultado,
    estado: p.estado,
  }));

  const classificacoes =
    linha.formato === 'grupos'
      ? calcularClassificacoes(
          participantes,
          partidasLinhas.map((p) => ({
            fase: p.fase,
            grupo: p.grupo,
            estado: p.estado,
            jogador1Id: p.jogador1_id,
            jogador2Id: p.jogador2_id,
            vencedorId: p.vencedor_id,
          }))
        )
      : {};

  return {
    torneio: {
      id: linha.id,
      nome: linha.nome,
      criadorId: linha.criador_id,
      criadorNome: linha.criador_nome,
      tamanho: linha.tamanho,
      formato: linha.formato,
      estado: linha.estado,
      campeaoId: linha.campeao_id || null,
      campeaoNome: linha.campeao_nome || null,
      criadoEm: linha.criado_em,
    },
    participantes,
    partidas,
    classificacoes,
    ehCriador: linha.criador_id === usuarioId,
    inscrito: participantes.some((p) => p.id === usuarioId),
    totalParticipantes: participantes.length,
  };
}

// ----------------------------------------------------------------------------
//  Pausar / retomar
// ----------------------------------------------------------------------------

export async function pausarOuRetomar(torneioId, usuarioId, pausar) {
  const torneio = await buscarUm('SELECT * FROM torneios WHERE id = ?', [torneioId]);
  if (!torneio) throw new ErroTorneio('Campeonato não encontrado.', 404);
  if (torneio.criador_id !== usuarioId) {
    throw new ErroTorneio('Só o criador do campeonato pode pausá-lo ou retomá-lo.', 403);
  }

  if (pausar) {
    if (torneio.estado !== 'em_andamento') {
      throw new ErroTorneio('Só é possível pausar um campeonato em andamento.');
    }
  } else if (torneio.estado !== 'pausado') {
    throw new ErroTorneio('Este campeonato não está em pausa.');
  }

  await consultar('UPDATE torneios SET estado = ? WHERE id = ?', [
    pausar ? 'pausado' : 'em_andamento',
    torneioId,
  ]);
}

// ----------------------------------------------------------------------------
//  Avançar o campeonato quando uma partida termina
// ----------------------------------------------------------------------------

async function avancarDosGrupos(torneio) {
  const pendentes = await buscarUm(
    `SELECT COUNT(*) AS total FROM torneio_partidas
      WHERE torneio_id = ? AND fase = 'grupos' AND estado <> 'terminada'`,
    [torneio.id]
  );
  if (Number(pendentes.total) > 0) return;

  const participantes = await consultar(
    `SELECT p.usuario_id AS id, p.grupo, u.nome, u.foto
       FROM torneio_participantes p
       JOIN usuarios u ON u.id = p.usuario_id
      WHERE p.torneio_id = ?`,
    [torneio.id]
  );
  const partidas = await consultar(
    "SELECT * FROM torneio_partidas WHERE torneio_id = ? AND fase = 'grupos' AND estado = 'terminada'",
    [torneio.id]
  );

  const classificacoes = calcularClassificacoes(
    participantes,
    partidas.map((p) => ({
      fase: p.fase,
      grupo: p.grupo,
      estado: p.estado,
      jogador1Id: p.jogador1_id,
      jogador2Id: p.jogador2_id,
      vencedorId: p.vencedor_id,
    }))
  );

  // Emparelhamento clássico: 1º do grupo A vs 2º do grupo B, e vice-versa.
  const letras = Object.keys(classificacoes).sort();
  const qualificados = [];

  for (let i = 0; i + 1 < letras.length; i += 2) {
    const grupoA = classificacoes[letras[i]];
    const grupoB = classificacoes[letras[i + 1]];
    if (!grupoA || !grupoB || grupoA.length < 2 || grupoB.length < 2) return;
    qualificados.push(grupoA[0].id, grupoB[1].id, grupoB[0].id, grupoA[1].id);
  }

  const maiorRodada = await buscarUm(
    'SELECT COALESCE(MAX(rodada), 0) AS maior FROM torneio_partidas WHERE torneio_id = ?',
    [torneio.id]
  );
  await criarFaseEliminatoria(torneio, qualificados, Number(maiorRodada.maior) + 1);
}

async function avancarDasEliminatorias(torneio, fase) {
  const partidas = await consultar(
    'SELECT * FROM torneio_partidas WHERE torneio_id = ? AND fase = ? ORDER BY ordem ASC, id ASC',
    [torneio.id, fase]
  );
  if (partidas.length === 0) return;
  if (partidas.some((p) => p.estado !== 'terminada')) return;

  if (fase === 'fase2') {
    // A final decidiu o campeão.
    await consultar(
      "UPDATE torneios SET estado = 'terminado', campeao_id = ? WHERE id = ?",
      [partidas[0].vencedor_id, torneio.id]
    );
    return;
  }

  const vencedores = partidas.map((p) => p.vencedor_id);
  if (vencedores.some((id) => !id)) return;
  await criarFaseEliminatoria(torneio, vencedores, partidas[0].rodada + 1);
}

// Chamado quando uma partida de campeonato termina.
// vencedorId = null significa empate. Em eliminatórias, no empate avança
// o jogador 2 (as peças pretas); nos grupos o empate dá 1 ponto a cada um.
export async function registrarResultado(partidaTorneioId, vencedorId) {
  const partida = await buscarUm('SELECT * FROM torneio_partidas WHERE id = ?', [
    partidaTorneioId,
  ]);
  if (!partida || partida.estado === 'terminada') return;

  const ehGrupo = partida.fase === 'grupos';
  let vencedor = vencedorId;
  if (!ehGrupo && vencedor === null) {
    vencedor = partida.jogador2_id;
  }

  let resultado = 'empate';
  if (vencedorId !== null) {
    resultado = vencedorId === partida.jogador1_id ? '1-0' : '0-1';
  }

  await consultar(
    "UPDATE torneio_partidas SET vencedor_id = ?, resultado = ?, estado = 'terminada' WHERE id = ?",
    [vencedor, resultado, partida.id]
  );

  const torneio = await buscarUm('SELECT * FROM torneios WHERE id = ?', [partida.torneio_id]);
  if (!torneio || torneio.estado === 'terminado') return;

  if (ehGrupo) {
    await avancarDosGrupos(torneio);
  } else {
    await avancarDasEliminatorias(torneio, partida.fase);
  }
}

// Dados de uma partida de campeonato para validar um convite de jogo.
export async function obterPartidaParaDesafio(partidaTorneioId) {
  return buscarUm(
    `SELECT p.*, t.nome AS torneio_nome, t.estado AS torneio_estado
       FROM torneio_partidas p
       JOIN torneios t ON t.id = p.torneio_id
      WHERE p.id = ?`,
    [partidaTorneioId]
  );
}
