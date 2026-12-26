// ============================================================
//  pedidos.js - Pedidos de amizade recebidos e enviados
// ============================================================
import { requisitar } from '../api.js';
import { estado } from '../contexto.js';
import { icone } from '../icones.js';
import { avatar, carregando, dataCurta, escapar, mostrarToast } from '../componentes.js';

export async function montarPedidos(container, ctx) {
  let recebidos = [];
  let enviados = [];
  let carregado = false;

  container.innerHTML = `
    <div class="vista-pedidos">
      <header class="cabecalho-vista">
        <div>
          <p class="sobretitulo">Amigos</p>
          <h2>Pedidos de amizade</h2>
          <p class="subtitulo">Aceita os pedidos que recebeste ou acompanha os que enviaste.</p>
        </div>
        <button type="button" class="btn btn-secundario btn-pequeno" id="pedidos-atualizar">
          ${icone('refresh', 16)} Atualizar
        </button>
      </header>
      <div id="pedidos-conteudo">${carregando('A carregar os pedidos...')}</div>
    </div>`;

  const area = container.querySelector('#pedidos-conteudo');

  function htmlRecebido(pedido) {
    return `
      <div class="cartao pedido-card" data-pedido="${pedido.id}">
        ${avatar(pedido.usuario, 'md')}
        <div class="pedido-info">
          <strong>${escapar(pedido.usuario.nome)}</strong>
          <span class="pedido-texto">quer emparelhar contigo · ${escapar(dataCurta(pedido.criadoEm))}</span>
        </div>
        <div class="pedido-acoes">
          <button type="button" class="btn btn-secundario btn-pequeno" data-resposta="recusar" data-amizade="${pedido.id}">
            ${icone('x', 15)} Recusar
          </button>
          <button type="button" class="btn btn-primario btn-pequeno" data-resposta="aceitar" data-amizade="${pedido.id}">
            ${icone('check', 15)} Aceitar
          </button>
        </div>
      </div>`;
  }

  function htmlEnviado(pedido) {
    return `
      <div class="cartao pedido-card" data-pedido="${pedido.id}">
        ${avatar(pedido.usuario, 'md')}
        <div class="pedido-info">
          <strong>${escapar(pedido.usuario.nome)}</strong>
          <span class="pedido-texto">pedido enviado · ${escapar(dataCurta(pedido.criadoEm))}</span>
        </div>
        <div class="pedido-acoes">
          <span class="selo selo-roxo">${icone('clock', 14)} Pedido enviado</span>
        </div>
      </div>`;
  }

  function desenhar() {
    const blocoRecebidos = recebidos.length
      ? recebidos.map(htmlRecebido).join('')
      : `<div class="cartao estado-vazio pequeno">
           <span class="estado-vazio-icone">${icone('bell', 26)}</span>
           <h3>Nenhum pedido recebido</h3>
           <p>Quando alguém te enviar um pedido de emparelhamento, aparece aqui.</p>
         </div>`;

    const blocoEnviados = enviados.length
      ? enviados.map(htmlEnviado).join('')
      : `<p class="texto-vazio-enviados">Ainda não tens pedidos enviados à espera de resposta.</p>`;

    area.innerHTML = `
      <section class="secao-pedidos">
        <h3 class="titulo-secao">
          Recebidos
          ${recebidos.length ? `<span class="selo selo-roxo">${recebidos.length}</span>` : ''}
        </h3>
        <div class="lista-pedidos">${blocoRecebidos}</div>
      </section>

      <section class="secao-pedidos">
        <h3 class="titulo-secao">Enviados</h3>
        ${blocoEnviados}
      </section>`;
  }

  async function carregar(mostrarCarregando = true) {
    if (mostrarCarregando) area.innerHTML = carregando('A carregar os pedidos...');
    try {
      const dados = await requisitar('/api/amigos/pendentes');
      recebidos = dados.recebidos || [];
      enviados = dados.enviados || [];
      carregado = true;
      estado.pedidosRecebidos = recebidos.length;
      ctx.atualizarContadores?.();
      desenhar();
    } catch (erro) {
      area.innerHTML = `<div class="cartao estado-vazio pequeno">
        <span class="estado-vazio-icone">${icone('info', 26)}</span>
        <h3>Não foi possível carregar os pedidos</h3>
        <p>${escapar(erro.message)}</p>
      </div>`;
    }
  }

  container.onclick = async (evento) => {
    if (evento.target.closest('#pedidos-atualizar')) {
      carregar();
      return;
    }

    const botao = evento.target.closest('[data-resposta]');
    if (!botao || botao.disabled) return;

    const amizadeId = Number(botao.dataset.amizade);
    const aceitar = botao.dataset.resposta === 'aceitar';
    const cartao = botao.closest('.pedido-card');

    cartao.querySelectorAll('button').forEach((b) => (b.disabled = true));
    botao.innerHTML = '<span class="spinner spinner-pequeno"></span>';

    try {
      const resposta = await requisitar('/api/amigos/responder', 'POST', { amizadeId, aceitar });
      mostrarToast(resposta.mensagem || (aceitar ? 'Pedido aceite. Já são amigos!' : 'Pedido recusado.'), aceitar ? 'sucesso' : 'info');
      await carregar(false);
    } catch (erro) {
      mostrarToast(erro.message, 'erro');
      await carregar(false);
    }
  };

  estado.aoAtualizarAmigos = () => {
    if (carregado) carregar(false);
  };

  await carregar();
}
