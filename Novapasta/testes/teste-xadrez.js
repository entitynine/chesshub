// Testes simples do motor de xadrez. Executar com: npm test
import assert from 'node:assert/strict';
import { Xadrez, paraCoordenadas, paraCasa } from '../publico/js/xadrez.js';

let testesPassados = 0;

function teste(nome, fn) {
  fn();
  testesPassados++;
  console.log('  OK - ' + nome);
}

function deFen(fen) {
  const [posicao, vez, roque, passagem, meioLances, lance] = fen.trim().split(/\s+/);
  const casas = posicao.split('/').map((fila) => {
    const linha = [];
    for (const caracter of fila) {
      if (/\d/.test(caracter)) {
        for (let i = 0; i < Number(caracter); i++) linha.push(null);
      } else {
        linha.push(caracter);
      }
    }
    return linha;
  });
  return {
    casas,
    vez,
    direitos: {
      wK: roque.includes('K'),
      wQ: roque.includes('Q'),
      bK: roque.includes('k'),
      bQ: roque.includes('q'),
    },
    enPassant: passagem !== '-' ? paraCoordenadas(passagem) : null,
    meioLances: Number(meioLances || 0),
    lance: Number(lance || 1),
  };
}

function jogar(jogo, lances) {
  // lances no formato "e2e4" ou "e7e8q"
  for (const texto of lances) {
    const de = texto.slice(0, 2);
    const para = texto.slice(2, 4);
    const promocao = texto[4] || null;
    const legal = jogo.movimentosLegais(de).find(
      (m) => m.para === para && (!m.promocao || m.promocao === (promocao || 'q'))
    );
    assert.ok(legal, `Lance ${texto} devia ser legal`);
    jogo.mover(legal);
  }
}

function contarMovimentos(jogo, profundidade) {
  const movimentos = jogo.movimentosLegais();
  if (profundidade === 1) return movimentos.length;
  let total = 0;
  for (const movimento of movimentos) {
    const copia = jogo.clone();
    copia.mover(movimento);
    total += contarMovimentos(copia, profundidade - 1);
  }
  return total;
}

console.log('A testar o motor de xadrez...');

teste('posição inicial tem 20 movimentos legais', () => {
  const jogo = new Xadrez();
  assert.equal(jogo.movimentosLegais().length, 20);
});

teste('perft inicial: 20 / 400 / 8902', () => {
  assert.equal(contarMovimentos(new Xadrez(), 1), 20);
  assert.equal(contarMovimentos(new Xadrez(), 2), 400);
  assert.equal(contarMovimentos(new Xadrez(), 3), 8902);
});

teste('xeque-mate do pastor (fool\'s mate)', () => {
  const jogo = new Xadrez();
  jogar(jogo, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  const resultado = jogo.resultado();
  assert.deepEqual(resultado, { tipo: 'xeque-mate', vencedor: 'b' });
});

teste('xeque-mate rápido em 2 lances', () => {
  const jogo = new Xadrez();
  jogar(jogo, ['e2e4', 'f7f6', 'd2d4', 'g7g5', 'd1h5']);
  assert.deepEqual(jogo.resultado(), { tipo: 'xeque-mate', vencedor: 'w' });
});

teste('roque curto e roque longo movem a torre', () => {
  const jogo = new Xadrez();
  jogar(jogo, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1']);
  assert.equal(jogo.pecaEm('g1'), 'K');
  assert.equal(jogo.pecaEm('f1'), 'R');
  assert.equal(jogo.pecaEm('h1'), null);

  const jogo2 = new Xadrez();
  jogar(jogo2, ['d2d4', 'd7d5', 'b1c3', 'b8c6', 'c1f4', 'c8f5', 'd1d2', 'd8d7', 'e1c1']);
  assert.equal(jogo2.pecaEm('c1'), 'K');
  assert.equal(jogo2.pecaEm('d1'), 'R');
});

teste('não se pode fazer roque atravessando uma casa atacada', () => {
  // Posição de teste: rei branco em e1, torre em h1, torre preta em f8 a atacar f1
  const jogo = new Xadrez(deFen('4k3/8/8/8/8/8/8/4K2R b K - 0 1'));
  // Mover o rei preto para longe e colocar uma torre preta em f8
  jogo.casas[0][5] = 'r';
  jogo.vez = 'w';
  const roque = jogo.movimentosLegais('e1').find((m) => m.para === 'g1');
  assert.equal(roque, undefined);
});

teste('en passant remove o peão capturado', () => {
  const jogo = new Xadrez();
  jogar(jogo, ['e2e4', 'a7a6', 'e4e5', 'd7d5']);
  const legal = jogo.movimentosLegais('e5').find((m) => m.para === 'd6');
  assert.ok(legal, 'e5xd6 en passant deve ser legal');
  assert.equal(legal.especial, 'en_passant');
  jogo.mover(legal);
  assert.equal(jogo.pecaEm('d5'), null);
  assert.equal(jogo.pecaEm('d6'), 'P');
});

teste('promoção de peão com escolha de peça', () => {
  const jogo = new Xadrez(deFen('7k/P7/8/8/8/8/8/7K w - - 0 1'));
  const opcoes = jogo.movimentosLegais('a7').filter((m) => m.para === 'a8');
  assert.equal(opcoes.length, 4);
  const promo = opcoes.find((m) => m.promocao === 'n');
  jogo.mover(promo);
  assert.equal(jogo.pecaEm('a8'), 'N');
});

teste('afogamento é empate', () => {
  const jogo = new Xadrez(deFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'));
  assert.deepEqual(jogo.resultado(), { tipo: 'afogamento', vencedor: null });
});

teste('material insuficiente: rei contra rei', () => {
  const jogo = new Xadrez(deFen('7k/8/8/8/8/8/8/7K w - - 0 1'));
  assert.equal(jogo.materialInsuficiente(), true);
  assert.deepEqual(jogo.resultado(), { tipo: 'material_insuficiente', vencedor: null });
});

teste('perft da posição Kiwipete (profundidade 1 e 2)', () => {
  const kiwipete = new Xadrez(
    deFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1')
  );
  assert.equal(contarMovimentos(kiwipete, 1), 48);
  assert.equal(contarMovimentos(kiwipete, 2), 2039);
});

teste('repetição três vezes dá empate', () => {
  const jogo = new Xadrez();
  jogar(jogo, ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']);
  const resultado = jogo.resultado();
  assert.equal(resultado?.tipo, 'tres_repeticoes');
  assert.equal(resultado?.vencedor, null);
});

teste('conversão para objeto e de volta mantém a posição', () => {
  const jogo = new Xadrez();
  jogar(jogo, ['e2e4', 'c7c5', 'g1f3']);
  const copia = new Xadrez(JSON.parse(JSON.stringify(jogo.paraObjeto())));
  assert.deepEqual(copia.movimentosLegais(), jogo.movimentosLegais());
  assert.equal(paraCasa(4, 4), 'e4');
  assert.deepEqual(paraCoordenadas('e4'), { linha: 4, coluna: 4 });
});

console.log(`\n${testesPassados} testes passaram.`);
