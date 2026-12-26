// ============================================================
//  competicoes.js - Lista de campeonatos e criação de um novo
// ============================================================
import { requisitar } from '../api.js';
import { estado } from '../contexto.js';
import { icone } from '../icones.js';
import {
  abrirModal,
  carregando,
  CLASSES_ESTADO_TORNEIO,
  escapar,
  fecharModal,
  htmlVazio,
  mostrarToast,
  ROTULOS_ESTADO_TORNEIO,
  ROTULOS_FORMATO,
} from '../componentes.js';

const ORDEM_ESTADO = { em_andamento: 0, pausado: 1, inscricoes: 2 };

function textoDaDica(tamanho, formato) {
  if (formato === 'grupos') {
    const grupos = tamanho / 4;
    const eliminacao =
      tamanho === 8 ? 'semifinais e final' : tamanho === 16 ? 'quartas, semifinais e final' : 'oitavas, quartas, semifinais e final';
    const totalJogos = grupos * 6 + (2 * grupos - 1);
    return `${grupos} grupos de 4 jogadores. Os 2 melhores de cada grupo passam às eliminatórias (${eliminacao}). Total: ${totalJogos} jogos.`;
  }
  const fases =
    tamanho === 8 ? 'quartas de final, semifinais e final' : tamanho === 16 ? 'oitavas, quartas, semifinais e final' : '16 avos, oitavas, quartas, semifinais e final';
  return `Eliminação direta: ${fases}. Quem perde fica eliminado. Total: ${tamanho - 1} jogos.`;
}

