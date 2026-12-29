-- Notificaciones push (Web Push).

-- Claves VAPID del servidor: se generan solas la primera vez que arranca la API (una única fila).
CREATE TABLE push_vapid (
  id          boolean PRIMARY KEY DEFAULT true CHECK (id),
  public_key  text NOT NULL,
  private_key text NOT NULL
);

-- Dispositivos con las notificaciones activadas. Cuelgan de la sesión: al cerrarla o caducar, dejan de recibir avisos.
CREATE TABLE push_subscriptions (
  session_hash text PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint     text NOT NULL UNIQUE,
  p256dh       text NOT NULL,
  auth         text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON push_subscriptions (user_id);

-- Tipos de aviso que cada usuario ha silenciado (vacío = los recibe todos).
ALTER TABLE users ADD COLUMN notify_off text[] NOT NULL DEFAULT '{}';
