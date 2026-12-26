// ============================================================
//  api.js - Função para falar com a API do servidor
// ============================================================

// Faz um pedido ao servidor e devolve a resposta em JSON.
// Se o servidor responder com erro, lança um Error com a mensagem.
export async function requisitar(caminho, metodo = 'GET', dados = null) {
  const opcoes = {
    method: metodo,
    credentials: 'same-origin',
    headers: {},
  };

  if (dados !== null) {
    opcoes.headers['Content-Type'] = 'application/json';
    opcoes.body = JSON.stringify(dados);
  }

  let resposta;
  try {
    resposta = await fetch(caminho, opcoes);
  } catch {
    throw new Error('Não foi possível ligar ao servidor. Verifica a tua ligação.');
  }

  let corpo = null;
  try {
    corpo = await resposta.json();
  } catch {
    corpo = null;
  }

  if (!resposta.ok) {
    const erro = new Error(corpo?.erro || 'Ocorreu um erro. Tenta novamente.');
    erro.status = resposta.status;
    throw erro;
  }

  return corpo;
}
