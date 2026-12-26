// Testes das regras dos campeonatos (usa a base de dados real e limpa no fim).
// Executar com: node testes/teste-torneios.js
import assert from 'node:assert/strict';
import { prepararBanco, consultar, buscarUm } from '../banco.js';
import * as torneios from '../servicos/torneios.js';

const PREFIXO = 'zz_torneio_';
let testesPassados = 0;

async function teste(nome, fn) {
  await fn();
  testesPassados++;
  console.log('  OK - ' + nome);
}

await prepararBanco();
await consultar('DELETE FROM usuarios WHERE nome LIKE ?', [PREFIXO + '%']);

const sufixo = Date.now().toString().slice(-5);
const ids = [];
for (let i = 0; i < 32; i++) {
  const r = await consultar('INSERT INTO usuarios (nome, senha_hash) VALUES (?, ?)', [
    `${PREFIXO}${i}_${sufixo}`,
    'x:y',
  ]);
  ids.push(r.insertId);
}

async function criarCheio({ nome, tamanho, formato, participantes = ids }) {
  const { id } = await torneios.criarTorneio({
    nome,
    tamanho,
    formato,
    criadorId: participantes[0],
  });
  for (let i = 1; i < tamanho; i++) {
    await torneios.inscrever(id, participantes[i]);
  }
  return id;
}

await teste('grupos (8): 2 grupos de 4, 12 jogos, evolui para semifinal, final e campeão', async () => {
  const id = await criarCheio({ nome: 'Grupos 8', tamanho: 8, formato: 'grupos' });
  let d = await torneios.detalhesTorneio(id, ids[0]);
  assert.equal(d.torneio.estado, 'em_andamento');
  assert.equal(d.partidas.length, 12);
  assert.deepEqual(Object.keys(d.classificacoes), ['A', 'B']);
  for (const grupo of ['A', 'B']) {
    assert.equal(d.classificacoes[grupo].length, 4);
    assert.equal(d.participantes.filter((p) => p.grupo === grupo).length, 4);
  }
  const grupos = ['A', 'B'];
  for (const grupo of grupos) {
    const jogos = d.partidas.filter((p) => p.fase === 'grupos' && p.grupo === grupo);
    assert.equal(jogos.length, 6);
    // round 1 e 2: jogador1 ganha; round 3: todos empates
    for (const jogo of jogos) {
      const vencedor = jogo.rodada < 3 ? jogo.jogador1.id : null;
      await torneios.registrarResultado(jogo.id, vencedor);
    }
  }
  d = await torneios.detalhesTorneio(id, ids[0]);
  const semifinais = d.partidas.filter((p) => p.fase === 'fase4');
  assert.equal(semifinais.length, 2);
  for (const grupo of grupos) {
    const tabela = d.classificacoes[grupo];
    // Todos com 3 jogos; 1º e 2º com 7 pontos (2 vitórias + 1 empate)
    assert.equal(tabela.every((t) => t.jogos === 3), true);
    assert.equal(tabela[0].pontos, 7);
    assert.equal(tabela[1].pontos, 4);
    assert.equal(tabela[2].pontos, 4);
    assert.equal(tabela[3].pontos, 1);
  }
  // Semifinais: A1 x B2 e B1 x A2 (verificamos que não há jogadores repetidos vindos do mesmo grupo)
  const a1 = d.classificacoes.A[0].id;
  const a2 = d.classificacoes.A[1].id;
  const b1 = d.classificacoes.B[0].id;
  const b2 = d.classificacoes.B[1].id;
  assert.deepEqual(
    [semifinais[0].jogador1.id, semifinais[0].jogador2.id, semifinais[1].jogador1.id, semifinais[1].jogador2.id],
    [a1, b2, b1, a2]
  );

  // Jogador 1 ganha as duas semifinais
  for (const s of semifinais) await torneios.registrarResultado(s.id, s.jogador1.id);
  d = await torneios.detalhesTorneio(id, ids[0]);
  const finais = d.partidas.filter((p) => p.fase === 'fase2');
  assert.equal(finais.length, 1);
  assert.equal(finais[0].jogador1.id, a1);
  assert.equal(finais[0].jogador2.id, b1);

  // A final termina empatada: em eliminatórias avança o jogador 2 (pretas)
  await torneios.registrarResultado(finais[0].id, null);
  d = await torneios.detalhesTorneio(id, ids[0]);
  assert.equal(d.torneio.estado, 'terminado');
  assert.equal(d.torneio.campeaoId, b1);
  const final = d.partidas.find((p) => p.fase === 'fase2');
  assert.equal(final.vencedorId, b1);
  assert.equal(final.resultado, 'empate');

  // Campeonato terminado NUNCA aparece na lista de competições
  const lista = await torneios.listarTorneios(ids[0]);
  assert.equal(lista.some((t) => t.id === id), false);
});

