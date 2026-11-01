# Changelog

## [3.0.0] - Sin publicar - 2026-11-01

### Agregado
- Registro y login por cuenta; scrypt con sal aleatoria, comparación timingSafeEqual, cookies HttpOnly/SameSite=Strict, caducidad y logout; límite de intentos por IP y de hashes simultáneos.
- Aislamiento por usuario en todas las operaciones de tareas, respaldos e importación; 401 sin sesión. Migración de tareas sin propietario a la primera cuenta creada.
- PWA instalable con manifest, service worker que almacena solo el shell e iconos originales SVG y PNG de 192/512 píxeles, sin dependencias.
- Modo local sin conexión con cuentas PBKDF2-SHA256 mediante Web Crypto e IndexedDB separado por cuenta, conservando validaciones y recurrencias.
- Copia e importación manual en carpeta con confirmación y requestPermission en cada acceso; alternativa exportar/importar JSON en navegadores incompatibles.
- Sincronización manual por fusión con una cuenta del servidor: gana el servidor en conflictos; sin propagación de borrados. Limitaciones documentadas en README y en la interfaz.
- Pruebas HTTP de cuentas, privacidad y recursos PWA; instrucciones de instalación en celular/PC y privacidad de datos locales.

### Cambiado
- Reglas de tareas compartidas entre Node.js y navegador; almacenamiento atómico de cuentas y tareas en un único archivo privado.
- Healthcheck Docker usa la configuración pública. Exclusiones de Git y Docker ampliadas para datos y archivos de entorno.
- Sin servicios pagados, dependencias npm adicionales ni commits en esta fase.

## [2.0.0] - Sin publicar - 2026-11-01

### Agregado
- Sistema personal en español con categorías Prepa, Proyectos personales, Aprendizaje, Trabajo, Personal, Casa, Salud y Compras; materia y tipo opcionales para Prepa.
- Subtareas con IDs, checklist, barra y porcentaje de progreso; notas largas y etiquetas libres.
- Recurrencias diaria, semanal y mensual creadas en el servidor, con fecha anclada al día original, reinicio de checklist y protección contra duplicados al repetir una petición o reabrir una tarea.
- Vistas Hoy, Próximos 7 días, Vencidas y Sin fecha, junto con Pendientes, Completadas y Todas; filtros combinables y búsqueda sin acentos en todo el contenido.
- Resumen de pendientes por categoría, vencidas, completadas en la semana y racha según el calendario local.
- Exportación e importación JSON desde la interfaz, con fusión por ID o reemplazo confirmado y validación integral antes de guardar.
- Endpoints `/api/config`, `/api/respaldo`, `/api/importar` y consulta individual de tareas.
- `test.js` y `npm test`: integración HTTP con puerto libre y almacenamiento temporal, sin dependencias.

### Cambiado
- Interfaz móvil primero, panel lateral en escritorio, editor completo en diálogo, modo oscuro persistente, controles con etiquetas y navegación por teclado.
- Persistencia versionada en `DATA_DIR/tareas.json`, escrituras mediante archivo temporal y renombrado, y migración automática con copia del original. Estudio se convierte en Aprendizaje; otras categorías antiguas se conservan como etiquetas.
- Validaciones de tipos, tamaños, fechas reales y coherencia de campos en creación, edición e importación. Se mantienen las rutas históricas, la lista de `GET /api/tareas` y la alternancia de estado con PATCH vacío.
- Límite de petición y conjunto guardado ampliado a 5 MB, con reserva para que el respaldo exportado pueda importarse.
- Deshacer restaura el último borrado mediante importación de sus IDs; el borrado se persiste de inmediato. Borrar completadas usa el endpoint histórico de borrado colectivo, previa confirmación.
- README con uso, variables de entorno, semántica de recurrencias y estadísticas, migración, respaldos, esquema, validaciones y pruebas.

### Corregido
- Las peticiones concurrentes no pierden tareas ni generan sucesoras repetidas.
- Un archivo corrupto detiene el arranque sin sobrescribir los datos; la migración no inventa fechas de completado.
- Los errores de almacenamiento devuelven 500 y no cambian la colección en memoria.
- Reiniciar con datos ya migrados no genera copias innecesarias por el orden de las propiedades JSON.

## [Sin publicar] - rama `arreglos-raptor` (commits `66e9e53` y `5bbb7c4`), 10 de octubre de 2026

Arreglos de los 13 errores de `ERRORES.md` y de 2 detalles encontrados en la segunda prueba. Probado por Tricera: **PASA**.

### Corregido
- Editar una tarea vieja ya hecha ya no le pone fecha de completado ni la cuenta en "Hechas hoy" (#1).
- Borrar una tarea o "Borrar completadas" muestra un aviso con "Deshacer" durante 5 s; el borrado real ocurre después o al cerrar la página (#2).
- Si el servidor falla, aparece un aviso rojo y el texto que escribías no se pierde (#3).
- El selector muestra "Sin categoría" completo (#4).
- Todas las fechas usan formato de México (es-MX). El campo de fecha nativo sigue el idioma del navegador (#5).
- "Más recientes" da un orden predecible también con tareas viejas (#6).
- Clic fuera guarda la edición y Escape la cancela; la edición ya no se pierde si la lista se redibuja (#7).
- La API rechaza fechas imposibles con 400; vacío o `null` quita la fecha (#8).
- La API rechaza categorías desconocidas con 400; las tareas viejas con categorías raras tienen su propio chip de filtro (#9).
- El círculo de marcar queda alineado en las tareas vencidas (#10).
- El mensaje de lista vacía cambia según el caso: búsqueda, pendientes, completadas o filtros (#11).
- Un cuerpo de más de 100 KB recibe 413 al momento; un JSON inválido recibe 400 (#12).
- Los botones de editar, borrar y marcar tienen `aria-label`, y el de marcar también `aria-pressed` (#13).
- El botón 🏷️ "Asignar categoría" y la etiqueta de categoría también tienen `aria-label` (completa el #13).
- En celular con modo oscuro, el aviso de borrado ahora es claro con texto oscuro, cabe en una línea y ya no tapa "Borrar completadas".

### Cambiado
- "Borrar completadas" ahora manda un `DELETE` por cada tarea en lugar de uno solo.
- El aviso de "Borrar completadas" ahora es más corto: "N completadas borradas".

### Nota
- Mientras dura el aviso de borrado (5 s), tapa en parte la etiqueta 🏷️ de la última tarea. No impide usar la app.

## Rediseño - rama `rediseno-gratis` (commit `d94d2f7`)

Rediseño hecho con modelos gratis de OpenCode: categorías, prioridad, fecha límite, orden, filtros, búsqueda, estadísticas, modo oscuro y vista de celular.
