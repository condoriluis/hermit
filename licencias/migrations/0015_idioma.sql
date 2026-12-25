-- El idioma de cada cuenta y cada apoyo (`es-419` o `en`): en él van sus correos y sus páginas (src/textos.ts). Se guarda
-- al crearla, con el de la app o el del navegador. Las que ya existían se quedan en español.
ALTER TABLE licencias ADD COLUMN idioma TEXT NOT NULL DEFAULT 'es-419';
