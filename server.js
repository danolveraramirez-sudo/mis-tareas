// Mis tareas: Node.js y módulos estándar, sin servicios externos.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const DATA_DIR = process.env.DATA_DIR || __dirname;
const DATA = path.join(DATA_DIR, 'tareas.json');
const { CATEGORIAS, TIPOS, RECURRENCIAS, LIMITE, MAX_TAREAS, fallo, objeto, tiene, cadena, nueva, validar, coherencia, siguienteFecha, convertir } = require('./public/task-model.js');
let usuarios = [];
function guardarDisco(lista, cuentas = usuarios) {
  const contenido = JSON.stringify({ version: 2, usuarios: cuentas, tareas: lista }, null, 2);
  // Reservar espacio para la fecha de exportación: todo respaldo debe poder importarse.
  if (Buffer.byteLength(contenido, 'utf8') > LIMITE - 512) throw fallo('Los datos superan 5 MB. Exporta y archiva tareas antiguas antes de agregar más');
  fs.writeFileSync(DATA + '.tmp', contenido);
  fs.renameSync(DATA + '.tmp', DATA);
}
fs.mkdirSync(DATA_DIR, { recursive: true });
let almacen = [];
if (fs.existsSync(DATA)) {
  // Un archivo ilegible detiene el arranque: nunca se sustituye por una lista vacía.
  const original = fs.readFileSync(DATA, 'utf8');
  const datos = JSON.parse(original.replace(/^\uFEFF/, ''));
  usuarios = datos.usuarios || [];
  if (!Array.isArray(usuarios) || usuarios.some(u => !objeto(u) || typeof u.id !== 'string' || !/^[a-z0-9_-]{3,40}$/.test(u.nombre) || !/^[a-f0-9]{32}$/.test(u.sal) || !/^[a-f0-9]{128}$/.test(u.hash)) || new Set(usuarios.map(u => u.id)).size !== usuarios.length || new Set(usuarios.map(u => u.nombre)).size !== usuarios.length) throw new Error('Archivo de cuentas no válido');
  if (!usuarios.length) almacen = convertir(datos);
  else {
    // Un mismo ID de respaldo puede existir en cuentas distintas.
    convertir({ ...datos, tareas: [] });
    if (!Array.isArray(datos.tareas)) throw new Error('Archivo de tareas no válido');
    const grupos = new Map();
    datos.tareas.forEach((t, i) => {
      if (!objeto(t) || !usuarios.some(u => u.id === t.usuarioId)) throw new Error('Propietario de tarea no válido');
      if (!grupos.has(t.usuarioId)) grupos.set(t.usuarioId, []);
      grupos.get(t.usuarioId).push({ t, i });
    });
    almacen = new Array(datos.tareas.length);
    for (const [usuarioId, grupo] of grupos) convertir({ version: 2, tareas: grupo.map(x => x.t) }).forEach((t, i) => { almacen[grupo[i].i] = { ...t, usuarioId }; });
  }
  if (!isDeepStrictEqual(datos, { version: 2, usuarios, tareas: almacen })) {
    fs.writeFileSync(DATA + `.migracion-${Date.now()}.bak`, original, { flag: 'wx' });
    guardarDisco(almacen);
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

const { promisify } = require('node:util');
const derivar = promisify(crypto.scrypt);
const sesiones = new Map(), intentos = new Map();
const DURACION = 7 * 24 * 60 * 60 * 1000;
let hashesActivos = 0;
async function hashClave(clave, sal) {
  if (hashesActivos >= 4) throw Object.assign(new Error('Inténtalo de nuevo en unos segundos'), { status: 429 });
  hashesActivos++;
  try { return await derivar(clave, sal, 64); } finally { hashesActivos--; }
}
function credenciales(b) {
  if (!objeto(b) || typeof b.usuario !== 'string' || !/^[a-zA-Z0-9_-]{3,40}$/.test(b.usuario) || typeof b.password !== 'string' || b.password.length < 10 || b.password.length > 256) throw fallo('Usuario: 3-40 letras, números, _ o -. Contraseña: 10-256 caracteres.');
  return { nombre: b.usuario.toLowerCase(), clave: b.password };
}
function sesion(req) {
  const token = (req.headers.cookie || '').match(/(?:^|;\s*)sesion=([a-f0-9]{64})(?:;|$)/)?.[1];
  const s = sesiones.get(token);
  if (s && s.expira > Date.now()) return { ...s, token };
  sesiones.delete(token); return null;
}
function crearSesion(req, res, cuenta) {
  for (const [t, s] of sesiones) if (s.expira <= Date.now()) sesiones.delete(t);
  if (sesiones.size >= 10000) sesiones.delete(sesiones.keys().next().value);
  const token = crypto.randomBytes(32).toString('hex');
  sesiones.set(token, { usuarioId: cuenta.id, expira: Date.now() + DURACION });
  res.setHeader('Set-Cookie', 'sesion=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800' + (req.socket.encrypted || process.env.COOKIE_SECURE === '1' ? '; Secure' : ''));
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
    if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin && req.headers.origin !== 'http://' + req.headers.host && req.headers.origin !== 'https://' + req.headers.host) return json(res, 403, { error: 'Origen no permitido' });
    const archivos = { '/manifest.json': 'application/manifest+json', '/sw.js': 'text/javascript', '/task-model.js': 'text/javascript', '/local.js': 'text/javascript', '/icon.svg': 'image/svg+xml', '/icon-192.png': 'image/png', '/icon-512.png': 'image/png' };
    if (req.method === 'GET' && archivos[url.pathname]) {
      res.writeHead(200, { 'Content-Type': archivos[url.pathname], 'Cache-Control': 'no-cache' });
      return res.end(fs.readFileSync(path.join(__dirname, 'public', url.pathname.slice(1))));
    }
    if (req.method === 'POST' && ['/api/registro', '/api/login'].includes(url.pathname)) {
      const ahora = Date.now(), ip = req.socket.remoteAddress;
      for (const [k, v] of intentos) if (v.hasta <= ahora) intentos.delete(k);
      const contador = intentos.get(ip) || { n: 0, hasta: ahora + 15 * 60 * 1000 };
      if (contador.n >= 10 || intentos.size >= 10000 && !intentos.has(ip)) {
        res.setHeader('Retry-After', '900'); return json(res, 429, { error: 'Demasiados intentos. Espera 15 minutos.' });
      }
      contador.n++; intentos.set(ip, contador);
      const { nombre, clave } = credenciales(await cuerpo(req));
      let cuenta = usuarios.find(u => u.nombre === nombre);
      if (url.pathname === '/api/registro') {
        if (cuenta) return json(res, 409, { error: 'El usuario ya existe' });
        const sal = crypto.randomBytes(16).toString('hex'), hash = (await hashClave(clave, sal)).toString('hex');
        // Comprobar otra vez después del hash asíncrono.
        if (usuarios.some(u => u.nombre === nombre)) return json(res, 409, { error: 'El usuario ya existe' });
        cuenta = { id: crypto.randomUUID(), nombre, sal, hash };
        const lista = usuarios.length ? almacen : almacen.map(t => ({ ...t, usuarioId: cuenta.id }));
        const cuentas = [...usuarios, cuenta]; guardarDisco(lista, cuentas); almacen = lista; usuarios = cuentas;
      } else {
        const hash = await hashClave(clave, cuenta?.sal || '00000000000000000000000000000000');
        if (!cuenta || !crypto.timingSafeEqual(hash, Buffer.from(cuenta.hash, 'hex'))) return json(res, 401, { error: 'Usuario o contraseña incorrectos' });
      }
      crearSesion(req, res, cuenta);
      return json(res, url.pathname === '/api/registro' ? 201 : 200, { id: cuenta.id, nombre: cuenta.nombre });
    }
    const actual = sesion(req);
    if (url.pathname === '/api/sesion') return actual ? json(res, 200, { nombre: usuarios.find(u => u.id === actual.usuarioId).nombre }) : json(res, 401, { error: 'Inicia sesión' });
    if (url.pathname === '/api/logout' && req.method === 'POST') {
      if (actual) sesiones.delete(actual.token);
      res.setHeader('Set-Cookie', 'sesion=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      return json(res, 204);
    }
    if (url.pathname.startsWith('/api/') && !actual) return json(res, 401, { error: 'Inicia sesión' });
    const cuerpoTareas = ['POST', 'PATCH'].includes(req.method) && (url.pathname.startsWith('/api/tareas') || url.pathname === '/api/importar') ? await cuerpo(req) : null;
    // La colección visible y cada escritura pertenecen exclusivamente a esta cuenta.
    const usuarioId = actual?.usuarioId;
    let tareas = almacen.filter(t => t.usuarioId === usuarioId).map(({ usuarioId, ...t }) => t);
    function guardar(lista) {
      const completa = [...almacen.filter(t => t.usuarioId !== usuarioId), ...lista.map(t => ({ ...t, usuarioId }))];
      guardarDisco(completa); almacen = completa;
    }

    if (req.method === 'GET' && url.pathname === '/api/respaldo') {
      res.setHeader('Content-Disposition', 'attachment; filename="mis-tareas.json"');
      return json(res, 200, { version: 2, exportado: new Date().toISOString(), tareas });
    }
    if (req.method === 'POST' && url.pathname === '/api/importar') {
      const b = cuerpoTareas;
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
    const b = cuerpoTareas;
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
