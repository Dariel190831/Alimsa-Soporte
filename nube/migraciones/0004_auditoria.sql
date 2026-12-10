-- Programa de auditoría: controles (C-), pruebas de evaluación funcional y técnica (EV-),
-- riesgos (RG-) y plan de acción (PA-). Los campos de cada tipo están en public/auditoria.js.
-- La planificación, la conclusión de la evaluación y el dictamen se guardan en kv (aud:plan, aud:conclusion, aud:dictamen).
CREATE TABLE IF NOT EXISTS aud_items(
  id INTEGER PRIMARY KEY,
  tipo TEXT NOT NULL,
  codigo TEXT NOT NULL,
  datos TEXT NOT NULL DEFAULT '{}',
  creado TEXT, creado_por TEXT,
  actualizado TEXT, actualizado_por TEXT,
  UNIQUE(tipo, codigo)
);
