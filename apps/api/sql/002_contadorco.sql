-- ContadoresCo: contadores compartidos de un grupo.
CREATE SEQUENCE counters_seq;

CREATE TABLE counters (
  id         uuid PRIMARY KEY,
  group_id   uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  title      text NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('single','members')),
  members    uuid[] NOT NULL DEFAULT '{}',          -- ids de miembro (vacío = todo el grupo)
  initial    integer NOT NULL DEFAULT 0,
  round      integer NOT NULL DEFAULT 0,            -- partida actual: reiniciar la incrementa y vacía "values"
  "values"   jsonb NOT NULL DEFAULT '{}',           -- { id de miembro | '': suma de la partida actual, sin "initial" }
  created_at bigint NOT NULL,
  deleted    boolean NOT NULL DEFAULT false,
  updated_at bigint NOT NULL,                       -- reloj del cliente (LWW de título, personas y valor inicial)
  seq        bigint NOT NULL DEFAULT nextval('counters_seq'),
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON counters (group_id, seq);
CREATE INDEX ON counters (changed_at) WHERE deleted;

-- Pulsaciones ya sumadas: evita contar dos veces las que un móvil reenvía porque no le llegó la respuesta.
CREATE TABLE counter_ops (
  id         uuid PRIMARY KEY,
  group_id   uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON counter_ops (group_id);
CREATE INDEX ON counter_ops (created_at);
