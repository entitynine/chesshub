// ============================================================
//  jogo.js - Ecrã da partida: tabuleiro + relógios + chat
//  O tabuleiro e o chat ficam lado a lado, como pedido.
// ============================================================
import { estado, emitir, aindaNaTela } from '../contexto.js';
import { Xadrez, paraCoordenadas, paraCasa, corDaPeca, LETRAS_COLUNAS } from '../xadrez.js';
import { icone } from '../icones.js';
import {
  abrirModal,
  avatar,
  carregando,
  confirmar,
  escapar,
  fecharModal,
  formatarTempo,
  horaDe,
  htmlPeca,
  htmlVazio,
  mostrarToast,
} from '../componentes.js';

const NOMES_PECAS = {
  k: 'rei',
  q: 'dama',
  r: 'torre',
  b: 'bispo',
  n: 'cavalo',
  p: 'peão',
};

const OPCOES_PROMOCAO = [
  { tipo: 'q', nome: 'Dama' },
  { tipo: 'r', nome: 'Torre' },
  { tipo: 'b', nome: 'Bispo' },
  { tipo: 'n', nome: 'Cavalo' },
];

export async function montarJogo(container, ctx, params) {
  const partidaId = String(params?.partidaId || '');
  const eu = estado.usuario;

  let partida = null;
  let recebidoEm = 0;
  let assinaturaAnterior = '';
  let minhaCor = 'w';
  let selecionada = null;
  let movimentos = [];
  let promoPendente = null;
  let enviando = false;
  let ultimoTotalMensagens = -1;
  let temporizadorRelogio = null;

  container.innerHTML = `<div class="vista-jogo">${carregando('A carregar a partida...')}</div>`;

  // ------------------------------------------------------------
  //  1) Pedir o estado atual da partida ao servidor
  // ------------------------------------------------------------
  const resposta = await emitir('partida:obter', { partidaId });
  if (!aindaNaTela(container)) return;
  if (!resposta.ok) {
    container.innerHTML = `
      <div class="vista-jogo">
        <section class="cartao">
          ${htmlVazio(
            'swords',
            'Partida não disponível',
            resposta.erro || 'Não foi possível abrir esta partida. Pode já ter terminado.',
            `<button type="button" class="btn btn-primario" data-jogo-sair>${icone('arrowLeft', 16)} Voltar ao início</button>`
          )}
        </section>
      </div>`;
    container.onclick = (evento) => {
      if (evento.target.closest('[data-jogo-sair]')) ctx.irPara('inicio');
    };
    return;
  }

  partida = resposta.estado;
  recebidoEm = Date.now();
  minhaCor = partida.brancas.id === eu.id ? 'w' : 'b';

  const temaTabuleiro = Number(estado.usuario.temaTabuleiro) || 1;
  const temaPecas = Number(estado.usuario.temaPecas) || 1;

  // ------------------------------------------------------------
  //  2) Esqueleto do ecrã
  // ------------------------------------------------------------
  container.innerHTML = `
    <div class="vista-jogo">
      <header class="jogo-topo">
        <button type="button" class="btn btn-secundario btn-pequeno" data-jogo-sair>
          ${icone('arrowLeft', 16)} Sair
        </button>
        <div class="jogo-titulo">
          <p class="sobretitulo" id="jogo-sobretitulo"></p>
          <h2 id="jogo-titulo"></h2>
        </div>
        <div class="jogo-topo-extra" id="jogo-topo-extra"></div>
      </header>

      <div class="jogo-grelha">
        <section class="jogo-area-tabuleiro">
          <div class="cartao jogo-tabuleiro-cartao">
            <div class="jogador-faixa" id="faixa-adversario"></div>
            <div class="tabuleiro tabuleiro-tema-${temaTabuleiro} pecas-tema-${temaPecas}"
                 id="jogo-tabuleiro" role="grid" aria-label="Tabuleiro de xadrez"></div>
            <div class="jogador-faixa" id="faixa-eu"></div>
          </div>
          <div id="jogo-resultado"></div>
        </section>

        <aside class="jogo-painel">
          <div class="cartao jogo-acoes" id="jogo-acoes"></div>

          <section class="cartao jogo-secao">
            <header class="jogo-secao-topo">
              <h3>${icone('list', 16)} Jogadas</h3>
              <span class="selo selo-cinza" id="jogo-num-lances">0</span>
            </header>
            <div class="jogo-historico" id="jogo-historico"></div>
          </section>

          <section class="cartao jogo-secao jogo-chat">
            <header class="jogo-secao-topo">
              <h3>${icone('message', 16)} Chat da partida</h3>
            </header>
            <div class="jogo-chat-mensagens" id="jogo-chat-mensagens"></div>
            <form class="jogo-chat-form" id="form-chat-partida" autocomplete="off">
              <input type="text" id="entrada-chat-partida" placeholder="Escreve uma mensagem..."
                     maxlength="300" autocomplete="off" aria-label="Mensagem para o adversário">
              <button type="submit" class="btn btn-primario btn-enviar" title="Enviar">
                ${icone('send', 16)} <span class="so-leitor">Enviar</span>
              </button>
            </form>
          </section>
        </aside>
      </div>
    </div>`;

  const el = {
    tabuleiro: container.querySelector('#jogo-tabuleiro'),
    faixaAdv: container.querySelector('#faixa-adversario'),
    faixaEu: container.querySelector('#faixa-eu'),
    acoes: container.querySelector('#jogo-acoes'),
    resultado: container.querySelector('#jogo-resultado'),
    historico: container.querySelector('#jogo-historico'),
    numLances: container.querySelector('#jogo-num-lances'),
    chat: container.querySelector('#jogo-chat-mensagens'),
    formChat: container.querySelector('#form-chat-partida'),
    entradaChat: container.querySelector('#entrada-chat-partida'),
    titulo: container.querySelector('#jogo-titulo'),
    sobretitulo: container.querySelector('#jogo-sobretitulo'),
    topoExtra: container.querySelector('#jogo-topo-extra'),
  };

  const adversario = minhaCor === 'w' ? partida.pretas : partida.brancas;
  const meuJogador = minhaCor === 'w' ? partida.brancas : partida.pretas;
  const corDoAdversario = minhaCor === 'w' ? 'b' : 'w';

  // ------------------------------------------------------------
  //  3) Funções que desenham cada parte do ecrã
  // ------------------------------------------------------------

  function atualizarCabecalho() {
    if (partida.torneio) {
      el.sobretitulo.textContent = 'Campeonato · ' + partida.torneio.faseNome;
      el.titulo.textContent = partida.torneio.nome;
      el.topoExtra.innerHTML = `<button type="button" class="btn btn-secundario btn-pequeno" data-jogo-ver-torneio="${partida.torneio.id}">${icone('trophy', 15)} Ver campeonato</button>`;
    } else {
      el.sobretitulo.textContent = 'Partida de xadrez · 10 minutos por jogador';
      el.titulo.textContent = `${partida.brancas.nome} vs ${partida.pretas.nome}`;
      el.topoExtra.innerHTML = '';
    }
  }

  function htmlFaixa(jogador, cor, souEu) {
    return `
      <div class="jogador-info">
        ${avatar(jogador, 'md')}
        <div class="jogador-texto">
          <strong>${escapar(jogador.nome)}${souEu ? ' <span class="etiqueta-tu">tu</span>' : ''}</strong>
          <small>${cor === 'w' ? 'Peças brancas' : 'Peças pretas'}</small>
        </div>
      </div>
      <div class="relogio" data-relogio="${cor}" title="Tempo restante">
        ${icone('clock', 16)} <span class="relogio-tempo">${formatarTempo(partida.relogio[cor])}</span>
      </div>`;
  }

  function montarFaixas() {
    el.faixaAdv.innerHTML = htmlFaixa(adversario, corDoAdversario, false);
    el.faixaEu.innerHTML = htmlFaixa(meuJogador, minhaCor, true);
  }

  function nomeDaPeca(peca) {
    const tipo = NOMES_PECAS[peca.toLowerCase()] || 'peça';
    return (corDaPeca(peca) === 'w' ? 'brancas: ' : 'pretas: ') + tipo;
  }

  function desenharTabuleiro() {
    const tab = partida.tabuleiro;
    const xadrez = new Xadrez(tab);
    const emXeque = xadrez.estaEmXeque(tab.vez);

    let casaDoReiEmXeque = null;
    if (emXeque) {
      const rei = tab.vez === 'w' ? 'K' : 'k';
      for (let linha = 0; linha < 8 && !casaDoReiEmXeque; linha++) {
        for (let coluna = 0; coluna < 8; coluna++) {
          if (tab.casas[linha][coluna] === rei) {
            casaDoReiEmXeque = paraCasa(linha, coluna);
            break;
          }
        }
      }
    }

    const ultimoLance = partida.historico[partida.historico.length - 1] || null;
    const virarTabuleiro = minhaCor === 'b';
    const linhas = virarTabuleiro ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const colunas = virarTabuleiro ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const estilo = Number(estado.usuario.temaPecas) || 1;

    let html = '';
    linhas.forEach((linha, indiceLinha) => {
      colunas.forEach((coluna, indiceColuna) => {
        const casa = paraCasa(linha, coluna);
        const peca = tab.casas[linha][coluna];
        const alvos = movimentos.filter((movimento) => movimento.para === casa);

        const classes = ['casa', (linha + coluna) % 2 === 0 ? 'casa-clara' : 'casa-escura'];
        if (selecionada === casa) classes.push('selecionada');
        if (ultimoLance && (ultimoLance.de === casa || ultimoLance.para === casa)) {
          classes.push('ultimo-lance');
        }
        if (casaDoReiEmXeque === casa) classes.push('em-xeque');
        if (alvos.length) {
          classes.push('alvo');
          if (peca || alvos.some((m) => m.especial === 'en_passant')) classes.push('captura');
        }

        let coordenadas = '';
        if (indiceColuna === 0) {
          coordenadas += `<span class="casa-coord coord-fila">${8 - linha}</span>`;
        }
        if (indiceLinha === 7) {
          coordenadas += `<span class="casa-coord coord-coluna">${LETRAS_COLUNAS[coluna]}</span>`;
        }

        html += `
          <button type="button" class="${classes.join(' ')}" data-casa="${casa}"
                  aria-label="Casa ${casa}${peca ? ', ' + nomeDaPeca(peca) : ''}">
            ${peca ? htmlPeca(peca, estilo) : ''}
            ${coordenadas}
          </button>`;
      });
    });

    el.tabuleiro.innerHTML = html;
  }

  function atualizarRelogios() {
    if (!partida) return;
    const emAndamento = partida.estado === 'em_andamento';
    const decorrido = emAndamento ? Math.max(0, Date.now() - recebidoEm) : 0;

    for (const cor of ['w', 'b']) {
      const elemento = container.querySelector(`[data-relogio="${cor}"]`);
      if (!elemento) continue;

      let restante = partida.relogio[cor];
      const eAVez = emAndamento && partida.tabuleiro.vez === cor;
      if (eAVez) restante = Math.max(0, restante - decorrido);

      elemento.querySelector('.relogio-tempo').textContent = formatarTempo(restante);
      elemento.classList.toggle('a-jogar', eAVez);
      elemento.classList.toggle('urgente', eAVez && restante <= 30000);
    }
  }

  function atualizarHistorico() {
    const lances = partida.historico;
    el.numLances.textContent = `${lances.length} ${lances.length === 1 ? 'lance' : 'lances'}`;

    if (lances.length === 0) {
      el.historico.innerHTML =
        '<p class="texto-ajuda">Ainda não houve jogadas. As peças brancas começam.</p>';
      return;
    }

    const linhas = [];
    for (let i = 0; i < lances.length; i += 2) {
      const brancas = lances[i];
      const pretas = lances[i + 1];
      linhas.push(`
        <li>
          <span class="lance-num">${Math.floor(i / 2) + 1}.</span>
          <span class="lance-jogada">${escapar(brancas?.notacao || '')}</span>
          <span class="lance-jogada">${escapar(pretas?.notacao || '')}</span>
        </li>`);
    }

    el.historico.innerHTML = `<ol class="lista-lances">${linhas.join('')}</ol>`;
    el.historico.scrollTop = el.historico.scrollHeight;
  }

  function atualizarAcoes() {
    if (partida.estado !== 'em_andamento') {
      el.acoes.innerHTML = `
        <div class="jogo-acoes-fim">
          <strong>${icone('flag', 16)} Partida terminada</strong>
          <span>${escapar(partida.resultado?.texto || '')}</span>
        </div>`;
      return;
    }

    const minhaVez = partida.tabuleiro.vez === minhaCor;
    const oferta = partida.ofertaEmpate;

    let blocoEmpate = '';
    if (oferta && oferta.deId !== eu.id) {
      blocoEmpate = `
        <div class="oferta-empate">
          <p>${icone('handshake', 17)} <strong>${escapar(oferta.nome)}</strong> propôs empate.</p>
          <div class="oferta-empate-botoes">
            <button type="button" class="btn btn-secundario btn-pequeno" data-acao-jogo="recusar-empate">Recusar</button>
            <button type="button" class="btn btn-primario btn-pequeno" data-acao-jogo="aceitar-empate">Aceitar empate</button>
          </div>
        </div>`;
    } else if (oferta) {
      blocoEmpate = `<p class="texto-oferta-enviada">${icone('clock', 15)} Oferta de empate enviada. A aguardar resposta...</p>`;
    } else {
      blocoEmpate = `
        <button type="button" class="btn btn-secundario btn-largo" data-acao-jogo="empatar"
                ${minhaVez ? '' : 'disabled'}
                title="${minhaVez ? 'Propõe empate ao teu adversário' : 'Só podes oferecer empate no teu turno'}">
          ${icone('handshake', 17)} Oferecer empate
        </button>`;
    }

    el.acoes.innerHTML = `
      <div class="jogo-vez ${minhaVez ? 'minha-vez' : ''}">
        <span class="jogo-vez-ponto"></span>
        <span>${
          minhaVez
            ? 'É a tua vez de jogar'
            : `Vez das ${partida.tabuleiro.vez === 'w' ? 'brancas' : 'pretas'} — aguarda o lance do adversário`
        }</span>
      </div>
      ${blocoEmpate}
      <button type="button" class="btn btn-perigo-contorno btn-largo" data-acao-jogo="desistir">
        ${icone('flag', 17)} Desistir da partida
      </button>`;
  }

  function atualizarResultado() {
    if (partida.estado !== 'terminada') {
      el.resultado.innerHTML = '';
      return;
    }

    const vencedorId = partida.resultado?.vencedorId ?? null;
    const tipo = vencedorId === null ? 'empate' : vencedorId === eu.id ? 'vitoria' : 'derrota';
    const titulo = tipo === 'vitoria' ? 'Vitória!' : tipo === 'derrota' ? 'Derrota' : 'Empate';
    const nomeIcone = tipo === 'vitoria' ? 'trophy' : tipo === 'derrota' ? 'flag' : 'handshake';

    el.resultado.innerHTML = `
      <div class="resultado-partida resultado-${tipo}">
        <div class="resultado-partida-topo">
          <span class="resultado-icone">${icone(nomeIcone, 24)}</span>
          <div>
            <h3>${titulo}</h3>
            <p>${escapar(partida.resultado?.texto || '')}</p>
          </div>
        </div>
        <div class="resultado-partida-acoes">
          ${partida.torneio ? `<button type="button" class="btn btn-secundario btn-pequeno" data-jogo-ver-torneio="${partida.torneio.id}">${icone('trophy', 15)} Ver campeonato</button>` : ''}
          <button type="button" class="btn btn-primario btn-pequeno" data-jogo-sair>${icone('home', 15)} Voltar ao início</button>
        </div>
        ${
          partida.torneio
            ? `<p class="texto-ajuda">${icone('info', 14)} O resultado foi registado no campeonato <strong>${escapar(partida.torneio.nome)}</strong> (${escapar(partida.torneio.faseNome)}).</p>`
            : ''
        }
      </div>`;
  }

  function atualizarChat() {
    const mensagens = partida.mensagens || [];
    if (mensagens.length === ultimoTotalMensagens) return;
    ultimoTotalMensagens = mensagens.length;

    if (mensagens.length === 0) {
      el.chat.innerHTML = `
        <p class="texto-ajuda chat-vazio">
          Diz olá ao teu adversário!${partida.estado === 'em_andamento' ? ' As mensagens chegam em tempo real.' : ''}
        </p>`;
      return;
    }

    el.chat.innerHTML = mensagens
      .map((mensagem) => {
        const minha = mensagem.deId === eu.id;
        return `
          <div class="mensagem-partida ${minha ? 'minha' : ''}">
            <div class="mensagem-balao">
              <span class="mensagem-texto">${escapar(mensagem.texto)}</span>
              <span class="mensagem-hora">${escapar(horaDe(mensagem.hora))}</span>
            </div>
          </div>`;
      })
      .join('');
    el.chat.scrollTop = el.chat.scrollHeight;
  }

  function atualizarInterface() {
    atualizarCabecalho();
    desenharTabuleiro();
    atualizarRelogios();
    atualizarHistorico();
    atualizarAcoes();
    atualizarResultado();
    atualizarChat();
  }

  // ------------------------------------------------------------
  //  4) Receber um estado novo vindo do servidor
  // ------------------------------------------------------------

  function assinaturaDaPosicao(novoEstado) {
    return [
      novoEstado.tabuleiro.vez,
      novoEstado.historico.length,
      JSON.stringify(novoEstado.tabuleiro.casas),
    ].join('|');
  }

  function receberEstado(novoEstado) {
    const novaAssinatura = assinaturaDaPosicao(novoEstado);
    const posicaoMudou = novaAssinatura !== assinaturaAnterior;

    partida = novoEstado;
    recebidoEm = Date.now();
    assinaturaAnterior = novaAssinatura;

    // Se o tabuleiro mudou (lance novo, desistência, etc.), limpamos a seleção.
    if (posicaoMudou) {
      selecionada = null;
      movimentos = [];
      enviando = false;
      if (promoPendente) {
        promoPendente = null;
        fecharModal();
      }
    }

    atualizarInterface();
  }

  // ------------------------------------------------------------
  //  5) Interação com o tabuleiro
  // ------------------------------------------------------------

  async function enviarLance(lance) {
    if (enviando || !partida || partida.estado !== 'em_andamento') return;
    enviando = true;

    const resposta = await emitir('partida:lancar', { partidaId, lance });
    if (!resposta.ok) {
      enviando = false;
      selecionada = null;
      movimentos = [];
      desenharTabuleiro();
      atualizarAcoes();
      mostrarToast(resposta.erro || 'Jogada inválida.', 'erro');
    }
    // Se correu bem, o servidor envia "partida:estado" e a interface atualiza-se.
  }

  function abrirPromocao(de, para) {
    promoPendente = { de, para };
    const estilo = Number(estado.usuario.temaPecas) || 1;
    const pecaBranca = minhaCor === 'w';

    const modal = abrirModal({
      classe: 'modal-pequeno',
      conteudo: `
        <div class="modal-topo">
          <div>
            <h3>Promover o peão</h3>
            <p>Escolhe a peça em que o teu peão se vai transformar.</p>
          </div>
        </div>
        <div class="promocao-opcoes">
          ${OPCOES_PROMOCAO.map(
            (opcao) => `
            <button type="button" class="promocao-opcao" data-promocao="${opcao.tipo}">
              <span class="promocao-peca pecas-tema-${estilo}">${htmlPeca(pecaBranca ? opcao.tipo.toUpperCase() : opcao.tipo, estilo)}</span>
              <small>${opcao.nome}</small>
            </button>`
          ).join('')}
        </div>`,
      aoFechar: () => {
        promoPendente = null;
        desenharTabuleiro();
      },
    });

    modal.conteudo.querySelectorAll('[data-promocao]').forEach((botao) => {
      botao.addEventListener('click', () => {
        const tipo = botao.dataset.promocao;
        promoPendente = null;
        selecionada = null;
        movimentos = [];
        fecharModal();
        desenharTabuleiro();
        enviarLance({ de, para, promocao: tipo });
      });
    });
  }

  function aoClicarCasa(casa) {
    if (!partida || partida.estado !== 'em_andamento' || promoPendente || enviando) return;

    // Só se pode mexer nas próprias peças e quando é a nossa vez.
    if (partida.tabuleiro.vez !== minhaCor) return;

    const { linha, coluna } = paraCoordenadas(casa);
    const peca = partida.tabuleiro.casas[linha][coluna];
    const alvos = selecionada ? movimentos.filter((movimento) => movimento.para === casa) : [];

    // Clicar numa casa para onde a peça selecionada pode ir = fazer o lance.
    if (selecionada && alvos.length > 0) {
      const origem = selecionada;

      if (alvos.some((movimento) => movimento.promocao)) {
        abrirPromocao(origem, casa);
        return;
      }

      selecionada = null;
      movimentos = [];
      desenharTabuleiro();
      atualizarAcoes();
      enviarLance({ de: origem, para: casa });
      return;
    }

    // Clicar numa peça nossa = selecioná-la (ou desmarcá-la, se já estava selecionada).
    if (peca && corDaPeca(peca) === minhaCor) {
      if (selecionada === casa) {
        selecionada = null;
        movimentos = [];
      } else {
        selecionada = casa;
        const xadrez = new Xadrez(partida.tabuleiro);
        movimentos = xadrez.movimentosLegais(casa);
      }
      desenharTabuleiro();
      return;
    }

    // Clicar noutra casa qualquer limpa a seleção.
    if (selecionada) {
      selecionada = null;
      movimentos = [];
      desenharTabuleiro();
    }
  }

  // ------------------------------------------------------------
  //  6) Ações dos botões
  // ------------------------------------------------------------

  async function executarAcao(acao, botao) {
    if (!partida) return;

    if (acao === 'desistir') {
      const confirmado = await confirmar({
        titulo: 'Desistir da partida',
        texto: 'Tens a certeza de que queres desistir? O teu adversário ganha esta partida.',
        textoConfirmar: 'Desistir',
        textoCancelar: 'Continuar a jogar',
      });
      if (!confirmado) return;
      botao.disabled = true;
      const resposta = await emitir('partida:desistir', { partidaId });
      if (!resposta.ok) {
        botao.disabled = false;
        mostrarToast(resposta.erro, 'erro');
      }
      return;
    }

    botao.disabled = true;
    let evento = null;
    let dados = {};
    if (acao === 'empatar') {
      evento = 'partida:empate:oferecer';
      dados = { partidaId };
    } else if (acao === 'aceitar-empate') {
      evento = 'partida:empate:responder';
      dados = { partidaId, aceitar: true };
    } else if (acao === 'recusar-empate') {
      evento = 'partida:empate:responder';
      dados = { partidaId, aceitar: false };
    }
    if (!evento) return;

    const resposta = await emitir(evento, dados);
    if (!resposta.ok) {
      botao.disabled = false;
      mostrarToast(resposta.erro, 'erro');
    }
  }

  async function tentarSair() {
    if (partida && partida.estado === 'em_andamento') {
      const confirmado = await confirmar({
        titulo: 'Sair da partida?',
        texto:
          'A partida continua em curso e o teu relógio não para. Podes voltar quando quiseres pelo aviso "Partida em curso" no topo do ecrã.',
        textoConfirmar: 'Sair da partida',
        textoCancelar: 'Continuar a jogar',
      });
      if (!confirmado) return;
    }
    ctx.irPara('inicio');
  }

  container.onclick = (evento) => {
    const casa = evento.target.closest('[data-casa]');
    if (casa) {
      aoClicarCasa(casa.dataset.casa);
      return;
    }

    if (evento.target.closest('[data-jogo-sair]')) {
      tentarSair();
      return;
    }

    const verTorneio = evento.target.closest('[data-jogo-ver-torneio]');
    if (verTorneio) {
      ctx.irPara('competicao', { id: Number(verTorneio.dataset.jogoVerTorneio) });
      return;
    }

    const botao = evento.target.closest('[data-acao-jogo]');
    if (botao && !botao.disabled) {
      executarAcao(botao.dataset.acaoJogo, botao);
    }
  };

  el.formChat.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const texto = el.entradaChat.value.trim();
    if (!texto) {
      el.entradaChat.focus();
      return;
    }

    const botao = el.formChat.querySelector('button[type="submit"]');
    botao.disabled = true;
    const resposta = await emitir('partida:mensagem', { partidaId, texto });
    botao.disabled = false;

    if (!resposta.ok) {
      mostrarToast(resposta.erro, 'erro');
    } else {
      el.entradaChat.value = '';
    }
    el.entradaChat.focus();
  });

  // ------------------------------------------------------------
  //  7) Arranque e ligação aos eventos em tempo real
  // ------------------------------------------------------------

  estado.aoEstadoPartida = (novoEstado) => {
    if (novoEstado && novoEstado.id === partidaId) receberEstado(novoEstado);
  };

  estado.aoSairDaTela = () => {
    if (temporizadorRelogio) {
      clearInterval(temporizadorRelogio);
      temporizadorRelogio = null;
    }
    if (promoPendente) {
      promoPendente = null;
      fecharModal();
    }
  };

  assinaturaAnterior = assinaturaDaPosicao(partida);
  montarFaixas();
  atualizarInterface();
  temporizadorRelogio = setInterval(atualizarRelogios, 250);
}