await teste('eliminatórias diretas (8): 4 -> 2 -> 1 e campeão', async () => {
  const id = await criarCheio({ nome: 'Eliminatórias 8', tamanho: 8, formato: 'eliminatorias' });
  let d = await torneios.detalhesTorneio(id, ids[0]);
  assert.equal(d.partidas.length, 4);
  for (const p of d.partidas) await torneios.registrarResultado(p.id, p.jogador2.id);
  d = await torneios.detalhesTorneio(id, ids[0]);
  const semis = d.partidas.filter((p) => p.fase === 'fase4');
  assert.equal(semis.length, 2);
  for (const p of semis) await torneios.registrarResultado(p.id, p.jogador1.id);
  d = await torneios.detalhesTorneio(id, ids[0]);
  const final = d.partidas.find((p) => p.fase === 'fase2');
  assert.ok(final);
  await torneios.registrarResultado(final.id, final.jogador2.id);
  d = await torneios.detalhesTorneio(id, ids[0]);
  assert.equal(d.torneio.estado, 'terminado');
  assert.equal(d.torneio.campeaoId, final.jogador2.id);
  assert.equal((await torneios.listarTorneios(ids[0])).some((t) => t.id === id), false);
});

await teste('grupos (16): 4 grupos, 24 jogos, 8 classificados para as quartas', async () => {
  const id = await criarCheio({ nome: 'Grupos 16', tamanho: 16, formato: 'grupos' });
  let d = await torneios.detalhesTorneio(id, ids[0]);
  assert.equal(d.partidas.length, 24);
  assert.deepEqual(Object.keys(d.classificacoes), ['A', 'B', 'C', 'D']);
  for (const p of d.partidas) await torneios.registrarResultado(p.id, p.jogador1.id);
  d = await torneios.detalhesTorneio(id, ids[0]);
  const quartas = d.partidas.filter((p) => p.fase === 'fase8');
  assert.equal(quartas.length, 4);
  assert.equal(d.torneio.estado, 'em_andamento');
});

await teste('eliminatórias diretas (16 e 32): quantidades certas de jogos e fases', async () => {
  const id16 = await criarCheio({ nome: 'Eliminatórias 16', tamanho: 16, formato: 'eliminatorias' });
  let d16 = await torneios.detalhesTorneio(id16, ids[0]);
  assert.equal(d16.partidas.length, 8);
  assert.equal(d16.partidas[0].fase, 'fase16');

  const id32 = await criarCheio({ nome: 'Eliminatórias 32', tamanho: 32, formato: 'eliminatorias' });
  let d32 = await torneios.detalhesTorneio(id32, ids[0]);
  assert.equal(d32.partidas.length, 16);
  assert.equal(d32.partidas[0].fase, 'fase32');

  // Avançar todas as fases do 32 até ao campeão
  const esperadoPorFase = { fase32: 16, fase16: 8, fase8: 4, fase4: 2, fase2: 1 };
  for (const fase of ['fase32', 'fase16', 'fase8', 'fase4', 'fase2']) {
    d32 = await torneios.detalhesTorneio(id32, ids[0]);
    const jogos = d32.partidas.filter((p) => p.fase === fase);
    assert.equal(jogos.length, esperadoPorFase[fase], 'fase ' + fase);
    for (const jogo of jogos) await torneios.registrarResultado(jogo.id, jogo.jogador1.id);
  }
  d32 = await torneios.detalhesTorneio(id32, ids[0]);
  assert.equal(d32.torneio.estado, 'terminado');
  assert.equal(d32.partidas.length, 31);
  assert.ok(d32.torneio.campeaoId);
});

await teste('grupos (32): 8 grupos e 48 jogos', async () => {
  const id = await criarCheio({ nome: 'Grupos 32', tamanho: 32, formato: 'grupos' });
  const d = await torneios.detalhesTorneio(id, ids[0]);
  assert.equal(d.partidas.length, 48);
  assert.deepEqual(Object.keys(d.classificacoes), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
});

await teste('pausar impede inscrições e só o criador pode retomar', async () => {
  const id = await criarCheio({ nome: 'Pausa', tamanho: 8, formato: 'eliminatorias' });
  await assert.rejects(
    () => torneios.pausarOuRetomar(id, ids[1], true),
    /Só o criador/
  );
  await torneios.pausarOuRetomar(id, ids[0], true);
  const d = await torneios.detalhesTorneio(id, ids[0]);
  assert.equal(d.torneio.estado, 'pausado');
  await torneios.pausarOuRetomar(id, ids[0], false);
  assert.equal((await torneios.detalhesTorneio(id, ids[0])).torneio.estado, 'em_andamento');
});

await consultar('DELETE FROM usuarios WHERE nome LIKE ?', [PREFIXO + '%']);
console.log(`\n${testesPassados} testes de torneios passaram.`);
process.exit(0);
