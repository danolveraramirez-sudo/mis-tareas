# Mis tareas

Sistema de tareas en español con cuentas y modo local, Node.js 18 o superior, sin dependencias npm, fuentes externas ni servicios de pago. La interfaz vive en `public/index.html`. El servidor guarda sus cuentas y tareas en `DATA_DIR/tareas.json`; el modo local utiliza IndexedDB del navegador, en el dispositivo.

## Ejecutar

```sh
npm start
# o: node server.js
```

Abre http://localhost:8000. Para cambiar puerto y almacenamiento en PowerShell:

```powershell
$env:PORT = '9000'
$env:HOST = '127.0.0.1'
$env:DATA_DIR = 'C:\ruta\datos'
node server.js
```

En Linux/macOS:

```sh
HOST=127.0.0.1 PORT=9000 DATA_DIR=/ruta/datos node server.js
```

Valores predeterminados: `PORT=8000`, `HOST=0.0.0.0`, `DATA_DIR` es la carpeta del proyecto. `PORT=0` asigna un puerto libre y el servidor imprime el puerto real. Para uso en tu equipo, usa `HOST=127.0.0.1`. Si despliegas en Docker o un alojamiento, monta almacenamiento persistente en `DATA_DIR`: un disco efímero pierde los archivos al recrear la instancia. El Dockerfile utiliza `/data`. Para acceso remoto utiliza HTTPS; con un proxy HTTPS configura `COOKIE_SECURE=1` para enviar la cookie exclusivamente por HTTPS.

## Instalar en celular o PC

Abre la aplicación con conexión una primera vez y espera a que cargue: el service worker guarda el shell, las reglas y los iconos originales SVG/PNG. La instalación, Web Crypto y el modo sin conexión requieren HTTPS o `localhost`. Una dirección HTTP de la red local en el celular no equivale a localhost; para ese acceso configura HTTPS. No necesitas instalar la PWA para usar el modo local sin conexión después de preparar la caché.

- Android con Chrome: menú del navegador → «Instalar aplicación» o «Agregar a pantalla principal».
- iPhone/iPad con Safari: Compartir → «Agregar a pantalla de inicio» → abrir como app, si aparece esa opción.
- PC con Chrome o Edge: icono de instalación en la barra de dirección o menú → instalar esta página como aplicación.

El texto y la disponibilidad dependen del navegador. Cuando esté instalada, ábrela desde su icono. Con el servidor detenido o sin internet, elige **En este dispositivo (local)** e inicia sesión con una cuenta local. Las cuentas del servidor requieren conexión al servidor. Las respuestas de la API y las contraseñas nunca se guardan en la caché del service worker. Tras una actualización, cierra todas las ventanas de la app y vuelve a abrir para activar la versión nueva.

## Cuentas y privacidad

Elige el almacenamiento, escribe usuario y contraseña, y pulsa **Crear cuenta** o **Iniciar sesión**. Usuario: 3–40 letras, números, guion o guion bajo, sin distinguir mayúsculas. Contraseña: 10–256 caracteres. No hay correo, recuperación de contraseña ni servicios externos.

- **Servidor:** hash `crypto.scrypt` de 64 bytes, sal aleatoria de 16 bytes por cuenta y comparación `timingSafeEqual`. La sesión utiliza token aleatorio de 32 bytes en cookie `HttpOnly; SameSite=Strict`, caduca a los siete días y se elimina al cerrar sesión. Las sesiones viven en memoria: reiniciar el servidor exige volver a iniciar sesión. Se permiten diez intentos de autenticación/registro por IP cada quince minutos; las derivaciones simultáneas también están limitadas. Cada ruta de tareas, respaldos e importaciones filtra por cuenta; sin sesión responde 401. Las tareas antiguas sin propietario se asignan **solo a la primera cuenta del servidor creada**. Haz ese registro antes de compartir la instalación.
- **Local:** cuentas en IndexedDB y una base de tareas separada por ID aleatorio de cuenta. La contraseña se verifica con PBKDF2-SHA256, 310 000 iteraciones, sal aleatoria de 16 bytes y Web Crypto. La sesión local dura hasta cerrar sesión o recargar; vuelve a introducir la contraseña al abrir. Cambiar de navegador, perfil, origen o puerto crea otro almacenamiento. Borrar los datos del sitio elimina las cuentas y tareas locales. La instalación como app puede utilizar otro almacén según el navegador: exporta/importa para trasladarlo si hace falta.

