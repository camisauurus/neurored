-- 011 · La aplicación no borra datos (Informe 3, tabla 12: "rol de la app sin DELETE").
-- 002 le había dado DELETE sobre todas las tablas. Se le quita y se devuelve solo donde el
-- código borra filas que no son historia clínica: los intentos fallidos de ingreso (se limpian
-- al entrar bien) y los códigos de respaldo de 2 pasos (se reemplazan al regenerarlos).
-- Un error en un servicio, o una inyección SQL, ya no puede borrar planes, registros ni vínculos.
REVOKE DELETE ON ALL TABLES IN SCHEMA public FROM neurored_app;
GRANT DELETE ON intento_login, codigo_respaldo TO neurored_app;
