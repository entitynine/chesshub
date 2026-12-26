// Teste de integração do tempo real (Socket.IO + REST).
// Precisa do servidor a correr e do MySQL/MariaDB ligado.
// Executar com: node testes/teste-tempo-real.js
import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const BASE = process.env.URL_TESTE || 'http://localhost:3000';
const PREFIXO = 'zz_rt_';
const SENHA = 'segredo123';
let testesPassados = 0;

// Guarda o id da partida amistosa em curso (usado pelo auxiliar "lancar").
let partidaAmistosaAtual = null;
function estadoAtualId(novoId = null) {
  if (novoId) partidaAmistosaAtual = novoId;
  return partidaAmistosaAtual;
}

// ------------------------------------------------------------
//  Utilitários
// ------------------------------------------------------------

async function limparBaseDeDados() {
  const conexao = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'chesshub',
  });
  await conexao.query('DELETE FROM usuarios WHERE nome LIKE ?', [PREFIXO + '%']);
  await conexao.end();
}

class Cliente {
  constructor() {
    this.cookie = '';
    this.usuario = null;
    this.socket = null;
  }

  async pedir(caminho, metodo = 'GET', dados = null) {
    const cabecalhos = {};
    if (this.cookie) cabecalhos.Cookie = this.cookie;
    if (dados !== null) cabecalhos['Content-Type'] = 'application/json';
    const resposta = await fetch(BASE + caminho, {
      method: metodo,
      headers: cabecalhos,
      body: dados === null ? undefined : JSON.stringify(dados),
    });
    const setCookie = resposta.headers.getSetCookie?.() || [];
    for (const linha of setCookie) {
      if (linha.startsWith('sessao=')) this.cookie = linha.split(';')[0];
    }
    let corpo = null;
    try {
      corpo = await resposta.json();
    } catch {
      corpo = null;
    }
    return { status: resposta.status, corpo };
  }

  conectar() {
    return new Promise((resolve, reject) => {
      const socket = io(BASE, {
        transports: ['websocket'],
        extraHeaders: { Cookie: this.cookie },
        forceNew: true,
        reconnection: false,
      });
      const temporizador = setTimeout(() => {
        socket.close();
        reject(new Error('Tempo esgotado a ligar o socket.'));
      }, 5000);
      socket.once('connect', () => {
        clearTimeout(temporizador);
        this.socket = socket;
        resolve(socket);
      });
      socket.once('connect_error', (erro) => {
        clearTimeout(temporizador);
        socket.close();
        reject(erro);
      });
    });
  }

  desconectar() {
    if (!this.socket) return;
    this.socket.removeAllListeners();
    this.socket.disconnect();
    this.socket = null;
  }

  emitir(evento, dados = {}) {
    return new Promise((resolve) => {
      let terminado = false;
      const temporizador = setTimeout(() => {
        if (terminado) return;
        terminado = true;
        resolve({ ok: false, erro: 'Tempo esgotado à espera de resposta.' });
      }, 5000);
      this.socket.emit(evento, dados, (resposta) => {
        if (terminado) return;
        terminado = true;
        clearTimeout(temporizador);
        resolve(resposta || { ok: false, erro: 'Resposta vazia.' });
      });
    });
  }
}

function esperarEvento(socket, evento, predicado = () => true, tempo = 5000) {
  return new Promise((resolve, reject) => {
    const aoReceber = (dados) => {
      let combina = false;
      try {
        combina = Boolean(predicado(dados));
      } catch {
        combina = false;
      }
      if (!combina) return;
      limpar();
      resolve(dados);
    };
    const temporizador = setTimeout(() => {
      limpar();
      reject(new Error(`Tempo esgotado à espera do evento "${evento}".`));
    }, tempo);
    function limpar() {
      clearTimeout(temporizador);
      socket.off(evento, aoReceber);
    }
    socket.on(evento, aoReceber);
  });
}

async function teste(nome, fn) {
  await fn();
  testesPassados++;
  console.log('  OK - ' + nome);
}

// Espera pelo próximo estado da partida nos dois tabuleiros (e confirma que são iguais).
async function esperarEstadoNosDois(partidaId, jogador1, jogador2, predicado) {
  const condicao = (estado) => estado.id === partidaId && predicado(estado);
  const p1 = esperarEvento(jogador1.socket, 'partida:estado', condicao);
  const p2 = esperarEvento(jogador2.socket, 'partida:estado', condicao);
  const [e1, e2] = await Promise.all([p1, p2]);
  assert.deepEqual(e1, e2, 'Os dois jogadores devem receber o mesmo estado.');
  return e1;
}

