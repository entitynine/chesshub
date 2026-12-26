// ============================================================
//  eventos.js - Guarda o servidor Socket.IO e ajuda a enviar avisos
// ============================================================

let io = null;

export function definirIo(servidorSocket) {
  io = servidorSocket;
}

// Envia um evento só para um utilizador (todas as janelas abertas dele).
export function notificarUsuario(usuarioId, evento, dados) {
  if (!io) return;
  io.to(`usuario:${usuarioId}`).emit(evento, dados);
}

// Envia o mesmo evento para vários utilizadores (sem repetir).
export function notificarVarios(usuarioIds, evento, dados) {
  if (!io) return;
  const unicos = [...new Set(usuarioIds)];
  for (const usuarioId of unicos) {
    io.to(`usuario:${usuarioId}`).emit(evento, dados);
  }
}

// Envia para todos os utilizadores ligados.
export function notificarTodos(evento, dados) {
  if (!io) return;
  io.emit(evento, dados);
}
