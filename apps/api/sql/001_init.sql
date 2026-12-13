-- Esquema inicial de ColegasCo (consolidado: equivale a aplicar las 17 migraciones de la etapa CoPeroCo).
-- A partir de aquí, cada cambio de esquema va en un archivo nuevo (002_*.sql, ...).

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username      text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  invited_by    uuid REFERENCES users(id) ON DELETE SET NULL   -- quién invitó a cada usuario (trazabilidad si hay abuso)
);

-- Caducidad de sesiones: 90 días sin usarse (se renueva al usarla).
CREATE TABLE sessions (
  token_hash   text PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON sessions (last_used_at);

-- Enlaces de restablecimiento de contraseña (un solo uso, caducan en 1 h). Solo se guarda el hash del código.
CREATE TABLE password_resets (
  code_hash  text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,   -- NULL = generado desde el servidor (CLI)
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);
CREATE INDEX ON password_resets (user_id);

-- Registro solo con invitación. Una invitación de plataforma la crea un usuario existente
-- (created_by) o el servidor por línea de comandos (created_by NULL, para el primer usuario).
CREATE TABLE signup_invites (
  code       text PRIMARY KEY,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  used_at    timestamptz               -- "usada" = used_at IS NOT NULL (sigue valiendo si se borra el usuario)
);
CREATE INDEX ON signup_invites (created_by);

-- Apps activadas en el panel de cada grupo; los grupos nuevos empiezan sin ninguna.
CREATE TABLE groups (
  id         uuid PRIMARY KEY,
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  emoji      text NOT NULL DEFAULT '🧺',
  apps       text[] NOT NULL DEFAULT '{}'
);

-- Los miembros de un grupo son personas con nombre (id propio); un usuario "reclama" a una de ellas.
-- Los gastos y favores referencian el id del miembro, no el del usuario. user_id NULL = persona aún sin cuenta.
CREATE TABLE memberships (
  group_id  uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id   uuid REFERENCES users(id) ON DELETE SET NULL,
  role      text NOT NULL DEFAULT 'member' CHECK (role IN ('owner','member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  id        uuid PRIMARY KEY,
  name      text NOT NULL
);
CREATE INDEX ON memberships (user_id);
CREATE UNIQUE INDEX memberships_group_user ON memberships (group_id, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX memberships_group_name ON memberships (group_id, lower(name));

CREATE TABLE invites (
  code       text PRIMARY KEY,
  group_id   uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

-- CestaCo: lista de la compra.
CREATE SEQUENCE items_seq;

CREATE TABLE items (
  id         uuid PRIMARY KEY,
  group_id   uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  name       text NOT NULL,
  quantity   text NOT NULL DEFAULT '',
  checked    boolean NOT NULL DEFAULT false,
  deleted    boolean NOT NULL DEFAULT false,
  updated_at bigint NOT NULL,                       -- reloj del cliente (LWW)
  seq        bigint NOT NULL DEFAULT nextval('items_seq'), -- orden de cambios en servidor (cursor)
  position   double precision NOT NULL,             -- orden manual (indexación fraccional, escala = milisegundos)
  changed_at timestamptz NOT NULL DEFAULT now()     -- hora del servidor de la última escritura (limpieza de borrados)
);
CREATE INDEX ON items (group_id, seq);
CREATE INDEX ON items (changed_at) WHERE deleted;

-- GastoCo: gastos compartidos. shares = { id de miembro: partes | céntimos }.
CREATE SEQUENCE expenses_seq;

CREATE TABLE expenses (
  id           uuid PRIMARY KEY,
  group_id     uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  description  text NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  paid_by      uuid NOT NULL,   -- id de miembro (puede ser un ex-miembro: su saldo sigue contando)
  shared_by    uuid[] NOT NULL CHECK (cardinality(shared_by) > 0),
  category     text NOT NULL DEFAULT '',
  date         text NOT NULL,   -- YYYY-MM-DD
  created_at   bigint NOT NULL,
  deleted      boolean NOT NULL DEFAULT false,
  updated_at   bigint NOT NULL, -- reloj del cliente (LWW)
  seq          bigint NOT NULL DEFAULT nextval('expenses_seq'),
  split        text NOT NULL DEFAULT 'equal' CHECK (split IN ('equal','shares','amounts')),
  shares       jsonb NOT NULL DEFAULT '{}',
  changed_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON expenses (group_id, seq);
CREATE INDEX ON expenses (changed_at) WHERE deleted;

-- FavorCo: favores de un grupo (los pueden hacer varias personas) y configuración de IA por grupo.
CREATE SEQUENCE favors_seq;

CREATE TABLE favors (
  id          uuid PRIMARY KEY,
  group_id    uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  description text NOT NULL,
  made_by     uuid[] NOT NULL DEFAULT '{}' CONSTRAINT favors_made_by_not_empty CHECK (cardinality(made_by) >= 1), -- quienes hicieron el favor (reciben los puntos)
  date        text NOT NULL,                       -- YYYY-MM-DD
  score       integer NOT NULL CHECK (score BETWEEN -10 AND 10),
  ai          boolean NOT NULL DEFAULT false,      -- puntuado por la IA
  ai_comment  text NOT NULL DEFAULT '',
  nickname    text NOT NULL DEFAULT '',
  created_at  bigint NOT NULL,
  deleted     boolean NOT NULL DEFAULT false,
  updated_at  bigint NOT NULL,                     -- reloj del cliente (LWW)
  seq         bigint NOT NULL DEFAULT nextval('favors_seq'),
  changed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON favors (group_id, seq);
CREATE INDEX ON favors (changed_at) WHERE deleted;

-- Configuración del LLM por grupo. La clave se guarda CIFRADA (AES-256-GCM, clave SECRETS_KEY del servidor)
-- y nunca se envía a ningún cliente: las llamadas al LLM las hace el servidor.
CREATE TABLE group_llm (
  group_id    uuid PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE,
  endpoint    text NOT NULL,
  model       text NOT NULL,
  api_key_enc text NOT NULL,
  updated_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ViajesCo: viajes, tareas, ideas, actividades y reservas como documentos sincronizables.
CREATE SEQUENCE trip_docs_seq;

CREATE TABLE trip_docs (
  id         uuid PRIMARY KEY,
  group_id   uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('trip','task','idea','activity','booking')),
  trip_id    uuid,                 -- viaje al que pertenece (NULL en el propio viaje)
  data       jsonb NOT NULL,
  deleted    boolean NOT NULL DEFAULT false,
  updated_at bigint NOT NULL,      -- reloj del cliente (LWW)
  seq        bigint NOT NULL DEFAULT nextval('trip_docs_seq'),
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON trip_docs (group_id, seq);
CREATE INDEX ON trip_docs (changed_at) WHERE deleted;

-- Adjuntos de las reservas (PDF / imágenes, máx. 5 MB), guardados en la base de datos.
CREATE TABLE trip_files (
  id         uuid PRIMARY KEY,
  group_id   uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  name       text NOT NULL,
  mime       text NOT NULL,
  size       integer NOT NULL,
  data       bytea NOT NULL,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON trip_files (group_id);

-- NotasCo: notas (markdown) de un grupo.
CREATE SEQUENCE notes_seq;

CREATE TABLE notes (
  id          uuid PRIMARY KEY,
  group_id    uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  title       text NOT NULL,
  content     text NOT NULL DEFAULT '',            -- markdown
  created_at  bigint NOT NULL,
  deleted     boolean NOT NULL DEFAULT false,
  updated_at  bigint NOT NULL,                     -- reloj del cliente (LWW)
  seq         bigint NOT NULL DEFAULT nextval('notes_seq'),
  changed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON notes (group_id, seq);
CREATE INDEX ON notes (changed_at) WHERE deleted;
