// ============================================================================
//  xadrez.js - Motor de regras do xadrez (sem interface gráfica)
//  É usado no servidor (para validar jogadas) e no navegador (para mostrar
//  as jogadas possíveis). Não depende do DOM nem do Node, por isso funciona
//  nos dois lados.
// ============================================================================

export const LETRAS_COLUNAS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

// O tabuleiro é uma grelha 8x8.
// Linha 0 = 8ª fila (peças pretas), linha 7 = 1ª fila (peças brancas).
// Letras MAIÚSCULAS = peças brancas; letras minúsculas = peças pretas.
const POSICAO_INICIAL = [
  ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'],
  ['p', 'p', 'p', 'p', 'p', 'p', 'p', 'p'],
  [null, null, null, null, null, null, null, null],
  [null, null, null, null, null, null, null, null],
  [null, null, null, null, null, null, null, null],
  [null, null, null, null, null, null, null, null],
  ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P'],
  ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'],
];

// Converte "e4" em { linha: 4, coluna: 4 }.
export function paraCoordenadas(casa) {
  return {
    linha: 8 - Number(casa[1]),
    coluna: LETRAS_COLUNAS.indexOf(casa[0]),
  };
}

// Converte { linha: 4, coluna: 4 } em "e4".
export function paraCasa(linha, coluna) {
  return LETRAS_COLUNAS[coluna] + (8 - linha);
}

export function corDaPeca(peca) {
  return peca === peca.toUpperCase() ? 'w' : 'b';
}

export function tipoDaPeca(peca) {
  return peca.toLowerCase();
}

function dentro(linha, coluna) {
  return linha >= 0 && linha < 8 && coluna >= 0 && coluna < 8;
}

const MOVIMENTOS_CAVALO = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1],
];

const DIRECOES_TORRE = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const DIRECOES_BISPO = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const DIRECOES_REI = [...DIRECOES_TORRE, ...DIRECOES_BISPO];

export class Xadrez {
  // Sem argumentos: cria uma partida nova.
  // Com um objeto (vindo de paraObjeto()): reconstrói a posição.
  constructor(estado = null) {
    if (estado) {
      this.casas = estado.casas.map((linha) => linha.slice());
      this.vez = estado.vez;
      this.direitos = { ...estado.direitos };
      this.enPassant = estado.enPassant ? { ...estado.enPassant } : null;
      this.meioLances = estado.meioLances || 0;
      this.lance = estado.lance || 1;
      this.historico = Array.isArray(estado.historico) ? estado.historico.slice() : [];
    } else {
      this.casas = POSICAO_INICIAL.map((linha) => linha.slice());
      this.vez = 'w';
      this.direitos = { wK: true, wQ: true, bK: true, bQ: true };
      this.enPassant = null;
      this.meioLances = 0;
      this.lance = 1;
      this.historico = [];
    }

    // Guardamos a chave da posição para detetar repetições (empate).
    if (this.historico.length === 0) {
      this.historico.push(this.chavePosicao());
    }
  }

  // Cópia independente (para simular jogadas sem estragar a posição real).
  clone() {
    return new Xadrez(this.paraObjeto());
  }

  // Objeto simples para enviar por JSON.
  paraObjeto() {
    return {
      casas: this.casas.map((linha) => linha.slice()),
      vez: this.vez,
      direitos: { ...this.direitos },
      enPassant: this.enPassant ? { ...this.enPassant } : null,
      meioLances: this.meioLances,
      lance: this.lance,
      historico: this.historico.slice(),
    };
  }

  pecaEm(casa) {
    const { linha, coluna } = paraCoordenadas(casa);
    if (!dentro(linha, coluna)) return null;
    return this.casas[linha][coluna];
  }

