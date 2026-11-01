'use strict';
// Cuentas locales: PBKDF2 verifica el acceso; los datos del dispositivo no se cifran.
(function(root) {
const M = root.ModeloTareas;
let cuenta = null;
function abrir(nombre, almacenes) {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(nombre, 1);
    r.onupgradeneeded = () => almacenes.forEach(s => r.result.createObjectStore(s));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('Cierra otras pestañas de la aplicación y reintenta.'));
  });
}
async function operacion(dbNombre, store, modo, fn) {
  const db = await abrir(dbNombre, [store]);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, modo); let resultado;
    tx.oncomplete = () => { db.close(); resolve(resultado); };
    tx.onabort = tx.onerror = () => { db.close(); reject(tx.errorValidacion || tx.error || new Error('No se pudo guardar en el dispositivo.')); };
    try { fn(tx.objectStore(store), valor => { resultado = valor; }); } catch (e) { tx.abort(); reject(e); }
  });
}
const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,'0')).join('');
async function hash(password, sal) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: Uint8Array.from(sal.match(/../g), v => parseInt(v,16)), iterations: 310000, hash: 'SHA-256' }, material, 256));
}
async function autenticar(usuario, password, registro) {
  if (!/^[a-zA-Z0-9_-]{3,40}$/.test(usuario) || password.length < 10 || password.length > 256) throw new Error('Usuario: 3–40 letras, números, _ o -. Contraseña: 10–256 caracteres.');
  const nombre = usuario.toLowerCase();
  const existente = await operacion('mis-tareas-cuentas', 'cuentas', 'readonly', (s, done) => { s.get(nombre).onsuccess = e => done(e.target.result); });
  let nueva;
  if (registro) {
    if (existente) throw new Error('Esta cuenta local ya existe.');
    const sal = hex(crypto.getRandomValues(new Uint8Array(16)));
    nueva = { nombre, id: crypto.randomUUID(), sal, hash: await hash(password, sal), algoritmo: 'PBKDF2-SHA256', iteraciones: 310000 };
    await operacion('mis-tareas-cuentas', 'cuentas', 'readwrite', s => s.add(nueva, nombre));
  } else {
    const resultado = await hash(password, existente?.sal || '00'.repeat(16));
    let diferencia = 0; const esperado = existente?.hash || '00'.repeat(32);
    for (let i=0;i<resultado.length;i++) diferencia |= resultado.charCodeAt(i) ^ esperado.charCodeAt(i);
    if (!existente || diferencia) throw new Error('Usuario o contraseña local incorrectos.');
    nueva = existente;
  }
  cuenta = nueva; return { nombre: nueva.nombre };
}
function cambiar(lista, ruta, metodo, b) {
  const url = new URL(ruta, location.origin), id = url.pathname.split('/')[3];
  if (url.pathname === '/api/importar') {
    const modo = url.searchParams.get('modo') || 'fusionar';
    if (!['fusionar','reemplazar'].includes(modo)) throw M.fallo('Modo de importación no válido');
    const importadas = M.convertir(b), mapa = new Map((modo === 'fusionar' ? lista : []).map(t=>[t.id,t]));
    importadas.forEach(t=>mapa.set(t.id,t));
    return { lista: [...mapa.values()], respuesta: { importadas: importadas.length, total: mapa.size } };
  }
  if (metodo === 'POST' && !id) {
    const t = M.nueva(b); M.coherencia(t); if(t.hecha)t.completada=new Date().toISOString();
    lista.push(t); return { lista, respuesta:t };
  }
  const i=lista.findIndex(t=>t.id===id);
  if(id && i<0)throw new Error('Tarea no encontrada');
  if(metodo==='DELETE')return { lista:lista.filter(t=>id?t.id!==id:!t.hecha), respuesta:null };
  if(metodo==='PATCH' && id){
    const anterior=lista[i], cambios=M.validar(b,true);
    if(!Object.keys(b).length)cambios.hecha=!anterior.hecha;
    else if(!Object.keys(cambios).length)throw M.fallo('No hay campos de tarea válidos');
    const t={...anterior,...cambios};
    if(t.categoria!=='Prepa'&&!M.tiene(b,'materia')&&!M.tiene(b,'tipo')){t.materia='';t.tipo='';}
    M.coherencia(t);
    if(t.vence!==anterior.vence||t.recurrencia!==anterior.recurrencia)delete t.diaRecurrencia;
    if(t.hecha!==anterior.hecha){
      if(t.hecha){
        t.completada=new Date().toISOString();
        if(t.recurrencia&&!t.siguienteId){
          const siguiente={...t,id:crypto.randomUUID(),hecha:false,creada:t.completada,vence:M.siguienteFecha(t),subtareas:t.subtareas.map(s=>({...s,id:crypto.randomUUID(),hecha:false})),diaRecurrencia:t.diaRecurrencia||Number(t.vence.slice(8))};
          delete siguiente.completada;delete siguiente.siguienteId;t.siguienteId=siguiente.id;lista.push(siguiente);
        }
      }else delete t.completada;
    }
    lista[i]=t;return {lista,respuesta:t};
  }
  throw new Error('Operación local no admitida');
}
async function api(ruta, opciones={}) {
  if(ruta==='/api/config')return {categorias:M.CATEGORIAS,tipos:M.TIPOS,recurrencias:M.RECURRENCIAS};
  if(!cuenta)throw new Error('Inicia sesión local.');
  const db='mis-tareas-datos-'+cuenta.id, metodo=opciones.method||'GET';
  const body=opciones.body?JSON.parse(opciones.body):{};
  return operacion(db,'datos',metodo==='GET'?'readonly':'readwrite',(store,done)=>{
    store.get('tareas').onsuccess=e=>{
      try {
        const lista=e.target.result||[];
        if(metodo==='GET') {
          if(ruta==='/api/respaldo')return done({version:2,exportado:new Date().toISOString(),tareas:lista});
          const id=new URL(ruta,location.origin).pathname.split('/')[3];
          return done(id?lista.find(t=>t.id===id):lista);
        }
        const r=cambiar(lista,ruta,metodo,body);
        if(r.lista.length>M.MAX_TAREAS||new TextEncoder().encode(JSON.stringify({version:2,tareas:r.lista},null,2)).length>M.LIMITE-512)throw new Error('Límite: 10000 tareas y 5 MB.');
        store.put(r.lista,'tareas');done(r.respuesta);
      } catch(error) { store.transaction.errorValidacion = error; store.transaction.abort(); }
    };
  });
}
root.LocalTareas={autenticar,api,salir(){cuenta=null;},cambiar};
})(globalThis);