// Cria um convite de amigo, espera que chegue e faz o outro aceitar.
async function iniciarPartidaAmistosa(desafiante, alvo) {
  const recebido = esperarEvento(
    alvo.socket,
    'desafio:recebido',
    (dados) => dados.convite?.tipo === 'amigo' && dados.convite.de.id === desafiante.usuario.id
  );
  const ackConvite = await desafiante.emitir('amigo:desafiar', { usuarioId: alvo.usuario.id });
  assert.equal(ackConvite.ok, true, JSON.stringify(ackConvite));
  const { convite } = await recebido;

  const iniciada1 = esperarEvento(desafiante.socket, 'partida:iniciada');
  const iniciada2 = esperarEvento(alvo.socket, 'partida:iniciada');
  const resposta = await alvo.emitir('desafio:responder', { conviteId: convite.id, aceitar: true });
  assert.equal(resposta.ok, true, JSON.stringify(resposta));
  const [i1, i2] = await Promise.all([iniciada1, iniciada2]);
  assert.equal(i1.partidaId, i2.partidaId);
  return i1.partidaId;
}

// Faz um lance normal (não final) e devolve o estado que os dois receberam.
async function lancar(partidaId, jogador, de, para, numeroDeLances) {
  const espera = esperarEstadoNosDois(partidaId, jogadores[0], jogadores[1], (estado) =>
    estado.historico.length === numeroDeLances
  );
  const resposta = await jogador.emitir('partida:lancar', { partidaId, lance: { de, para } });
  assert.equal(resposta.ok, true, JSON.stringify(resposta));
  return espera;
}

// ------------------------------------------------------------
//  Preparação
// ------------------------------------------------------------

console.log('A testar o tempo real (Socket.IO)...');
await limparBaseDeDados();

const sufixo = Date.now().toString().slice(-6);
const nomes = Array.from({ length: 8 }, (_, i) => `${PREFIXO}${i}_${sufixo}`);
const clientes = nomes.map(() => new Cliente());
let jogadores = []; // usados por "lancar": [desafiante, alvo] da partida atual

