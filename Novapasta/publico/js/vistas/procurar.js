// ============================================================
//  procurar.js - Procurar utilizadores e enviar pedidos de amizade
// ============================================================
import { requisitar } from '../api.js';
import { estado } from '../contexto.js';
import { icone } from '../icones.js';
import { avatar, escapar, mostrarToast } from '../componentes.js';

export async function montarProcurar(container, ctx) {
  let resultados = [];
  let consulta = '';
  let procurando = false;

  container.innerHTML = `
    <div class="vista-procurar">
      <header class="cabecalho-vista">
        <div>
          <p class="sobretitulo">Amigos</p>
          <h2>Procurar amigos</h2>
          <p class="subtitulo">Encontra utilizadores pelo nome e emparelha com eles.</p>
        </div>
      </header>

      <form class="cartao formulario-procura" id="form-procura">
        <div class="campo-pesquisa grande">
          ${icone('search', 20)}
          <input type="search" id="entrada-procura" placeholder="Nome de utilizador do teu amigo..."
                 maxlength="20" autocomplete="off" spellcheck="false" autocapitalize="none" enterkeyhint="search">
          <button type="submit" class="btn btn-primario" id="btn-procurar">Procurar</button>
        </div>
        <p class="texto-ajuda">
          ${icone('info', 16)}
          Escreve o nome (ou parte do nome) e carrega em <strong>Procurar</strong>.
          Depois carrega em <strong>Emparelhar</strong> para enviares o pedido de amizade.
        </p>
      </form>

      <div id="resultados-procura" class="lista-resultados"></div>
    </div>`;

  const form = container.querySelector('#form-procura');
  const entrada = container.querySelector('#entrada-procura');
  const botaoProcurar = container.querySelector('#btn-procurar');
  const area = container.querySelector('#resultados-procura');

  function htmlBotao(utilizador) {
    switch (utilizador.relacao) {
      case 'enviado':
        return `<button type="button" class="btn btn-pequeno btn-desativado" disabled>${icone('check', 15)} Pedido enviado</button>`;
      case 'recebido':
        return `<button type="button" class="btn btn-primario btn-pequeno" data-acao="aceitar" data-usuario="${utilizador.id}" data-amizade="${utilizador.amizadeId}">${icone('check', 15)} Aceitar pedido</button>`;
      case 'amigo':
        return `<span class="selo selo-verde">${icone('users', 14)} Já são amigos</span>`;
      default:
        return `<button type="button" class="btn btn-primario btn-pequeno" data-acao="pedir" data-usuario="${utilizador.id}">${icone('userPlus', 15)} Emparelhar</button>`;
    }
  }

  function htmlResultado(utilizador) {
    const online = estado.online.has(utilizador.id);
    return `
      <div class="cartao resultado-card" data-resultado="${utilizador.id}">
        ${avatar(utilizador, 'md')}
        <div class="resultado-info">
          <strong>${escapar(utilizador.nome)}</strong>
          <span class="estado-texto">
            <i class="ponto ${online ? 'online' : ''}"></i> ${online ? 'Online' : 'Offline'}
          </span>
        </div>
        <div class="resultado-acao">${htmlBotao(utilizador)}</div>
      </div>`;
  }

  function desenhar() {
    if (!consulta) {
      area.innerHTML = `
        <div class="estado-vazio pequeno">
          <span class="estado-vazio-icone">${icone('search', 26)}</span>
          <h3>Encontra os teus amigos</h3>
          <p>Escreve o nome de utilizador de um amigo para começares a emparelhar.</p>
        </div>`;
      return;
    }

    if (procurando) {
      area.innerHTML = '<div class="carregando"><span class="spinner"></span><p>A procurar...</p></div>';
      return;
    }

    if (resultados.length === 0) {
      area.innerHTML = `
        <div class="cartao estado-vazio pequeno">
          <span class="estado-vazio-icone">${icone('users', 26)}</span>
          <h3>Nenhum utilizador encontrado</h3>
          <p>Não encontrámos ninguém com o nome "<strong>${escapar(consulta)}</strong>".
          Confirma se o nome está correto (também podes procurar só por parte do nome).</p>
        </div>`;
      return;
    }

    const contagem =
      resultados.length === 1
        ? `1 utilizador encontrado para "<strong>${escapar(consulta)}</strong>"`
        : `${resultados.length} utilizadores encontrados para "<strong>${escapar(consulta)}</strong>"`;

    area.innerHTML = `<p class="resultado-contagem">${contagem}</p>` + resultados.map(htmlResultado).join('');
  }

  async function buscar(texto) {
    consulta = texto.trim();
    if (!consulta) {
      resultados = [];
      desenhar();
      entrada.focus();
      return;
    }

    procurando = true;
    botaoProcurar.disabled = true;
    desenhar();

    try {
      const dados = await requisitar('/api/amigos/procurar?q=' + encodeURIComponent(consulta));
      resultados = dados.resultados || [];
    } catch (erro) {
      resultados = [];
      mostrarToast(erro.message, 'erro');
    }

    procurando = false;
    botaoProcurar.disabled = false;
    desenhar();
  }

  function atualizarPresenca() {
    resultados.forEach((utilizador) => {
      const elemento = area.querySelector(`[data-resultado="${utilizador.id}"] .estado-texto`);
      if (!elemento) return;
      const online = estado.online.has(utilizador.id);
      elemento.innerHTML = `<i class="ponto ${online ? 'online' : ''}"></i> ${online ? 'Online' : 'Offline'}`;
    });
  }

  form.addEventListener('submit', (evento) => {
    evento.preventDefault();
    buscar(entrada.value);
  });

  area.onclick = async (evento) => {
    const botao = evento.target.closest('[data-acao]');
    if (!botao || botao.disabled) return;

    const acao = botao.dataset.acao;
    const usuarioId = Number(botao.dataset.usuario);
    const alvo = resultados.find((u) => u.id === usuarioId);
    botao.disabled = true;

    try {
      if (acao === 'pedir') {
        await requisitar('/api/amigos/pedir', 'POST', { usuarioId });
        if (alvo) alvo.relacao = 'enviado';
        mostrarToast('Pedido de emparelhamento enviado.', 'sucesso');
      } else if (acao === 'aceitar') {
        const amizadeId = Number(botao.dataset.amizade);
        await requisitar('/api/amigos/responder', 'POST', { amizadeId, aceitar: true });
        if (alvo) {
          alvo.relacao = 'amigo';
          alvo.amizadeId = null;
        }
        mostrarToast('Pedido aceite. Já são amigos!', 'sucesso');
      }
      ctx.atualizarContadores?.();
      desenhar();
    } catch (erro) {
      mostrarToast(erro.message, 'erro');
      if (erro.status === 409 || erro.status === 404 || erro.status === 403) {
        await buscar(consulta);
      } else {
        desenhar();
      }
    }
  };

  estado.aoPresenca = atualizarPresenca;
  estado.aoAtualizarAmigos = () => {
    if (consulta) buscar(consulta);
  };

  desenhar();
  entrada.focus();
}
