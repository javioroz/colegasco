-- ContadoresCo: color de la tarjeta y orden manual. NULL = color predeterminado / orden de creación.
ALTER TABLE counters ADD COLUMN color text, ADD COLUMN position double precision;