export async function montarCompeticoes(container, ctx) {
  let torneios = [];
  let carregado = false;

  container.innerHTML = `
    <div class="vista-competicoes">
      <header class="cabecalho-vista">
        <div>
          <p class="sobretitulo">Competições</p>
          <h2>Campeonatos</h2>
          <p class="subtitulo">Campeonatos com inscrições abertas, em andamento ou em pausa.</p>
        </div>
        <button type="button" class="btn btn-primario" id="btn-novo-torneio">
          ${icone('plus', 18)} Criar campeonato
        </button>
      </header>
      <div id="lista-torneios">${carregando('A carregar os campeonatos...')}</div>
    </div>`;

  const area = container.querySelector('#lista-torneios');

  function htmlTorneio(torneio) {
    const total = Number(torneio.totalParticipantes) || 0;
    const percentagem = Math.min(100, Math.round((total / torneio.tamanho) * 100));
    const podeInscrever = torneio.estado === 'inscricoes' && !torneio.inscrito;
    return `
      <article class="cartao torneio-card" data-torneio="${torneio.id}">
        <header class="torneio-card-topo">
          <span class="torneio-icone">${icone('trophy', 22)}</span>
          <span class="selo ${CLASSES_ESTADO_TORNEIO[torneio.estado] || 'selo-cinza'}">
            ${escapar(ROTULOS_ESTADO_TORNEIO[torneio.estado] || torneio.estado)}
          </span>
        </header>
        <h3 class="torneio-nome">${escapar(torneio.nome)}</h3>
        <p class="torneio-formato">
          ${icone(torneio.formato === 'grupos' ? 'list' : 'swords', 15)}
          ${escapar(ROTULOS_FORMATO[torneio.formato] || torneio.formato)} · ${torneio.tamanho} participantes
        </p>
        <div class="torneio-progresso">
          <div class="barra-progresso"><span style="width:${percentagem}%"></span></div>
          <span class="torneio-contagem">${total}/${torneio.tamanho} inscritos</span>
        </div>
        <footer class="torneio-card-rodape">
          <span class="torneio-criador">por <strong>${escapar(torneio.criadorNome)}</strong></span>
          <div class="torneio-card-acoes">
            ${podeInscrever ? `<button type="button" class="btn btn-secundario btn-pequeno" data-inscrever="${torneio.id}">${icone('plus', 15)} Inscrever-me</button>` : ''}
            ${torneio.inscrito && torneio.estado === 'inscricoes' ? `<span class="selo selo-verde">${icone('check', 14)} Inscrito</span>` : ''}
            <button type="button" class="btn btn-primario btn-pequeno" data-abrir="${torneio.id}">
              Ver campeonato ${icone('chevronRight', 15)}
            </button>
          </div>
        </footer>
      </article>`;
  }

  function desenhar() {
    if (torneios.length === 0) {
      area.innerHTML = `<section class="cartao">
        ${htmlVazio(
          'trophy',
          'Ainda não há campeonatos',
          'Cria o primeiro campeonato, escolhe 8, 16 ou 32 participantes e convida os teus amigos a inscreverem-se. Quando as inscrições encherem, o campeonato começa automaticamente.',
          `<button type="button" class="btn btn-primario" data-novo-torneio-vazio>${icone('plus', 18)} Criar campeonato</button>`
        )}
      </section>`;
      return;
    }

    const ordenados = [...torneios].sort(
      (a, b) =>
        (ORDEM_ESTADO[a.estado] ?? 9) - (ORDEM_ESTADO[b.estado] ?? 9) ||
        String(b.criadoEm).localeCompare(String(a.criadoEm))
    );

    area.innerHTML = `
      <p class="nota-lista">
        ${icone('info', 15)} Os campeonatos finalizados deixam de aparecer nesta lista.
      </p>
      <div class="grelha-torneios">${ordenados.map(htmlTorneio).join('')}</div>`;
  }

  async function carregar(mostrarCarregando = true) {
    if (mostrarCarregando) area.innerHTML = carregando('A carregar os campeonatos...');
    try {
      const dados = await requisitar('/api/torneios');
      torneios = dados.torneios || [];
      carregado = true;
      desenhar();
    } catch (erro) {
      area.innerHTML = `<section class="cartao estado-vazio pequeno">
        <span class="estado-vazio-icone">${icone('info', 26)}</span>
        <h3>Não foi possível carregar os campeonatos</h3>
        <p>${escapar(erro.message)}</p>
      </section>`;
    }
  }

  function abrirCriar() {
    const modal = abrirModal({
      classe: 'modal-medio',
      conteudo: `
        <div class="modal-topo">
          <div>
            <h3>Novo campeonato</h3>
            <p>Escolhe o nome, o número de participantes e o formato.</p>
          </div>
          <button type="button" class="btn-icone" data-fechar-modal aria-label="Fechar">${icone('x', 20)}</button>
        </div>
        <form id="form-criar-torneio" class="formulario" novalidate>
          <label class="campo">
            <span>Nome do campeonato</span>
            <input type="text" id="torneio-nome" maxlength="40" placeholder="Ex.: Taça de Inverno" autocomplete="off" required>
          </label>

          <fieldset class="campo">
            <legend>Número de participantes</legend>
            <div class="opcoes-grupo">
              ${[8, 16, 32]
                .map(
                  (n) => `
                <label class="opcao-radio">
                  <input type="radio" name="tamanho" value="${n}" ${n === 8 ? 'checked' : ''}>
                  <span><strong>${n}</strong><small>jogadores</small></span>
                </label>`
                )
                .join('')}
            </div>
          </fieldset>

          <fieldset class="campo">
            <legend>Formato</legend>
            <div class="opcoes-grupo coluna">
              <label class="opcao-radio largo">
                <input type="radio" name="formato" value="grupos" checked>
                <span>
                  <strong>Grupos + Eliminatórias</strong>
                  <small>Todos jogam entre si nos grupos; os melhores passam às eliminatórias.</small>
                </span>
              </label>
              <label class="opcao-radio largo">
                <input type="radio" name="formato" value="eliminatorias">
                <span>
                  <strong>Só Eliminatórias</strong>
                  <small>Eliminação direta desde o primeiro jogo até à final.</small>
                </span>
              </label>
            </div>
          </fieldset>

          <p class="dica-formato" id="dica-torneio"></p>
          <p class="auth-erro" id="erro-torneio" role="alert" hidden></p>

          <div class="modal-acoes">
            <button type="button" class="btn btn-secundario" data-fechar-modal>Cancelar</button>
            <button type="submit" class="btn btn-primario" id="btn-criar-torneio">${icone('trophy', 17)} Criar campeonato</button>
          </div>
        </form>`,
    });

    const form = modal.conteudo.querySelector('#form-criar-torneio');
    const entradaNome = modal.conteudo.querySelector('#torneio-nome');
    const dica = modal.conteudo.querySelector('#dica-torneio');
    const erroEl = modal.conteudo.querySelector('#erro-torneio');
    const botaoCriar = modal.conteudo.querySelector('#btn-criar-torneio');

    const lerOpcoes = () => ({
      tamanho: Number(form.querySelector('input[name="tamanho"]:checked')?.value || 8),
      formato: form.querySelector('input[name="formato"]:checked')?.value || 'grupos',
    });

    const atualizarDica = () => {
      const { tamanho, formato } = lerOpcoes();
      dica.innerHTML =
        icone('info', 16) +
        `<span>${escapar(textoDaDica(tamanho, formato))} O campeonato começa automaticamente quando as inscrições encherem. Tu ficas logo inscrito como criador.</span>`;
    };

    form.addEventListener('change', atualizarDica);
    atualizarDica();
    entradaNome.focus();

    form.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      erroEl.hidden = true;

      const nome = entradaNome.value.trim();
      if ([...nome].length < 3) {
        erroEl.textContent = 'O nome do campeonato deve ter entre 3 e 40 caracteres.';
        erroEl.hidden = false;
        entradaNome.focus();
        return;
      }

      const { tamanho, formato } = lerOpcoes();
      botaoCriar.disabled = true;
      botaoCriar.innerHTML = '<span class="spinner spinner-pequeno"></span> A criar...';

      try {
        const resposta = await requisitar('/api/torneios', 'POST', { nome, tamanho, formato });
        fecharModal();
        mostrarToast('Campeonato criado. Já estás inscrito!', 'sucesso');
        ctx.irPara('competicao', { id: resposta.id });
      } catch (erro) {
        erroEl.textContent = erro.message;
        erroEl.hidden = false;
        botaoCriar.disabled = false;
        botaoCriar.innerHTML = icone('trophy', 17) + ' Criar campeonato';
      }
    });
  }

  container.onclick = async (evento) => {
    if (evento.target.closest('#btn-novo-torneio') || evento.target.closest('[data-novo-torneio-vazio]')) {
      abrirCriar();
      return;
    }

    const abrir = evento.target.closest('[data-abrir]');
    if (abrir) {
      ctx.irPara('competicao', { id: Number(abrir.dataset.abrir) });
      return;
    }

    const inscrever = evento.target.closest('[data-inscrever]');
    if (inscrever && !inscrever.disabled) {
      const id = Number(inscrever.dataset.inscrever);
      const textoOriginal = inscrever.innerHTML;
      inscrever.disabled = true;
      inscrever.innerHTML = '<span class="spinner spinner-pequeno"></span>';
      try {
        const resposta = await requisitar(`/api/torneios/${id}/inscrever`, 'POST');
        const estadoNovo = resposta.torneio?.estado;
        mostrarToast(
          estadoNovo === 'inscricoes'
            ? 'Inscrição feita! A aguardar mais jogadores.'
            : 'Inscrição feita! O campeonato já começou.',
          'sucesso'
        );
        await carregar(false);
      } catch (erro) {
        mostrarToast(erro.message, 'erro');
        inscrever.disabled = false;
        inscrever.innerHTML = textoOriginal;
        await carregar(false);
      }
    }
  };

  estado.aoAtualizarTorneios = () => {
    if (carregado) carregar(false);
  };

  await carregar();
}
