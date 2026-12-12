-- Contas, rating e partidas terminadas.
-- O servidor de jogo ainda não grava aqui.

create table if not exists users (
  id uuid primary key,
  name text not null,
  rating integer not null default 1500,
  created_at timestamptz not null default now()
);

create table if not exists games (
  id uuid primary key,
  white_id uuid references users (id),
  black_id uuid references users (id),
  winner text,
  detail text,
  pgn text,
  initial_ms integer not null,
  increment_ms integer not null,
  played_at timestamptz not null default now()
);
