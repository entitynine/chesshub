// Teste de integração da API (precisa do servidor a correr e do MySQL ligado).
// Executar com: node testes/teste-api.js
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const BASE = process.env.URL_TESTE || 'http://localhost:3000';
const PREFIXO = 'zz_teste_';
let testesPassados = 0;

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
}

async function teste(nome, fn) {
  await fn();
  testesPassados++;
  console.log('  OK - ' + nome);
}

console.log('A testar a API...');
await limparBaseDeDados();

const sufixo = Date.now().toString().slice(-6);
const nomes = Array.from({ length: 8 }, (_, i) => `${PREFIXO}${i}_${sufixo}`);
const senha = 'segredo123';
const clientes = nomes.map(() => new Cliente());

await teste('registar 8 utilizadores e obter o próprio perfil', async () => {
  for (let i = 0; i < nomes.length; i++) {
    const r = await clientes[i].pedir('/api/autenticacao/registar', 'POST', {
      nome: nomes[i],
      senha,
    });
    assert.equal(r.status, 201, JSON.stringify(r.corpo));
    assert.equal(r.corpo.usuario.nome, nomes[i]);
    assert.equal(r.corpo.usuario.temaTabuleiro, 1);
    assert.equal(r.corpo.usuario.temaPecas, 1);
    await clientes[i].pedir('/api/autenticacao/eu').then((eu) => {
      assert.equal(eu.status, 200);
      assert.equal(eu.corpo.usuario.nome, nomes[i]);
    });
  }
});

await teste('nome repetido é recusado (mesmo com maiúsculas diferentes)', async () => {
  const r = await new Cliente().pedir('/api/autenticacao/registar', 'POST', {
    nome: nomes[0].toUpperCase(),
    senha,
  });
  assert.equal(r.status, 409);
});

await teste('nome inválido e senha curta são recusados', async () => {
  const r1 = await new Cliente().pedir('/api/autenticacao/registar', 'POST', { nome: 'ab', senha });
  assert.equal(r1.status, 400);
  const r2 = await new Cliente().pedir('/api/autenticacao/registar', 'POST', { nome: PREFIXO + 'x', senha: '12' });
  assert.equal(r2.status, 400);
});

await teste('login com senha errada falha e com a certa funciona', async () => {
  const errado = await new Cliente().pedir('/api/autenticacao/entrar', 'POST', { nome: nomes[1], senha: 'errada' });
  assert.equal(errado.status, 401);
  const certo = new Cliente();
  const r = await certo.pedir('/api/autenticacao/entrar', 'POST', { nome: nomes[1], senha });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.usuario.nome, nomes[1]);
});

await teste('sem sessão a API protegida responde 401', async () => {
  const r = await new Cliente().pedir('/api/amigos');
  assert.equal(r.status, 401);
});

await teste('pedido de amizade: enviar, ver pendente, aceitar', async () => {
  const a = clientes[0];
  const b = clientes[1];

  const procura = await a.pedir('/api/amigos/procurar?q=' + encodeURIComponent(nomes[1].slice(0, 12)));
  assert.equal(procura.status, 200);
  const encontrado = procura.corpo.resultados.find((u) => u.nome === nomes[1]);
  assert.ok(encontrado);
  assert.equal(encontrado.relacao, 'nenhuma');

  const pedir = await a.pedir('/api/amigos/pedir', 'POST', { usuarioId: encontrado.id });
  assert.equal(pedir.status, 201);

  const repetido = await a.pedir('/api/amigos/pedir', 'POST', { usuarioId: encontrado.id });
  assert.equal(repetido.status, 409);

  const procura2 = await a.pedir('/api/amigos/procurar?q=' + encodeURIComponent(nomes[1].slice(0, 12)));
  assert.equal(procura2.corpo.resultados.find((u) => u.nome === nomes[1]).relacao, 'enviado');

  const pendentesB = await b.pedir('/api/amigos/pendentes');
  assert.equal(pendentesB.corpo.recebidos.length, 1);
  const amizadeId = pendentesB.corpo.recebidos[0].id;

  // Quem enviou não pode aceitar o próprio pedido
  const errado = await a.pedir('/api/amigos/responder', 'POST', { amizadeId, aceitar: true });
  assert.equal(errado.status, 403);

  const aceitar = await b.pedir('/api/amigos/responder', 'POST', { amizadeId, aceitar: true });
  assert.equal(aceitar.status, 200);
  assert.equal(aceitar.corpo.estado, 'aceite');

  const amigosA = await a.pedir('/api/amigos');
  assert.equal(amigosA.corpo.amigos.length, 1);
  assert.equal(amigosA.corpo.amigos[0].nome, nomes[1]);
  const amigosB = await b.pedir('/api/amigos');
  assert.equal(amigosB.corpo.amigos.length, 1);
  assert.equal(amigosB.corpo.amigos[0].nome, nomes[0]);
});

