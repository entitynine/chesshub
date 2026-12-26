// ============================================================
//  chat.js - Chat Geral (sala única para todos os utilizadores)
// ============================================================
import { requisitar } from '../api.js';
import { estado, emitir, aindaNaTela } from '../contexto.js';
import { icone } from '../icones.js';
import { avatar, carregando, escapar, horaDe, mostrarToast } from '../componentes.js';

function htmlMensagem(mensagem, minha) {
  const usuario = mensagem.usuario || {};
  return `
    <div class="mensagem ${minha ? 'minha' : ''}" data-mensagem="${escapar(mensagem.id)}">
      ${minha ? '' : `<span class="mensagem-avatar">${avatar(usuario, 'sm')}</span>`}
      <div class="mensagem-conteudo">
        ${minha ? '' : `<span class="mensagem-nome">${escapar(usuario.nome || 'Utilizador')}</span>`}
        <div class="mensagem-balao">
          <span class="mensagem-texto">${escapar(mensagem.texto)}</span>
          <span class="mensagem-hora">${escapar(horaDe(mensagem.criadoEm))}</span>
        </div>
      </div>
    </div>`;
}

export async function montarChat(container) {
  const usuario = estado.usuario;

  container.innerHTML = `
    <div class="vista-chat">
      <header class="cabecalho-vista">
        <div>
          <p class="sobretitulo">Comunidade</p>
          <h2>Chat Geral</h2>
          <p class="subtitulo">Conversa com todos os jogadores que estão online.</p>
        </div>
        <span class="selo selo-verde" id="chat-online">
          <i class="ponto online"></i> ${estado.online.size} online
        </span>
      </header>

      <section class="cartao cartao-chat">
        <div class="chat-mensagens" id="chat-geral-mensagens">${carregando('A carregar as mensagens...')}</div>
        <form class="chat-form" id="form-chat-geral" autocomplete="off">
          <input type="text" id="entrada-chat-geral" placeholder="Escreve uma mensagem para todos..."
                 maxlength="500" autocomplete="off" aria-label="Mensagem para o Chat Geral">
          <button type="submit" class="btn btn-primario btn-enviar" id="btn-enviar-chat" title="Enviar">
            ${icone('send', 18)} <span class="so-leitor">Enviar</span>
          </button>
        </form>
      </section>
    </div>`;

  const area = container.querySelector('#chat-geral-mensagens');
  const form = container.querySelector('#form-chat-geral');
  const entrada = container.querySelector('#entrada-chat-geral');
  const botaoEnviar = container.querySelector('#btn-enviar-chat');
  const contadorOnline = container.querySelector('#chat-online');

  function irParaOFim() {
    area.scrollTop = area.scrollHeight;
  }

  function adicionarMensagem(mensagem) {
    // Ignora mensagens repetidas (por exemplo, se a mesma chegar duas vezes).
    if (area.querySelector(`[data-mensagem="${CSS.escape(String(mensagem.id))}"]`)) return;

    const minha = mensagem.usuario?.id === usuario.id;
    const vazio = area.querySelector('.estado-vazio');
    if (vazio) vazio.remove();

    area.insertAdjacentHTML('beforeend', htmlMensagem(mensagem, minha));
    irParaOFim();
  }

  estado.aoNovaMensagemGeral = (mensagem) => {
    adicionarMensagem(mensagem);
  };

  estado.aoPresenca = () => {
    if (contadorOnline) {
      contadorOnline.innerHTML = `<i class="ponto online"></i> ${estado.online.size} online`;
    }
  };

  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const texto = entrada.value.trim();
    if (!texto) {
      entrada.focus();
      return;
    }

    botaoEnviar.disabled = true;
    const resposta = await emitir('chat_geral:mensagem', { texto });
    botaoEnviar.disabled = false;

    if (!resposta.ok) {
      mostrarToast(resposta.erro, 'erro');
      entrada.focus();
      return;
    }

    // A mensagem aparece na lista quando o servidor a envia de volta (chat_geral:nova).
    entrada.value = '';
    entrada.focus();
  });

  function htmlMensagemVazia() {
    return `
      <div class="estado-vazio pequeno">
        <span class="estado-vazio-icone">${icone('message', 26)}</span>
        <h3>Ainda não há mensagens</h3>
        <p>Sê o primeiro a dizer olá à comunidade!</p>
      </div>`;
  }

  try {
    const dados = await requisitar('/api/chat/geral');
    if (!aindaNaTela(container)) return;
    const mensagens = dados.mensagens || [];

    // Durante o pedido podem já ter chegado mensagens em tempo real.
    // As que já estão no ecrã ficam, e as antigas são colocadas antes delas.
    const jaMostradas = new Set(
      Array.from(area.querySelectorAll('[data-mensagem]')).map((elemento) => elemento.dataset.mensagem)
    );
    const emFalta = mensagens.filter((mensagem) => !jaMostradas.has(String(mensagem.id)));

    if (emFalta.length === 0 && jaMostradas.size > 0) {
      // Só chegaram mensagens em tempo real; o ecrã já está completo.
      irParaOFim();
    } else if (mensagens.length === 0) {
      area.innerHTML = htmlMensagemVazia();
    } else {
      const htmlAntigas = emFalta
        .map((mensagem) => htmlMensagem(mensagem, mensagem.usuario?.id === usuario.id))
        .join('');
      const primeiraAtual = area.querySelector('[data-mensagem]');
      if (!primeiraAtual) {
        area.innerHTML = htmlAntigas;
      } else {
        area.querySelector('.carregando')?.remove();
        area.querySelector('.estado-vazio')?.remove();
        primeiraAtual.insertAdjacentHTML('beforebegin', htmlAntigas);
      }
      irParaOFim();
    }
  } catch (erro) {
    if (!aindaNaTela(container)) return;
    if (!area.querySelector('[data-mensagem]')) {
      area.innerHTML = `
        <div class="estado-vazio pequeno">
          <span class="estado-vazio-icone">${icone('info', 26)}</span>
          <h3>Não foi possível carregar as mensagens</h3>
          <p>${escapar(erro.message)}</p>
        </div>`;
    }
  }

  entrada.focus();
}
