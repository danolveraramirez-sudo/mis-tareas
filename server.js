// Mis tareas: Node.js y módulos estándar, sin servicios externos.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const DATA_DIR = process.env.DATA_DIR || __dirname;
const DATA = path.join(DATA_DIR, 'tareas.json');
const CATEGORIAS = ['', 'Prepa', 'Proyectos personales', 'Aprendizaje', 'Trabajo', 'Personal', 'Casa', 'Salud', 'Compras'];
const TIPOS = ['', 'tarea', 'examen', 'proyecto', 'exposición'];
const RECURRENCIAS = ['', 'diaria', 'semanal', 'mensual'];
const LIMITE = 5 * 1024 * 1024;
const MAX_TAREAS = 10000;
const campos = ['texto', 'hecha', 'categoria', 'prioridad', 'vence', 'materia', 'tipo', 'notas', 'etiquetas', 'subtareas', 'recurrencia'];
const fallo = mensaje => Object.assign(new Error(mensaje), { status: 400 });
const objeto = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const tiene = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
function cadena(v, nombre, max, vacio = true) {
  if (typeof v !== 'string' || v.length > max || (!vacio && !v.trim())) throw fallo(`${nombre}: texto ${vacio ? 'de hasta' : 'obligatorio, de hasta'} ${max} caracteres`);
  return v.trim();
}
function opcion(v, opciones, nombre) {
  if (!opciones.includes(v)) throw fallo(`${nombre} no válida`);
  return v;
}
function fecha(v) {
  if (v === null || v === '') return '';
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v < '0100-01-01' || v > '9998-12-31') throw fallo('Fecha no válida');
  const d = new Date(v + 'T12:00:00Z');
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw fallo('Fecha no válida');
  return v;
}
function instante(v, nombre) {
  if (typeof v !== 'string' || !Number.isFinite(Date.parse(v))) throw fallo(`${nombre} no válida`);
  return new Date(v).toISOString();
}
function validar(b, parcial = false) {
  if (!objeto(b)) throw fallo('Se esperaba un objeto JSON');
  const r = {};
  if (!parcial || tiene(b, 'texto')) {
    // Compatibilidad con el límite histórico del título.
    if (typeof b.texto !== 'string' || !b.texto.trim()) throw fallo('El texto es obligatorio');
    r.texto = b.texto.trim().slice(0, 200);
  }
  for (const k of campos.filter(k => k !== 'texto')) {
    if (!tiene(b, k)) continue;
    const v = b[k];
    if (k === 'hecha') { if (typeof v !== 'boolean') throw fallo('hecha debe ser booleano'); r[k] = v; }
    if (k === 'categoria') r[k] = opcion(v === 'Estudio' ? 'Aprendizaje' : v === null ? '' : v, CATEGORIAS, 'Categoría');
    if (k === 'prioridad') r[k] = opcion(v, ['alta', 'media', 'baja'], 'Prioridad');
    if (k === 'vence') r[k] = fecha(v);
    if (k === 'materia') r[k] = cadena(v, 'Materia', 100);
    if (k === 'tipo') r[k] = opcion(v, TIPOS, 'Tipo');
    if (k === 'notas') r[k] = cadena(v, 'Notas', 20000);
    if (k === 'recurrencia') r[k] = opcion(v, RECURRENCIAS, 'Recurrencia');
    if (k === 'etiquetas') {
      if (!Array.isArray(v) || v.length > 30) throw fallo('Máximo 30 etiquetas');
      r[k] = [...new Set(v.map(s => cadena(s, 'Etiqueta', 50, false)))];
    }
    if (k === 'subtareas') {
      if (!Array.isArray(v) || v.length > 100) throw fallo('Máximo 100 subtareas');
      const ids = new Set();
      r[k] = v.map(s => {
        if (!objeto(s) || (tiene(s, 'hecha') && typeof s.hecha !== 'boolean')) throw fallo('Subtarea no válida');
        const id = tiene(s, 'id') ? cadena(s.id, 'ID de subtarea', 100, false) : crypto.randomUUID();
        if (ids.has(id)) throw fallo('ID de subtarea duplicado');
        ids.add(id);
        return { id, texto: cadena(s.texto, 'Subtarea', 200, false), hecha: s.hecha || false };
      });
    }
  }
  return r;
}
function nueva(b) {
  return { id: crypto.randomUUID(), texto: '', hecha: false, categoria: '', prioridad: 'media', vence: '', materia: '', tipo: '', notas: '', etiquetas: [], subtareas: [], recurrencia: '', creada: new Date().toISOString(), ...validar(b) };
}
function coherencia(t) {
  if (t.categoria !== 'Prepa' && (t.materia || t.tipo)) throw fallo('Materia y tipo solo se usan en Prepa');
  if (t.recurrencia && !t.vence) throw fallo('Una tarea recurrente necesita fecha límite');
}
function siguienteFecha(t) {
  const d = new Date(t.vence + 'T12:00:00Z');
  if (t.recurrencia === 'mensual') {
    const dia = t.diaRecurrencia || d.getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1);
    const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(dia, ultimo));
  } else d.setUTCDate(d.getUTCDate() + (t.recurrencia === 'semanal' ? 7 : 1));
  return fecha(d.toISOString().slice(0, 10));
}
function guardar(lista) {
  const contenido = JSON.stringify({ version: 2, tareas: lista }, null, 2);
  // Reservar espacio para la fecha de exportación: todo respaldo debe poder importarse.
  if (Buffer.byteLength(contenido, 'utf8') > LIMITE - 512) throw fallo('Los datos superan 5 MB. Exporta y archiva tareas antiguas antes de agregar más');
  fs.writeFileSync(DATA + '.tmp', contenido);
  fs.renameSync(DATA + '.tmp', DATA);
}
function convertir(datos) {
  const lista = Array.isArray(datos) ? datos : objeto(datos) && Array.isArray(datos.tareas) ? datos.tareas : null;
  if (!lista || lista.length > MAX_TAREAS || (objeto(datos) && tiene(datos, 'version') && ![1, 2].includes(datos.version))) throw fallo('Formato de respaldo no compatible');
  const ids = new Set();
  return lista.map(b => {
    if (!objeto(b)) throw fallo('Tarea no válida en respaldo');
    const copia = { ...b };
    if (copia.categoria === 'Estudio') copia.categoria = 'Aprendizaje';
    // Conservar categorías históricas desconocidas como etiquetas.
    if (typeof copia.categoria === 'string' && !CATEGORIAS.includes(copia.categoria)) {
      copia.etiquetas = [...(copia.etiquetas || []), copia.categoria]; copia.categoria = '';
    }
    const t = nueva(copia);
    if (tiene(b, 'id')) {
      t.id = cadena(typeof b.id === 'number' ? String(b.id) : b.id, 'ID', 100, false);
      if (!/^[\w-]+$/.test(t.id)) throw fallo('ID no válido');
    }
    if (ids.has(t.id)) throw fallo('ID de tarea duplicado');
    ids.add(t.id);
    // No inventar fechas para tareas viejas: no deben sumar a las estadísticas.
    t.creada = b.creada ? instante(b.creada, 'Fecha de creación') : '';
    if (t.hecha && b.completada) t.completada = instante(b.completada, 'Fecha de completado');
    if (b.siguienteId) t.siguienteId = cadena(b.siguienteId, 'Siguiente ID', 100, false);
    if (b.diaRecurrencia !== undefined) {
      if (!Number.isInteger(b.diaRecurrencia) || b.diaRecurrencia < 1 || b.diaRecurrencia > 31) throw fallo('Día de recurrencia no válido');
      t.diaRecurrencia = b.diaRecurrencia;
    }
    coherencia(t);
    return t;
  });
}
fs.mkdirSync(DATA_DIR, { recursive: true });
let tareas = [];
if (fs.existsSync(DATA)) {
  // Un archivo ilegible detiene el arranque: nunca se sustituye por una lista vacía.
  const original = fs.readFileSync(DATA, 'utf8');
  const datos = JSON.parse(original.replace(/^\uFEFF/, ''));
  tareas = convertir(datos);
  if (!isDeepStrictEqual(datos, { version: 2, tareas })) {
    fs.writeFileSync(DATA + `.migracion-${Date.now()}.bak`, original, { flag: 'wx' });
    guardar(tareas);
  }
}
function json(res, status, datos) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(datos === undefined ? '' : JSON.stringify(datos));
}
function cuerpo(req) {
  return new Promise((resolve, reject) => {
    let total = 0; const partes = []; let excedido = false;
    req.on('data', c => {
      total += c.length;
      if (total > LIMITE) { excedido = true; partes.length = 0; reject(Object.assign(new Error('Petición demasiado grande (máximo 5 MB)'), { status: 413 })); }
      else if (!excedido) partes.push(c);
    });
    req.on('end', () => {
      if (excedido) return;
      try { resolve(JSON.parse(Buffer.concat(partes).toString('utf8') || '{}')); }
      catch { reject(fallo('JSON no válido')); }
    });
    req.on('error', reject);
    req.on('aborted', () => reject(fallo('Petición interrumpida')));
  });
}
const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(fs.readFileSync(path.join(__dirname, 'public', 'index.html')));
    }
    if (req.method === 'GET' && url.pathname === '/api/config') return json(res, 200, { categorias: CATEGORIAS, tipos: TIPOS, recurrencias: RECURRENCIAS });
    if (req.method === 'GET' && url.pathname === '/api/respaldo') {
      res.setHeader('Content-Disposition', 'attachment; filename="mis-tareas.json"');
      return json(res, 200, { version: 2, exportado: new Date().toISOString(), tareas });
    }
    if (req.method === 'POST' && url.pathname === '/api/importar') {
      const b = await cuerpo(req);
      const modo = url.searchParams.get('modo') || 'fusionar';
      if (!['fusionar', 'reemplazar'].includes(modo)) throw fallo('Modo de importación no válido');
      const importadas = convertir(b);
      const mapa = new Map((modo === 'fusionar' ? tareas : []).map(t => [t.id, t]));
      importadas.forEach(t => mapa.set(t.id, t));
      const lista = [...mapa.values()];
      if (lista.length > MAX_TAREAS) throw fallo('Máximo 10000 tareas');
      guardar(lista); tareas = lista;
      return json(res, 200, { importadas: importadas.length, total: tareas.length });
    }
    const m = url.pathname.match(/^\/api\/tareas(?:\/([\w-]+))?$/);
    if (!m) return json(res, 404, { error: 'No encontrado' });
    const id = m[1];
    if (req.method === 'GET' && !id) return json(res, 200, tareas);
    // Leer el cuerpo antes de tomar la copia evita perder escrituras concurrentes.
    const b = ['POST', 'PATCH'].includes(req.method) ? await cuerpo(req) : null;
    let lista = tareas.slice();
    if (req.method === 'POST' && !id) {
      if (lista.length >= MAX_TAREAS) throw fallo('Máximo 10000 tareas');
      const t = nueva(b); coherencia(t);
      if (t.hecha) t.completada = new Date().toISOString();
      lista.push(t); guardar(lista); tareas = lista;
      return json(res, 201, t);
    }
    const posicion = lista.findIndex(t => t.id === id);
    if (id && posicion < 0) return json(res, 404, { error: 'Tarea no encontrada' });
    if (req.method === 'GET' && id) return json(res, 200, lista[posicion]);
    if (req.method === 'PATCH' && id) {
      const cambios = validar(b, true);
      if (Object.keys(b).length === 0) cambios.hecha = !lista[posicion].hecha;
      else if (!Object.keys(cambios).length) throw fallo('No hay campos de tarea válidos');
      const anterior = lista[posicion]; const t = { ...anterior, ...cambios };
      if (t.categoria !== 'Prepa' && !tiene(b, 'materia') && !tiene(b, 'tipo')) { t.materia = ''; t.tipo = ''; }
      coherencia(t);
      if (t.vence !== anterior.vence || t.recurrencia !== anterior.recurrencia) delete t.diaRecurrencia;
      if (t.hecha !== anterior.hecha) {
        if (t.hecha) {
          t.completada = new Date().toISOString();
          if (t.recurrencia && !t.siguienteId) {
            if (lista.length >= MAX_TAREAS) throw fallo('Máximo 10000 tareas');
            const siguiente = { ...t, id: crypto.randomUUID(), hecha: false, creada: t.completada, vence: siguienteFecha(t), subtareas: t.subtareas.map(s => ({ ...s, id: crypto.randomUUID(), hecha: false })), diaRecurrencia: t.diaRecurrencia || Number(t.vence.slice(8)) };
            delete siguiente.completada; delete siguiente.siguienteId;
            t.siguienteId = siguiente.id; lista.push(siguiente);
          }
        } else delete t.completada;
      }
      lista[posicion] = t; guardar(lista); tareas = lista;
      return json(res, 200, t);
    }
    if (req.method === 'DELETE' && (id || url.searchParams.get('hechas') === '1')) {
      lista = lista.filter(t => id ? t.id !== id : !t.hecha);
      guardar(lista); tareas = lista; return json(res, 204);
    }
    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    json(res, 405, { error: 'Método no permitido' });
  } catch (e) {
    if (!e.status) console.error('Error al procesar la petición:', e.message);
    json(res, e.status || 500, { error: e.status ? e.message : 'No se pudieron guardar o leer los datos' });
  }
});
servidor.listen(process.env.PORT || 8000, process.env.HOST || '0.0.0.0', () => {
  console.log(`Mis tareas en puerto ${servidor.address().port}`);
});
