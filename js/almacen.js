/* Copia local de las colecciones, para gastar menos lecturas de Firestore.

   Firestore cobra una lectura por documento descargado. En vez de bajar la colección
   completa en cada visita, se guarda una copia en este navegador (IndexedDB) y luego
   solo se pide:
     1) lo que cambió, usando la fecha de modificación que ya tiene cada documento, y
     2) cuántos documentos hay (count: 1 lectura por cada 1000), para detectar altas y borrados.
   Si el conteo no coincide o la copia es muy vieja, se descarga todo otra vez.

   El catálogo tiene miles de referencias, así que ni siquiera la primera carga puede leerlas
   una por una. El administrador publica el catálogo comprimido en unos pocos documentos
   (ver "Paquete") y los demás equipos descargan eso más los cambios posteriores.
   Al cerrar sesión se borra. Todas las escrituras deben pasar por datos.js, que avisa aquí. */

const MIN = 60 * 1000, HORA = 60 * MIN;
/* campo:    fecha de modificación (ms, reloj de quien guardó)
   margen:   se vuelve a pedir lo cambiado en ese lapso, por relojes desajustados
   fresco:   mientras la copia se haya revisado hace menos, no se consulta la red
   alAbrir:  si es false, al recargar la página siempre se revisan cambios
   completa: vida máxima de la copia (detecta ediciones hechas a mano en Firebase Console) */
export const REGLAS = {
  cotizaciones: { campo: 'actualizado_ms', margen: 10 * MIN, fresco: MIN,     alAbrir: false, completa: 24 * HORA },
  pedidos:      { campo: 'actualizado_ms', margen: 10 * MIN, fresco: MIN,     alAbrir: false, completa: 24 * HORA },
  clientes:     { campo: 'actualizadoMs',  margen: 10 * MIN, fresco: MIN,     alAbrir: false, completa: 24 * HORA },
  referencias:  { campo: 'fechaMs',        margen: 0,        fresco: 5 * MIN, alAbrir: true,  completa: 24 * HORA, paquete: true }
};
const ESPERA = 12 * 1000; // si la red no responde y hay copia, se usa la copia

let F, db, avisar = () => {};
export function iniciar(firestore, base) { F = firestore; db = base; }
/** `fn(error)` se llama cuando se muestran datos guardados porque Firebase no respondió. */
export const alUsarCopia = fn => { avisar = fn; };

let dueno = null, sesion = 0;
let mem = {}, enCurso = {}, timers = {};

