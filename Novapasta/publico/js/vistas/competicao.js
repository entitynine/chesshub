// ============================================================
//  competicao.js - Detalhe de um campeonato
//  (inscrições, classificações, jogos e desafios)
// ============================================================
import { requisitar } from '../api.js';
import { estado, emitir } from '../contexto.js';
import { icone } from '../icones.js';
import {
  avatar,
  carregando,
  CLASSES_ESTADO_TORNEIO,
  confirmar,
  escapar,
  htmlVazio,
  mostrarToast,
  NOMES_DAS_FASES,
  ORDEM_DAS_FASES,
  ROTULOS_ESTADO_TORNEIO,
  ROTULOS_FORMATO,
} from '../componentes.js';

export async function montarCompeticao(container, ctx, params) {
  const id = Number(params?.id);
  const eu = estado.usuario.id;

  let dados = null;
  let carregado = false;
  let ocupado = false; // evita cliques repetidos em pausar/retomar/inscrever

  container.innerHTML = `<div class="vista-competicao">${carregando('A carregar o campeonato...')}</div>`;

  // ------------------------------------------------------------
  //  Pequenos blocos de HTML
  // ------------------------------------------------------------

  function nomeJogador(jogador) {
    if (!jogador) return 'A definir';
    const souEu = jogador.id === eu;
    return `${escapar(jogador.nome)}${souEu ? ' <span class="etiqueta-tu">tu</span>' : ''}`;
  }

  function htmlLinhaJogador(jogador, venceu, perdeu) {
    const classes = ['partida-jogador'];
    if (venceu) classes.push('vencedor');
    if (perdeu) classes.push('derrotado');
    return `
      <span class="${classes.join(' ')}">
        ${jogador ? avatar(jogador, 'sm') : '<span class="avatar avatar-sm avatar-letra" style="--cor-avatar:#3f3b5c">?</span>'}
        <span class="partida-jogador-nome">${nomeJogador(jogador)}</span>
      </span>`;
  }

  function htmlPartida(partida, { mostrarFase = false } = {}) {
    const ehMinha = partida.jogador1?.id === eu || partida.jogador2?.id === eu;
    const terminada = partida.estado === 'terminada';
    const venceu1 = terminada && partida.vencedorId && partida.vencedorId === partida.jogador1?.id;
    const venceu2 = terminada && partida.vencedorId && partida.vencedorId === partida.jogador2?.id;
    const empate = terminada && !partida.vencedorId;
    const textoResultado = empate ? 'Empate' : terminada ? escapar(partida.resultado || '—') : 'vs';

    let acao = '';
    const torneio = dados.torneio;

    if (ehMinha && !terminada) {
      if (torneio.estado === 'em_andamento') {
        const adversarioId =
          partida.jogador1?.id === eu ? partida.jogador2?.id : partida.jogador1?.id;
        const pendente = estado.convitesTorneioEnviados.has(partida.id);
        const online = estado.online.has(adversarioId);
        acao = `
          <button type="button" class="btn btn-primario btn-pequeno" data-jogar-torneio="${partida.id}"
                  ${pendente || !online ? 'disabled' : ''}>
            ${icone('play', 14)} <span data-rotulo-torneio="${partida.id}">${pendente ? 'Convite enviado' : online ? 'Jogar' : 'Adversário offline'}</span>
          </button>`;
      } else if (torneio.estado === 'pausado') {
        acao = `<span class="selo selo-amarelo">${icone('pause', 13)} Em pausa</span>`;
      } else if (torneio.estado === 'inscricoes') {
        acao = `<span class="selo selo-cinza">Por começar</span>`;
      }
    } else if (!terminada && !ehMinha) {
      acao = `<span class="selo selo-cinza">Por jogar</span>`;
    } else if (terminada) {
      acao = `<span class="selo selo-cinza">${icone('check', 13)} Terminada</span>`;
    }

    const legendaFase = mostrarFase
      ? `<p class="partida-fase">${escapar(NOMES_DAS_FASES[partida.fase] || partida.faseNome || partida.fase)}${
          partida.grupo ? ` · Grupo ${escapar(partida.grupo)}` : ''
        }${partida.fase === 'grupos' && partida.rodada ? ` · Ronda ${partida.rodada}` : ''}</p>`
      : '';

    return `
      <div class="partida-linha ${ehMinha ? 'minha' : ''} ${terminada ? 'terminada' : ''}">
        <div class="partida-corpo">
          ${legendaFase}
          <div class="partida-jogadores">
            ${htmlLinhaJogador(partida.jogador1, venceu1, venceu2 || empate)}
            <span class="partida-versus ${empate ? 'empate' : ''}">${textoResultado}</span>
            ${htmlLinhaJogador(partida.jogador2, venceu2, venceu1 || empate)}
          </div>
        </div>
        <div class="partida-acao">${acao}</div>
      </div>`;
  }

  function htmlClassificacoes() {
    const letras = Object.keys(dados.classificacoes || {}).sort();
    if (letras.length === 0) return '';

    const tabelas = letras
      .map((letra) => {
        const linhas = dados.classificacoes[letra]
          .map((linha, indice) => {
            const qualifica = indice < 2;
            return `
              <tr class="${linha.id === eu ? 'minha' : ''} ${qualifica ? 'qualifica' : ''}">
                <td class="col-pos">${indice + 1}º</td>
                <td class="col-nome">
                  <span class="tabela-jogador">${avatar(linha, 'xs')} <span>${escapar(linha.nome)}${linha.id === eu ? ' <span class="etiqueta-tu">tu</span>' : ''}</span></span>
                </td>
                <td>${linha.jogos}</td>
                <td>${linha.vitorias}</td>
                <td>${linha.empates}</td>
                <td>${linha.derrotas}</td>
                <td class="col-pontos"><strong>${linha.pontos}</strong></td>
              </tr>`;
          })
          .join('');
        return `
          <div class="tabela-grupo">
            <h4>Grupo ${escapar(letra)}</h4>
            <div class="tabela-rolavel">
              <table class="tabela-classificacao">
                <thead>
                  <tr>
                    <th class="col-pos">#</th>
                    <th class="col-nome">Jogador</th>
                    <th title="Jogos">J</th>
                    <th title="Vitórias">V</th>
                    <th title="Empates">E</th>
                    <th title="Derrotas">D</th>
                    <th title="Pontos">Pts</th>
                  </tr>
                </thead>
                <tbody>${linhas}</tbody>
              </table>
            </div>
          </div>`;
      })
      .join('');

    return `
      <section class="secao-competicao">
        <h3 class="titulo-secao">Classificações dos grupos</h3>
        <p class="nota-lista">${icone('info', 15)} Os 2 primeiros de cada grupo passam às eliminatórias. Vitória = 3 pontos, empate = 1 ponto.</p>
        <div class="grelha-classificacoes">${tabelas}</div>
      </section>`;
  }

  function htmlParticipantesChips() {
    return `
      <div class="chips-participantes">
        ${dados.participantes
          .map(
            (p) => `
          <span class="chip-participante ${p.id === eu ? 'eu' : ''}">
            ${avatar(p, 'xs')} <span>${escapar(p.nome)}</span>
            ${p.id === dados.torneio.criadorId ? `<span title="Criador do campeonato">${icone('crown', 13)}</span>` : ''}
          </span>`
          )
          .join('')}
      </div>`;
  }

  // ------------------------------------------------------------
  //  Desenho principal
  // ------------------------------------------------------------

  function desenhar() {
    const { torneio, partidas, participantes, totalParticipantes, ehCriador, inscrito } = dados;
    const percentagem = Math.min(100, Math.round((totalParticipantes / torneio.tamanho) * 100));
    const minhasPartidas = partidas.filter((p) => p.jogador1?.id === eu || p.jogador2?.id === eu);

    let banner = '';
    if (torneio.estado === 'pausado') {
      banner = `
        <div class="banner-aviso banner-amarelo">
          ${icone('pause', 20)}
          <div>
            <strong>Campeonato em pausa</strong>
            <p>Os jogos deste campeonato não podem começar enquanto o criador não retomar o campeonato.</p>
          </div>
        </div>`;
    } else if (torneio.estado === 'terminado') {
      banner = `
        <div class="banner-aviso banner-campeao">
          ${icone('trophy', 22)}
          <div>
            <strong>Campeonato terminado</strong>
            <p>Campeão: <strong>${escapar(torneio.campeaoNome || '—')}</strong>${
              torneio.campeaoId === eu ? ' — parabéns, és tu o campeão!' : ''
            }</p>
          </div>
        </div>`;
    }

    let botoesCriador = '';
    if (ehCriador && torneio.estado === 'em_andamento') {
      botoesCriador = `<button type="button" class="btn btn-secundario" data-acao-torneio="pausar" ${ocupado ? 'disabled' : ''}>${icone('pause', 16)} Pausar campeonato</button>`;
    } else if (ehCriador && torneio.estado === 'pausado') {
      botoesCriador = `<button type="button" class="btn btn-primario" data-acao-torneio="retomar" ${ocupado ? 'disabled' : ''}>${icone('play', 16)} Retomar campeonato</button>`;
    }

    // --- Inscrições ---
    let secaoInscricoes = '';
    if (torneio.estado === 'inscricoes') {
      secaoInscricoes = `
        <section class="cartao cartao-inscricoes">
          <div class="inscricoes-topo">
            <div>
              <h3>Inscrições abertas</h3>
              <p class="subtitulo">O campeonato começa automaticamente quando todas as vagas forem preenchidas.</p>
            </div>
            ${
              inscrito
                ? `<span class="selo selo-verde">${icone('check', 14)} Estás inscrito</span>`
                : `<button type="button" class="btn btn-primario" data-inscrever ${ocupado ? 'disabled' : ''}>${icone('plus', 17)} Inscrever-me</button>`
            }
          </div>
          <div class="torneio-progresso grande">
            <div class="barra-progresso"><span style="width:${percentagem}%"></span></div>
            <span class="torneio-contagem">${totalParticipantes} de ${torneio.tamanho} inscritos</span>
          </div>
          <h4 class="subtitulo-secao">Participantes inscritos</h4>
          ${htmlParticipantesChips()}
          ${
            inscrito
              ? `<p class="texto-ajuda">${icone('info', 15)} Faltam ${Math.max(0, torneio.tamanho - totalParticipantes)} jogadores. Partilha o campeonato com os teus amigos!</p>`
              : ''
          }
        </section>`;
    }

    // --- Os meus jogos ---
    let secaoMeusJogos = '';
    if (torneio.estado !== 'inscricoes') {
      secaoMeusJogos = `
        <section class="secao-competicao">
          <h3 class="titulo-secao">Os meus jogos</h3>
          ${
            minhasPartidas.length
              ? `<div class="lista-partidas">${minhasPartidas.map((p) => htmlPartida(p, { mostrarFase: true })).join('')}</div>`
              : `<div class="cartao estado-vazio pequeno">
                   <span class="estado-vazio-icone">${icone('swords', 26)}</span>
                   <h3>Sem jogos para ti neste momento</h3>
                   <p>Os teus próximos jogos aparecem aqui assim que forem definidos. Fica atento!</p>
                 </div>`
          }
        </section>`;
    }

    // --- Todos os jogos agrupados por fase ---
    let secaoJogos = '';
    if (torneio.estado !== 'inscricoes') {
      const fasesPresentes = ORDEM_DAS_FASES.filter((fase) => partidas.some((p) => p.fase === fase));
      const blocos = fasesPresentes
        .map((fase) => {
          const daFase = partidas.filter((p) => p.fase === fase);
          const grupos = [...new Set(daFase.map((p) => p.grupo).filter(Boolean))].sort();

          if (fase === 'grupos' && grupos.length) {
            return grupos
              .map((letra) => {
                const jogosDoGrupo = daFase.filter((p) => p.grupo === letra);
                return `
                  <div class="bloco-fase">
                    <h4>Grupo ${escapar(letra)} <small>${jogosDoGrupo.filter((p) => p.estado === 'terminada').length}/${jogosDoGrupo.length} jogos concluídos</small></h4>
                    <div class="lista-partidas">${jogosDoGrupo.map((p) => htmlPartida(p)).join('')}</div>
                  </div>`;
              })
              .join('');
          }

          return `
            <div class="bloco-fase">
              <h4>${escapar(NOMES_DAS_FASES[fase] || fase)} <small>${daFase.filter((p) => p.estado === 'terminada').length}/${daFase.length} jogos concluídos</small></h4>
              <div class="lista-partidas">${daFase.map((p) => htmlPartida(p)).join('')}</div>
            </div>`;
        })
        .join('');

      secaoJogos = `
        <section class="secao-competicao">
          <h3 class="titulo-secao">Todos os jogos</h3>
          ${blocos || htmlVazio('swords', 'Ainda não há jogos', 'Os jogos aparecem aqui quando o campeonato começar.')}
        </section>`;
    }

    // --- Participantes (para eliminatórias, onde não há tabelas de grupos) ---
    let secaoParticipantes = '';
    if (torneio.formato !== 'grupos' && torneio.estado !== 'inscricoes') {
      secaoParticipantes = `
        <section class="secao-competicao">
          <h3 class="titulo-secao">Participantes (${totalParticipantes})</h3>
          <div class="cartao">${htmlParticipantesChips()}</div>
        </section>`;
    }

    container.innerHTML = `
      <div class="vista-competicao">
        <header class="cabecalho-vista cabecalho-competicao">
          <div class="cabecalho-competicao-esquerda">
            <button type="button" class="btn btn-secundario btn-pequeno" data-voltar-competicoes>
              ${icone('arrowLeft', 16)} Competições
            </button>
            <p class="sobretitulo">Campeonato</p>
            <h2>${escapar(torneio.nome)}</h2>
            <p class="subtitulo">
              Criado por <strong>${escapar(torneio.criadorNome)}</strong> ·
              ${escapar(ROTULOS_FORMATO[torneio.formato] || torneio.formato)} · ${torneio.tamanho} participantes
            </p>
            <div class="competicoes-selos">
              <span class="selo ${CLASSES_ESTADO_TORNEIO[torneio.estado] || 'selo-cinza'}">${escapar(ROTULOS_ESTADO_TORNEIO[torneio.estado] || torneio.estado)}</span>
              <span class="selo selo-roxo">${icone('users', 13)} ${totalParticipantes}/${torneio.tamanho}</span>
            </div>
          </div>
          <div class="cabecalho-competicao-acoes">${botoesCriador}</div>
        </header>

        ${banner}
        ${secaoInscricoes}
        ${secaoMeusJogos}
        ${htmlClassificacoes()}
        ${secaoJogos}
        ${secaoParticipantes}
      </div>`;

    atualizarBotoesJogar();
  }

  // ------------------------------------------------------------
  //  Atualizações parciais (presença / convites enviados)
  // ------------------------------------------------------------

  function atualizarBotoesJogar() {
    if (!dados) return;
    container.querySelectorAll('[data-jogar-torneio]').forEach((botao) => {
      const partidaId = Number(botao.dataset.jogarTorneio);
      const partida = dados.partidas.find((p) => p.id === partidaId);
      if (!partida) return;

      const adversarioId =
        partida.jogador1?.id === eu ? partida.jogador2?.id : partida.jogador1?.id;
      const pendente = estado.convitesTorneioEnviados.has(partidaId);
      const online = estado.online.has(adversarioId);

      botao.disabled = pendente || !online;
      botao.title = pendente
        ? 'Convite enviado — aguarda a resposta do teu adversário'
        : online
          ? 'Desafiar o teu adversário para esta partida'
          : 'O teu adversário não está online neste momento';

      const rotulo = botao.querySelector('[data-rotulo-torneio]');
      if (rotulo) {
        rotulo.textContent = pendente ? 'Convite enviado' : online ? 'Jogar' : 'Adversário offline';
      }
    });
  }

  async function carregar(mostrarCarregando = true) {
    if (mostrarCarregando) {
      container.innerHTML = `<div class="vista-competicao">${carregando('A carregar o campeonato...')}</div>`;
    }
    try {
      dados = await requisitar('/api/torneios/' + id);
      carregado = true;
      desenhar();
    } catch (erro) {
      container.innerHTML = `
        <div class="vista-competicao">
          <header class="cabecalho-vista">
            <button type="button" class="btn btn-secundario btn-pequeno" data-voltar-competicoes>
              ${icone('arrowLeft', 16)} Competições
            </button>
          </header>
          <section class="cartao">
            ${htmlVazio(
              'trophy',
              'Campeonato não encontrado',
              erro.status === 404
                ? 'Este campeonato não existe ou já não está disponível.'
                : erro.message,
              `<button type="button" class="btn btn-primario" data-voltar-competicoes>${icone('arrowLeft', 16)} Voltar às competições</button>`
            )}
          </section>
        </div>`;
    }
  }

  // ------------------------------------------------------------
  //  Ações
  // ------------------------------------------------------------

  container.onclick = async (evento) => {
    if (evento.target.closest('[data-voltar-competicoes]')) {
      ctx.irPara('competicoes');
      return;
    }

    const botaoJogar = evento.target.closest('[data-jogar-torneio]');
    if (botaoJogar) {
      if (botaoJogar.disabled) return;
      const partidaId = Number(botaoJogar.dataset.jogarTorneio);
      estado.convitesTorneioEnviados.add(partidaId);
      atualizarBotoesJogar();

      const resposta = await emitir('torneio:desafiar', { partidaTorneioId: partidaId });
      if (!resposta.ok) {
        estado.convitesTorneioEnviados.delete(partidaId);
        atualizarBotoesJogar();
        mostrarToast(resposta.erro, 'erro');
      } else {
        mostrarToast(resposta.mensagem || 'Convite enviado ao teu adversário.', 'sucesso');
      }
      return;
    }

    const botaoInscrever = evento.target.closest('[data-inscrever]');
    if (botaoInscrever) {
      if (ocupado) return;
      ocupado = true;
      botaoInscrever.disabled = true;
      botaoInscrever.innerHTML = '<span class="spinner spinner-pequeno"></span> A inscrever...';
      try {
        const resposta = await requisitar(`/api/torneios/${id}/inscrever`, 'POST');
        mostrarToast(
          resposta.torneio?.estado === 'inscricoes'
            ? 'Inscrição feita! A aguardar mais jogadores.'
            : 'Inscrição feita! O campeonato vai começar.',
          'sucesso'
        );
      } catch (erro) {
        mostrarToast(erro.message, 'erro');
      }
      ocupado = false;
      await carregar(false);
      return;
    }

    const botaoTorneio = evento.target.closest('[data-acao-torneio]');
    if (botaoTorneio) {
      if (ocupado || !dados) return;
      const acao = botaoTorneio.dataset.acaoTorneio;

      if (acao === 'pausar') {
        const confirmado = await confirmar({
          titulo: 'Pausar campeonato',
          texto: 'Enquanto o campeonato estiver em pausa, nenhum jogo dele pode começar. Podes retomá-lo quando quiseres.',
          textoConfirmar: 'Pausar',
        });
        if (!confirmado) return;
      }

      ocupado = true;
      botaoTorneio.disabled = true;
      try {
        await requisitar(`/api/torneios/${id}/${acao}`, 'POST');
        mostrarToast(
          acao === 'pausar' ? 'Campeonato pausado.' : 'Campeonato retomado.',
          'sucesso'
        );
      } catch (erro) {
        mostrarToast(erro.message, 'erro');
      }
      ocupado = false;
      await carregar(false);
    }
  };

  estado.aoPresenca = atualizarBotoesJogar;
  estado.aoAtualizarConvites = atualizarBotoesJogar;
  estado.aoAtualizarTorneios = () => {
    if (carregado) carregar(false);
  };

  await carregar();
}