Las cuentas locales y del servidor son independientes, aunque utilices el mismo nombre. Los datos locales y los respaldos **no están cifrados**: una persona con acceso al perfil del dispositivo o sus herramientas de desarrollo puede leerlos. El hash protege la contraseña; no sustituye el bloqueo del dispositivo. El servidor guarda hashes, sales y tareas, nunca contraseñas en texto plano. No hay terceros ni telemetría. El repositorio excluye datos generados, copias, archivos `.env` y carpetas `data/` y `backups/`; guarda los datos personales fuera del repositorio público y revisa lo que añadas a Git.

## Carpetas y sincronización

**Guardar en carpeta del dispositivo** exige un clic, una confirmación clara, elegir la carpeta y conceder `requestPermission({mode:'readwrite'})` antes de crear o escribir `mis-tareas.json`. Se reemplaza ese archivo si ya existe. **Importar desde carpeta del dispositivo** exige la misma secuencia con permiso de lectura y una segunda confirmación antes de fusionar. No se guardan identificadores de carpetas ni se accede a ellas al abrir, al iniciar sesión o en segundo plano. Cancelar o denegar permisos no modifica tareas ni escribe archivos. Son copias manuales; editar una tarea después no actualiza la carpeta.

Si el navegador no admite `showDirectoryPicker`, usa **Exportar JSON** / **Importar JSON** en «Resumen por categoría y respaldos». El navegador gestiona la descarga y la selección del archivo.

Desde una cuenta local, despliega **Sincronizar con el servidor**, introduce las credenciales de una cuenta del servidor ya creada y confirma **Conectar y sincronizar**. La app inicia sesión por cookie, descarga un respaldo de esa cuenta, lo fusiona con IndexedDB y sube la colección fusionada. En IDs coincidentes gana la versión del servidor; los IDs distintos se conservan. La sincronización solo se ejecuta por esa acción y con conexión; nunca se guardan las credenciales. No hay sincronización automática, cola de cambios, reloj de versiones ni propagación de eliminaciones: una tarea borrada en un lado puede reaparecer desde el otro. Evita editar en ambos lados durante la operación y exporta una copia antes. Si la subida falla, lo descargado ya queda en el dispositivo; puedes reintentar. Para crear primero una cuenta del servidor, cierra sesión y usa el almacenamiento Servidor.

## Organizar tus tareas

- Categorías: **Prepa**, **Proyectos personales**, **Aprendizaje**, **Trabajo**, **Personal**, **Casa**, **Salud** y **Compras**, además de Sin categoría.
- Prepa permite materia opcional y tipo opcional: tarea, examen, proyecto o exposición.
- Crea o edita título, prioridad, fecha límite, etiquetas separadas por comas, notas largas y subtareas. Cada checklist tiene barra y porcentaje; completar la tarea principal es una acción independiente.
- Repite tareas cada día, semana o mes. Al marcar una pendiente como completada, el servidor crea **una** sucesora desde la fecha límite anterior, con notas y etiquetas copiadas y todos los pasos sin marcar. Una tarea atrasada avanza un periodo, aunque la nueva fecha siga vencida. No exige completar los pasos para cerrar la tarea.
- Las repeticiones mensuales mantienen el día original: 31 de enero → 28/29 de febrero → 31 de marzo. Si editas fecha o frecuencia, la siguiente repetición se ancla a la nueva fecha. Reabrir y completar otra vez la misma tarea no vuelve a generar una sucesora, incluso si la sucesora fue eliminada. Para iniciar otra serie, crea una tarea nueva.
- Vistas: Pendientes, Hoy, Próximos 7 días, Vencidas, Sin fecha, Completadas y Todas. Próximos 7 días incluye hoy y los seis días siguientes. Las vistas de fecha muestran pendientes; Completadas muestra las terminadas.
- Combina vista, categoría, prioridad, etiqueta exacta, materia parcial, tipo y búsqueda. La búsqueda ignora acentos y mayúsculas y abarca título, notas, materia, categoría, tipo, etiquetas y subtareas. Ordena por fecha, prioridad, creación o alfabéticamente.
- El resumen usa todas las tareas, independientemente de los filtros. La semana va de lunes a domingo; la racha cuenta días consecutivos con al menos una tarea completada y puede terminar hoy o ayer. Al reabrir o borrar tareas, dejan de contar. Tareas antiguas sin fecha de completado no suman a semana o racha. Fechas y estadísticas usan el calendario local del navegador.
- Consulta los pendientes por categoría en el panel lateral o, en móvil, en «Resumen por categoría y respaldos».
- Elimina tareas y usa **Deshacer** mientras su aviso siga disponible. Borrar completadas pide confirmación. Deshacer restaura los IDs y los datos del último borrado; no se conserva después de recargar.
- Modo oscuro según el sistema, con selección guardada en el navegador. Diseño móvil primero, etiquetas de campos, controles de teclado, diálogo accesible, foco visible y avisos de error. Los errores al guardar conservan el formulario para reintentar.

