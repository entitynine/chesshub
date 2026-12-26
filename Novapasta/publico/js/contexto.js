// ============================================================
//  contexto.js - Estado partilhado e ligação ao Socket.IO
// ============================================================

export const estado = {
  usuario: null,
  socket: null,
  online: new Set(),

  pedidosRecebidos: 0,
  naoLidasChat: 0,

  telaAtual: { nome: null, params: {} },
  ultimaPartida: null,
  partidaEmCursoId: null,

  convites: [], // convites de jogo à espera de resposta
  convitesAmizadeEnviados: new Set(),
  convitesTorneioEnviados: new Set(),

  // Funções que a tela atual pode registar para reagir a eventos em tempo real.
  aoPresenca: null,
  aoEstadoPartida: null,
  aoNovaMensagemGeral: null,
  aoAtualizarTorneios: null,
  aoAtualizarConvites: null,
  aoAtualizarAmigos: null,
  aoSairDaTela: null,
};

// Funções fornecidas pelo app.js às telas.
export const contexto = {
  irPara: () => {},
  recarregar: () => {},
  entrar: () => {},
  sair: () => {},
  atualizarContadores: () => {},
  atualizarAvatar: () => {},
};

// Diz se o elemento de uma vista ainda está no ecrã.
// Serve para ignorar respostas do servidor que chegam depois de o utilizador
// já ter mudado de página.
export function aindaNaTela(elemento) {
  return Boolean(elemento && elemento.isConnected);
}

// Envia um evento pelo Socket.IO e espera uma resposta (ack).
export function emitir(evento, dados = {}) {
  return new Promise((resolve) => {
    const socket = estado.socket;
    if (!socket || !socket.connected) {
      resolve({ ok: false, erro: 'Sem ligação ao servidor. Tenta novamente.' });
      return;
    }

    let terminado = false;
    const temporizador = setTimeout(() => {
      if (terminado) return;
      terminado = true;
      resolve({ ok: false, erro: 'O servidor demorou a responder. Tenta novamente.' });
    }, 8000);

    socket.emit(evento, dados, (resposta) => {
      if (terminado) return;
      terminado = true;
      clearTimeout(temporizador);
      resolve(resposta || { ok: false, erro: 'Resposta inválida do servidor.' });
    });
  });
}
