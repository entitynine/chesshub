// ============================================================
//  inicio.js - Página inicial depois de entrar
// ============================================================
import { requisitar } from '../api.js';
import { estado, aindaNaTela } from '../contexto.js';
import { icone } from '../icones.js';
import { avatar, carregando, escapar, htmlVazio } from '../componentes.js';
import { atualizarBotoesDeDesafio, desafiarAmigo } from '../desafios.js';

export async function montarInicio(container, ctx) {
  container.innerHTML = carregando('A preparar o teu início...');

  const [dadosAmigos, dadosTorneios, dadosPendentes] = await Promise.all([
    requisitar('/api/amigos'),
    requisitar('/api/torneios'),
    requisitar('/api/amigos/pendentes'),
  ]);

  // O utilizador pode já ter mudado de página enquanto os dados carregavam.
  if (!aindaNaTela(container)) return;

  const amigos = dadosAmigos.amigos;
  const torneios = dadosTorneios.torneios;
  estado.pedidosRecebidos = (dadosPendentes.recebidos || []).length;
  const usuario = estado.usuario;

  const emAndamento = torneios.filter(
    (t) => t.estado === 'em_andamento' || t.estado === 'pausado'
  ).length;
  const inscricoesAbertas = torneios.filter((t) => t.estado === 'inscricoes').length;
  const visiveis = amigos.slice(0, 5);

  const listaAmigos = visiveis.length
    ? `<div class="lista-pessoas">
        ${visiveis
          .map((amigo) => {
            const online = estado.online.has(amigo.id);
            return `
              <div class="pessoa-linha">
                ${avatar(amigo, 'md')}
                <div class="pessoa-info">
                  <strong>${escapar(amigo.nome)}</strong>
                  <span class="estado-texto" data-estado-id="${amigo.id}">
                    <i class="ponto ${online ? 'online' : ''}"></i> ${online ? 'Online' : 'Offline'}
                  </span>
                </div>
                <button type="button" class="btn btn-primario btn-pequeno" data-desafiar="${amigo.id}">
                  ${icone('play', 14)} <span data-rotulo data-rotulo-padrao="Desafiar">Desafiar</span>
                </button>
              </div>`;
          })
          .join('')}
      </div>`
    : htmlVazio(
        'users',
        'Ainda não tens amigos',
        'Procura os teus amigos pelo nome de utilizador e envia-lhes um pedido de emparelhamento.',
        `<button type="button" class="btn btn-primario btn-pequeno" data-ir="procurar">${icone('userPlus', 16)} Procurar amigos</button>`
      );

  container.innerHTML = `
    <div class="vista-inicio">
      <header class="cabecalho-vista">
        <div>
          <p class="sobretitulo">Início</p>
          <h2>Bem-vindo de volta, ${escapar(usuario.nome)}!</h2>
          <p class="subtitulo"><span class="ponto online"></span> Estás online — pronto para jogar e conversar.</p>
        </div>
        <button type="button" class="btn btn-secundario btn-pequeno" id="inicio-atualizar">
          ${icone('refresh', 16)} Atualizar
        </button>
      </header>

      <div class="grelha-inicio">
        <section class="cartao cartao-destaque">
          <div class="destaque-brilho" aria-hidden="true"></div>
          <span class="destaque-peca destaque-peca-1" aria-hidden="true">♞</span>
          <span class="destaque-peca destaque-peca-2" aria-hidden="true">♛</span>
          <div class="destaque-conteudo">
            <p class="destaque-etiqueta">${icone('swords', 16)} Xadrez + conversa em tempo real</p>
            <h3>Joga com um amigo<br>e conversa enquanto jogam.</h3>
            <p class="destaque-texto">
              Escolhe um amigo da tua lista, desafia-o para uma partida e aproveita o chat
              ao lado do tabuleiro para falar sobre cada lance.
            </p>
            <div class="destaque-acoes">
              <button type="button" class="btn btn-branco" data-ir="amigos">
                ${icone('users', 18)} Ir para os meus amigos
              </button>
              <button type="button" class="btn btn-vidro" data-ir="procurar">
                ${icone('search', 18)} Procurar amigos
              </button>
            </div>
          </div>
        </section>

        <section class="grelha-estatisticas">
          <button type="button" class="cartao estatistica" data-ir="amigos">
            <span class="estatistica-icone estatistica-icone-roxo">${icone('users', 22)}</span>
            <span class="estatistica-texto">
              <strong>${amigos.length}</strong>
              <small>${amigos.length === 1 ? 'amigo emparelhado' : 'amigos emparelhados'}</small>
            </span>
            <span class="estatistica-seta">${icone('chevronRight', 18)}</span>
          </button>
          <button type="button" class="cartao estatistica" data-ir="pedidos">
            <span class="estatistica-icone estatistica-icone-ambar">${icone('userPlus', 22)}</span>
            <span class="estatistica-texto">
              <strong>${estado.pedidosRecebidos}</strong>
              <small>${estado.pedidosRecebidos === 1 ? 'pedido de amizade' : 'pedidos de amizade'}</small>
            </span>
            <span class="estatistica-seta">${icone('chevronRight', 18)}</span>
          </button>
          <button type="button" class="cartao estatistica" data-ir="competicoes">
            <span class="estatistica-icone estatistica-icone-verde">${icone('trophy', 22)}</span>
            <span class="estatistica-texto">
              <strong>${emAndamento}</strong>
              <small>campeonatos ativos${inscricoesAbertas ? ` · ${inscricoesAbertas} com inscrições abertas` : ''}</small>
            </span>
            <span class="estatistica-seta">${icone('chevronRight', 18)}</span>
          </button>
        </section>

        <section class="cartao">
          <header class="cabecalho-cartao">
            <h3>Os teus amigos</h3>
            <button type="button" class="link-botao" data-ir="amigos">Ver todos ${icone('chevronRight', 14)}</button>
          </header>
          ${listaAmigos}
        </section>

        <section class="cartao cartao-passos">
          <header class="cabecalho-cartao">
            <h3>Como funciona</h3>
          </header>
          <ol class="lista-passos">
            <li>
              <span class="passo-numero">1</span>
              <div><strong>Emparelha</strong><small>Procura o nome do teu amigo e envia um pedido de amizade.</small></div>
            </li>
            <li>
              <span class="passo-numero">2</span>
              <div><strong>Desafia</strong><small>Quando ele aceitar, desafia-o para uma partida de xadrez (10 min cada).</small></div>
            </li>
            <li>
              <span class="passo-numero">3</span>
              <div><strong>Joga e conversa</strong><small>O tabuleiro e o chat ficam lado a lado até ao xeque-mate.</small></div>
            </li>
          </ol>
          <div class="passos-extra">
            <button type="button" class="link-botao" data-ir="competicoes">${icone('trophy', 16)} Explorar campeonatos</button>
            <button type="button" class="link-botao" data-ir="chat">${icone('message', 16)} Abrir o Chat Geral</button>
          </div>
        </section>
      </div>
    </div>`;

  const atualizar = () => atualizarBotoesDeDesafio(container);
  estado.aoPresenca = atualizar;
  estado.aoAtualizarConvites = atualizar;
  // Quando alguém aceita um pedido de amizade (ou chega um pedido novo), os
  // números e a lista desta página são recalculados.
  estado.aoAtualizarAmigos = () => ctx.recarregar();
  atualizar();

  container.onclick = (evento) => {
    const ir = evento.target.closest('[data-ir]');
    if (ir) {
      ctx.irPara(ir.dataset.ir);
      return;
    }
    if (evento.target.closest('#inicio-atualizar')) {
      ctx.recarregar();
      return;
    }
    const botao = evento.target.closest('[data-desafiar]');
    if (botao && !botao.disabled) {
      desafiarAmigo(Number(botao.dataset.desafiar));
    }
  };
}
