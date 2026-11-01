// Reglas compartidas entre Node.js y el navegador, sin dependencias.
(function(root) {
'use strict';
const crypto = typeof module !== 'undefined' && module.exports ? require('node:crypto') : root.crypto;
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

const modelo = { CATEGORIAS, TIPOS, RECURRENCIAS, LIMITE, MAX_TAREAS, fallo, objeto, tiene, cadena, nueva, validar, coherencia, siguienteFecha, convertir };
if (typeof module !== 'undefined' && module.exports) module.exports = modelo; else root.ModeloTareas = modelo;
})(globalThis);
