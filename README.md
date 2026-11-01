# Mis tareas

Sistema personal de tareas en español. Node.js 18 o superior, sin dependencias npm, fuentes externas ni servicios de pago. La interfaz vive en `public/index.html` y los datos en `DATA_DIR/tareas.json`.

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

Valores predeterminados: `PORT=8000`, `HOST=0.0.0.0`, `DATA_DIR` es la carpeta del proyecto. `PORT=0` asigna un puerto libre y el servidor imprime el puerto real. La aplicación no incluye cuentas ni autenticación; para uso personal en tu equipo, usa `HOST=127.0.0.1`. Si despliegas en Docker o un alojamiento, monta almacenamiento persistente en `DATA_DIR`: un disco efímero pierde los archivos al recrear la instancia. El Dockerfile utiliza `/data`.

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

El archivo actual tiene formato `{ "version": 2, "tareas": [...] }`. Al arrancar, se convierten automáticamente listas antiguas (incluidas `{id, texto, hecha}`) y contenedores `{tareas: [...]}` de versión 1 o sin versión. La API sigue devolviendo una **lista** en `GET /api/tareas`.

La migración añade valores predeterminados, conserva IDs (los numéricos pasan a texto), convierte Estudio en Aprendizaje y guarda categorías históricas desconocidas como etiquetas. No inventa fechas de creación o completado para tareas antiguas. Antes de modificar el formato, conserva el original como `tareas.json.migracion-<marca-de-tiempo>.bak`. Un archivo corrupto o incompatible detiene el arranque sin sobrescribirlo. Las escrituras usan archivo temporal y renombrado; solo debe ejecutarse una instancia del servidor por `DATA_DIR`.

Límites: 10 000 tareas, 5 MB por petición y aproximadamente 5 MB para el conjunto guardado (con espacio reservado para la exportación). Esto garantiza que un respaldo exportado pueda volver a importarse. Los límites evitan cargar archivos ilimitados en memoria.

## API

Todas las respuestas de datos son JSON. Los endpoints anteriores conservan sus rutas y respuestas; se amplían las validaciones.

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

Las pruebas usan únicamente módulos estándar. Arrancan el servidor en un Worker con puerto libre y `DATA_DIR` temporal, hacen peticiones HTTP reales y limpian los recursos al terminar. Cubren creación, edición y subtareas, validaciones, recurrencias y fin de mes, peticiones concurrentes, reinicio, importación/exportación, endpoints históricos, migración con copia y protección de datos corruptos. También verifican la sintaxis del JavaScript de la interfaz. No tocan el archivo real de tareas.

## Archivos

- `server.js`: API, persistencia, migración y servidor de la página.
- `public/index.html`: interfaz completa, sin bibliotecas externas.
- `test.js`: pruebas de integración, ejecutables con Node.js.
- `tareas.json`: almacenamiento generado automáticamente dentro de `DATA_DIR`.
- `CHANGELOG.md`: cambios y antecedentes.
