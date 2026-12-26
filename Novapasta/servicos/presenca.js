// ============================================================
//  presenca.js - Quem está online neste momento
// ============================================================

// Mapa: usuarioId -> conjunto de sockets abertos desse utilizador
const ligacoes = new Map();

// Regista um socket aberto. Devolve true se o utilizador acabou de ficar online.
export function adicionarLigacao(usuarioId, socketId) {
  const estavaOffline = !ligacoes.has(usuarioId) || ligacoes.get(usuarioId).size === 0;
  if (!ligacoes.has(usuarioId)) ligacoes.set(usuarioId, new Set());
  ligacoes.get(usuarioId).add(socketId);
  return estavaOffline;
}

// Remove um socket. Devolve true se o utilizador ficou offline.
export function removerLigacao(usuarioId, socketId) {
  const conjunto = ligacoes.get(usuarioId);
  if (!conjunto) return false;
  conjunto.delete(socketId);
  if (conjunto.size === 0) {
    ligacoes.delete(usuarioId);
    return true;
  }
  return false;
}

export function estaOnline(usuarioId) {
  return ligacoes.has(usuarioId);
}

export function idsOnline() {
  return [...ligacoes.keys()];
}
