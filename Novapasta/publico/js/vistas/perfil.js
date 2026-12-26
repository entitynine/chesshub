// ============================================================
//  perfil.js - Editar perfil (foto, descrição e estilos de jogo)
//  Os estilos de tabuleiro e de peças são guardados só na conta
//  de quem os escolhe: os outros utilizadores nunca os recebem.
// ============================================================
import { requisitar } from '../api.js';
import { estado } from '../contexto.js';
import { icone } from '../icones.js';
import { avatar, confirmar, escapar, htmlPeca, mostrarToast } from '../componentes.js';

// Posição de exemplo usada na pré-visualização do tabuleiro.
const TABULEIRO_EXEMPLO = [
  ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'],
  ['p', 'p', 'p', 'p', null, 'p', 'p', 'p'],
  [null, null, null, null, null, 'n', null, null],
  [null, null, null, null, 'p', null, null, null],
  [null, null, null, null, 'P', null, null, null],
  [null, null, null, null, null, 'N', null, null],
  ['P', 'P', 'P', 'P', null, 'P', 'P', 'P'],
  ['R', 'N', 'B', 'Q', 'K', 'B', null, 'R'],
];

const TEMAS_TABULEIRO = [
  { id: 1, nome: 'Clássico', descricao: 'Madeira clara e escura' },
  { id: 2, nome: 'Madeira', descricao: 'Tons quentes de madeira' },
  { id: 3, nome: 'Noite', descricao: 'Roxo escuro' },
];

const TEMAS_PECAS = [
  { id: 1, nome: 'Clássico', descricao: 'Peças cheias' },
  { id: 2, nome: 'Contorno', descricao: 'Peças vazadas' },
  { id: 3, nome: 'Neon', descricao: 'Brilho moderno' },
];

function htmlAmostraTabuleiro(tema) {
  // 2x2: clara, escura / escura, clara
  return `<span class="amostra-tabuleiro tabuleiro-tema-${tema}" aria-hidden="true">
    <i class="clara"></i><i class="escura"></i><i class="escura"></i><i class="clara"></i>
  </span>`;
}

function htmlAmostraPecas(tema) {
  return `<span class="amostra-pecas pecas-tema-${tema}" aria-hidden="true">
    ${htmlPeca('K', tema)}${htmlPeca('n', tema)}
  </span>`;
}

function htmlTabuleiroExemplo(temaTabuleiro, temaPecas) {
  let casas = '';
  for (let linha = 0; linha < 8; linha++) {
    for (let coluna = 0; coluna < 8; coluna++) {
      const peca = TABULEIRO_EXEMPLO[linha][coluna];
      const clara = (linha + coluna) % 2 === 0;
      casas += `<span class="preview-casa ${clara ? 'casa-clara' : 'casa-escura'}">${
        peca ? htmlPeca(peca, temaPecas) : ''
      }</span>`;
    }
  }
  return `<div class="tabuleiro-preview tabuleiro-tema-${temaTabuleiro} pecas-tema-${temaPecas}" aria-label="Pré-visualização do tabuleiro">${casas}</div>`;
}

