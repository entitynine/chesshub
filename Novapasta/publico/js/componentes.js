// ============================================================
//  componentes.js - Pequenas peças reutilizáveis da interface
// ============================================================
import { icone } from './icones.js';

// ------------------------------------------------------------
//  Texto e formatação
// ------------------------------------------------------------

// Impede que texto vindo da base de dados seja interpretado como HTML.
export function escapar(texto) {
  return String(texto ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function doisDigitos(numero) {
  return String(numero).padStart(2, '0');
}

// "2026-12-25 14:05:00" ou um número (milissegundos) -> "14:05"
export function horaDe(valor) {
  if (typeof valor === 'number') {
    const data = new Date(valor);
    return doisDigitos(data.getHours()) + ':' + doisDigitos(data.getMinutes());
  }
  const encontrado = String(valor || '').match(/[ T](\d{2}):(\d{2})/);
  return encontrado ? encontrado[1] + ':' + encontrado[2] : '';
}

// "2026-12-25 14:05:00" -> "25/12/2026"
export function dataCurta(valor) {
  const encontrado = String(valor || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!encontrado) return String(valor || '');
  return `${encontrado[3]}/${encontrado[2]}/${encontrado[1]}`;
}

// Milissegundos -> "mm:ss" (para os relógios da partida)
export function formatarTempo(milissegundos) {
  const totalSegundos = Math.max(0, Math.ceil(milissegundos / 1000));
  const minutos = Math.floor(totalSegundos / 60);
  const segundos = totalSegundos % 60;
  return doisDigitos(minutos) + ':' + doisDigitos(segundos);
}

// ------------------------------------------------------------
//  Avatar (foto ou letra inicial)
// ------------------------------------------------------------

const CORES_AVATAR = ['#7c3aed', '#0891b2', '#db2777', '#d97706', '#059669', '#4f46e5', '#dc2626', '#0d9488'];

function corDoNome(nome) {
  let soma = 0;
  for (const caracter of String(nome)) soma += caracter.codePointAt(0);
  return CORES_AVATAR[soma % CORES_AVATAR.length];
}

export function avatar(usuario, tamanho = 'md') {
  const nome = usuario?.nome || '?';
  if (usuario?.foto) {
    return (
      `<span class="avatar avatar-${tamanho}">` +
      `<img src="${escapar(usuario.foto)}" alt="Foto de ${escapar(nome)}">` +
      `</span>`
    );
  }
  const letra = ([...nome][0] || '?').toUpperCase();
  return (
    `<span class="avatar avatar-${tamanho} avatar-letra" ` +
    `style="--cor-avatar:${corDoNome(nome)}">${escapar(letra)}</span>`
  );
}

// ------------------------------------------------------------
//  Peças de xadrez
// ------------------------------------------------------------

const GLIFOS_CHEIOS = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const GLIFOS_VAZADOS = { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' };

// Estilo 1 (Clássico) e 3 (Neon) usam glifos cheios; o estilo 2 (Contorno) usa vazados.
export const GLIFOS_DAS_PECAS = {
  1: GLIFOS_CHEIOS,
  2: GLIFOS_VAZADOS,
  3: GLIFOS_CHEIOS,
};

// Devolve o span de uma peça. "peca" é uma letra do tabuleiro (ex.: "K", "q").
export function htmlPeca(peca, estilo = 1) {
  const cor = peca === peca.toUpperCase() ? 'w' : 'b';
  const tipo = peca.toLowerCase();
  const glifos = GLIFOS_DAS_PECAS[estilo] || GLIFOS_DAS_PECAS[1];
  // Só a classe de cor (peca-w / peca-b) define a cor da peça no CSS.
  // Não emite "peca-${tipo}": para bispos (cor "w", tipo "b") as duas
  // classes entram em conflito e o CSS mais tarde pintava as bispos
  // brancas como pretas.
  return `<span class="peca peca-${cor}">${glifos[tipo] || ''}</span>`;
}

// ------------------------------------------------------------
//  Textos dos campeonatos
// ------------------------------------------------------------

export const ROTULOS_ESTADO_TORNEIO = {
  inscricoes: 'Inscrições abertas',
  em_andamento: 'Em andamento',
  pausado: 'Em pausa',
  terminado: 'Terminado',
};

export const CLASSES_ESTADO_TORNEIO = {
  inscricoes: 'selo-roxo',
  em_andamento: 'selo-verde',
  pausado: 'selo-amarelo',
  terminado: 'selo-cinza',
};

export const ROTULOS_FORMATO = {
  grupos: 'Grupos + Eliminatórias',
  eliminatorias: 'Só Eliminatórias',
};

export const ORDEM_DAS_FASES = ['grupos', 'fase32', 'fase16', 'fase8', 'fase4', 'fase2'];

export const NOMES_DAS_FASES = {
  grupos: 'Fase de grupos',
  fase32: '16 avos de final',
  fase16: 'Oitavas de final',
  fase8: 'Quartas de final',
  fase4: 'Semifinal',
  fase2: 'Final',
};

// ------------------------------------------------------------
//  Toasts (avisos rápidos no canto do ecrã)
// ------------------------------------------------------------

let areaDeToasts = null;

export function mostrarToast(mensagem, tipo = 'info') {
  if (!areaDeToasts || !areaDeToasts.isConnected) {
    areaDeToasts = document.createElement('div');
    areaDeToasts.className = 'area-toasts';
    document.body.appendChild(areaDeToasts);
  }

  const elemento = document.createElement('div');
  elemento.className = 'toast toast-' + tipo;
  const nomeDoIcone = tipo === 'sucesso' ? 'check' : tipo === 'erro' ? 'x' : 'info';
  elemento.innerHTML = icone(nomeDoIcone, 18) + '<span>' + escapar(mensagem) + '</span>';
  areaDeToasts.appendChild(elemento);

  requestAnimationFrame(() => elemento.classList.add('visivel'));
  setTimeout(() => {
    elemento.classList.remove('visivel');
    setTimeout(() => elemento.remove(), 300);
  }, 3800);
}

// ------------------------------------------------------------
//  Modais
// ------------------------------------------------------------

let modalAtual = null;

// Abre uma janela por cima do site. "conteudo" é HTML.
// Devolve { conteudo, fechar } para quem quiser ligar eventos aos botões.
export function abrirModal({ conteudo, classe = '', fechavel = true, aoFechar = null }) {
  fecharModal();

  const fundo = document.createElement('div');
  fundo.className = 'modal-fundo';
  fundo.innerHTML = `<div class="modal ${classe}" role="dialog" aria-modal="true">${conteudo}</div>`;
  document.body.appendChild(fundo);

  const elementoConteudo = fundo.querySelector('.modal');

  const aoTeclar = (evento) => {
    if (evento.key === 'Escape' && fechavel) fechar();
  };

  function fechar() {
    if (!fundo.isConnected) return;
    fundo.remove();
    document.removeEventListener('keydown', aoTeclar);
    if (modalAtual && modalAtual.fundo === fundo) modalAtual = null;
    if (typeof aoFechar === 'function') aoFechar();
  }

  fundo.addEventListener('mousedown', (evento) => {
    if (evento.target === fundo && fechavel) fechar();
  });
  document.addEventListener('keydown', aoTeclar);
  fundo.querySelectorAll('[data-fechar-modal]').forEach((botao) => {
    botao.addEventListener('click', fechar);
  });

  modalAtual = { fundo, conteudo: elementoConteudo, fechar };
  return modalAtual;
}

export function fecharModal() {
  if (modalAtual) modalAtual.fechar();
}

// Pergunta Sim/Não e devolve uma Promise<boolean>.
export function confirmar({
  titulo,
  texto,
  textoConfirmar = 'Confirmar',
  textoCancelar = 'Cancelar',
  perigo = true,
}) {
  return new Promise((resolve) => {
    let respondido = false;
    const modal = abrirModal({
      conteudo:
        `<div class="modal-confirmar">` +
        `<h3>${escapar(titulo)}</h3>` +
        `<p>${escapar(texto)}</p>` +
        `<div class="modal-acoes">` +
        `<button type="button" class="btn btn-secundario" data-confirmar="nao">${escapar(textoCancelar)}</button>` +
        `<button type="button" class="btn ${perigo ? 'btn-perigo' : 'btn-primario'}" data-confirmar="sim">${escapar(textoConfirmar)}</button>` +
        `</div></div>`,
      aoFechar: () => {
        if (!respondido) {
          respondido = true;
          resolve(false);
        }
      },
    });

    modal.conteudo.querySelectorAll('[data-confirmar]').forEach((botao) => {
      botao.addEventListener('click', () => {
        respondido = true;
        const sim = botao.dataset.confirmar === 'sim';
        fecharModal();
        resolve(sim);
      });
    });
  });
}

// ------------------------------------------------------------
//  Estados de carregamento / lista vazia
// ------------------------------------------------------------

export function carregando(texto = 'A carregar...') {
  return `<div class="carregando"><span class="spinner"></span><p>${escapar(texto)}</p></div>`;
}

export function htmlVazio(nomeDoIcone, titulo, texto, extra = '') {
  return (
    `<div class="estado-vazio">` +
    `<span class="estado-vazio-icone">${icone(nomeDoIcone, 28)}</span>` +
    `<h3>${escapar(titulo)}</h3>` +
    `<p>${escapar(texto)}</p>` +
    extra +
    `</div>`
  );
}