## Respaldos y migración

En «Resumen por categoría y respaldos», exporta un JSON o importa uno:

- **Fusionar** (predeterminado): conserva otras tareas y actualiza los IDs coincidentes con la versión del respaldo. No crea duplicados con el mismo ID.
- **Reemplazar**: sustituye todas las tareas, con confirmación. Exporta una copia antes.

La importación valida el conjunto completo antes de escribir. Una lista vacía es válida y, al reemplazar, vacía la colección. Importar tareas completadas no genera recurrencias. Los respaldos contienen notas y todo el contenido de tus tareas; guárdalos donde decidas conservar tus datos.

El archivo interno tiene formato `{ "version": 2, "usuarios": [...], "tareas": [...] }`, con `usuarioId` en cada tarea asignada. Los respaldos descargables contienen únicamente las tareas de la cuenta, sin hashes, sales ni propietarios. Al arrancar, se convierten automáticamente listas antiguas (incluidas `{id, texto, hecha}`) y contenedores `{tareas: [...]}` de versión 1 o sin versión. La API sigue devolviendo una **lista** en `GET /api/tareas`.

La migración añade valores predeterminados, conserva IDs (los numéricos pasan a texto), convierte Estudio en Aprendizaje y guarda categorías históricas desconocidas como etiquetas. No inventa fechas de creación o completado para tareas antiguas. Antes de modificar el formato, conserva el original como `tareas.json.migracion-<marca-de-tiempo>.bak`. Un archivo corrupto o incompatible detiene el arranque sin sobrescribirlo. Las escrituras usan archivo temporal y renombrado; solo debe ejecutarse una instancia del servidor por `DATA_DIR`.

Límites: 10 000 tareas por cuenta, 5 MB por petición y aproximadamente 5 MB para el conjunto guardado (incluidas todas las cuentas en el servidor, por cuenta en modo local), con espacio reservado para la exportación. Los límites evitan cargar archivos ilimitados en memoria.

## API

Todas las respuestas de datos son JSON. Tareas, respaldos e importaciones requieren la cookie de sesión y se limitan a su cuenta. Un ID de otra cuenta devuelve 404. `/api/config` es público. Las peticiones de escritura con un encabezado Origin ajeno se rechazan con 403.

| Método | Ruta | Resultado |
| --- | --- | --- |
| POST | `/api/registro` | `{usuario, password}`; crea cuenta y sesión, 201 |
| POST | `/api/login` | `{usuario, password}`; inicia sesión, 200; contraseña incorrecta: 401 |
| GET | `/api/sesion` | Nombre de la cuenta actual; 401 sin sesión |
| POST | `/api/logout` | Invalida sesión y elimina cookie; 204 |

Registro duplicado: 409. Límite de autenticación: 429 con `Retry-After`. No se exponen hashes ni sales por HTTP.

| Método | Ruta | Resultado |
| --- | --- | --- |
| GET | `/api/tareas` | Lista completa |
| GET | `/api/tareas/:id` | Una tarea |
| POST | `/api/tareas` | Crea una tarea; 201 con la tarea |
| PATCH | `/api/tareas/:id` | Edita campos; 200 con la tarea. `{}` alterna `hecha` |
| DELETE | `/api/tareas/:id` | Elimina una tarea; 204 |
| DELETE | `/api/tareas?hechas=1` | Elimina completadas; 204 |
| GET | `/api/config` | Categorías, tipos y recurrencias admitidos |
| GET | `/api/respaldo` | `{version: 2, exportado, tareas}` descargable |
| POST | `/api/importar?modo=fusionar` | Importa; `{importadas, total}`. También admite `modo=reemplazar` |

