// ============================================================
//  desafios.js - Enviar convites para jogar com amigos
// ============================================================
import { estado, emitir } from './contexto.js';
import { mostrarToast } from './componentes.js';

// Pede ao servidor para desafiar um amigo. O amigo recebe um convite
// para aceitar ou recusar.
export async function desafiarAmigo(usuarioId) {
  if (!estado.online.has(usuarioId)) {
    mostrarToast('Este amigo não está online neste momento.', 'info');
    return;
  }
  if (estado.convitesAmizadeEnviados.has(usuarioId)) return;

  estado.convitesAmizadeEnviados.add(usuarioId);
  estado.aoAtualizarConvites?.();

  const resposta = await emitir('amigo:desafiar', { usuarioId });
  if (!resposta.ok) {
    estado.convitesAmizadeEnviados.delete(usuarioId);
    estado.aoAtualizarConvites?.();
    mostrarToast(resposta.erro, 'erro');
  } else {
    mostrarToast(resposta.mensagem || 'Convite enviado. Aguarda a resposta.', 'sucesso');
  }
}

// Atualiza todos os botões de desafio e estados Online/Offline visíveis.
// Funciona com botões [data-desafiar="ID"] e [data-jogar-com="ID"].
export function atualizarBotoesDeDesafio(container) {
  container.querySelectorAll('[data-desafiar], [data-jogar-com]').forEach((botao) => {
    const id = Number(botao.dataset.desafiar || botao.dataset.jogarCom);
    const online = estado.online.has(id);
    const pendente = estado.convitesAmizadeEnviados.has(id);

    botao.disabled = !online || pendente;
    botao.classList.toggle('btn-desativado', !online || pendente);
    botao.title = !online
      ? 'Este amigo está offline'
      : pendente
        ? 'Convite enviado — aguardando resposta'
        : 'Desafiar para jogar';

    const rotulo = botao.querySelector('[data-rotulo]');
    if (rotulo) {
      rotulo.textContent = pendente ? 'Convite enviado' : rotulo.dataset.rotuloPadrao || 'Desafiar';
    }
  });

  container.querySelectorAll('[data-estado-id]').forEach((elemento) => {
    const id = Number(elemento.dataset.estadoId);
    const online = estado.online.has(id);
    elemento.innerHTML = `<i class="ponto ${online ? 'online' : ''}"></i> ${online ? 'Online' : 'Offline'}`;
  });
}