  chavePosicao() {
    let tabuleiro = '';
    for (let linha = 0; linha < 8; linha++) {
      for (let coluna = 0; coluna < 8; coluna++) {
        tabuleiro += this.casas[linha][coluna] || '.';
      }
    }
    const roques = ['wK', 'wQ', 'bK', 'bQ']
      .filter((lado) => this.direitos[lado])
      .join('');
    const passagem = this.enPassant
      ? paraCasa(this.enPassant.linha, this.enPassant.coluna)
      : '-';
    return `${tabuleiro}|${this.vez}|${roques}|${passagem}`;
  }

  contarRepeticoes() {
    const chave = this.chavePosicao();
    return this.historico.filter((outra) => outra === chave).length;
  }

  // ----------------------------------------------------------
  //  Ataques e xeque
  // ----------------------------------------------------------

  // A casa (linha, coluna) está a ser atacada por alguma peça de porCor?
  casaAtacada(casas, linha, coluna, porCor) {
    const peao = porCor === 'w' ? 'P' : 'p';
    const direcaoPeao = porCor === 'w' ? -1 : 1;
    // Um peão branco ataca "para cima" (linha menor), por isso um peão
    // que ataca a casa está uma linha "atrás" da casa.
    const linhaPeao = linha - direcaoPeao;

    if (dentro(linhaPeao, coluna - 1) && casas[linhaPeao][coluna - 1] === peao) return true;
    if (dentro(linhaPeao, coluna + 1) && casas[linhaPeao][coluna + 1] === peao) return true;

    const cavalo = porCor === 'w' ? 'N' : 'n';
    for (const [dl, dc] of MOVIMENTOS_CAVALO) {
      const l = linha + dl;
      const c = coluna + dc;
      if (dentro(l, c) && casas[l][c] === cavalo) return true;
    }

    const rei = porCor === 'w' ? 'K' : 'k';
    for (const [dl, dc] of DIRECOES_REI) {
      const l = linha + dl;
      const c = coluna + dc;
      if (dentro(l, c) && casas[l][c] === rei) return true;
    }

    const torre = porCor === 'w' ? 'R' : 'r';
    const dama = porCor === 'w' ? 'Q' : 'q';
    for (const [dl, dc] of DIRECOES_TORRE) {
      let l = linha + dl;
      let c = coluna + dc;
      while (dentro(l, c)) {
        const peca = casas[l][c];
        if (peca) {
          if (peca === torre || peca === dama) return true;
          break;
        }
        l += dl;
        c += dc;
      }
    }

    const bispo = porCor === 'w' ? 'B' : 'b';
    for (const [dl, dc] of DIRECOES_BISPO) {
      let l = linha + dl;
      let c = coluna + dc;
      while (dentro(l, c)) {
        const peca = casas[l][c];
        if (peca) {
          if (peca === bispo || peca === dama) return true;
          break;
        }
        l += dl;
        c += dc;
      }
    }

    return false;
  }

  estaEmXeque(cor = this.vez) {
    const rei = cor === 'w' ? 'K' : 'k';
    const adversaria = cor === 'w' ? 'b' : 'w';
    for (let linha = 0; linha < 8; linha++) {
      for (let coluna = 0; coluna < 8; coluna++) {
        if (this.casas[linha][coluna] === rei) {
          return this.casaAtacada(this.casas, linha, coluna, adversaria);
        }
      }
    }
    return false;
  }

  // ----------------------------------------------------------
  //  Geração de movimentos
  // ----------------------------------------------------------

