// ============================================================
//  app.js - Arranque da aplicação, navegação e eventos em tempo real
// ============================================================
import { requisitar } from './api.js';
import { estado, contexto, emitir } from './contexto.js';
import { icone, logotipo } from './icones.js';
import {
  avatar,
  confirmar,
  escapar,
  fecharModal,
  htmlVazio,
  mostrarToast,
} from './componentes.js';

import { mostrarAutenticacao } from './vistas/autenticacao.js';
import { montarInicio } from './vistas/inicio.js';
import { montarAmigos } from './vistas/amigos.js';
import { montarProcurar } from './vistas/procurar.js';
import { montarPedidos } from './vistas/pedidos.js';
import { montarCompeticoes } from './vistas/competicoes.js';
import { montarCompeticao } from './vistas/competicao.js';
import { montarChat } from './vistas/chat.js';
import { montarPerfil } from './vistas/perfil.js';
import { montarJogo } from './vistas/jogo.js';

// ------------------------------------------------------------
//  Rotas (cada uma corresponde a uma vista)
// ------------------------------------------------------------

const TELAS = {
  inicio: { titulo: 'Início', navegacao: 'inicio', montar: montarInicio },
  amigos: { titulo: 'Amigos', navegacao: 'amigos', montar: montarAmigos },
  procurar: { titulo: 'Procurar amigos', navegacao: 'procurar', montar: montarProcurar },
  pedidos: { titulo: 'Pedidos de amizade', navegacao: 'pedidos', montar: montarPedidos },
  competicoes: { titulo: 'Competições', navegacao: 'competicoes', montar: montarCompeticoes },
  competicao: { titulo: 'Campeonato', navegacao: 'competicoes', montar: montarCompeticao },
  chat: { titulo: 'Chat Geral', navegacao: 'chat', montar: montarChat },
  perfil: { titulo: 'Perfil', navegacao: 'perfil', montar: montarPerfil },
  jogo: { titulo: 'Partida', navegacao: null, montar: montarJogo },
};

const ITENS_NAV = [
  { rota: 'inicio', rotulo: 'Início', icone: 'home' },
  { rota: 'amigos', rotulo: 'Amigos', icone: 'users' },
  { rota: 'procurar', rotulo: 'Procurar', icone: 'search' },
  { rota: 'pedidos', rotulo: 'Pedidos', icone: 'userPlus', selo: 'pedidos' },
  { rota: 'competicoes', rotulo: 'Competições', icone: 'trophy' },
  { rota: 'chat', rotulo: 'Chat Geral', icone: 'message', selo: 'chat' },
  { rota: 'perfil', rotulo: 'Perfil', icone: 'settings' },
];

// ------------------------------------------------------------
//  Variáveis internas do arranque
// ------------------------------------------------------------

let numeroDaNavegacao = 0;
let contadoresEmCurso = 0;
let aTerminarSessao = false;

// ------------------------------------------------------------
//  Barra lateral / topo (shell)
// ------------------------------------------------------------

function htmlItemNav(item) {
  return `
    <button type="button" class="nav-item" data-rota="${item.rota}">
      ${icone(item.icone, 19)}
      <span class="nav-rotulo">${item.rotulo}</span>
      ${item.selo ? `<span class="selo-contagem" data-selo="${item.selo}" hidden></span>` : ''}
    </button>`;
}