try {
  for (let i = 0; i < nomes.length; i++) {
    const r = await clientes[i].pedir('/api/autenticacao/registar', 'POST', {
      nome: nomes[i],
      senha: SENHA,
    });
    assert.equal(r.status, 201, JSON.stringify(r.corpo));
    clientes[i].usuario = r.corpo.usuario;
  }

  // ============================================================
  //  1. Ligação, presença e chat geral
  // ============================================================

  await teste('socket sem sessão é recusado com "sessao_invalida"', async () => {
    await assert.rejects(
      () =>
        new Promise((resolve, reject) => {
          const socket = io(BASE, {
            transports: ['websocket'],
            forceNew: true,
            reconnection: false,
          });
          socket.once('connect', () => {
            socket.close();
            resolve('ligou');
          });
          socket.once('connect_error', (erro) => {
            socket.close();
            reject(erro);
          });
        }),
      (erro) => erro.message === 'sessao_invalida'
    );
  });

  await teste('todos os utilizadores ligam-se e recebem a lista de presença', async () => {
    for (let i = 0; i < 7; i++) await clientes[i].conectar();

    // Ao ligar o 8.º utilizador, todos recebem uma lista de presença com todos.
    const idsEsperados = clientes.map((c) => c.usuario.id);
    const esperas = clientes
      .slice(0, 7)
      .map((c) =>
        esperarEvento(
          c.socket,
          'presenca',
          (dados) => idsEsperados.every((id) => dados.ids.includes(id))
        )
      );
    await clientes[7].conectar();
    await Promise.all(esperas);
  });

  await teste('chat geral: mensagem chega a todos e mensagens inválidas são recusadas', async () => {
    const esperaB = esperarEvento(clientes[1].socket, 'chat_geral:nova', (m) => m.texto === 'Olá a todos!');
    const esperaC = esperarEvento(clientes[2].socket, 'chat_geral:nova', (m) => m.texto === 'Olá a todos!');

    const ack = await clientes[0].emitir('chat_geral:mensagem', { texto: 'Olá a todos!' });
    assert.equal(ack.ok, true, JSON.stringify(ack));

    const [msgB, msgC] = await Promise.all([esperaB, esperaC]);
    assert.equal(msgB.id, msgC.id);
    assert.equal(msgB.usuario.id, clientes[0].usuario.id);
    assert.equal(msgB.usuario.nome, nomes[0]);
    assert.ok(msgB.criadoEm);

    const vazia = await clientes[0].emitir('chat_geral:mensagem', { texto: '   ' });
    assert.equal(vazia.ok, false);
    const longa = await clientes[0].emitir('chat_geral:mensagem', { texto: 'x'.repeat(501) });
    assert.equal(longa.ok, false);
  });

  // ============================================================
  //  2. Amizades em tempo real
  // ============================================================

  await teste('pedido de amizade: "pedido:novo" e "pedido:aceite" chegam em tempo real', async () => {
    const novo = esperarEvento(clientes[1].socket, 'pedido:novo', (d) => d.de?.id === clientes[0].usuario.id);
    const pedido = await clientes[0].pedir('/api/amigos/pedir', 'POST', {
      usuarioId: clientes[1].usuario.id,
    });
    assert.equal(pedido.status, 201, JSON.stringify(pedido.corpo));
    const evento = await novo;
    assert.equal(evento.de.nome, nomes[0]);

    // O destinatário aceita: o solicitante recebe "pedido:aceite" e ambos "amigos:atualizar".
    const pendentes = await clientes[1].pedir('/api/amigos/pendentes');
    const amizadeId = pendentes.corpo.recebidos[0].id;

    const aceite = esperarEvento(clientes[0].socket, 'pedido:aceite', (d) => d.por?.id === clientes[1].usuario.id);
    const atualizarA = esperarEvento(clientes[0].socket, 'amigos:atualizar');
    const atualizarB = esperarEvento(clientes[1].socket, 'amigos:atualizar');
    const resposta = await clientes[1].pedir('/api/amigos/responder', 'POST', { amizadeId, aceitar: true });
    assert.equal(resposta.status, 200, JSON.stringify(resposta.corpo));
    const [eventoAceite] = await Promise.all([aceite, atualizarA, atualizarB]);
    assert.equal(eventoAceite.por.nome, nomes[1]);

    // Também ficam amigos o 0 e o 2 (para testar convites cancelados mais à frente).
    await clientes[2].pedir('/api/amigos/pedir', 'POST', { usuarioId: clientes[0].usuario.id });
    const pendentesA = await clientes[0].pedir('/api/amigos/pendentes');
    const idAzul = pendentesA.corpo.recebidos[0].id;
    const resp = await clientes[0].pedir('/api/amigos/responder', 'POST', { amizadeId: idAzul, aceitar: true });
    assert.equal(resp.status, 200);
  });

  // ============================================================
  //  3. Partida de amigo: lances, chat, empate
  // ============================================================

  const [A, B, C] = clientes;

  await teste('convite aceite inicia a partida para os dois jogadores', async () => {
    jogadores = [A, B];
    const partidaId = await iniciarPartidaAmistosa(A, B);
    estadoAtualId(partidaId);

    const estadoA = await A.emitir('partida:obter', { partidaId });
    assert.equal(estadoA.ok, true, JSON.stringify(estadoA));
    const estado = estadoA.estado;
    assert.equal(estado.estado, 'em_andamento');
    assert.equal(estado.brancas.id, A.usuario.id);
    assert.equal(estado.pretas.id, B.usuario.id);
    assert.equal(estado.tabuleiro.vez, 'w');
    assert.equal(estado.historico.length, 0);
    assert.ok(estado.relogio.w > 590000 && estado.relogio.w <= 600000);
    assert.equal(estado.torneio, null);

    const intruso = await C.emitir('partida:obter', { partidaId });
    assert.equal(intruso.ok, false);
  });

  await teste('validação de lances: vez certa, jogada legal e notação', async () => {
    const partidaId = estadoAtualId();
    assert.ok(partidaId);

    // O alvo (B) tenta jogar quando é a vez das brancas (A).
    const foraDaVez = await B.emitir('partida:lancar', { partidaId, lance: { de: 'e7', para: 'e5' } });
    assert.equal(foraDaVez.ok, false);
    assert.match(foraDaVez.erro, /vez/i);

    const esperaPrimeiro = esperarEstadoNosDois(partidaId, A, B, (e) => e.historico.length === 1);
    const lance = await A.emitir('partida:lancar', { partidaId, lance: { de: 'e2', para: 'e4' } });
    assert.equal(lance.ok, true, JSON.stringify(lance));
    const estado1 = await esperaPrimeiro;
    assert.equal(estado1.tabuleiro.vez, 'b');
    assert.equal(estado1.historico[0].notacao, 'e2-e4');
    assert.equal(estado1.historico[0].cor, 'w');
    assert.equal(estado1.tabuleiro.casas[4][4], 'P');
    assert.equal(estado1.tabuleiro.casas[6][4], null);

    const outraVez = await A.emitir('partida:lancar', { partidaId, lance: { de: 'd2', para: 'd4' } });
    assert.equal(outraVez.ok, false);

    const ilegal = await B.emitir('partida:lancar', { partidaId, lance: { de: 'e7', para: 'e4' } });
    assert.equal(ilegal.ok, false);
    assert.match(ilegal.erro, /inválida/i);

    const esperaSegundo = esperarEstadoNosDois(partidaId, A, B, (e) => e.historico.length === 2);
    const lance2 = await B.emitir('partida:lancar', { partidaId, lance: { de: 'e7', para: 'e5' } });
    assert.equal(lance2.ok, true, JSON.stringify(lance2));
    const estado2 = await esperaSegundo;
    assert.equal(estado2.tabuleiro.vez, 'w');
    assert.equal(estado2.historico[1].notacao, 'e7-e5');
  });

  await teste('chat da partida chega aos dois jogadores sem estragar a posição', async () => {
    const partidaId = estadoAtualId();
    const espera = esperarEstadoNosDois(partidaId, A, B, (e) => e.mensagens.length === 1);
    const ack = await A.emitir('partida:mensagem', { partidaId, texto: 'Boa jogada!' });
    assert.equal(ack.ok, true, JSON.stringify(ack));
    const estado = await espera;
    assert.equal(estado.mensagens[0].texto, 'Boa jogada!');
    assert.equal(estado.mensagens[0].deId, A.usuario.id);
    assert.equal(estado.mensagens[0].nome, nomes[0]);
    assert.equal(estado.historico.length, 2);
    assert.equal(estado.tabuleiro.vez, 'w');

    const intruso = await C.emitir('partida:mensagem', { partidaId, texto: 'Olá' });
    assert.equal(intruso.ok, false);
    const vazia = await A.emitir('partida:mensagem', { partidaId, texto: '   ' });
    assert.equal(vazia.ok, false);
  });

  await teste('oferta de empate: recusar, voltar a oferecer e aceitar', async () => {
    const partidaId = estadoAtualId();

    // Só quem tem a vez pode oferecer empate (é a vez das brancas).
    const foraDaVez = await B.emitir('partida:empate:oferecer', { partidaId });
    assert.equal(foraDaVez.ok, false);

    const esperaOferta = esperarEstadoNosDois(partidaId, A, B, (e) => e.ofertaEmpate !== null);
    const oferta = await A.emitir('partida:empate:oferecer', { partidaId });
    assert.equal(oferta.ok, true, JSON.stringify(oferta));
    const comOferta = await esperaOferta;
    assert.equal(comOferta.ofertaEmpate.deId, A.usuario.id);
    assert.equal(comOferta.ofertaEmpate.nome, nomes[0]);

    const repetida = await A.emitir('partida:empate:oferecer', { partidaId });
    assert.equal(repetida.ok, false);

    const esperaRecusa = esperarEstadoNosDois(
      partidaId,
      A,
      B,
      (e) => e.estado === 'em_andamento' && e.ofertaEmpate === null
    );
    const recusa = await B.emitir('partida:empate:responder', { partidaId, aceitar: false });
    assert.equal(recusa.ok, true, JSON.stringify(recusa));
    const semOferta = await esperaRecusa;
    assert.equal(semOferta.estado, 'em_andamento');

    const esperaOferta2 = esperarEstadoNosDois(partidaId, A, B, (e) => e.ofertaEmpate !== null);
    const oferta2 = await A.emitir('partida:empate:oferecer', { partidaId });
    assert.equal(oferta2.ok, true);
    await esperaOferta2;

    const esperaFim = esperarEstadoNosDois(partidaId, A, B, (e) => e.estado === 'terminada');
    const aceite = await B.emitir('partida:empate:responder', { partidaId, aceitar: true });
    assert.equal(aceite.ok, true, JSON.stringify(aceite));
    const final = await esperaFim;
    assert.equal(final.resultado.vencedorId, null);
    assert.equal(final.resultado.motivo, 'empate_acordado');
    assert.match(final.resultado.texto, /acordo/i);

    // A partida terminada ainda pode ser consultada durante uns minutos.
    const consulta = await A.emitir('partida:obter', { partidaId });
    assert.equal(consulta.ok, true);
    assert.equal(consulta.estado.estado, 'terminada');
  });

  // ============================================================
  //  4. Desistência, promoção e xeque-mate
  // ============================================================

  await teste('desistir dá a vitória ao adversário', async () => {
    jogadores = [A, B];
    const partidaId = await iniciarPartidaAmistosa(A, B);
    estadoAtualId(partidaId);

    await lancar(partidaId, A, 'd2', 'd4', 1);

    const esperaFim = esperarEstadoNosDois(partidaId, A, B, (e) => e.estado === 'terminada');
    const desistir = await B.emitir('partida:desistir', { partidaId });
    assert.equal(desistir.ok, true, JSON.stringify(desistir));
    const final = await esperaFim;
    assert.equal(final.resultado.vencedorId, A.usuario.id);
    assert.equal(final.resultado.motivo, 'desistencia');
    assert.match(final.resultado.texto, new RegExp(nomes[0]));

    const repetido = await B.emitir('partida:desistir', { partidaId });
    assert.equal(repetido.ok, false);
  });

  await teste('promoção de peão: o peão chega à 8.ª fila e transforma-se na peça escolhida', async () => {
    jogadores = [A, B];
    const partidaId = await iniciarPartidaAmistosa(A, B);
    estadoAtualId(partidaId);

    // 1. a2-a4 h7-h5  2. a4-a5 h5-h4  3. a5-a6 h4-h3  4. a6xb7 h3xg2  5. b7xa8=Q
    await lancar(partidaId, A, 'a2', 'a4', 1);
    await lancar(partidaId, B, 'h7', 'h5', 2);
    await lancar(partidaId, A, 'a4', 'a5', 3);
    await lancar(partidaId, B, 'h5', 'h4', 4);
    await lancar(partidaId, A, 'a5', 'a6', 5);
    await lancar(partidaId, B, 'h4', 'h3', 6);
    await lancar(partidaId, A, 'a6', 'b7', 7);
    await lancar(partidaId, B, 'h3', 'g2', 8);

    // O peão branco está em b7 (linha 1, coluna 1).
    const antes = await A.emitir('partida:obter', { partidaId });
    assert.equal(antes.estado.tabuleiro.casas[1][1], 'P');
    assert.equal(antes.estado.tabuleiro.casas[0][0], 'r');

    const esperaPromocao = esperarEstadoNosDois(partidaId, A, B, (e) => e.historico.length === 9);
    const promo = await A.emitir('partida:lancar', {
      partidaId,
      lance: { de: 'b7', para: 'a8', promocao: 'q' },
    });
    assert.equal(promo.ok, true, JSON.stringify(promo));
    const depois = await esperaPromocao;
    assert.equal(depois.tabuleiro.casas[0][0], 'Q');
    assert.equal(depois.tabuleiro.casas[1][1], null);
    assert.equal(depois.historico[8].promocao, 'q');
    assert.equal(depois.historico[8].notacao, 'b7-a8=Q');
    assert.equal(depois.tabuleiro.vez, 'b');

    // Acaba com a desistência das pretas.
    const esperaFim = esperarEstadoNosDois(partidaId, A, B, (e) => e.estado === 'terminada');
    await B.emitir('partida:desistir', { partidaId });
    const final = await esperaFim;
    assert.equal(final.resultado.vencedorId, A.usuario.id);
  });

  await teste('xeque-mate termina a partida e dá a vitória a quem deu o mate', async () => {
    jogadores = [A, B];
    const partidaId = await iniciarPartidaAmistosa(A, B);
    estadoAtualId(partidaId);

    // Mate do louco: 1. f2-f3 e7-e5 2. g2-g4 d8-h4#
    await lancar(partidaId, A, 'f2', 'f3', 1);
    await lancar(partidaId, B, 'e7', 'e5', 2);
    await lancar(partidaId, A, 'g2', 'g4', 3);

    const esperaFim = esperarEstadoNosDois(partidaId, A, B, (e) => e.estado === 'terminada');
    const mate = await B.emitir('partida:lancar', {
      partidaId,
      lance: { de: 'd8', para: 'h4' },
    });
    assert.equal(mate.ok, true, JSON.stringify(mate));
    const final = await esperaFim;
    assert.equal(final.resultado.vencedorId, B.usuario.id);
    assert.equal(final.resultado.motivo, 'xeque-mate');
    assert.equal(final.historico.length, 4);
    assert.equal(final.historico[3].notacao, 'd8-h4');
  });

  // ============================================================
  //  5. Convites cancelados (outro convite aceite / alvo offline)
  // ============================================================

  await teste('quando um convite é aceite, os outros convites desses jogadores são cancelados', async () => {
    // C desafia A (convite fica pendente) e A desafia B (B aceita).
    const conviteParaA = esperarEvento(
      A.socket,
      'desafio:recebido',
      (d) => d.convite?.tipo === 'amigo' && d.convite.de.id === C.usuario.id
    );
    const ackC = await C.emitir('amigo:desafiar', { usuarioId: A.usuario.id });
    assert.equal(ackC.ok, true, JSON.stringify(ackC));
    await conviteParaA;

    const conviteParaB = esperarEvento(
      B.socket,
      'desafio:recebido',
      (d) => d.convite?.tipo === 'amigo' && d.convite.de.id === A.usuario.id
    );
    const ackA = await A.emitir('amigo:desafiar', { usuarioId: B.usuario.id });
    assert.equal(ackA.ok, true, JSON.stringify(ackA));
    const { convite } = await conviteParaB;

    const recusadoParaC = esperarEvento(C.socket, 'desafio:recusado', (d) => d.porId === A.usuario.id);
    const iniciadaA = esperarEvento(A.socket, 'partida:iniciada');
    const iniciadaB = esperarEvento(B.socket, 'partida:iniciada');
    const aceite = await B.emitir('desafio:responder', { conviteId: convite.id, aceitar: true });
    assert.equal(aceite.ok, true, JSON.stringify(aceite));

    const aviso = await recusadoParaC;
    assert.equal(aviso.tipo, 'amigo');
    assert.equal(aviso.ocupado, true);
    assert.equal(aviso.porNome, nomes[0]);

    const [iA, iB] = await Promise.all([iniciadaA, iniciadaB]);
    const partidaId = iA.partidaId;
    assert.equal(iB.partidaId, partidaId);

    // Termina a partida: as brancas (A) desistem.
    const esperaFim = esperarEstadoNosDois(partidaId, A, B, (e) => e.estado === 'terminada');
    await A.emitir('partida:desistir', { partidaId });
    const final = await esperaFim;
    assert.equal(final.resultado.vencedorId, B.usuario.id);

    // O convite de C para A já não existe no servidor.
    const velho = await A.emitir('desafio:responder', { conviteId: 'nao-existe', aceitar: true });
    assert.equal(velho.ok, false);
  });

  await teste('convite aceite e convites cancelados avisam o remetente para limpar o botão', async () => {
    // A desafia C (fica pendente) e B desafia A (A vai aceitar).
    const conviteParaC = esperarEvento(
      C.socket,
      'desafio:recebido',
      (d) => d.convite?.tipo === 'amigo' && d.convite.de.id === A.usuario.id
    );
    const ackAC = await A.emitir('amigo:desafiar', { usuarioId: C.usuario.id });
    assert.equal(ackAC.ok, true, JSON.stringify(ackAC));
    const conviteDeA = (await conviteParaC).convite;

    const conviteParaA = esperarEvento(
      A.socket,
      'desafio:recebido',
      (d) => d.convite?.tipo === 'amigo' && d.convite.de.id === B.usuario.id
    );
    const ackBA = await B.emitir('amigo:desafiar', { usuarioId: A.usuario.id });
    assert.equal(ackBA.ok, true, JSON.stringify(ackBA));
    const conviteDeB = (await conviteParaA).convite;

    const retiradoParaC = esperarEvento(C.socket, 'desafio:retirado', (d) => d.conviteId === conviteDeA.id);
    const aceiteParaB = esperarEvento(B.socket, 'desafio:aceite', (d) => d.porId === A.usuario.id);
    const limparParaA = esperarEvento(A.socket, 'desafio:limpar', (d) => d.porId === C.usuario.id);
    const iniciadaA = esperarEvento(A.socket, 'partida:iniciada');
    const iniciadaB = esperarEvento(B.socket, 'partida:iniciada');

    const aceite = await A.emitir('desafio:responder', { conviteId: conviteDeB.id, aceitar: true });
    assert.equal(aceite.ok, true, JSON.stringify(aceite));

    const [, eventoAceite, eventoLimpar, iA, iB] = await Promise.all([
      retiradoParaC,
      aceiteParaB,
      limparParaA,
      iniciadaA,
      iniciadaB,
    ]);
    assert.equal(eventoAceite.tipo, 'amigo');
    assert.equal(eventoAceite.porNome, nomes[0]);
    assert.equal(eventoLimpar.tipo, 'amigo');
    assert.equal(iA.partidaId, iB.partidaId);

    // Termina a partida: as brancas (B) ganham porque A desistiu.
    const partidaId = iA.partidaId;
    const esperaFim = esperarEstadoNosDois(partidaId, B, A, (e) => e.estado === 'terminada');
    await A.emitir('partida:desistir', { partidaId });
    const final = await esperaFim;
    assert.equal(final.resultado.vencedorId, B.usuario.id);
  });

  await teste('quando o alvo fica offline, quem o desafiou é avisado', async () => {
    const conviteParaB = esperarEvento(
      B.socket,
      'desafio:recebido',
      (d) => d.convite?.tipo === 'amigo' && d.convite.de.id === A.usuario.id
    );
    const ack = await A.emitir('amigo:desafiar', { usuarioId: B.usuario.id });
    assert.equal(ack.ok, true, JSON.stringify(ack));
    await conviteParaB;

    const recusadoParaA = esperarEvento(
      A.socket,
      'desafio:recusado',
      (d) => d.porId === B.usuario.id && d.offline === true
    );
    B.desconectar();
    const aviso = await recusadoParaA;
    assert.equal(aviso.tipo, 'amigo');
    assert.equal(aviso.porNome, nomes[1]);

    // B volta a ligar-se e todos recebem a presença atualizada.
    const presencaA = esperarEvento(A.socket, 'presenca', (d) => d.ids.includes(B.usuario.id));
    await B.conectar();
    await presencaA;
  });

  // ============================================================
  //  6. Campeonato só de eliminatórias, jogado do início ao fim
  // ============================================================

  await teste('campeonato (eliminatórias, 8 jogadores): desafios, resultados, fases e campeão', async () => {
    const criacao = await A.pedir('/api/torneios', 'POST', {
      nome: 'Taça Tempo Real',
      tamanho: 8,
      formato: 'eliminatorias',
    });
    assert.equal(criacao.status, 201, JSON.stringify(criacao.corpo));
    const torneioId = criacao.corpo.id;

    for (let i = 1; i < clientes.length; i++) {
      const inscricao = await clientes[i].pedir(`/api/torneios/${torneioId}/inscrever`, 'POST');
      assert.equal(inscricao.status, 200, JSON.stringify(inscricao.corpo));
    }

    const inicio = await A.pedir(`/api/torneios/${torneioId}`);
    assert.equal(inicio.corpo.torneio.estado, 'em_andamento');
    assert.equal(inicio.corpo.partidas.filter((p) => p.fase === 'fase8').length, 4);

    const fases = [
      { nome: 'fase8', jogos: 4 },
      { nome: 'fase4', jogos: 2 },
      { nome: 'fase2', jogos: 1 },
    ];
    let campeaoEsperado = null;

    for (const fase of fases) {
      const detalhes = (await A.pedir(`/api/torneios/${torneioId}`)).corpo;
      const jogos = detalhes.partidas
        .filter((p) => p.fase === fase.nome)
        .sort((a, b) => a.ordem - b.ordem);
      assert.equal(jogos.length, fase.jogos, `Número de jogos em ${fase.nome}`);
      assert.ok(
        jogos.every((j) => j.jogador1 && j.jogador2 && j.estado !== 'terminada'),
        `Jogos de ${fase.nome} com participantes definidos`
      );

      for (const jogo of jogos) {
        const j1 = clientes.find((c) => c.usuario.id === jogo.jogador1.id);
        const j2 = clientes.find((c) => c.usuario.id === jogo.jogador2.id);

        const recebido = esperarEvento(
          j2.socket,
          'desafio:recebido',
          (d) => d.convite?.tipo === 'torneio' && d.convite.partidaTorneioId === jogo.id
        );
        const ack = await j1.emitir('torneio:desafiar', { partidaTorneioId: jogo.id });
        assert.equal(ack.ok, true, JSON.stringify(ack));
        const { convite } = await recebido;
        assert.equal(convite.torneioNome, 'Taça Tempo Real');
        assert.equal(convite.de.id, j1.usuario.id);

        const ini1 = esperarEvento(j1.socket, 'partida:iniciada');
        const ini2 = esperarEvento(j2.socket, 'partida:iniciada');
        const resposta = await j2.emitir('desafio:responder', { conviteId: convite.id, aceitar: true });
        assert.equal(resposta.ok, true, JSON.stringify(resposta));
        const [i1, i2] = await Promise.all([ini1, ini2]);
        assert.equal(i1.partidaId, i2.partidaId);
        const partidaId = i1.partidaId;

        const estado = await j1.emitir('partida:obter', { partidaId });
        assert.equal(estado.ok, true);
        assert.equal(estado.estado.brancas.id, jogo.jogador1.id);
        assert.equal(estado.estado.pretas.id, jogo.jogador2.id);
        assert.equal(estado.estado.torneio.id, torneioId);
        assert.equal(estado.estado.torneio.partidaId, jogo.id);

        // As pretas (jogador 2) desistem → as brancas (jogador 1) ganham.
        const fim1 = esperarEvento(j1.socket, 'partida:estado', (e) => e.id === partidaId && e.estado === 'terminada');
        const fim2 = esperarEvento(j2.socket, 'partida:estado', (e) => e.id === partidaId && e.estado === 'terminada');
        const atualizar = esperarEvento(j1.socket, 'torneios:atualizar');
        const desistir = await j2.emitir('partida:desistir', { partidaId });
        assert.equal(desistir.ok, true, JSON.stringify(desistir));
        const [f1] = await Promise.all([fim1, fim2, atualizar]);
        assert.equal(f1.resultado.vencedorId, jogo.jogador1.id);

        if (fase.nome === 'fase2') campeaoEsperado = jogo.jogador1.id;
      }
    }

    const final = (await A.pedir(`/api/torneios/${torneioId}`)).corpo;
    assert.equal(final.torneio.estado, 'terminado');
    assert.equal(final.torneio.campeaoId, campeaoEsperado);
    assert.equal(final.torneio.campeaoNome, nomes[clientes.findIndex((c) => c.usuario.id === campeaoEsperado)]);
    assert.equal(final.partidas.filter((p) => p.fase === 'fase8').length, 4);
    assert.equal(final.partidas.filter((p) => p.fase === 'fase4').length, 2);
    assert.equal(final.partidas.filter((p) => p.fase === 'fase2').length, 1);
    assert.ok(final.partidas.every((p) => p.estado === 'terminada'));

    // Um campeonato terminado deixa de aparecer na lista de competições.
    const lista = (await A.pedir('/api/torneios')).corpo.torneios;
    assert.equal(lista.some((t) => t.id === torneioId), false);
  });

  // ============================================================
  //  7. Terminar sessão avisa as janelas abertas
  // ============================================================

  await teste('terminar sessão avisa os sockets abertos desse utilizador', async () => {
    const ultimo = clientes[7];
    const aviso = esperarEvento(ultimo.socket, 'sessao:terminada');
    const saida = await ultimo.pedir('/api/autenticacao/sair', 'POST');
    assert.equal(saida.status, 200);
    await aviso;

    const eu = await ultimo.pedir('/api/autenticacao/eu');
    assert.equal(eu.status, 401);
  });
} finally {
  for (const cliente of clientes) cliente.desconectar();
  await limparBaseDeDados();
}

console.log(`${testesPassados} testes de tempo real passaram.`);
process.exit(0);
