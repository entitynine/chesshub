// ============================================================
//  autenticacao.js - Ecrã de entrar / criar conta
// ============================================================
import { requisitar } from '../api.js';
import { contexto } from '../contexto.js';
import { icone, logotipo } from '../icones.js';
import { htmlPeca } from '../componentes.js';

function tabuleiroDecorativo() {
  const exemplo = [
    ['r', 'n', 'b', 'q'],
    [null, 'p', 'p', 'p'],
    ['P', 'P', null, null],
    ['R', 'N', 'B', null],
  ];
  let casas = '';
  for (let linha = 0; linha < 4; linha++) {
    for (let coluna = 0; coluna < 4; coluna++) {
      const peca = exemplo[linha][coluna];
      const classe = (linha + coluna) % 2 === 0 ? 'clara' : 'escura';
      casas += `<span class="auth-casa ${classe}">${peca ? htmlPeca(peca, 1) : ''}</span>`;
    }
  }
  return `<div class="auth-mini-tabuleiro tabuleiro-tema-1 pecas-tema-1" aria-hidden="true">${casas}</div>`;
}

export function mostrarAutenticacao() {
  const app = document.getElementById('app');
  let modo = 'entrar'; // 'entrar' ou 'registar'

  app.innerHTML = `
    <div class="tela-auth">
      <div class="auth-fundo" aria-hidden="true">
        <span class="auth-brilho auth-brilho-1"></span>
        <span class="auth-brilho auth-brilho-2"></span>
        <span class="peca-fundo peca-fundo-1">♞</span>
        <span class="peca-fundo peca-fundo-2">♜</span>
        <span class="peca-fundo peca-fundo-3">♛</span>
        <span class="peca-fundo peca-fundo-4">♚</span>
        <span class="peca-fundo peca-fundo-5">♝</span>
      </div>

      <div class="auth-conteudo">
        <section class="auth-apresentacao">
          <div class="auth-marca">${logotipo(46)}<h1>Chess<span>Hub</span></h1></div>
          <p class="auth-slogan">Joga xadrez, conversa e faz novos amigos.</p>
          <p class="auth-texto">
            O tabuleiro e a conversa andam lado a lado: joga com os teus amigos
            e fala com eles em tempo real, lance a lance.
          </p>
          <ul class="auth-lista">
            <li><span>${icone('users', 20)}</span><div><strong>Emparelha com amigos</strong><small>Encontra utilizadores pelo nome e envia pedidos de amizade.</small></div></li>
            <li><span>${icone('message', 20)}</span><div><strong>Joga e conversa ao mesmo tempo</strong><small>Chat ao vivo ao lado do tabuleiro durante cada partida.</small></div></li>
            <li><span>${icone('trophy', 20)}</span><div><strong>Campeonatos emocionantes</strong><small>8, 16 ou 32 participantes, com grupos e eliminatórias.</small></div></li>
          </ul>
          ${tabuleiroDecorativo()}
        </section>

        <section class="auth-cartao">
          <div class="auth-cartao-topo">
            <span class="auth-cartao-crown">${logotipo(34)}</span>
            <h2 id="auth-titulo">Bem-vindo de volta!</h2>
            <p id="auth-subtitulo">Entra na tua conta para continuares a jogar.</p>
          </div>

          <div class="auth-abas" role="tablist">
            <button type="button" class="auth-aba ativa" data-modo="entrar" role="tab">Entrar</button>
            <button type="button" class="auth-aba" data-modo="registar" role="tab">Criar conta</button>
          </div>

          <form id="form-auth" novalidate>
            <label class="campo-com-icone">
              <span class="campo-icone">${icone('user', 19)}</span>
              <input id="auth-nome" type="text" name="nome" placeholder="Nome de utilizador"
                     autocomplete="username" maxlength="20" autocapitalize="none" spellcheck="false" required>
            </label>
            <label class="campo-com-icone">
              <span class="campo-icone">${icone('lock', 19)}</span>
              <input id="auth-senha" type="password" name="senha" placeholder="Senha"
                     autocomplete="current-password" maxlength="100" required>
            </label>

            <p class="auth-dica" id="auth-dica" hidden></p>
            <p class="auth-erro" id="auth-erro" role="alert" hidden></p>

            <button type="submit" class="btn btn-primario btn-largo btn-grande" id="auth-enviar">Entrar</button>
          </form>

          <div class="auth-divisor"><span>ou</span></div>

          <button type="button" class="btn btn-secundario btn-largo" id="auth-alternar">
            ${icone('userPlus', 18)} <span>Criar conta</span>
          </button>

          <p class="auth-rodape">Só precisas de um nome de utilizador e de uma senha.</p>
        </section>
      </div>
    </div>`;

  const form = app.querySelector('#form-auth');
  const entradaNome = app.querySelector('#auth-nome');
  const entradaSenha = app.querySelector('#auth-senha');
  const botaoEnviar = app.querySelector('#auth-enviar');
  const botaoAlternar = app.querySelector('#auth-alternar');
  const erroEl = app.querySelector('#auth-erro');
  const dicaEl = app.querySelector('#auth-dica');
  const tituloEl = app.querySelector('#auth-titulo');
  const subtituloEl = app.querySelector('#auth-subtitulo');
  const abas = app.querySelectorAll('.auth-aba');

  function definirModo(novoModo) {
    modo = novoModo;
    abas.forEach((aba) => aba.classList.toggle('ativa', aba.dataset.modo === modo));
    erroEl.hidden = true;

    if (modo === 'entrar') {
      tituloEl.textContent = 'Bem-vindo de volta!';
      subtituloEl.textContent = 'Entra na tua conta para continuares a jogar.';
      botaoEnviar.textContent = 'Entrar';
      botaoAlternar.innerHTML = icone('userPlus', 18) + ' <span>Criar conta</span>';
      entradaSenha.setAttribute('autocomplete', 'current-password');
      dicaEl.hidden = true;
    } else {
      tituloEl.textContent = 'Cria a tua conta';
      subtituloEl.textContent = 'Escolhe um nome de utilizador único e uma senha.';
      botaoEnviar.textContent = 'Criar conta';
      botaoAlternar.innerHTML = icone('user', 18) + ' <span>Já tenho conta — Entrar</span>';
      entradaSenha.setAttribute('autocomplete', 'new-password');
      dicaEl.innerHTML =
        'O nome de utilizador deve ter <strong>3 a 20 caracteres</strong> (letras, números ou _) e não pode estar a ser usado por mais ninguém. A senha precisa de pelo menos <strong>4 caracteres</strong>.';
      dicaEl.hidden = false;
    }
    entradaNome.focus();
  }

  function mostrarErro(mensagem) {
    erroEl.textContent = mensagem;
    erroEl.hidden = false;
  }

  abas.forEach((aba) => {
    aba.addEventListener('click', () => definirModo(aba.dataset.modo));
  });

  botaoAlternar.addEventListener('click', () => {
    definirModo(modo === 'entrar' ? 'registar' : 'entrar');
  });

  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    erroEl.hidden = true;

    const nome = entradaNome.value.trim();
    const senha = entradaSenha.value;

    if (!nome || !senha) {
      mostrarErro('Preenche o nome de utilizador e a senha.');
      return;
    }

    const textoOriginal = botaoEnviar.textContent;
    botaoEnviar.disabled = true;
    botaoEnviar.innerHTML = '<span class="spinner spinner-pequeno"></span> ' + (modo === 'entrar' ? 'A entrar...' : 'A criar conta...');

    try {
      const caminho = modo === 'entrar' ? '/api/autenticacao/entrar' : '/api/autenticacao/registar';
      const dados = await requisitar(caminho, 'POST', { nome, senha });
      if (modo === 'registar') {
        // Mostra uma mensagem de boas-vindas depois de entrar.
        sessionStorage.setItem('chesshub:boasVindas', 'Conta criada com sucesso. Bem-vindo ao ChessHub, ' + dados.usuario.nome + '!');
      }
      contexto.entrar(dados.usuario);
    } catch (erro) {
      mostrarErro(erro.message);
      botaoEnviar.disabled = false;
      botaoEnviar.textContent = textoOriginal;
    }
  });

  definirModo('entrar');
}