function montarShell() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="app-shell">
      <aside class="barra-lateral" id="barra-lateral" aria-label="Menu principal">
        <div class="marca" data-rota="inicio" role="button" tabindex="0">
          ${logotipo(32)}
          <span class="marca-texto">Chess<span class="marca-roxo">Hub</span></span>
        </div>

        <nav class="nav-principal">${ITENS_NAV.map(htmlItemNav).join('')}</nav>

        <div class="barra-rodape">
          <button type="button" class="barra-utilizador" data-rota="perfil" title="Ver o meu perfil">
            <span id="avatar-barra"></span>
            <span class="barra-utilizador-texto">
              <strong id="nome-barra"></strong>
              <small>Ver perfil</small>
            </span>
          </button>
          <button type="button" class="btn-icone btn-sair" id="btn-sair-barra" title="Terminar sessão" aria-label="Terminar sessão">
            ${icone('logout', 19)}
          </button>
        </div>
      </aside>

      <div class="shell-fundo" id="shell-fundo" hidden></div>

      <div class="shell-conteudo">
        <header class="topo-movel">
          <button type="button" class="btn-icone" id="btn-menu" aria-label="Abrir menu">${icone('menu', 22)}</button>
          <span class="marca-movel">${logotipo(24)}<span class="marca-texto">Chess<span class="marca-roxo">Hub</span></span></span>
          <button type="button" class="btn-icone btn-topo-chat" id="btn-chat-movel" aria-label="Chat Geral">
            ${icone('message', 20)}
            <span class="selo-contagem" data-selo="chat" hidden></span>
          </button>
        </header>

        <div class="banner-partida" id="banner-partida" hidden>
          <span class="banner-partida-info">
            <span class="ponto online"></span>
            <strong>Partida em curso</strong>
            <span class="banner-partida-texto">O teu relógio está a contar.</span>
          </span>
          <button type="button" class="btn btn-primario btn-pequeno" id="btn-voltar-jogo">
            ${icone('swords', 15)} Voltar ao jogo
          </button>
        </div>

        <main class="conteudo" id="conteudo" tabindex="-1"></main>
      </div>

      <div class="area-convites" id="area-convites" aria-live="polite"></div>
    </div>`;

  const appShell = app.querySelector('.app-shell');
  const barra = app.querySelector('#barra-lateral');
  const fundo = app.querySelector('#shell-fundo');

  function abrirMenu() {
    barra.classList.add('aberta');
    fundo.hidden = false;
  }
  function fecharMenu() {
    barra.classList.remove('aberta');
    fundo.hidden = true;
  }

  app.querySelector('#btn-menu').addEventListener('click', () => {
    if (barra.classList.contains('aberta')) fecharMenu();
    else abrirMenu();
  });
  fundo.addEventListener('click', fecharMenu);
  app.querySelector('#btn-chat-movel').addEventListener('click', () => irPara('chat'));

  // Cliques na barra lateral, no botão de terminar sessão e no aviso de partida.
  appShell.addEventListener('click', async (evento) => {
    const itemRota = evento.target.closest('[data-rota]');
    if (itemRota) {
      const destino = itemRota.dataset.rota;
      fecharMenu();
      if (estado.telaAtual.nome !== destino) irPara(destino);
      return;
    }

    if (evento.target.closest('#btn-sair-barra')) {
      fecharMenu();
      const confirmado = await confirmar({
        titulo: 'Terminar sessão',
        texto: 'Queres mesmo terminar sessão neste dispositivo?',
        textoConfirmar: 'Terminar sessão',
        textoCancelar: 'Ficar',
      });
      if (confirmado) terminarSessao();
      return;
    }

    if (evento.target.closest('#btn-voltar-jogo')) {
      if (estado.partidaEmCursoId) irPara('jogo', { partidaId: estado.partidaEmCursoId });
    }
  });

  appShell.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Enter' && evento.key !== ' ') return;
    const marca = evento.target.closest('.marca[data-rota]');
    if (marca) {
      evento.preventDefault();
      if (estado.telaAtual.nome !== 'inicio') irPara('inicio');
    }
  });

  // Respostas aos convites de jogo (cartões no canto inferior direito).
  app.querySelector('#area-convites').addEventListener('click', async (evento) => {
    const botao = evento.target.closest('[data-resposta-convite]');
    if (!botao || botao.disabled) return;

    const cartao = botao.closest('[data-convite]');
    const conviteId = cartao?.dataset.convite;
    if (!conviteId) return;

    const aceitar = botao.dataset.respostaConvite === 'aceitar';
    cartao.querySelectorAll('button').forEach((b) => (b.disabled = true));

    const resposta = await emitir('desafio:responder', { conviteId, aceitar });
    estado.convites = estado.convites.filter((convite) => convite.id !== conviteId);
    renderizarConvites();

    if (!resposta.ok) {
      mostrarToast(resposta.erro || 'Este convite já não está disponível.', 'erro');
    } else if (!aceitar) {
      mostrarToast('Convite recusado.', 'info');
    }
  });

  atualizarAvatar();
  atualizarSelo('pedidos', estado.pedidosRecebidos);
  atualizarSelo('chat', estado.naoLidasChat);
  renderizarConvites();
}

function atualizarAvatar() {
  const usuario = estado.usuario;
  const alvo = document.getElementById('avatar-barra');
  if (!usuario || !alvo) return;
  alvo.innerHTML = avatar(usuario, 'md');
  const nome = document.getElementById('nome-barra');
  if (nome) nome.textContent = usuario.nome;
}

function atualizarSelo(nome, quantidade) {
  document.querySelectorAll(`[data-selo="${nome}"]`).forEach((elemento) => {
    elemento.hidden = quantidade <= 0;
    elemento.textContent = quantidade > 99 ? '99+' : String(quantidade);
  });
}

function atualizarBannerPartida() {
  const banner = document.getElementById('banner-partida');
  if (!banner) return;
  const naPartida =
    estado.telaAtual.nome === 'jogo' &&
    estado.telaAtual.params.partidaId === estado.partidaEmCursoId;
  banner.hidden = !estado.partidaEmCursoId || naPartida;
}

function marcarNavegacao(navegacao) {
  document.querySelectorAll('.nav-item').forEach((item) => {
    item.classList.toggle('ativa', item.dataset.rota === navegacao);
  });
}

function renderizarConvites() {
  const area = document.getElementById('area-convites');
  if (!area) return;

  area.innerHTML = estado.convites
    .map((convite) => {
      const origem = convite.tipo === 'torneio' ? 'torneio' : 'amigo';
      const descricao =
        origem === 'torneio'
          ? `desafiou-te para uma partida do campeonato <strong>${escapar(convite.torneioNome || '')}</strong>${convite.faseNome ? ` (${escapar(convite.faseNome)})` : ''}.`
          : 'desafiou-te para uma partida de xadrez.';
      return `
        <div class="convite-card" data-convite="${escapar(convite.id)}">
          <div class="convite-topo">
            ${avatar(convite.de, 'md')}
            <div class="convite-texto">
              <strong>${escapar(convite.de?.nome || 'Jogador')}</strong>
              <span>${descricao}</span>
            </div>
          </div>
          <div class="convite-acoes">
            <button type="button" class="btn btn-secundario btn-pequeno" data-resposta-convite="recusar">Recusar</button>
            <button type="button" class="btn btn-primario btn-pequeno" data-resposta-convite="aceitar">
              ${icone('play', 14)} Aceitar
            </button>
          </div>
        </div>`;
    })
    .join('');
}

// ------------------------------------------------------------
//  Contadores (pedidos de amizade, mensagens não lidas)
// ------------------------------------------------------------

async function atualizarContadores() {
  atualizarSelo('chat', estado.naoLidasChat);
  if (!estado.usuario) return;

  const pedido = ++contadoresEmCurso;
  try {
    const dados = await requisitar('/api/amigos/pendentes');
    if (pedido !== contadoresEmCurso) return;
    estado.pedidosRecebidos = (dados.recebidos || []).length;
    atualizarSelo('pedidos', estado.pedidosRecebidos);
  } catch (erro) {
    if (erro?.status === 401) tratarSessaoExpirada();
  }
}

// ------------------------------------------------------------
//  Navegação entre vistas
// ------------------------------------------------------------

function limparLigacoesDaTela() {
  try {
    estado.aoSairDaTela?.();
  } catch (erro) {
    console.error('Erro ao fechar a vista anterior:', erro);
  }
  estado.aoPresenca = null;
  estado.aoEstadoPartida = null;
  estado.aoNovaMensagemGeral = null;
  estado.aoAtualizarTorneios = null;
  estado.aoAtualizarAmigos = null;
  estado.aoAtualizarConvites = null;
  estado.aoSairDaTela = null;
}

function mostrarErroDaPagina(conteudo, erro, tentarOutraVez) {
  conteudo.innerHTML = `
    <section class="cartao">
      ${htmlVazio(
        'info',
        'Não foi possível abrir esta página',
        erro?.message || 'Ocorreu um erro inesperado.',
        `<button type="button" class="btn btn-primario" id="btn-tentar-outra-vez">${icone('refresh', 16)} Tentar novamente</button>`
      )}
    </section>`;
  conteudo.querySelector('#btn-tentar-outra-vez')?.addEventListener('click', tentarOutraVez);
}

function irPara(nome, params = {}) {
  if (!estado.usuario) return;

  if (!TELAS[nome]) {
    nome = 'inicio';
    params = {};
  }
  const tela = TELAS[nome];

  limparLigacoesDaTela();
  fecharModal();

  estado.telaAtual = { nome, params };
  if (nome === 'chat') {
    estado.naoLidasChat = 0;
    atualizarSelo('chat', 0);
  }

  marcarNavegacao(tela.navegacao);
  atualizarBannerPartida();
  document.getElementById('barra-lateral')?.classList.remove('aberta');
  const fundo = document.getElementById('shell-fundo');
  if (fundo) fundo.hidden = true;

  document.title = `${tela.titulo} · ChessHub`;

  const conteudo = document.getElementById('conteudo');
  if (!conteudo) return;

  // Cada navegação recebe um elemento novo. Se uma vista antiga demorar a
  // carregar e terminar depois, só consegue alterar o elemento antigo (que já
  // não está no ecrã), nunca a vista atual.
  const raiz = document.createElement('div');
  raiz.className = 'pagina';
  conteudo.replaceChildren(raiz);
  conteudo.onclick = null;
  conteudo.onkeydown = null;
  window.scrollTo(0, 0);

  const navegacao = ++numeroDaNavegacao;

  const helpers = {
    irPara,
    recarregar: () => irPara(nome, params),
    atualizarContadores,
    atualizarAvatar,
    sair: terminarSessao,
  };

  Promise.resolve()
    .then(() => tela.montar(raiz, helpers, params))
    .catch((erro) => {
      if (navegacao !== numeroDaNavegacao) return;
      if (erro?.status === 401) {
        tratarSessaoExpirada();
        return;
      }
      console.error('Erro ao abrir a página:', erro);
      mostrarErroDaPagina(conteudo, erro, () => irPara(nome, params));
    });
}

// ------------------------------------------------------------
//  Socket.IO: eventos em tempo real
// ------------------------------------------------------------

function desligarSocket() {
  const socket = estado.socket;
  estado.socket = null;
  if (!socket) return;
  try {
    socket.removeAllListeners();
    socket.disconnect();
  } catch (erro) {
    console.error('Erro ao desligar o socket:', erro);
  }
}

function apagarConvitesEnviados(tipo, dados) {
  if (tipo === 'amigo') {
    estado.convitesAmizadeEnviados.delete(Number(dados.porId));
  } else if (tipo === 'torneio') {
    estado.convitesTorneioEnviados.delete(Number(dados.partidaTorneioId));
  }
  estado.aoAtualizarConvites?.();
}

function ligarSocket() {
  desligarSocket();
  if (typeof io !== 'function') {
    console.error('O Socket.IO não foi carregado.');
    return;
  }

  const socket = io({ withCredentials: true });
  estado.socket = socket;
  let jaLigouAntes = false;

  socket.on('connect', () => {
    // Ao (re)ligar, o servidor já não tem convites pendentes nossos: os que
    // existissem antes de uma queda de ligação foram cancelados. Limpamos o
    // estado local para não deixar cartões ou botões presos.
    estado.convites = [];
    estado.convitesAmizadeEnviados = new Set();
    estado.convitesTorneioEnviados = new Set();
    renderizarConvites();
    estado.aoAtualizarConvites?.();

    // Se a ligação caiu e voltou estando numa partida, pedimos o estado atual.
    if (jaLigouAntes && estado.telaAtual.nome === 'jogo') {
      irPara('jogo', estado.telaAtual.params);
    }
    jaLigouAntes = true;
  });

  socket.on('connect_error', (erro) => {
    if (erro?.message === 'sessao_invalida') {
      tratarSessaoExpirada();
    }
  });

  socket.on('disconnect', (motivo) => {
    if (motivo === 'io server disconnect' && estado.usuario) {
      // O servidor fechou a ligação (por exemplo, sessão terminada noutro lado).
      requisitar('/api/autenticacao/eu')
        .then(() => {
          if (estado.usuario) ligarSocket();
        })
        .catch((erro) => {
          if (erro?.status === 401) tratarSessaoExpirada();
        });
    }
  });

  // --- Presença (quem está online) ---
  socket.on('presenca', (dados) => {
    estado.online = new Set(dados?.ids || []);
    // Se um amigo que tínhamos desafiado ficou offline, o convite já não está válido.
    for (const id of [...estado.convitesAmizadeEnviados]) {
      if (!estado.online.has(id)) estado.convitesAmizadeEnviados.delete(id);
    }
    estado.aoPresenca?.();
    estado.aoAtualizarConvites?.();
  });

  // --- Amizades ---
  socket.on('amigos:atualizar', () => {
    atualizarContadores();
    estado.aoAtualizarAmigos?.();
  });

  socket.on('pedido:novo', (dados) => {
    const nome = dados?.de?.nome || 'Um utilizador';
    mostrarToast(`${nome} enviou-te um pedido de amizade.`, 'info');
    atualizarContadores();
    estado.aoAtualizarAmigos?.();
  });

  socket.on('pedido:aceite', (dados) => {
    const nome = dados?.por?.nome || 'O teu amigo';
    mostrarToast(`${nome} aceitou o teu pedido. Já são amigos!`, 'sucesso');
    atualizarContadores();
    estado.aoAtualizarAmigos?.();
  });

  // --- Chat Geral ---
  socket.on('chat_geral:nova', (mensagem) => {
    if (!mensagem) return;
    if (estado.telaAtual.nome === 'chat') {
      estado.aoNovaMensagemGeral?.(mensagem);
      return;
    }
    if (mensagem.usuario?.id !== estado.usuario?.id) {
      estado.naoLidasChat++;
      atualizarSelo('chat', estado.naoLidasChat);
    }
  });

  // --- Convites para jogar ---
  socket.on('desafio:recebido', (dados) => {
    const convite = dados?.convite;
    if (!convite?.id) return;
    if (!estado.convites.some((c) => c.id === convite.id)) {
      estado.convites.push(convite);
    }
    renderizarConvites();

    const quem = convite.de?.nome || 'Um jogador';
    const texto =
      convite.tipo === 'torneio'
        ? `${quem} desafiou-te para uma partida do campeonato "${convite.torneioNome || ''}".`
        : `${quem} desafiou-te para uma partida de xadrez.`;
    mostrarToast(texto, 'info');
  });

  socket.on('desafio:retirado', (dados) => {
    estado.convites = estado.convites.filter((convite) => convite.id !== dados?.conviteId);
    renderizarConvites();
  });

  socket.on('desafio:recusado', (dados) => {
    apagarConvitesEnviados(dados?.tipo, dados || {});
    const quem = dados?.porNome || 'O jogador';
    if (dados?.offline || dados?.ocupado) {
      mostrarToast(`${quem} já não está disponível. O convite foi cancelado.`, 'info');
    } else {
      mostrarToast(`${quem} recusou o teu convite para jogar.`, 'info');
    }
  });

  // O nosso convite foi aceite: a partida já vai começar, por isso basta
  // limpar o botão "Convite enviado" (sem toast, para não tapar o tabuleiro).
  socket.on('desafio:aceite', (dados) => {
    apagarConvitesEnviados(dados?.tipo, dados || {});
  });

  // Um convite nosso foi cancelado sem culpa do destinatário (por exemplo,
  // começámos outra partida). Limpamos o botão sem mostrar aviso.
  socket.on('desafio:limpar', (dados) => {
    apagarConvitesEnviados(dados?.tipo, dados || {});
  });

  // --- Partidas ---
  socket.on('partida:iniciada', (dados) => {
    const partidaId = dados?.partidaId;
    if (!partidaId) return;

    estado.partidaEmCursoId = partidaId;
    estado.convites = [];
    renderizarConvites();
    estado.aoAtualizarConvites?.();
    atualizarBannerPartida();

    if (!(estado.telaAtual.nome === 'jogo' && estado.telaAtual.params.partidaId === partidaId)) {
      irPara('jogo', { partidaId });
    }
  });

  socket.on('partida:estado', (dados) => {
    const nova = dados;
    if (!nova?.id) return;

    estado.ultimaPartida = nova;

    if (nova.estado === 'terminada') {
      if (estado.partidaEmCursoId === nova.id) {
        estado.partidaEmCursoId = null;
        atualizarBannerPartida();
      }
      // Se a partida acabou e o jogador está noutra página, avisamos.
      const naPartida =
        estado.telaAtual.nome === 'jogo' && estado.telaAtual.params.partidaId === nova.id;
      if (!naPartida) {
        const venceu = nova.resultado?.vencedorId === estado.usuario?.id;
        const empate = nova.resultado?.vencedorId == null;
        mostrarToast(
          (empate ? 'Empate' : venceu ? 'Vitória' : 'Derrota') +
            ' — ' +
            (nova.resultado?.texto || 'A partida terminou.'),
          empate ? 'info' : venceu ? 'sucesso' : 'erro'
        );
      }
    } else if (estado.partidaEmCursoId !== nova.id) {
      estado.partidaEmCursoId = nova.id;
      atualizarBannerPartida();
    }

    if (estado.telaAtual.nome === 'jogo' && estado.telaAtual.params.partidaId === nova.id) {
      estado.aoEstadoPartida?.(nova);
    }
  });

  // --- Campeonatos ---
  socket.on('torneios:atualizar', () => {
    estado.aoAtualizarTorneios?.();
  });

  // --- Sessão terminada noutro separador ---
  socket.on('sessao:terminada', () => {
    tratarSessaoExpirada();
  });
}

// ------------------------------------------------------------
//  Entrar / terminar sessão
// ------------------------------------------------------------

function entrar(usuario) {
  estado.usuario = usuario;
  estado.online = new Set();
  estado.pedidosRecebidos = 0;
  estado.naoLidasChat = 0;
  estado.telaAtual = { nome: null, params: {} };
  estado.ultimaPartida = null;
  estado.partidaEmCursoId = null;
  estado.convites = [];
  estado.convitesAmizadeEnviados = new Set();
  estado.convitesTorneioEnviados = new Set();

  ligarSocket();
  montarShell();
  atualizarContadores();
  irPara('inicio');

  const boasVindas = sessionStorage.getItem('chesshub:boasVindas');
  if (boasVindas) {
    sessionStorage.removeItem('chesshub:boasVindas');
    mostrarToast(boasVindas, 'sucesso');
  }
}

async function terminarSessao(mensagem = null) {
  if (aTerminarSessao) return;
  aTerminarSessao = true;

  const tinhaSessao = Boolean(estado.usuario);

  limparLigacoesDaTela();
  fecharModal();
  desligarSocket();
  numeroDaNavegacao++;

  estado.usuario = null;
  estado.online = new Set();
  estado.pedidosRecebidos = 0;
  estado.naoLidasChat = 0;
  estado.telaAtual = { nome: null, params: {} };
  estado.ultimaPartida = null;
  estado.partidaEmCursoId = null;
  estado.convites = [];
  estado.convitesAmizadeEnviados = new Set();
  estado.convitesTorneioEnviados = new Set();

  if (tinhaSessao) {
    try {
      await requisitar('/api/autenticacao/sair', 'POST');
    } catch {
      // Se o pedido falhar, a sessão local já foi limpa de qualquer forma.
    }
  }

  document.title = 'ChessHub — Xadrez e chat em tempo real';
  mostrarAutenticacao();
  if (mensagem) mostrarToast(mensagem, 'info');

  aTerminarSessao = false;
}

function tratarSessaoExpirada() {
  if (!estado.usuario) return;
  terminarSessao('A tua sessão terminou. Inicia sessão novamente.');
}

// ------------------------------------------------------------
//  Arranque
// ------------------------------------------------------------

// Liga as funções partilhadas (usadas, por exemplo, pelo ecrã de autenticação).
contexto.irPara = irPara;
contexto.entrar = entrar;
contexto.sair = terminarSessao;
contexto.atualizarContadores = atualizarContadores;
contexto.atualizarAvatar = atualizarAvatar;

async function arrancar() {
  try {
    const dados = await requisitar('/api/autenticacao/eu');
    if (dados?.usuario) {
      entrar(dados.usuario);
    } else {
      mostrarAutenticacao();
    }
  } catch (erro) {
    mostrarAutenticacao();
    if (erro?.status !== 401) {
      mostrarToast(erro?.message || 'Não foi possível ligar ao servidor.', 'erro');
    }
  }
}

arrancar();
