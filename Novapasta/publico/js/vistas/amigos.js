// ============================================================
//  amigos.js - Lista de amigos emparelhados e desafios
// ============================================================
import { requisitar } from '../api.js';
import { estado, aindaNaTela } from '../contexto.js';
import { icone } from '../icones.js';
import { avatar, carregando, escapar, htmlVazio } from '../componentes.js';
import { atualizarBotoesDeDesafio, desafiarAmigo } from '../desafios.js';

export async function montarAmigos(container, ctx) {
  container.innerHTML = carregando('A carregar os teus amigos...');

  const { amigos } = await requisitar('/api/amigos');
  if (!aindaNaTela(container)) return;

  let filtro = '';
  let selecionadoId =
    (amigos.find((amigo) => estado.online.has(amigo.id)) || amigos[0])?.id ?? null;

  function htmlCartaoAmigo(amigo) {
    const online = estado.online.has(amigo.id);
    return `
      <div class="amigo-card ${amigo.id === selecionadoId ? 'selecionado' : ''}"
           data-amigo="${amigo.id}" data-nome="${escapar(amigo.nome.toLowerCase())}"
           role="button" tabindex="0">
        ${avatar(amigo, 'md')}
        <div class="amigo-card-info">
          <strong>${escapar(amigo.nome)}</strong>
          <span class="estado-texto" data-estado-id="${amigo.id}">
            <i class="ponto ${online ? 'online' : ''}"></i> ${online ? 'Online' : 'Offline'}
          </span>
        </div>
        <button type="button" class="btn btn-primario btn-pequeno" data-desafiar="${amigo.id}">
          ${icone('play', 14)} <span data-rotulo data-rotulo-padrao="Desafiar">Desafiar</span>
        </button>
      </div>`;
  }

  function htmlDetalhe() {
    const amigo = amigos.find((a) => a.id === selecionadoId);
    if (!amigo) return '';

    const online = estado.online.has(amigo.id);
    return `
      <div class="emparelhar-cabecalho"><h3>Emparelhar com amigo</h3></div>
      <div class="emparelhar-avatar">${avatar(amigo, 'xl')}</div>
      <h2 class="emparelhar-nome">${escapar(amigo.nome)}</h2>
      <p class="estado-texto emparelhar-estado" data-estado-id="${amigo.id}">
        <i class="ponto ${online ? 'online' : ''}"></i> ${online ? 'Online' : 'Offline'}
      </p>
      <button type="button" class="btn btn-primario btn-largo btn-grande" data-jogar-com="${amigo.id}">
        ${icone('play', 18)} <span data-rotulo data-rotulo-padrao="Jogar com ele">Jogar com ele</span>
      </button>
      <p class="texto-ajuda">
        Ao clicar, o teu amigo recebe um convite para aceitar ou recusar.
        Quem desafia joga com as peças brancas.
      </p>`;
  }

  container.innerHTML = `
    <div class="vista-amigos">
      <header class="cabecalho-vista">
        <div>
          <p class="sobretitulo">Amigos</p>
          <h2>Os teus amigos</h2>
          <p class="subtitulo">Escolhe um amigo e desafia-o para uma partida de xadrez.</p>
        </div>
        <button type="button" class="btn btn-primario" data-ir="procurar">
          ${icone('userPlus', 18)} Procurar amigos
        </button>
      </header>

      ${
        amigos.length === 0
          ? `<section class="cartao">
              ${htmlVazio(
                'users',
                'Ainda não tens amigos emparelhados',
                'Procura um amigo pelo nome de utilizador, envia-lhe um pedido de emparelhamento e começa a jogar quando ele aceitar.',
                `<button type="button" class="btn btn-primario" data-ir="procurar">${icone('userPlus', 18)} Procurar amigos</button>`
              )}
            </section>`
          : `<div class="grelha-amigos">
              <section class="cartao painel-lista-amigos">
                <div class="campo-pesquisa">
                  ${icone('search', 18)}
                  <input type="search" id="filtro-amigos" placeholder="Procurar amigos..." value="${escapar(filtro)}" autocomplete="off">
                </div>
                <div id="lista-amigos-itens">
                  ${amigos.map(htmlCartaoAmigo).join('')}
                </div>
                <p class="texto-vazio-filtro" id="sem-resultados-filtro" hidden>
                  Nenhum amigo encontrado com esse nome.
                </p>
              </section>
              <aside class="cartao cartao-emparelhar" id="cartao-emparelhar">
                ${htmlDetalhe()}
              </aside>
            </div>`
      }
    </div>`;

  function aplicarFiltro() {
    const texto = filtro.trim().toLowerCase();
    let visiveis = 0;
    container.querySelectorAll('.amigo-card').forEach((cartao) => {
      const mostrar = !texto || cartao.dataset.nome.includes(texto);
      cartao.hidden = !mostrar;
      if (mostrar) visiveis++;
    });
    const aviso = container.querySelector('#sem-resultados-filtro');
    if (aviso) aviso.hidden = visiveis > 0 || amigos.length === 0;
  }

  function selecionar(id) {
    selecionadoId = id;
    container.querySelectorAll('.amigo-card').forEach((cartao) => {
      cartao.classList.toggle('selecionado', Number(cartao.dataset.amigo) === id);
    });
    const painel = container.querySelector('#cartao-emparelhar');
    if (painel) painel.innerHTML = htmlDetalhe();
    atualizarBotoesDeDesafio(container);
  }

  const entradaFiltro = container.querySelector('#filtro-amigos');
  if (entradaFiltro) {
    entradaFiltro.addEventListener('input', () => {
      filtro = entradaFiltro.value;
      aplicarFiltro();
    });
  }

  const atualizar = () => atualizarBotoesDeDesafio(container);
  estado.aoPresenca = atualizar;
  estado.aoAtualizarConvites = atualizar;
  atualizar();

  container.onclick = (evento) => {
    const ir = evento.target.closest('[data-ir]');
    if (ir) {
      ctx.irPara(ir.dataset.ir);
      return;
    }

    const botaoDesafio = evento.target.closest('[data-desafiar], [data-jogar-com]');
    if (botaoDesafio) {
      evento.stopPropagation();
      if (!botaoDesafio.disabled) {
        desafiarAmigo(Number(botaoDesafio.dataset.desafiar || botaoDesafio.dataset.jogarCom));
      }
      return;
    }

    const cartao = evento.target.closest('.amigo-card');
    if (cartao) selecionar(Number(cartao.dataset.amigo));
  };

  container.onkeydown = (evento) => {
    if (evento.key !== 'Enter' && evento.key !== ' ') return;
    const cartao = evento.target.closest('.amigo-card');
    if (cartao && evento.target === cartao) {
      evento.preventDefault();
      selecionar(Number(cartao.dataset.amigo));
    }
  };
}