export function montarPerfil(container, ctx) {
  const usuario = estado.usuario;

  // Cópia de trabalho: só é enviada para o servidor quando se carrega em "Guardar alterações".
  const original = {
    foto: usuario.foto || null,
    temaTabuleiro: Number(usuario.temaTabuleiro) || 1,
    temaPecas: Number(usuario.temaPecas) || 1,
    descricao: usuario.descricao || '',
  };
  let rascunho = { ...original };
  let aGuardar = false;

  function estaAlterado() {
    return (
      rascunho.foto !== original.foto ||
      rascunho.temaTabuleiro !== original.temaTabuleiro ||
      rascunho.temaPecas !== original.temaPecas ||
      rascunho.descricao !== original.descricao
    );
  }

  container.innerHTML = `
    <div class="vista-perfil">
      <header class="cabecalho-vista">
        <div>
          <p class="sobretitulo">Conta</p>
          <h2>Editar perfil</h2>
          <p class="subtitulo">Personaliza a tua foto, descrição e a forma como vês o tabuleiro.</p>
        </div>
      </header>

      <div class="grelha-perfil">
        <div class="perfil-coluna-esquerda">
          <section class="cartao perfil-cartao-foto">
            <div class="perfil-foto-area">
              <div id="perfil-avatar" class="perfil-avatar"></div>
              <button type="button" class="btn-icone perfil-foto-editar" id="btn-escolher-foto" title="Alterar foto" aria-label="Alterar foto">
                ${icone('camera', 18)}
              </button>
            </div>
            <h3 class="perfil-nome" id="perfil-nome">${escapar(usuario.nome)}</h3>
            <p class="perfil-username">@${escapar(usuario.nome)}</p>

            <input type="file" id="entrada-foto" accept="image/png,image/jpeg,image/webp" hidden>
            <div class="perfil-foto-acoes">
              <button type="button" class="btn btn-secundario btn-pequeno" id="btn-alterar-foto">
                ${icone('camera', 16)} Alterar foto
              </button>
              <button type="button" class="btn btn-fantasma btn-pequeno" id="btn-remover-foto">
                ${icone('x', 15)} Remover
              </button>
            </div>
            <p class="texto-ajuda">PNG, JPG ou WEBP. A imagem é reduzida automaticamente para ficar leve.</p>
          </section>

          <section class="cartao perfil-cartao-preview">
            <header class="cabecalho-cartao">
              <h3>Pré-visualização</h3>
              <span class="selo selo-roxo">${icone('shield', 13)} Só tu vês</span>
            </header>
            <div id="preview-tabuleiro"></div>
            <p class="texto-ajuda">
              ${icone('info', 14)}
              Estes estilos são apenas para ti: os outros jogadores continuam a ver o tabuleiro com os estilos deles.
            </p>
          </section>
        </div>

        <form class="cartao perfil-form" id="form-perfil" novalidate>
          <section class="campo-perfil">
            <h3 class="titulo-secao">Estilo do tabuleiro</h3>
            <div class="opcoes-temas" id="opcoes-tabuleiro">
              ${TEMAS_TABULEIRO.map(
                (tema) => `
                <button type="button" class="opcao-tema" data-tema-tabuleiro="${tema.id}" aria-pressed="false">
                  ${htmlAmostraTabuleiro(tema.id)}
                  <span class="opcao-tema-texto"><strong>${tema.nome}</strong><small>${tema.descricao}</small></span>
                  <span class="opcao-tema-marca">${icone('check', 15)}</span>
                </button>`
              ).join('')}
            </div>
          </section>

          <section class="campo-perfil">
            <h3 class="titulo-secao">Estilo das peças</h3>
            <div class="opcoes-temas" id="opcoes-pecas">
              ${TEMAS_PECAS.map(
                (tema) => `
                <button type="button" class="opcao-tema" data-tema-pecas="${tema.id}" aria-pressed="false">
                  ${htmlAmostraPecas(tema.id)}
                  <span class="opcao-tema-texto"><strong>${tema.nome}</strong><small>${tema.descricao}</small></span>
                  <span class="opcao-tema-marca">${icone('check', 15)}</span>
                </button>`
              ).join('')}
            </div>
          </section>

          <section class="campo-perfil">
            <div class="campo-rotulo-linha">
              <label for="perfil-descricao" class="titulo-secao">Descrição</label>
              <span class="contador-caracteres" id="contador-descricao">0/255</span>
            </div>
            <textarea id="perfil-descricao" rows="4" maxlength="255"
              placeholder="Conta um pouco sobre ti e sobre o teu xadrez...">${escapar(rascunho.descricao)}</textarea>
            <p class="texto-ajuda">Opcional. Esta descrição é só tua — os outros utilizadores não a veem.</p>
          </section>

          <div class="perfil-form-rodape">
            <span class="aviso-alteracoes" id="aviso-alteracoes" hidden>${icone('info', 15)} Tens alterações por guardar.</span>
            <div class="perfil-form-botoes">
              <button type="button" class="btn btn-secundario" id="btn-descartar" hidden>Descartar</button>
              <button type="submit" class="btn btn-primario btn-grande" id="btn-guardar-perfil">
                ${icone('check', 18)} Guardar alterações
              </button>
            </div>
          </div>
        </form>
      </div>

      <section class="cartao perfil-sessao">
        <div>
          <h3>Terminar sessão</h3>
          <p class="subtitulo">Sai da tua conta neste dispositivo. Para voltares, basta iniciares sessão outra vez.</p>
        </div>
        <button type="button" class="btn btn-perigo" id="btn-terminar-sessao">
          ${icone('logout', 18)} Terminar sessão
        </button>
      </section>
    </div>`;

  const elAvatar = container.querySelector('#perfil-avatar');
  const elPreview = container.querySelector('#preview-tabuleiro');
  const elNome = container.querySelector('#perfil-nome');
  const elDescricao = container.querySelector('#perfil-descricao');
  const elContador = container.querySelector('#contador-descricao');
  const elAviso = container.querySelector('#aviso-alteracoes');
  const botaoDescartar = container.querySelector('#btn-descartar');
  const botaoRemoverFoto = container.querySelector('#btn-remover-foto');
  const botaoGuardar = container.querySelector('#btn-guardar-perfil');
  const entradaFoto = container.querySelector('#entrada-foto');
  const botaoAlterarFoto = container.querySelector('#btn-alterar-foto');
  const botaoSair = container.querySelector('#btn-terminar-sessao');

  function atualizarSelecao() {
    container.querySelectorAll('[data-tema-tabuleiro]').forEach((botao) => {
      const ativo = Number(botao.dataset.temaTabuleiro) === rascunho.temaTabuleiro;
      botao.classList.toggle('selecionada', ativo);
      botao.setAttribute('aria-pressed', String(ativo));
    });
    container.querySelectorAll('[data-tema-pecas]').forEach((botao) => {
      const ativo = Number(botao.dataset.temaPecas) === rascunho.temaPecas;
      botao.classList.toggle('selecionada', ativo);
      botao.setAttribute('aria-pressed', String(ativo));
    });
  }

  function atualizarInterface() {
    elAvatar.innerHTML = avatar({ nome: usuario.nome, foto: rascunho.foto }, 'xl');
    botaoRemoverFoto.hidden = !rascunho.foto;
    elPreview.innerHTML = htmlTabuleiroExemplo(rascunho.temaTabuleiro, rascunho.temaPecas);
    elContador.textContent = `${[...rascunho.descricao].length}/255`;
    atualizarSelecao();

    const alterado = estaAlterado();
    elAviso.hidden = !alterado;
    botaoDescartar.hidden = !alterado;
    if (!aGuardar) {
      botaoGuardar.innerHTML = icone('check', 18) + (alterado ? ' Guardar alterações' : ' Tudo guardado');
    }
  }

  // ------------------------------------------------------------
  //  Eventos
  // ------------------------------------------------------------

  container.querySelector('#opcoes-tabuleiro').addEventListener('click', (evento) => {
    const botao = evento.target.closest('[data-tema-tabuleiro]');
    if (!botao) return;
    rascunho.temaTabuleiro = Number(botao.dataset.temaTabuleiro);
    atualizarInterface();
  });

  container.querySelector('#opcoes-pecas').addEventListener('click', (evento) => {
    const botao = evento.target.closest('[data-tema-pecas]');
    if (!botao) return;
    rascunho.temaPecas = Number(botao.dataset.temaPecas);
    atualizarInterface();
  });

  elDescricao.addEventListener('input', () => {
    rascunho.descricao = elDescricao.value;
    atualizarInterface();
  });

  function abrirEscolhaDeFoto() {
    entradaFoto.click();
  }

  container.querySelector('#btn-escolher-foto').addEventListener('click', abrirEscolhaDeFoto);
  botaoAlterarFoto.addEventListener('click', abrirEscolhaDeFoto);

  botaoRemoverFoto.addEventListener('click', () => {
    rascunho.foto = null;
    atualizarInterface();
    mostrarToast('Foto removida. Não te esqueças de guardar as alterações.', 'info');
  });

  // Lê a imagem escolhida, reduz para 320px e converte em JPEG (fico leve).
  entradaFoto.addEventListener('change', () => {
    const ficheiro = entradaFoto.files?.[0];
    entradaFoto.value = '';
    if (!ficheiro) return;

    if (!ficheiro.type.startsWith('image/')) {
      mostrarToast('Escolhe um ficheiro de imagem (PNG, JPG ou WEBP).', 'erro');
      return;
    }
    if (ficheiro.size > 6 * 1024 * 1024) {
      mostrarToast('A imagem é demasiado grande. Escolhe uma com menos de 6 MB.', 'erro');
      return;
    }

    const leitor = new FileReader();
    leitor.onerror = () => mostrarToast('Não foi possível ler a imagem.', 'erro');
    leitor.onload = () => {
      const imagem = new Image();
      imagem.onerror = () => mostrarToast('O ficheiro escolhido não parece ser uma imagem válida.', 'erro');
      imagem.onload = () => {
        try {
          const LADO = 320;
          const escala = Math.min(1, LADO / Math.max(imagem.width, imagem.height));
          const largura = Math.max(1, Math.round(imagem.width * escala));
          const altura = Math.max(1, Math.round(imagem.height * escala));

          const canvas = document.createElement('canvas');
          canvas.width = largura;
          canvas.height = altura;
          const contexto = canvas.getContext('2d');
          contexto.fillStyle = '#1a1730';
          contexto.fillRect(0, 0, largura, altura);
          contexto.drawImage(imagem, 0, 0, largura, altura);

          const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
          if (dataUrl.length > 2_400_000) {
            mostrarToast('A imagem continua demasiado grande. Tenta outra.', 'erro');
            return;
          }
          rascunho.foto = dataUrl;
          atualizarInterface();
          mostrarToast('Foto pronta. Carrega em "Guardar alterações".', 'info');
        } catch {
          mostrarToast('Não foi possível preparar a imagem.', 'erro');
        }
      };
      imagem.src = leitor.result;
    };
    leitor.readAsDataURL(ficheiro);
  });

  botaoDescartar.addEventListener('click', () => {
    rascunho = { ...original };
    elDescricao.value = rascunho.descricao;
    atualizarInterface();
    mostrarToast('Alterações descartadas.', 'info');
  });

  container.querySelector('#form-perfil').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (aGuardar) return;

    rascunho.descricao = elDescricao.value;
    aGuardar = true;
    botaoGuardar.disabled = true;
    botaoGuardar.innerHTML = '<span class="spinner spinner-pequeno"></span> A guardar...';

    try {
      const dados = await requisitar('/api/perfil', 'PUT', {
        foto: rascunho.foto,
        temaTabuleiro: rascunho.temaTabuleiro,
        temaPecas: rascunho.temaPecas,
        descricao: rascunho.descricao,
      });

      // Guarda a versão confirmada pelo servidor como novo estado do utilizador.
      estado.usuario = { ...estado.usuario, ...dados.usuario };
      original.foto = rascunho.foto;
      original.temaTabuleiro = rascunho.temaTabuleiro;
      original.temaPecas = rascunho.temaPecas;
      original.descricao = rascunho.descricao;
      ctx.atualizarAvatar?.();
      mostrarToast('Alterações guardadas no teu perfil.', 'sucesso');
    } catch (erro) {
      mostrarToast(erro.message, 'erro');
    }

    aGuardar = false;
    botaoGuardar.disabled = false;
    atualizarInterface();
  });

  botaoSair.addEventListener('click', async () => {
    const confirmado = await confirmar({
      titulo: 'Terminar sessão',
      texto: 'Queres mesmo terminar sessão neste dispositivo?',
      textoConfirmar: 'Terminar sessão',
      textoCancelar: 'Ficar',
    });
    if (confirmado) ctx.sair?.();
  });

  atualizarInterface();
}