  // Movimentos que respeitam o movimento das peças, mas ainda podem
  // deixar o próprio rei em xeque. A filtragem é feita em movimentosLegais().
  gerarMovimentosPseudo(cor = this.vez) {
    const movimentos = [];
    const adversaria = cor === 'w' ? 'b' : 'w';

    for (let linha = 0; linha < 8; linha++) {
      for (let coluna = 0; coluna < 8; coluna++) {
        const peca = this.casas[linha][coluna];
        if (!peca || corDaPeca(peca) !== cor) continue;

        const tipo = tipoDaPeca(peca);
        const de = paraCasa(linha, coluna);

        if (tipo === 'p') {
          const direcao = cor === 'w' ? -1 : 1;
          const linhaInicial = cor === 'w' ? 6 : 1;
          const linhaPromocao = cor === 'w' ? 0 : 7;

          // Avançar uma casa
          const frente = linha + direcao;
          if (dentro(frente, coluna) && !this.casas[frente][coluna]) {
            this.adicionarMovimentoPeao(movimentos, de, frente, coluna, linhaPromocao);
            // Avançar duas casas (só do lugar inicial e com as duas livres)
            const duas = linha + 2 * direcao;
            if (linha === linhaInicial && !this.casas[duas][coluna]) {
              movimentos.push({
                de,
                para: paraCasa(duas, coluna),
                promocao: null,
                especial: 'duplo',
              });
            }
          }

          // Capturar em diagonal
          for (const dc of [-1, 1]) {
            const alvoLinha = linha + direcao;
            const alvoColuna = coluna + dc;
            if (!dentro(alvoLinha, alvoColuna)) continue;
            const alvo = this.casas[alvoLinha][alvoColuna];

            if (alvo && corDaPeca(alvo) === adversaria) {
              this.adicionarMovimentoPeao(movimentos, de, alvoLinha, alvoColuna, linhaPromocao);
            } else if (
              !alvo &&
              this.enPassant &&
              this.enPassant.linha === alvoLinha &&
              this.enPassant.coluna === alvoColuna
            ) {
              movimentos.push({
                de,
                para: paraCasa(alvoLinha, alvoColuna),
                promocao: null,
                especial: 'en_passant',
              });
            }
          }
        } else if (tipo === 'n') {
          for (const [dl, dc] of MOVIMENTOS_CAVALO) {
            const l = linha + dl;
            const c = coluna + dc;
            if (!dentro(l, c)) continue;
            const alvo = this.casas[l][c];
            if (!alvo || corDaPeca(alvo) === adversaria) {
              movimentos.push({ de, para: paraCasa(l, c), promocao: null, especial: null });
            }
          }
        } else if (tipo === 'b' || tipo === 'r' || tipo === 'q') {
          const direcoes = tipo === 'b' ? DIRECOES_BISPO : tipo === 'r' ? DIRECOES_TORRE : DIRECOES_REI;
          for (const [dl, dc] of direcoes) {
            let l = linha + dl;
            let c = coluna + dc;
            while (dentro(l, c)) {
              const alvo = this.casas[l][c];
              if (!alvo) {
                movimentos.push({ de, para: paraCasa(l, c), promocao: null, especial: null });
              } else {
                if (corDaPeca(alvo) === adversaria) {
                  movimentos.push({ de, para: paraCasa(l, c), promocao: null, especial: null });
                }
                break;
              }
              l += dl;
              c += dc;
            }
          }
        } else if (tipo === 'k') {
          // Um passo em qualquer direção
          for (const [dl, dc] of DIRECOES_REI) {
            const l = linha + dl;
            const c = coluna + dc;
            if (!dentro(l, c)) continue;
            const alvo = this.casas[l][c];
            if (!alvo || corDaPeca(alvo) === adversaria) {
              movimentos.push({ de, para: paraCasa(l, c), promocao: null, especial: null });
            }
          }

          // Roque (só se o rei e a torre nunca se moveram e as casas estão livres)
          const linhaBase = cor === 'w' ? 7 : 0;
          if (linha === linhaBase && coluna === 4 && !this.casaAtacada(this.casas, linha, 4, adversaria)) {
            const torre = cor === 'w' ? 'R' : 'r';
            const direitoRei = cor === 'w' ? 'wK' : 'bK';
            const direitoDama = cor === 'w' ? 'wQ' : 'bQ';

            if (
              this.direitos[direitoRei] &&
              this.casas[linha][7] === torre &&
              !this.casas[linha][5] &&
              !this.casas[linha][6] &&
              !this.casaAtacada(this.casas, linha, 5, adversaria)
            ) {
              movimentos.push({
                de,
                para: paraCasa(linha, 6),
                promocao: null,
                especial: 'roque',
              });
            }

            if (
              this.direitos[direitoDama] &&
              this.casas[linha][0] === torre &&
              !this.casas[linha][1] &&
              !this.casas[linha][2] &&
              !this.casas[linha][3] &&
              !this.casaAtacada(this.casas, linha, 3, adversaria)
            ) {
              movimentos.push({
                de,
                para: paraCasa(linha, 2),
                promocao: null,
                especial: 'roque',
              });
            }
          }
        }
      }
    }

    return movimentos;
  }