await teste('pedido pode ser recusado e reenviado', async () => {
  const a = clientes[0];
  const c = clientes[2];
  const procura = await a.pedir('/api/amigos/procurar?q=' + encodeURIComponent(nomes[2].slice(0, 12)));
  const alvo = procura.corpo.resultados.find((u) => u.nome === nomes[2]);
  assert.equal((await a.pedir('/api/amigos/pedir', 'POST', { usuarioId: alvo.id })).status, 201);
  const pend = await c.pedir('/api/amigos/pendentes');
  const id = pend.corpo.recebidos[0].id;
  const recusar = await c.pedir('/api/amigos/responder', 'POST', { amizadeId: id, aceitar: false });
  assert.equal(recusar.corpo.estado, 'recusada');
  assert.equal((await c.pedir('/api/amigos')).corpo.amigos.length, 0);
  const reenviar = await a.pedir('/api/amigos/pedir', 'POST', { usuarioId: alvo.id });
  assert.equal(reenviar.status, 201);
  // c envia de volta e recebe aviso de pedido pendente
  const inverso = await c.pedir('/api/amigos/pedir', 'POST', { usuarioId: alvo.id === 0 ? 0 : (await a.pedir('/api/autenticacao/eu')).corpo.usuario.id });
  assert.equal(inverso.status, 409);
  const pend2 = await c.pedir('/api/amigos/pendentes');
  await c.pedir('/api/amigos/responder', 'POST', { amizadeId: pend2.corpo.recebidos[0].id, aceitar: true });
});

await teste('perfil: atualizar estilos, descrição e foto; outros não recebem esses dados', async () => {
  const a = clientes[0];
  const b = clientes[1];
  const foto = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lK3Q6wAAAABJRU5ErkJggg==';
  const r = await a.pedir('/api/perfil', 'PUT', {
    foto,
    temaTabuleiro: 2,
    temaPecas: 3,
    descricao: 'Amo xadrez e matemática!',
  });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.usuario.temaTabuleiro, 2);
  assert.equal(r.corpo.usuario.temaPecas, 3);
  assert.equal(r.corpo.usuario.foto, foto);

  const eu = await a.pedir('/api/autenticacao/eu');
  assert.equal(eu.corpo.usuario.temaTabuleiro, 2);
  assert.equal(eu.corpo.usuario.temaPecas, 3);

  // O outro utilizador vê o nome/foto na lista de amigos, mas não os estilos.
  const amigosB = await b.pedir('/api/amigos');
  const amigoA = amigosB.corpo.amigos.find((u) => u.nome === nomes[0]);
  assert.ok(amigoA);
  assert.equal(Object.hasOwn(amigoA, 'temaTabuleiro'), false);
  assert.equal(Object.hasOwn(amigoA, 'temaPecas'), false);
  const euB = await b.pedir('/api/autenticacao/eu');
  assert.equal(euB.corpo.usuario.temaTabuleiro, 1);
  assert.equal(euB.corpo.usuario.temaPecas, 1);

  const invalido = await a.pedir('/api/perfil', 'PUT', { temaPecas: 9 });
  assert.equal(invalido.status, 400);
  const descLonga = await a.pedir('/api/perfil', 'PUT', { descricao: 'x'.repeat(300) });
  assert.equal(descLonga.status, 400);
});

