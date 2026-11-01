'use strict';
// Integración real por HTTP: solo módulos estándar de Node.js 18+.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { Worker } = require('node:worker_threads');
const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'mis-tareas-test-'));
const procesos = new Set();
let grupos = 0;
function correcto(nombre) { grupos++; console.log(`✓ ${nombre}`); }
async function arrancar(dir) {
  const hijo = new Worker(path.join(__dirname, 'server.js'), {
    env: { ...process.env, PORT: '0', HOST: '127.0.0.1', DATA_DIR: dir },
    stdout: true, stderr: true
  });
  procesos.add(hijo);
  let salida = '', errores = '';
  hijo.stderr.on('data', d => { errores += d; });
  const puerto = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('El servidor no arrancó: ' + errores)), 10000);
    hijo.stdout.on('data', d => {
      salida += d;
      const m = salida.match(/puerto (\d+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    hijo.once('error', e => { clearTimeout(timer); reject(e); });
    hijo.once('exit', code => { clearTimeout(timer); reject(new Error(`El servidor salió (${code}): ${errores}`)); });
  });
  const servidor = { hijo, base: `http://127.0.0.1:${puerto}` };
  let respuesta = await fetch(servidor.base + '/api/registro', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({usuario:'pruebas', password:'clave-ficticia-de-pruebas'}) });
  if(respuesta.status === 409) respuesta = await fetch(servidor.base + '/api/login', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({usuario:'pruebas',password:'clave-ficticia-de-pruebas'}) });
  assert.ok([200,201].includes(respuesta.status));
  servidor.cookie=respuesta.headers.get('set-cookie').split(';')[0];await respuesta.text();
  return servidor;
}
async function detener(servidor) {
  const hijo = servidor.hijo;
  await hijo.terminate();
  procesos.delete(hijo);
}
async function peticion(s, ruta, metodo = 'GET', datos, status = 200) {
  const res = await fetch(s.base + ruta, {
    method: metodo, headers: { 'Content-Type': 'application/json', Cookie: s.cookie || '' },
    body: datos === undefined ? undefined : JSON.stringify(datos), signal: AbortSignal.timeout(10000)
  });
  const texto = await res.text();
  assert.equal(res.status, status, `${metodo} ${ruta}: ${texto}`);
  return texto ? JSON.parse(texto) : null;
}
async function pruebas() {
  const contexto = vm.createContext({ crypto: crypto.webcrypto, URL, location: { origin: 'http://localhost' } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'public/task-model.js'), 'utf8'), contexto);
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'public/local.js'), 'utf8'), contexto);
  const local = vm.runInContext(`(() => {
    const cambiar = LocalTareas.cambiar;
    let resultado = cambiar([], '/api/tareas', 'POST', { texto: 'Repetición local', vence: '2027-01-31', recurrencia: 'mensual', subtareas: [{ texto: 'Paso', hecha: true }] });
    const id = resultado.respuesta.id;
    resultado = cambiar(resultado.lista, '/api/tareas/' + id, 'PATCH', { hecha: true });
    const siguiente = resultado.lista.find(t => t.id === resultado.respuesta.siguienteId);
    const vence = siguiente.vence, paso = siguiente.subtareas[0].hecha;
    resultado = cambiar(resultado.lista, '/api/tareas/' + siguiente.id, 'PATCH', { hecha: true });
    const marzo = resultado.lista.find(t => t.id === resultado.respuesta.siguienteId).vence;
    resultado = cambiar(resultado.lista, '/api/tareas/' + id, 'PATCH', { hecha: false });
    resultado = cambiar(resultado.lista, '/api/tareas/' + id, 'PATCH', { hecha: true });
    const cantidad = resultado.lista.length;
    let invalida = false;
    try { cambiar(resultado.lista, '/api/tareas', 'POST', { texto: 'Inválida', vence: '2027-02-29' }); } catch { invalida = true; }
    resultado = cambiar(resultado.lista, '/api/importar?modo=fusionar', 'POST', { version: 2, tareas: [{ id, texto: 'Restaurada' }] });
    const restaurada = resultado.lista.find(t => t.id === id).texto;
    resultado = cambiar(resultado.lista, '/api/tareas/' + id, 'DELETE', {});
    return { vence, paso, marzo, cantidad, invalida, restaurada, restantes: resultado.lista.length };
  })()`, contexto);
  assert.deepEqual(JSON.parse(JSON.stringify(local)), { vence: '2027-02-28', paso: false, marzo: '2027-03-31', cantidad: 3, invalida: true, restaurada: 'Restaurada', restantes: 2 });
  correcto('Reglas locales: recurrencia, fin de mes, checklist, validación, fusión y borrado');
  const dir = path.join(raiz, 'principal');
  let s = await arrancar(dir);
  const html = await (await fetch(s.base + '/')).text();
  assert.match(html, /<html lang="es">/);
  assert.match(html, /<dialog/);
  new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
  const config = await peticion(s, '/api/config');
  assert.deepEqual(config.categorias, ['', 'Prepa', 'Proyectos personales', 'Aprendizaje', 'Trabajo', 'Personal', 'Casa', 'Salud', 'Compras']);
  assert.deepEqual(await peticion(s, '/api/tareas'), []);

  for(const ruta of ['/manifest.json','/sw.js','/task-model.js','/local.js','/icon.svg','/icon-192.png','/icon-512.png']) {
    const r=await fetch(s.base+ruta);assert.equal(r.status,200);const contenido=await r.text();
    if(ruta.endsWith('.js'))new vm.Script(contenido);
    if(ruta==='/manifest.json'){const m=JSON.parse(contenido);assert.equal(m.display,'standalone');assert.ok(m.icons.some(i=>i.sizes==='512x512'));}
  }
  const anon={...s,cookie:''};
  for(const ruta of ['/api/tareas','/api/tareas/ajena','/api/respaldo'])await peticion(anon,ruta,'GET',undefined,401);
  for(const metodo of ['POST','PATCH','DELETE'])await peticion(anon,'/api/tareas/ajena',metodo,{},401);
  await peticion(anon,'/api/importar','POST',[],401);
  await peticion(anon,'/api/login','POST',{usuario:'pruebas',password:'contraseña-incorrecta'},401);
  await peticion(anon,'/api/registro','POST',{usuario:'pruebas',password:'otra-clave-ficticia'},409);
  const registro=await fetch(s.base+'/api/registro',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({usuario:'segunda',password:'segunda-clave-ficticia'})});
  assert.equal(registro.status,201);const cookie=registro.headers.get('set-cookie');
  assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);assert.match(cookie,/sesion=[a-f0-9]{64}/);
  assert.equal((await registro.json()).hash,undefined);
  const segunda={...s,cookie:cookie.split(';')[0]};
  const privada=await peticion(s,'/api/tareas','POST',{texto:'Tarea privada'},201);
  assert.deepEqual(await peticion(segunda,'/api/tareas'),[]);
  for(const metodo of ['GET','PATCH','DELETE'])await peticion(segunda,'/api/tareas/'+privada.id,metodo,metodo==='PATCH'?{texto:'Intrusión'}:undefined,404);
  await peticion(segunda,'/api/importar?modo=reemplazar','POST',{version:2,tareas:[{...privada,texto:'Propia',usuarioId:'falso'}]});
  await peticion(segunda,'/api/tareas?hechas=1','DELETE',undefined,204);
  assert.equal((await peticion(s,'/api/tareas/'+privada.id)).texto,'Tarea privada');
  assert.equal((await peticion(segunda,'/api/respaldo')).tareas.length,1);
  await peticion(segunda,'/api/importar?modo=reemplazar','POST',[]);
  assert.equal((await peticion(s,'/api/tareas')).length,1);
  await peticion(s,'/api/tareas/'+privada.id,'DELETE',undefined,204);
  const disco=JSON.parse(fs.readFileSync(path.join(dir,'tareas.json'),'utf8'));
  for(const u of disco.usuarios){assert.match(u.hash,/^[a-f0-9]{128}$/);assert.match(u.sal,/^[a-f0-9]{32}$/);assert.ok(!u.hash.includes('clave'));assert.equal(u.password,undefined);}
  assert.ok(!JSON.stringify(disco).includes('clave-ficticia'));
  assert.notEqual(disco.usuarios[0].sal,disco.usuarios[1].sal);
  await peticion(segunda,'/api/logout','POST',undefined,204);
  await peticion(segunda,'/api/tareas','GET',undefined,401);
  await peticion(anon,'/api/login','POST',{usuario:'segunda',password:'segunda-clave-ficticia'});
  const limite=await fetch(s.base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({usuario:'nadie',password:'clave-incorrecta'})});
  await limite.text();
  // Esta instancia ya consumió varios intentos: llegar al bloqueo en no más de diez.
  let status=limite.status;
  for(let i=0;i<10&&status!==429;i++){const r=await fetch(s.base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({usuario:'nadie',password:'clave-incorrecta'})});status=r.status;await r.text();}
  assert.equal(status,429);
  correcto('Cuentas, hash con sal, cookies, cierre de sesión, aislamiento completo, 401, límite de intentos y PWA');

  const t = await peticion(s, '/api/tareas', 'POST', {
    texto: '  Estudiar álgebra  ', categoria: 'Prepa', materia: 'Matemáticas', tipo: 'examen',
    notas: 'Instrucciones largas\n' + 'Repasar. '.repeat(800), etiquetas: ['repaso', 'equipo', 'repaso'],
    prioridad: 'alta', vence: '2028-02-29', subtareas: [{ texto: 'Leer apuntes' }, { texto: 'Resolver ejercicios', hecha: true }]
  }, 201);
  assert.equal(t.texto, 'Estudiar álgebra'); assert.equal(t.hecha, false);
  assert.deepEqual(t.etiquetas, ['repaso', 'equipo']); assert.equal(t.subtareas.length, 2);
  assert.ok(t.subtareas.every(x => x.id)); assert.equal(t.subtareas[0].hecha, false);
  assert.equal((await peticion(s, '/api/tareas/' + t.id)).materia, 'Matemáticas');
  const editada = await peticion(s, '/api/tareas/' + t.id, 'PATCH', {
    subtareas: t.subtareas.map(x => ({ ...x, hecha: true })), notas: 'Notas editadas\nSegunda línea'
  });
  assert.ok(editada.subtareas.every(x => x.hecha));
  assert.equal(editada.subtareas[0].id, t.subtareas[0].id);
  correcto('Crear, consultar y editar Prepa, notas, etiquetas y subtareas');

  const invalidos = [
    null, [], { texto: 123 }, { texto: ' ' }, { texto: 'x', categoria: 'Otra' },
    { texto: 'x', prioridad: 'urgente' }, { texto: 'x', prioridad: null },
    { texto: 'x', vence: '2027-02-29' }, { texto: 'x', vence: '2026-04-31' },
    { texto: 'x', vence: '2026-1-01' }, { texto: 'x', vence: 123 },
    { texto: 'x', hecha: 'sí' }, { texto: 'x', categoria: 'Prepa', tipo: 'otro' },
    { texto: 'x', materia: 'Química' }, { texto: 'x', tipo: 'tarea' },
    { texto: 'x', categoria: 'Prepa', materia: 'x'.repeat(101) },
    { texto: 'x', categoria: 'Prepa', materia: null },
    { texto: 'x', notas: 'x'.repeat(20001) }, { texto: 'x', notas: {} },
    { texto: 'x', etiquetas: 'etiqueta' }, { texto: 'x', etiquetas: [''] },
    { texto: 'x', etiquetas: [1] }, { texto: 'x', etiquetas: ['x'.repeat(51)] },
    { texto: 'x', etiquetas: Array(31).fill('x') },
    { texto: 'x', subtareas: {} }, { texto: 'x', subtareas: [null] },
    { texto: 'x', subtareas: [{ texto: '' }] },
    { texto: 'x', subtareas: [{ texto: 'x', hecha: 1 }] },
    { texto: 'x', subtareas: [{ id: 'a', texto: 'x' }, { id: 'a', texto: 'y' }] },
    { texto: 'x', subtareas: Array.from({ length: 101 }, () => ({ texto: 'x' })) },
    { texto: 'x', recurrencia: 'anual' }, { texto: 'x', recurrencia: 'diaria' }
  ];
  for (const b of invalidos) await peticion(s, '/api/tareas', 'POST', b, 400);
  const antes = await peticion(s, '/api/tareas/' + t.id);
  for (const cambios of [{ texto: 'No guardar', prioridad: 'mal' }, { hecha: 1 }, { subtareas: [false] }, { desconocido: true }]) {
    await peticion(s, '/api/tareas/' + t.id, 'PATCH', cambios, 400);
    assert.deepEqual(await peticion(s, '/api/tareas/' + t.id), antes);
  }
  const malJSON = await fetch(s.base + '/api/tareas', { method: 'POST', headers:{Cookie:s.cookie}, body: '{' });
  assert.equal(malJSON.status, 400); await malJSON.text();
  const grande = await fetch(s.base + '/api/tareas', { method: 'POST', headers:{Cookie:s.cookie}, body: 'x'.repeat(5 * 1024 * 1024 + 1) });
  assert.equal(grande.status, 413); await grande.text();
  assert.equal((await peticion(s, '/api/tareas')).length, 1);
  correcto('Validaciones 400, JSON inválido, límite 413 y cambios atómicos');

  await peticion(s, '/api/tareas/' + t.id, 'PATCH', { hecha: true });
  const completada = await peticion(s, '/api/tareas/' + t.id);
  assert.ok(completada.completada);
  const otraEdicion = await peticion(s, '/api/tareas/' + t.id, 'PATCH', { texto: 'Nuevo título' });
  assert.equal(otraEdicion.completada, completada.completada);
  const reabierta = await peticion(s, '/api/tareas/' + t.id, 'PATCH', {});
  assert.equal(reabierta.hecha, false); assert.equal(reabierta.completada, undefined);
  const sinPrepa = await peticion(s, '/api/tareas/' + t.id, 'PATCH', { categoria: 'Personal', vence: null });
  assert.equal(sinPrepa.materia, ''); assert.equal(sinPrepa.tipo, ''); assert.equal(sinPrepa.vence, '');
  const antiguaCategoria = await peticion(s, '/api/tareas', 'POST', { texto: 'Leer', categoria: 'Estudio' }, 201);
  assert.equal(antiguaCategoria.categoria, 'Aprendizaje');
  correcto('Endpoints históricos, PATCH vacío, fechas de completado y alias Estudio');

  let mensualId;
  for (const [recurrencia, vence, esperada] of [
    ['diaria', '2026-12-31', '2027-01-01'], ['semanal', '2028-02-25', '2028-03-03'],
    ['mensual', '2027-01-31', '2027-02-28']
  ]) {
    const origen = await peticion(s, '/api/tareas', 'POST', { texto: 'Hábito ' + recurrencia, recurrencia, vence, etiquetas: ['hábito'], subtareas: [{ texto: 'Paso', hecha: true }] }, 201);
    const n = (await peticion(s, '/api/tareas')).length;
    // Dos peticiones simultáneas no pueden producir dos sucesoras.
    const [hecha] = await Promise.all([
      peticion(s, '/api/tareas/' + origen.id, 'PATCH', { hecha: true }),
      peticion(s, '/api/tareas/' + origen.id, 'PATCH', { hecha: true })
    ]);
    const lista = await peticion(s, '/api/tareas'); assert.equal(lista.length, n + 1);
    const siguiente = lista.find(x => x.id === hecha.siguienteId);
    assert.ok(siguiente); assert.equal(siguiente.vence, esperada); assert.equal(siguiente.hecha, false);
    assert.equal(siguiente.subtareas[0].hecha, false); assert.notEqual(siguiente.subtareas[0].id, origen.subtareas[0].id);
    assert.deepEqual(siguiente.etiquetas, origen.etiquetas); assert.equal(siguiente.completada, undefined);
    await peticion(s, '/api/tareas/' + origen.id, 'PATCH', { hecha: false });
    await peticion(s, '/api/tareas/' + origen.id, 'PATCH', { hecha: true });
    assert.equal((await peticion(s, '/api/tareas')).length, n + 1);
    if (recurrencia === 'mensual') {
      const febrero = await peticion(s, '/api/tareas/' + siguiente.id, 'PATCH', { hecha: true });
      const marzo = await peticion(s, '/api/tareas/' + febrero.siguienteId);
      assert.equal(marzo.vence, '2027-03-31'); mensualId = marzo.id;
      await peticion(s, '/api/tareas/' + marzo.id, 'PATCH', { vence: '', recurrencia: '' });
    }
  }
  correcto('Recurrencias diaria, semanal y mensual, fin de mes e idempotencia concurrente');

  await Promise.all(Array.from({ length: 12 }, (_, i) => peticion(s, '/api/tareas', 'POST', { texto: 'Concurrente ' + i }, 201)));
  const guardadas = await peticion(s, '/api/tareas');
  assert.equal(guardadas.filter(x => x.texto.startsWith('Concurrente')).length, 12);
  await detener(s); s = await arrancar(dir);
  assert.deepEqual(await peticion(s, '/api/tareas'), guardadas);
  assert.ok(await peticion(s, '/api/tareas/' + mensualId));
  assert.equal(fs.readdirSync(dir).filter(x => x.endsWith('.bak')).length, 0);
  correcto('Escrituras concurrentes y persistencia íntegra después de reiniciar');

  // Provocar un fallo real de escritura sin tocar permisos del sistema.
  fs.mkdirSync(path.join(dir, 'tareas.json.tmp'));
  await peticion(s, '/api/tareas/' + t.id, 'PATCH', { texto: 'No debe persistirse' }, 500);
  assert.deepEqual(await peticion(s, '/api/tareas'), guardadas);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'tareas.json'), 'utf8')).tareas.map(({usuarioId,...t})=>t), guardadas);
  fs.rmdirSync(path.join(dir, 'tareas.json.tmp'));
  const almacenamientoExcesivo = Array.from({ length: 260 }, () => ({ texto: 'Nota', notas: 'x'.repeat(20000) }));
  assert.ok(Buffer.byteLength(JSON.stringify(almacenamientoExcesivo)) < 5 * 1024 * 1024);
  await peticion(s, '/api/importar?modo=reemplazar', 'POST', almacenamientoExcesivo, 400);
  assert.deepEqual(await peticion(s, '/api/tareas'), guardadas);
  correcto('Fallos reales de escritura y límite total sin modificar datos previos');

  const respaldo = await peticion(s, '/api/respaldo'); assert.equal(respaldo.version, 2);
  const fusion = await peticion(s, '/api/importar', 'POST', respaldo);
  assert.equal(fusion.total, guardadas.length);
  const copia = JSON.parse(JSON.stringify(respaldo)); copia.tareas[0].texto = 'Título restaurado';
  await peticion(s, '/api/importar', 'POST', copia);
  assert.equal((await peticion(s, '/api/tareas/' + copia.tareas[0].id)).texto, 'Título restaurado');
  const snapshot = await peticion(s, '/api/tareas');
  for (const datos of [{ version: 99, tareas: [] }, { tareas: [{ texto: 'ok' }, { texto: '' }] }, { tareas: [snapshot[0], snapshot[0]] }, { tareas: [{ texto: 'x', diaRecurrencia: 32 }] }]) {
    await peticion(s, '/api/importar?modo=reemplazar', 'POST', datos, 400);
    assert.deepEqual(await peticion(s, '/api/tareas'), snapshot);
  }
  await peticion(s, '/api/importar?modo=otro', 'POST', [], 400);
  await peticion(s, '/api/importar?modo=reemplazar', 'POST', []);
  assert.deepEqual(await peticion(s, '/api/tareas'), []);
  await peticion(s, '/api/importar?modo=reemplazar', 'POST', respaldo);
  assert.deepEqual(await peticion(s, '/api/tareas'), guardadas);
  await peticion(s, '/api/tareas/' + t.id, 'DELETE', undefined, 204);
  await peticion(s, '/api/tareas/' + t.id, 'GET', undefined, 404);
  await peticion(s, '/api/tareas?hechas=1', 'DELETE', undefined, 204);
  assert.ok((await peticion(s, '/api/tareas')).every(x => !x.hecha));
  correcto('Exportación, fusión, reemplazo, validación atómica de respaldo y borrados');
  await detener(s);

  for (const envuelto of [false, true]) {
    const migracionDir = path.join(raiz, 'migracion-' + envuelto); fs.mkdirSync(migracionDir);
    const viejas = [{ id: 1, texto: 'Vieja completada', hecha: true }, { id: 'vieja-2', texto: 'Estudiar', hecha: false, categoria: 'Estudio', prioridad: 'alta', vence: '2026-12-01' }, { id: 'rara', texto: 'Categoría histórica', categoria: 'Club' }];
    const original = JSON.stringify(envuelto ? { version: 1, tareas: viejas } : viejas);
    fs.writeFileSync(path.join(migracionDir, 'tareas.json'), original);
    let viejoServidor = await arrancar(migracionDir);
    const nuevas = await peticion(viejoServidor, '/api/tareas');
    assert.equal(nuevas[0].id, '1'); assert.equal(nuevas[0].hecha, true); assert.equal(nuevas[0].completada, undefined);
    assert.equal(nuevas[0].creada, ''); assert.deepEqual(nuevas[0].subtareas, []);
    assert.equal(nuevas[1].categoria, 'Aprendizaje'); assert.equal(nuevas[1].prioridad, 'alta');
    assert.deepEqual(nuevas[2].etiquetas, ['Club']);
    const backups = fs.readdirSync(migracionDir).filter(x => x.endsWith('.bak'));
    assert.equal(backups.length, 1); assert.equal(fs.readFileSync(path.join(migracionDir, backups[0]), 'utf8'), original);
    assert.equal(JSON.parse(fs.readFileSync(path.join(migracionDir, 'tareas.json'), 'utf8')).version, 2);
    const edit = await peticion(viejoServidor, '/api/tareas/1', 'PATCH', { texto: 'Editada' });
    assert.equal(edit.completada, undefined);
    await detener(viejoServidor); viejoServidor = await arrancar(migracionDir);
    assert.equal(fs.readdirSync(migracionDir).filter(x => x.endsWith('.bak')).length, 1);
    await detener(viejoServidor);
  }
  correcto('Migración automática de listas antiguas y versión 1, sin fechas inventadas ni pérdida de categorías');

  const compartidoDir = path.join(raiz, 'ids-compartidos');
  let compartido = await arrancar(compartidoDir);
  const originalCuenta = [{ id: 'mismo-id', texto: 'Solo primera' }];
  await peticion(compartido, '/api/importar', 'POST', originalCuenta);
  const registroDos = await fetch(compartido.base + '/api/registro', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: 'otrapersona', password: 'clave-ficticia-segunda' }) });
  assert.equal(registroDos.status, 201);
  const clienteDos = { ...compartido, cookie: registroDos.headers.get('set-cookie').split(';')[0] };
  await registroDos.text();
  assert.deepEqual(await peticion(clienteDos, '/api/tareas'), []);
  await peticion(clienteDos, '/api/importar', 'POST', [{ id: 'mismo-id', texto: 'Solo segunda' }]);
  await detener(compartido); compartido = await arrancar(compartidoDir);
  assert.equal((await peticion(compartido, '/api/tareas/mismo-id')).texto, 'Solo primera');
  const loginDos = await fetch(compartido.base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: 'otrapersona', password: 'clave-ficticia-segunda' }) });
  assert.equal(loginDos.status, 200);
  const segundaReiniciada = { ...compartido, cookie: loginDos.headers.get('set-cookie').split(';')[0] };
  await loginDos.text();
  assert.equal((await peticion(segundaReiniciada, '/api/tareas/mismo-id')).texto, 'Solo segunda');
  assert.equal(fs.readdirSync(compartidoDir).filter(x => x.endsWith('.bak')).length, 0);
  await detener(compartido);
  correcto('IDs compartidos entre cuentas conservan aislamiento y datos después de reiniciar');

  const corruptoDir = path.join(raiz, 'corrupto'); fs.mkdirSync(corruptoDir);
  fs.writeFileSync(path.join(corruptoDir, 'tareas.json'), '{no es JSON');
  await assert.rejects(arrancar(corruptoDir), /JSON|servidor salió/);
  assert.equal(fs.readFileSync(path.join(corruptoDir, 'tareas.json'), 'utf8'), '{no es JSON');
  correcto('Archivo corrupto protegido contra sobrescritura');
  console.log(`\n${grupos} grupos de pruebas aprobados. Sin dependencias ni datos del usuario.`);
}
pruebas().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => {
  await Promise.all([...procesos].map(hijo => detener({ hijo })));
  // Únicamente el directorio temporal creado por esta ejecución.
  const prefijoTemporal = path.resolve(os.tmpdir()) + path.sep;
  if (!path.resolve(raiz).startsWith(prefijoTemporal) || !path.basename(raiz).startsWith('mis-tareas-test-')) {
    throw new Error('La ruta de limpieza no pertenece al directorio temporal de pruebas');
  }
  fs.rmSync(raiz, { recursive: true, force: true });
});