  adicionarMovimentoPeao(movimentos, de, linha, coluna, linhaPromocao) {
    const para = paraCasa(linha, coluna);
    if (linha === linhaPromocao) {
      // Escolha de promoção: dama, torre, bispo ou cavalo
      for (const promocao of ['q', 'r', 'b', 'n']) {
        movimentos.push({ de, para, promocao, especial: 'promocao' });
      }
    } else {
      movimentos.push({ de, para, promocao: null, especial: null });
    }
  }

  // Movimentos legais: os pseudo-legais que não deixam o próprio rei em xeque.
  // Se origem for indicada (ex.: "e2"), devolve só os dessa casa.
  movimentosLegais(origem = null) {
    if (origem) {
      const { linha, coluna } = paraCoordenadas(origem);
      if (!dentro(linha, coluna)) return [];
    }

    const cor = this.vez;
    const legais = [];
    for (const movimento of this.gerarMovimentosPseudo(cor)) {
      if (origem && movimento.de !== origem) continue;
      const copia = this.clone();
      copia.mover(movimento);
      if (!copia.estaEmXeque(cor)) {
        legais.push(movimento);
      }
    }
    return legais;
  }

  // ----------------------------------------------------------
  //  Aplicar um movimento
  // ----------------------------------------------------------

  mover(movimento) {
    const de = paraCoordenadas(movimento.de);
    const para = paraCoordenadas(movimento.para);
    const peca = this.casas[de.linha][de.coluna];
    if (!peca) throw new Error('Não há peça na casa de origem.');

    const cor = corDaPeca(peca);
    const tipo = tipoDaPeca(peca);
    const adversaria = cor === 'w' ? 'b' : 'w';

    const alvo = this.casas[para.linha][para.coluna];
    const capturaEnPassant =
      tipo === 'p' &&
      !alvo &&
      this.enPassant &&
      this.enPassant.linha === para.linha &&
      this.enPassant.coluna === para.coluna;

    // Remover peão capturado "en passant" (fica ao lado, não na casa de destino)
    if (capturaEnPassant) {
      this.casas[de.linha][para.coluna] = null;
    }

    // Tirar a peça da origem
    this.casas[de.linha][de.coluna] = null;

    // Colocar a peça no destino (com promoção, se for um peão a chegar ao fim)
    let pecaColocada = peca;
    if (tipo === 'p' && (para.linha === 0 || para.linha === 7)) {
      const letra = (movimento.promocao || 'q').toLowerCase();
      pecaColocada = cor === 'w' ? letra.toUpperCase() : letra;
    }
    this.casas[para.linha][para.coluna] = pecaColocada;

    // Roque: mover também a torre
    if (tipo === 'k' && Math.abs(para.coluna - de.coluna) === 2) {
      const linhaBase = cor === 'w' ? 7 : 0;
      if (para.coluna === 6) {
        this.casas[linhaBase][5] = this.casas[linhaBase][7];
        this.casas[linhaBase][7] = null;
      } else if (para.coluna === 2) {
        this.casas[linhaBase][3] = this.casas[linhaBase][0];
        this.casas[linhaBase][0] = null;
      }
    }

    // Casa de passagem "en passant" (só depois de um avanço duplo de peão)
    this.enPassant = null;
    if (tipo === 'p' && Math.abs(para.linha - de.linha) === 2) {
      this.enPassant = {
        linha: (para.linha + de.linha) / 2,
        coluna: de.coluna,
      };
    }

    // Perder direitos de roque quando o rei ou a torre se movem
    if (tipo === 'k') {
      if (cor === 'w') {
        this.direitos.wK = false;
        this.direitos.wQ = false;
      } else {
        this.direitos.bK = false;
        this.direitos.bQ = false;
      }
    }
    if (de.linha === 7 && de.coluna === 0) this.direitos.wQ = false;
    if (de.linha === 7 && de.coluna === 7) this.direitos.wK = false;
    if (de.linha === 0 && de.coluna === 0) this.direitos.bQ = false;
    if (de.linha === 0 && de.coluna === 7) this.direitos.bK = false;

    // Perder direitos de roque quando uma torre é capturada na casa inicial
    if (para.linha === 7 && para.coluna === 0) this.direitos.wQ = false;
    if (para.linha === 7 && para.coluna === 7) this.direitos.wK = false;
    if (para.linha === 0 && para.coluna === 0) this.direitos.bQ = false;
    if (para.linha === 0 && para.coluna === 7) this.direitos.bK = false;

    // Regra dos 50 lances (meio-lance = jogada de um só jogador)
    if (tipo === 'p' || alvo || capturaEnPassant) {
      this.meioLances = 0;
    } else {
      this.meioLances++;
    }

    if (cor === 'b') this.lance++;
    this.vez = adversaria;
    this.historico.push(this.chavePosicao());

    return {
      peca,
      cor,
      tipo,
      capturada: capturaEnPassant ? (cor === 'w' ? 'p' : 'P') : alvo,
      promocao: tipo === 'p' && (para.linha === 0 || para.linha === 7),
      roque: tipo === 'k' && Math.abs(para.coluna - de.coluna) === 2,
    };
  }