Ejemplo de creación (solo `texto` es obligatorio):

```json
{
  "texto": "Preparar exposición",
  "categoria": "Prepa",
  "materia": "Historia",
  "tipo": "exposición",
  "prioridad": "alta",
  "vence": "2027-02-15",
  "recurrencia": "",
  "etiquetas": ["equipo", "repaso"],
  "notas": "Preparar el guion y revisar las fuentes.\nEnsayar al final.",
  "subtareas": [
    {"texto": "Preparar guion", "hecha": false},
    {"texto": "Ensayar", "hecha": false}
  ]
}
```

Para editar subtareas, envía la lista completa en `subtareas`. Los IDs se generan cuando faltan; conserva los recibidos para mantener su identidad. Las notas y el contenido importado se muestran como texto, sin interpretar HTML.

| Campo | Validación y valor predeterminado |
| --- | --- |
| `texto` | Cadena no vacía; se recorta a 200 caracteres por compatibilidad |
| `hecha` | Booleano; `false`. Las transiciones gestionan `completada` y recurrencias |
| `categoria` | Una categoría admitida; `""` o `null` para ninguna. Estudio se acepta como alias de Aprendizaje |
| `prioridad` | `alta`, `media` o `baja`; `media` |
| `vence` | Fecha real `AAAA-MM-DD`, años 0100–9998; `""` o `null` para quitarla |
| `materia` | Cadena de hasta 100 caracteres; vacía; solo en Prepa |
| `tipo` | `""`, `tarea`, `examen`, `proyecto` o `exposición`; solo en Prepa |
| `notas` | Cadena de hasta 20 000 caracteres; vacía |
| `etiquetas` | Hasta 30 cadenas no vacías de hasta 50 caracteres; `[]`; elimina duplicados idénticos |
| `subtareas` | Hasta 100 objetos con texto no vacío de hasta 200 caracteres, `hecha` booleana opcional e `id` opcional único de hasta 100 caracteres; `[]` |
| `recurrencia` | `""`, `diaria`, `semanal` o `mensual`; requiere fecha si se repite |

Cambiar la categoría fuera de Prepa limpia materia y tipo si no se envían; si se envían valores no vacíos fuera de Prepa, responde 400. `id`, `creada`, `completada`, `siguienteId` y `diaRecurrencia` son metadatos del servidor (los dos últimos se incluyen en respaldos para conservar la serie). POST/PATCH ignoran campos desconocidos; un PATCH con solo campos desconocidos devuelve 400.

Datos inválidos o JSON mal formado: **400** con `{error}`; tarea inexistente: **404**; petición demasiado grande: **413**; fallo de almacenamiento: **500**. No se aplica parcialmente una edición ni una importación fallida.

## Verificar

```sh
node test.js
# o: npm test
```

Las pruebas usan únicamente módulos estándar. Arrancan el servidor en un Worker con puerto libre y `DATA_DIR` temporal, hacen peticiones HTTP reales y limpian los recursos al terminar. Cubren registro, login, contraseña incorrecta, hashes con sal sin contraseña, cookies y logout, límite de intentos, 401, aislamiento entre cuentas (incluidos respaldos, importaciones, borrado e IDs coincidentes después de reiniciar), manifest, service worker e iconos. Conservan las pruebas de creación, edición, validaciones, recurrencias, concurrencia, reinicio, migración y protección de archivos corruptos. También verifican las reglas de mutación locales y la sintaxis del JavaScript de la interfaz y sus módulos. No tocan el archivo real de tareas. IndexedDB en navegador, la instalación en el sistema operativo, la recarga sin conexión y los diálogos nativos de permisos requieren una comprobación manual en cada navegador.

## Archivos

- `server.js`: API, persistencia, migración y servidor de la página.
- `public/index.html`: interfaz completa, sin bibliotecas externas.
- `public/task-model.js`: validación y reglas compartidas entre servidor y navegador.
- `public/local.js`: cuentas PBKDF2 y persistencia IndexedDB por cuenta.
- `public/manifest.json`, `public/sw.js`, `public/icon*`: PWA y shell sin conexión.
- `test.js`: pruebas de integración, ejecutables con Node.js.
- `tareas.json`: almacenamiento generado automáticamente dentro de `DATA_DIR`.
- `CHANGELOG.md`: cambios y antecedentes.
