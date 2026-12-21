-- La moneda en que se cobra cada apoyo. Desde el 30 de octubre de 2026 los nuevos van en dólares; los de antes conservan
-- la moneda y el monto con que se crearon.
ALTER TABLE licencias ADD COLUMN moneda TEXT NOT NULL DEFAULT 'USD';