  // ----------------------------------------------------------
  //  Fim do jogo
  // ----------------------------------------------------------

  materialInsuficiente() {
    let total = 0;
    let apenasBispos = true;
    const coresDasCasasDosBispos = [];

    for (let linha = 0; linha < 8; linha++) {
      for (let coluna = 0; coluna < 8; coluna++) {
        const peca = this.casas[linha][coluna];
        if (!peca) continue;
        const tipo = tipoDaPeca(peca);
        if (tipo === 'k') continue;
        total++;
        if (tipo !== 'b') {
          apenasBispos = false;
        } else {
          coresDasCasasDosBispos.push((linha + coluna) % 2);
        }
      }
    }

    if (total === 0) return true; // Rei contra rei
    if (total === 1) return true; // Rei + uma peça menor contra rei
    if (apenasBispos && coresDasCasasDosBispos.every((cor) => cor === coresDasCasasDosBispos[0])) {
      return true; // Todos os bispos nas casas da mesma cor
    }
    return false;
  }

  // Devolve null se o jogo continua, ou { tipo, vencedor: 'w'|'b'|null }.
  resultado() {
    const cor = this.vez;
    const legais = this.movimentosLegais();

    if (legais.length === 0) {
      if (this.estaEmXeque(cor)) {
        return { tipo: 'xeque-mate', vencedor: cor === 'w' ? 'b' : 'w' };
      }
      return { tipo: 'afogamento', vencedor: null };
    }
    if (this.materialInsuficiente()) {
      return { tipo: 'material_insuficiente', vencedor: null };
    }
    if (this.meioLances >= 100) {
      return { tipo: 'cinquenta_lancamentos', vencedor: null };
    }
    if (this.contarRepeticoes() >= 3) {
      return { tipo: 'tres_repeticoes', vencedor: null };
    }
    return null;
  }
}
