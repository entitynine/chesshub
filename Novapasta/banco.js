// ============================================================
//  banco.js - Liga-se ao MySQL/MariaDB e cria as tabelas
// ============================================================
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const configuracao = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
};

export const NOME_BANCO = process.env.DB_NAME || 'chesshub';

let pool = null;

// Cada item é uma tabela. Se já existir, o "IF NOT EXISTS" ignora.
const TABELAS = [
  `CREATE TABLE IF NOT EXISTS usuarios (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nome VARCHAR(20) NOT NULL,
    senha_hash VARCHAR(255) NOT NULL,
    foto LONGTEXT NULL,
    tema_tabuleiro TINYINT NOT NULL DEFAULT 1,
    tema_pecas TINYINT NOT NULL DEFAULT 1,
    descricao VARCHAR(255) NOT NULL DEFAULT '',
    criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_usuarios_nome (nome)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS sessoes (
    token VARCHAR(64) PRIMARY KEY,
    usuario_id INT NOT NULL,
    criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_sessoes_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS amizades (
    id INT AUTO_INCREMENT PRIMARY KEY,
    solicitante_id INT NOT NULL,
    destinatario_id INT NOT NULL,
    estado ENUM('pendente', 'aceite', 'recusada') NOT NULL DEFAULT 'pendente',
    criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_amizades_par (solicitante_id, destinatario_id),
    CONSTRAINT fk_amizades_solicitante FOREIGN KEY (solicitante_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    CONSTRAINT fk_amizades_destinatario FOREIGN KEY (destinatario_id) REFERENCES usuarios(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS mensagens_gerais (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    texto VARCHAR(500) NOT NULL,
    criado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT fk_mensagens_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS torneios (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nome VARCHAR(60) NOT NULL,
    criador_id INT NOT NULL,
    tamanho TINYINT NOT NULL,
    formato ENUM('grupos', 'eliminatorias') NOT NULL,
    estado ENUM('inscricoes', 'em_andamento', 'pausado', 'terminado') NOT NULL DEFAULT 'inscricoes',
    campeao_id INT NULL,
    criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_torneios_criador FOREIGN KEY (criador_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    CONSTRAINT fk_torneios_campeao FOREIGN KEY (campeao_id) REFERENCES usuarios(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS torneio_participantes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    torneio_id INT NOT NULL,
    usuario_id INT NOT NULL,
    grupo CHAR(1) NULL,
    criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_participante (torneio_id, usuario_id),
    CONSTRAINT fk_participantes_torneio FOREIGN KEY (torneio_id) REFERENCES torneios(id) ON DELETE CASCADE,
    CONSTRAINT fk_participantes_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS torneio_partidas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    torneio_id INT NOT NULL,
    fase VARCHAR(20) NOT NULL,
    rodada INT NOT NULL DEFAULT 1,
    grupo CHAR(1) NULL,
    ordem INT NOT NULL DEFAULT 0,
    jogador1_id INT NULL,
    jogador2_id INT NULL,
    vencedor_id INT NULL,
    resultado VARCHAR(10) NULL,
    estado ENUM('pendente', 'em_andamento', 'terminada') NOT NULL DEFAULT 'pendente',
    criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_partidas_torneio FOREIGN KEY (torneio_id) REFERENCES torneios(id) ON DELETE CASCADE,
    CONSTRAINT fk_partidas_jogador1 FOREIGN KEY (jogador1_id) REFERENCES usuarios(id) ON DELETE SET NULL,
    CONSTRAINT fk_partidas_jogador2 FOREIGN KEY (jogador2_id) REFERENCES usuarios(id) ON DELETE SET NULL,
    CONSTRAINT fk_partidas_vencedor FOREIGN KEY (vencedor_id) REFERENCES usuarios(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

// Cria a base de dados (se não existir), o pool de ligações e as tabelas.
export async function prepararBanco() {
  const conexao = await mysql.createConnection(configuracao);
  await conexao.query(
    `CREATE DATABASE IF NOT EXISTS \`${NOME_BANCO}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await conexao.end();

  pool = mysql.createPool({
    ...configuracao,
    database: NOME_BANCO,
    waitForConnections: true,
    connectionLimit: 10,
    charset: 'utf8mb4',
    dateStrings: true,
  });

  for (const sql of TABELAS) {
    await pool.query(sql);
  }

  console.log('Base de dados pronta: ' + NOME_BANCO);
}

// Devolve o pool de ligações (só funciona depois de prepararBanco()).
export function banco() {
  if (!pool) {
    throw new Error('O banco ainda não foi preparado.');
  }
  return pool;
}

// Executa um SELECT/INSERT/UPDATE/DELETE e devolve as linhas.
export async function consultar(sql, dados = []) {
  const [linhas] = await banco().query(sql, dados);
  return linhas;
}

// Igual a consultar(), mas devolve apenas a primeira linha (ou null).
export async function buscarUm(sql, dados = []) {
  const linhas = await consultar(sql, dados);
  return linhas[0] || null;
}
