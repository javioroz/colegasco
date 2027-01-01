-- NotasCo: varias listas por grupo (supermercado, frutería, tareas…). Hasta ahora cada grupo tenía una sola.
CREATE SEQUENCE lists_seq;

CREATE TABLE lists (
  id         uuid NOT NULL,                         -- la lista original de cada grupo usa el id del propio grupo
  group_id   uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  title      text NOT NULL,
  created_at bigint NOT NULL,
  deleted    boolean NOT NULL DEFAULT false,
  updated_at bigint NOT NULL,                       -- reloj del cliente (LWW)
  seq        bigint NOT NULL DEFAULT nextval('lists_seq'),
  changed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, id)
);
CREATE INDEX ON lists (group_id, seq);
CREATE INDEX ON lists (changed_at) WHERE deleted;

-- Lo que ya había pasa a la lista original, que solo se crea en los grupos que la usan.
-- Fecha 0: sale la primera y cualquier cambio de nombre posterior gana.
INSERT INTO lists (id, group_id, title, created_at, updated_at)
SELECT DISTINCT group_id, group_id, 'Lista de la compra', 0, 0 FROM items WHERE NOT deleted;

ALTER TABLE items ADD COLUMN list_id uuid;
UPDATE items SET list_id = group_id;
ALTER TABLE items ALTER COLUMN list_id SET NOT NULL;