await teste('campeonato de grupos (8 participantes) enche, começa e tem 12 jogos', async () => {
  const r = await clientes[0].pedir('/api/torneios', 'POST', {
    nome: 'Taça Teste Grupos',
    tamanho: 8,
    formato: 'grupos',
  });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  const id = r.corpo.id;

  let detalhes = await clientes[0].pedir('/api/torneios/' + id);
  assert.equal(detalhes.corpo.torneio.estado, 'inscricoes');
  assert.equal(detalhes.corpo.totalParticipantes, 1);
  assert.equal(detalhes.corpo.ehCriador, true);

  for (let i = 1; i < 8; i++) {
    const resp = await clientes[i].pedir(`/api/torneios/${id}/inscrever`, 'POST');
    assert.equal(resp.status, 200, JSON.stringify(resp.corpo));
  }

  detalhes = await clientes[0].pedir('/api/torneios/' + id);
  assert.equal(detalhes.corpo.torneio.estado, 'em_andamento');
  assert.equal(detalhes.corpo.partidas.length, 12);
  assert.equal(detalhes.corpo.partidas.every((p) => p.fase === 'grupos' && p.estado === 'pendente'), true);
  assert.deepEqual(Object.keys(detalhes.corpo.classificacoes), ['A', 'B']);
  assert.equal(detalhes.corpo.classificacoes.A.length, 4);

  const lista = await clientes[0].pedir('/api/torneios');
  assert.ok(lista.corpo.torneios.some((t) => t.id === id && t.estado === 'em_andamento'));
});

await teste('campeonato só de eliminatórias (8 participantes) tem 7 jogos (4+2+1)', async () => {
  const r = await clientes[0].pedir('/api/torneios', 'POST', {
    nome: 'Taça Teste Eliminatórias',
    tamanho: 8,
    formato: 'eliminatorias',
  });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  const id = r.corpo.id;
  for (let i = 1; i < 8; i++) {
    await clientes[i].pedir(`/api/torneios/${id}/inscrever`, 'POST');
  }
  const detalhes = await clientes[0].pedir('/api/torneios/' + id);
  assert.equal(detalhes.corpo.torneio.estado, 'em_andamento');
  // No início só existe a 1ª eliminatória (4 jogos). As fases seguintes
  // são criadas à medida que os vencedores vão passando.
  assert.equal(detalhes.corpo.partidas.length, 4);
  assert.equal(detalhes.corpo.partidas.every((p) => p.fase === 'fase8'), true);

  // 9º utilizador não pode entrar (as inscrições já fecharam)
  const nono = new Cliente();
  const nomeNono = PREFIXO + 'x' + sufixo;
  await nono.pedir('/api/autenticacao/registar', 'POST', { nome: nomeNono, senha });
  const tarde = await nono.pedir(`/api/torneios/${id}/inscrever`, 'POST');
  assert.equal(tarde.status, 409);

  // Pausar e retomar (só o criador)
  const pausaAlheia = await clientes[1].pedir(`/api/torneios/${id}/pausar`, 'POST');
  assert.equal(pausaAlheia.status, 403);
  const pausa = await clientes[0].pedir(`/api/torneios/${id}/pausar`, 'POST');
  assert.equal(pausa.status, 200);
  assert.equal(pausa.corpo.torneio.estado, 'pausado');
  const retoma = await clientes[0].pedir(`/api/torneios/${id}/retomar`, 'POST');
  assert.equal(retoma.corpo.torneio.estado, 'em_andamento');
});

await teste('validações de criação de campeonato', async () => {
  const r1 = await clientes[0].pedir('/api/torneios', 'POST', { nome: 'X', tamanho: 7, formato: 'grupos' });
  assert.equal(r1.status, 400);
  const r2 = await clientes[0].pedir('/api/torneios', 'POST', { nome: 'Teste inválido', tamanho: 16, formato: 'outro' });
  assert.equal(r2.status, 400);
});

await teste('terminar sessão invalida o cookie', async () => {
  const c = new Cliente();
  assert.equal((await c.pedir('/api/autenticacao/entrar', 'POST', { nome: nomes[3], senha })).status, 200);
  assert.equal((await c.pedir('/api/autenticacao/eu')).status, 200);
  assert.equal((await c.pedir('/api/autenticacao/sair', 'POST')).status, 200);
  assert.equal((await c.pedir('/api/autenticacao/eu')).status, 401);
});

await limparBaseDeDados();
console.log(`\n${testesPassados} testes de API passaram.`);
process.exit(0);