/* ---------- IndexedDB. Si no está disponible, se sigue solo con memoria ---------- */
async function disco(modo, fn) {
  try {
    const bd = await new Promise((ok, mal) => {
      const r = indexedDB.open('telequoter', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('copias');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => mal(r.error);
    });
    try {
      return await new Promise((ok, mal) => {
        const tx = bd.transaction('copias', modo);
        const pet = fn(tx.objectStore('copias'));
        tx.oncomplete = () => ok(pet.result);
        tx.onerror = tx.onabort = () => mal(tx.error);
      });
    } finally { bd.close(); }
  } catch (e) { console.warn('copia local no disponible:', e?.message); return undefined; }
}
const clave = n => `${dueno}|${n}`;
function guardarDisco(n) {
  clearTimeout(timers[n]);
  const k = clave(n);
  timers[n] = setTimeout(() => {
    const c = mem[n];
    if (c) disco('readwrite', s => s.put({ ...c, docs: [...c.docs.values()] }, k));
  }, 300);
}

/** Cambia el dueño de las copias. Sin dueño (sesión cerrada) borra todo lo guardado. */
export async function cambiarDueno(id) {
  if (id === dueno && id) return;
  dueno = id; sesion++;
  Object.values(timers).forEach(clearTimeout);
  mem = {}; enCurso = {}; timers = {};
  if (!id) await disco('readwrite', s => s.clear());
}

/** Datos sueltos en la misma copia (se borran igual al cerrar sesión). `v` null = borrar. */
export const leerSuelto = n => disco('readonly', s => s.get(clave(n)));
export const guardarSuelto = (n, v) => (dueno ? disco('readwrite', s => (v ? s.put(v, clave(n)) : s.delete(clave(n)))) : undefined);

/* ---------- Descarga ---------- */
function poner(c, n, d) {
  const x = { ...d.data(), id: d.id };
  c.cursor = Math.max(c.cursor, +x[REGLAS[n].campo] || 0);
  c.docs.set(d.id, x);
}
async function leer(q) {
  const s = await F.getDocs(q);
  // Sin conexión, el SDK puede responder "vacío" desde su memoria: no es un dato real
  if (s.metadata.fromCache) throw Object.assign(new Error('Sin conexión'), { code: 'unavailable' });
  return s;
}

/* ---------- Paquete: una colección grande, comprimida en pocos documentos ----------
   Vive en la misma colección, con ids que empiezan por "_paquete", para usar los mismos permisos
   (la lee todo el equipo, la escribe el administrador). Los documentos originales no cambian:
   si el paquete se borra, el administrador lo vuelve a crear en su próxima carga.
     _paquete    → { version, partes, cursor, total }
     _paquete-0… → { version, datos: JSON comprimido con gzip } */
const PAQ = '_paquete', PARTE = 900 * 1000; // un documento admite 1 MiB
const PAGINA = 2000;
const MAX_CAMBIOS = 300;                     // con más cambios sueltos que esto, se publica de nuevo
const esPaquete = id => id.startsWith(PAQ);
const soyAdmin = () => String(dueno).endsWith('|admin');
const pasar = async (datos, flujo) => new Uint8Array(await new Response(new Blob([datos]).stream().pipeThrough(flujo)).arrayBuffer());

async function bajarPaquete(n, man) {
  const partes = await Promise.all(Array.from({ length: man.partes }, (_, i) => F.getDoc(F.doc(db, n, `${PAQ}-${i}`))));
  if (partes.some(p => p.data()?.version !== man.version)) throw new Error('Paquete incompleto');
  const json = new TextDecoder().decode(await pasar(new Blob(partes.map(p => p.data().datos.toUint8Array())), new DecompressionStream('gzip')));
  return { docs: new Map(JSON.parse(json).map(d => [d.id, d])), cursor: man.cursor, version: man.version, completa: Date.now(), contada: 0 };
}
async function subirPaquete(n, c, antes) {
  const gz = await pasar(JSON.stringify([...c.docs.values()]), new CompressionStream('gzip'));
  const version = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, partes = Math.ceil(gz.length / PARTE);
  const b = F.writeBatch(db);
  for (let i = 0; i < partes; i++) b.set(F.doc(db, n, `${PAQ}-${i}`), { version, datos: F.Bytes.fromUint8Array(gz.subarray(i * PARTE, (i + 1) * PARTE)) });
  for (let i = partes; i < (antes?.partes || 0); i++) b.delete(F.doc(db, n, `${PAQ}-${i}`));
  b.set(F.doc(db, n, PAQ), { version, partes, cursor: c.cursor, total: c.docs.size });
  await b.commit();
  Object.assign(c, { version, borrados: [], sucio: false });
}

async function sincronizarPaquete(n, c) {
  const r = REGLAS[n], col = F.collection(db, n), admin = soyAdmin();
  const m = await F.getDoc(F.doc(db, n, PAQ)), man = m.exists() ? m.data() : null;
  const pedida = c?.completa === 0; // botón Actualizar
  try {
    if (man && !pedida && c?.version !== man.version) {
      try {
        const borrados = c?.borrados || [], sucio = !!c?.sucio;
        const nueva = await bajarPaquete(n, man);
        borrados.forEach(id => nueva.docs.delete(id));
        c = Object.assign(nueva, { borrados, sucio });
      } catch (e) {
        if (e.code) throw e; // error de Firebase
        console.warn('paquete:', e.message);
      }
    }
    let completa = !c || pedida, cambios = 0;
    if (!completa) {
      const s = await leer(F.query(col, F.where(r.campo, '>', c.cursor)));
      s.docs.forEach(d => poner(c, n, d));
      cambios = c.cambios = (c.cambios || 0) + s.size;
      // Una vez al día el administrador comprueba que no falte ni sobre nada (1 lectura por cada 1000)
      if (admin && Date.now() - (c.contada || 0) > r.completa) {
        completa = (await F.getCountFromServer(col)).data().count - (man ? man.partes + 1 : 0) !== c.docs.size;
        c.contada = Date.now();
      }
    }
    if (completa) {
      const nueva = { docs: new Map(), cursor: 0, completa: Date.now(), contada: Date.now(), sucio: true };
      // Por páginas: en una sola consulta tan grande, una conexión lenta hace que el SDK se dé por desconectado
      for (let ultimo = null; ;) {
        const s = await leer(F.query(col, F.orderBy(F.documentId()), ...(ultimo ? [F.startAfter(ultimo)] : []), F.limit(PAGINA)));
        s.docs.forEach(d => { if (!esPaquete(d.id)) poner(nueva, n, d); });
        if (s.size < PAGINA) break;
        ultimo = s.docs[s.size - 1];
      }
      c = nueva;
    }
    if (admin && c.docs.size && (!man || c.sucio || cambios > MAX_CAMBIOS)) {
      try { await subirPaquete(n, c, man); c.cambios = 0; }
      catch (e) { c.sucio = true; console.warn('No se pudo publicar el paquete:', e.message); }
    }
    return c;
  } catch (e) { throw Object.assign(e, { copia: c }); }
}
/* Tras borrar o importar, publica pronto para que los demás equipos no tengan que leer todo */
function publicarPronto(n) {
  clearTimeout(timers['pub-' + n]);
  timers['pub-' + n] = setTimeout(async () => {
    if (enCurso[n]) await enCurso[n].catch(() => {});
    if (!mem[n]) return;
    mem[n].revisada = 0;
    obtener(n).catch(e => console.warn('paquete:', e.message));
  }, 1500);
}

async function sincronizar(n, uid) {
  const r = REGLAS[n], turno = sesion, inicio = Date.now();
  const col = F.collection(db, n);
  const mias = uid ? F.query(col, F.where('uid', '==', uid)) : col;
  let c = mem[n];
  if (!c) {
    const g = await disco('readonly', s => s.get(clave(n)));
    if (g) c = { ...g, docs: new Map(g.docs.map(d => [d.id, d])) };
    if (turno !== sesion) throw new Error('La sesión cambió');
    if (c && r.alAbrir && inicio - c.revisada < r.fresco) return (mem[n] = c);
  }
  if (r.paquete) {
    try { c = await sincronizarPaquete(n, c); }
    catch (e) { throw Object.assign(e, { copia: e.copia || c }); }
  } else try {
    // El vendedor filtra por su uid; sumarle la fecha pediría un índice, y sus documentos son pocos
    let completa = !c || !!uid || inicio - c.completa > r.completa;
    if (!completa) {
      const cambios = await leer(F.query(col, F.where(r.campo, '>', c.cursor - r.margen)));
      cambios.docs.forEach(d => poner(c, n, d));
      completa = (await F.getCountFromServer(col)).data().count !== c.docs.size;
    }
    if (completa) {
      const s = await leer(mias);
      const nueva = { docs: new Map(), cursor: 0, completa: inicio };
      s.docs.forEach(d => poner(nueva, n, d));
      c = nueva;
    }
  } catch (e) { throw Object.assign(e, { copia: c }); }
  if (turno !== sesion) throw new Error('La sesión cambió');
  c.revisada = inicio;
  mem[n] = c;
  guardarDisco(n);
  return c;
}

/** Documentos de la colección `n`. Con `uid`, solo los de ese vendedor. */
export async function obtener(n, uid = null) {
  let c = mem[n];
  if (!c || Date.now() - c.revisada >= REGLAS[n].fresco) {
    if (!enCurso[n]) {
      const p = enCurso[n] = sincronizar(n, uid);
      const fin = () => { if (enCurso[n] === p) delete enCurso[n]; };
      p.then(fin, fin);
    }
    let reloj;
    try {
      c = await (c
        ? Promise.race([enCurso[n], new Promise((_, mal) => { reloj = setTimeout(() => mal(Object.assign(new Error('Firebase no responde'), { code: 'unavailable' })), ESPERA); })])
        : enCurso[n]);
    } catch (e) {
      // Cuota agotada o sin red: seguir con lo guardado. Un permiso denegado sí se muestra.
      const copia = e.copia || mem[n];
      if (!copia || e.code === 'permission-denied') throw e;
      console.warn(n, 'desde la copia local:', e.message);
      mem[n] ??= copia;
      avisar(e);
      c = copia;
    } finally { clearTimeout(reloj); }
  }
  return [...c.docs.values()].map(d => ({ ...d }));
}

/** Refleja en la copia algo que este usuario acaba de guardar (0 lecturas).
 *  `datos` null = borrado; `parcial` = solo cambian esos campos. */
export function reflejar(n, id, datos, parcial = false) {
  const c = mem[n];
  if (!c) return;
  if (datos === null) {
    c.docs.delete(id);
    if (REGLAS[n].paquete) { (c.borrados ??= []).push(id); c.sucio = true; publicarPronto(n); }
  } else if (!parcial) c.docs.set(id, { ...datos, id });
  else if (c.docs.has(id)) c.docs.set(id, { ...c.docs.get(id), ...datos });
  guardarDisco(n);
}

/** Avisa que se guardaron muchos documentos de una vez. */
export function publicar(n) {
  if (mem[n]) { mem[n].sucio = true; publicarPronto(n); }
}

/** Obliga a descargar completas estas colecciones la próxima vez que se pidan. */
export async function vencer(...nombres) {
  for (const n of nombres) {
    if (mem[n]) { mem[n].completa = 0; mem[n].revisada = 0; }
    else await disco('readwrite', s => s.delete(clave(n)));
  }
}
