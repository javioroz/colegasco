-- IA incluida: usos de cada grupo por mes, para aplicar el tope (ver ai.ts). Con clave propia no se cuentan.
CREATE TABLE ai_usage (
  group_id uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  month    date NOT NULL,             -- primer día del mes (UTC)
  kind     text NOT NULL CHECK (kind IN ('favor','plan')),
  count    integer NOT NULL DEFAULT 0,
  PRIMARY KEY (group_id, month, kind)
);

-- OpenAI apaga gpt-4o-mini el 14-01-2027: los grupos que lo usan con su propia clave pasan al sustituto recomendado.
UPDATE group_llm SET model = 'gpt-6-luna', updated_at = now()
WHERE endpoint LIKE 'https://api.openai.com/%' AND model IN ('gpt-4o-mini', 'gpt-4o-mini-2024-07-18');
