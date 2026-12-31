/* Capa de datos: toda la comunicación con Firebase pasa por este archivo.
   Colecciones (compatibles con la versión anterior):
     usuarios/{uid}      → { email, nombre, rol: 'admin'|'vendedor', activo }
     cotizaciones/{id}   → { uid, consec, cliente, empresa, items[], total, estado, seguimientos[] ... }
     pedidos/{id}        → copia de la cotización aceptada + { consec: PED-xxx, cotizacionId, estado, entrega, ordenCompra }
                           (usa el mismo id de la cotización: así solo puede haber un pedido por cotización)
     clientes/{id}       → { empresa, nit, contacto, tel, email, ciudad, direccion, sector, notas }
     referencias/{id}    → { ref, desc, descripcion, precio, unit, subcat, categoria }
     config/empresa      → datos de la empresa que emite las cotizaciones
     config/consecutivo  → { ultimo: n }  (numeración global COT-xxx)
     config/consecutivoPedidos → { ultimo: n }  (numeración global PED-xxx)
     config/consecutivoEntregas, consecutivoFacturas, consecutivoDevoluciones → igual, para ENT, FAC y DEV
     existencias/{ref}   → { ref, conteo, entradas, salidas, comprometido }
                           bodega = conteo (o el stock inicial del catálogo) + entradas − salidas
     entradas/{id}      → material recibido de proveedores: { fecha, proveedor, documento, autor, lineas: [{ ref, q }] }
   Las entregas, facturas y devoluciones se guardan dentro del pedido: ver ordenes.js */

import * as M from './almacen.js';
import * as O from './ordenes.js';
import { stockInicial, stockMinimo } from './catalogo.js';
export { alUsarCopia, cambiarDueno, vencer } from './almacen.js';

const V = '10.12.2';
const B = `https://www.gstatic.com/firebasejs/${V}`;
const { initializeApp, deleteApp } = await import(`${B}/firebase-app.js`);
const A = await import(`${B}/firebase-auth.js`);
const F = await import(`${B}/firebase-firestore.js`);

export const firebaseConfig = {
  apiKey: 'AIzaSyAeQh3rvbmgQOZ5sT8eCqqP9RnprUA_9jM',
  authDomain: 'telequoterfinal.firebaseapp.com',
  projectId: 'telequoterfinal',
  storageBucket: 'telequoterfinal.firebasestorage.app',
  messagingSenderId: '590847448196',
  appId: '1:590847448196:web:eb18912e5b541881c51ed1'
};

const app = initializeApp(firebaseConfig);
const auth = A.getAuth(app);
const db = F.getFirestore(app);
M.iniciar(F, db);
await A.setPersistence(auth, A.browserLocalPersistence).catch(() => {});

const conId = d => ({ id: d.id, ...d.data() });
const col = n => F.collection(db, n);
const ref = (n, id) => F.doc(db, n, id);
/* Firestore no acepta undefined */
const limpio = o => JSON.parse(JSON.stringify(o, (k, v) => (v === undefined ? null : v)));

/* ---------- Autenticación ---------- */
export const onAuth = cb => A.onAuthStateChanged(auth, cb);
export const login = (email, pass) => A.signInWithEmailAndPassword(auth, email, pass);
export const logout = () => A.signOut(auth);
export const recuperarClave = email => A.sendPasswordResetEmail(auth, email);
export const usuarioActual = () => auth.currentUser;

export async function perfil(uid) {
  const s = await F.getDoc(ref('usuarios', uid));
  return s.exists() ? conId(s) : null;
}

/* ---------- Cotizaciones ---------- */
export async function listarCotizaciones({ uid, todas }) {
  const l = await M.obtener('cotizaciones', todas ? null : uid);
  return l.sort((a, b) => (b.creado_ms || 0) - (a.creado_ms || 0));
}
export async function obtenerCotizacion(id) {
  const s = await F.getDoc(ref('cotizaciones', id));
  return s.exists() ? conId(s) : null;
}
export async function leerConsecutivo() {
  const s = await F.getDoc(ref('config', 'consecutivo'));
  return s.exists() ? (s.data().ultimo || 0) : null;
}
/** Crea la cotización y asigna el consecutivo dentro de una transacción,
 *  así dos vendedores guardando al mismo tiempo nunca obtienen el mismo número.
 *  `semilla` se usa solo si el contador aún no existe (primera vez). */
export async function crearCotizacion(datos, semilla = 0) {
  const nuevo = F.doc(col('cotizaciones'));
  let doc;
  const consec = await F.runTransaction(db, async tx => {
    const cRef = ref('config', 'consecutivo');
    const c = await tx.get(cRef);
    const n = c.exists() ? (c.data().ultimo || 0) + 1 : semilla + 1;
    const consec = 'COT-' + String(n).padStart(3, '0');
    if (c.exists()) tx.update(cRef, { ultimo: n });
    else tx.set(cRef, { ultimo: n });
    const ahora = Date.now();
    doc = limpio({ ...datos, id: nuevo.id, consec, creado_ms: ahora, actualizado_ms: ahora });
    tx.set(nuevo, doc);
    return consec;
  });
  M.reflejar('cotizaciones', nuevo.id, doc);
  return { id: nuevo.id, consec };
}
export async function actualizarCotizacion(id, datos) {
  const d = limpio({ ...datos, actualizado_ms: Date.now() });
  await F.updateDoc(ref('cotizaciones', id), d);
  M.reflejar('cotizaciones', id, d, true);
}
export async function eliminarCotizacion(id) {
  await F.deleteDoc(ref('cotizaciones', id));
  M.reflejar('cotizaciones', id, null);
}

/* ---------- Stock ---------- */
const refStock = r => ref('existencias', encodeURIComponent(r));
const vistoStock = new Map(); // ref → { t, x }: evita releer lo mismo al moverse entre pantallas
let cambiosDeStock = 0;
const olvidarRefs = refs => { cambiosDeStock++; refs.forEach(r => vistoStock.delete(r)); return M.guardarSuelto('stockMovido', null); };
const olvidarStock = p => olvidarRefs(p.items.map(i => i.ref));
/* Stock de una referencia a partir de su documento en existencias (o {} si no tiene) */
function calcularStock(r, d) {
  const n = v => Math.round((v || 0) * 1000) / 1000;
  const comprometido = n(d.comprometido), inicial = d.conteo ?? stockInicial(r) ?? (d.entradas ? 0 : null);
  const bodega = inicial === null ? null : n(inicial + (d.entradas || 0) - (d.salidas || 0));
  return { bodega, comprometido, disponible: bodega === null ? null : n(bodega - comprometido) };
}
/** Stock de unas referencias: { ref: { bodega, comprometido, disponible } }. bodega es null si no lleva stock.
 *  Cuesta una lectura por referencia con stock (y una por grupo de 30 si no hay ninguna). */
export async function leerStock(refs) {
  const l = [...new Set(refs)].filter(r => r && r !== '—'), t = Date.now();
  const faltan = l.filter(r => !(t - vistoStock.get(r)?.t < 60000));
  for (let i = 0; i < faltan.length; i += 30) {
    const grupo = faltan.slice(i, i + 30);
    const s = await F.getDocs(F.query(col('existencias'), F.where(F.documentId(), 'in', grupo.map(encodeURIComponent))));
    const hay = new Map(s.docs.map(d => [d.id, d.data()]));
    grupo.forEach(r => {
      vistoStock.set(r, { t, x: calcularStock(r, hay.get(encodeURIComponent(r)) || {}) });
    });
  }
  return Object.fromEntries(l.map(r => [r, vistoStock.get(r).x]));
}
/** Referencias que movieron los pedidos en los últimos 90 días y ya les queda poco disponible, la más escasa primero.
 *  Solo los pedidos escriben `ms`, así que una importación masiva de cantidades no aumenta esta consulta.
 *  Cuesta como máximo MAX_MOVIDAS lecturas y se repite cada hora, o antes si este equipo mueve stock. */
const MAX_MOVIDAS = 150;
export async function stockBajo(forzar = false) {
  const turno = cambiosDeStock;
  let g = forzar ? null : await M.leerSuelto('stockMovido');
  if (!g || Date.now() - g.t > 3600000) {
    const s = await F.getDocs(F.query(col('existencias'), F.where('ms', '>', Date.now() - 90 * 86400000), F.orderBy('ms', 'desc'), F.limit(MAX_MOVIDAS)));
    g = { t: Date.now(), docs: s.docs.map(d => d.data()) };
    if (turno === cambiosDeStock && !s.metadata.fromCache) M.guardarSuelto('stockMovido', g);
  }
  return g.docs.map(d => ({ ref: d.ref, minimo: stockMinimo(d.ref), ...calcularStock(d.ref, d) }))
    .filter(x => x.disponible !== null && x.disponible <= x.minimo)
    .sort((a, b) => a.disponible / a.minimo - b.disponible / b.minimo);
}
/* Suma los cambios sin leer antes el stock: dos pedidos a la vez no se pisan.
   `pedido` y `ms` permiten a las reglas comprobar que va junto con un cambio de ese pedido. */
function moverStock(tx, pedido, ms, cambios) {
  cambios.forEach(c => tx.set(refStock(c.ref), {
    ref: c.ref, comprometido: F.increment(c.comprometido), salidas: F.increment(c.salidas), pedido, ms
  }, { merge: true }));
}
/** Guarda el conteo de bodega de varias referencias (solo administradores). */
export async function contarStock(lista, autor, avance) {
  for (let i = 0; i < lista.length; i += 400) {
    const b = F.writeBatch(db), g = lista.slice(i, i + 400);
    g.forEach(({ ref: r, cantidad }) => b.set(refStock(r), { ref: r, conteo: cantidad, entradas: 0, salidas: 0, contadoPor: autor, contado_ms: Date.now() }, { merge: true }));
    await b.commit();
    olvidarRefs(g.map(x => x.ref));
    avance?.(i + g.length);
  }
}

/** Registra material recibido: se suma a lo que queda en bodega (solo administradores). */
export async function registrarEntrada(lineas, { proveedor, documento, autor, fechaStr }, avance) {
  for (let i = 0; i < lineas.length; i += 400) {
    const b = F.writeBatch(db), g = lineas.slice(i, i + 400);
    b.set(F.doc(col('entradas')), { fecha: Date.now(), fechaStr, proveedor, documento, autor, uid: auth.currentUser.uid, lineas: g });
    g.forEach(({ ref: r, q }) => b.set(refStock(r), { ref: r, entradas: F.increment(q) }, { merge: true }));
    await b.commit();
    olvidarRefs(g.map(x => x.ref));
    avance?.(i + g.length);
  }
}
/** Últimas entradas registradas. */
export async function listarEntradas(n = 10) {
  return (await F.getDocs(F.query(col('entradas'), F.orderBy('fecha', 'desc'), F.limit(n)))).docs.map(conId);
}

/* ---------- Pedidos ---------- */
const errorApp = m => Object.assign(new Error(m), { code: 'app' });
/** Convierte una cotización en pedido. En una sola transacción copia la cotización guardada,
 *  asigna el número PED y marca la cotización como ganada.
 *  `totalVisto` es el total que la persona confirmó: si otro usuario lo cambió, no se convierte. */
export async function convertirEnPedido(cotId, { totalVisto, ordenCompra, entrega, llegada, tipoEntrega, notas, autor, fechaStr }) {
  const cotRef = ref('cotizaciones', cotId), pedRef = ref('pedidos', cotId), nRef = ref('config', 'consecutivoPedidos');
  const r = await F.runTransaction(db, async tx => {
    const s = await tx.get(cotRef);
    if (!s.exists()) throw errorApp('Esta cotización ya no existe.');
    const c = s.data();
    if (c.pedidoId) throw errorApp(`Esta cotización ya se convirtió en el pedido ${c.pedidoConsec}.`);
    if (!c.items?.length) throw errorApp('La cotización no tiene materiales.');
    if ((+c.total || 0) !== (+totalVisto || 0)) throw errorApp('La cotización cambió mientras la revisabas. Recarga la página y confirma el nuevo total.');
    const k = await tx.get(nRef);
    const n = k.exists() ? (k.data().ultimo || 0) + 1 : 1;
    const consec = 'PED-' + String(n).padStart(3, '0');
    const ahora = Date.now(), uid = auth.currentUser.uid;
    const { seguimientos = [], actualizado_ms, estado, ...copia } = c;
    const pedido = limpio({
      ...copia, id: cotId, consec, cotizacionId: cotId, cotConsec: c.consec || '', estado: 'pendiente',
      ordenCompra, entrega, llegada, tipoEntrega, notas, stock: true, creado_ms: ahora, actualizado_ms: ahora, creadoPor: uid,
      movimientos: [{ fecha: ahora, fechaStr, autor, uid, estado: 'pendiente' }]
    });
    const cambios = limpio({
      pedidoId: cotId, pedidoConsec: consec, estado: 'ganada', actualizado_ms: ahora,
      seguimientos: [...seguimientos, { fecha: ahora, fechaStr, autor, uid, estado: 'ganada', comentario: `Convertida en pedido ${consec}` }]
    });
    tx.set(nRef, { ultimo: n });
    tx.set(pedRef, pedido);
    moverStock(tx, cotId, ahora, O.cambiosStock(null, pedido));
    tx.update(cotRef, cambios);
    return { pedido, cambios };
  });
  M.reflejar('cotizaciones', cotId, r.cambios, true);
  M.reflejar('pedidos', cotId, r.pedido);
  olvidarStock(r.pedido);
  return r;
}
/** El administrador ve todos; el vendedor, solo los suyos. */
export async function listarPedidos({ uid, todos }) {
  const l = await M.obtener('pedidos', todos ? null : uid);
  return l.sort((a, b) => (b.creado_ms || 0) - (a.creado_ms || 0));
}
export async function obtenerPedido(id) {
  const s = await F.getDoc(ref('pedidos', id));
  return s.exists() ? conId(s) : null;
}
/** Cambia datos del pedido y agrega el movimiento sin pisar los de otros usuarios. */
export async function actualizarPedido(id, datos, movimiento) {
  const d = limpio({ ...datos, actualizado_ms: Date.now() });
  await F.updateDoc(ref('pedidos', id), { ...d, movimientos: F.arrayUnion(limpio(movimiento)) });
  M.reflejar('pedidos', id, d, true);
}

/* Lee el pedido, aplica `fn(pedido, tx)` → { datos, mov } y guarda, todo en una transacción:
   si dos personas registran a la vez, la segunda se valida contra lo que dejó la primera. */
async function cambiarPedido(id, { autor, fechaStr }, fn) {
  const pRef = ref('pedidos', id);
  const r = await F.runTransaction(db, async tx => {
    const s = await tx.get(pRef);
    if (!s.exists()) throw errorApp('Este pedido ya no existe.');
    const p = conId(s), ahora = Date.now();
    const firma = { fecha: ahora, fechaStr, autor, uid: auth.currentUser.uid };
    const { datos, mov } = await fn(p, tx, firma);
    const cambios = limpio({ ...datos, actualizado_ms: ahora, movimientos: [...(p.movimientos || []), { ...firma, ...mov }] });
    cambios.estado = O.estadoSegun({ ...p, ...cambios });
    cambios.stock = true;
    const nuevo = { ...p, ...cambios };
    tx.update(pRef, cambios);
    moverStock(tx, id, ahora, O.cambiosStock(p, nuevo));
    return nuevo;
  });
  M.reflejar('pedidos', id, r);
  olvidarStock(r);
  return r;
}
/** Registra una entrega, factura o devolución (`tipo`) y le asigna su número. Devuelve { pedido, num }. */
export async function registrarDocumento(id, tipo, { autor, fechaStr, envio, ...entrada }) {
  const T = O.DOCS[tipo], nRef = ref('config', T.contador);
  let num;
  const pedido = await cambiarPedido(id, { autor, fechaStr }, async (p, tx, firma) => {
    const cuerpo = O.armar(p, tipo, entrada);
    const k = await tx.get(nRef);
    const n = k.exists() ? (k.data().ultimo || 0) + 1 : 1;
    num = `${T.pre}-${String(n).padStart(3, '0')}`;
    tx.set(nRef, { ultimo: n });
    const datos = { [T.lista]: [...(p[T.lista] || []), { num, n, ...firma, ...cuerpo }] };
    if (tipo === 'entrega') datos.envios = { ...(p.envios || {}), [num]: envio };
    return { datos, mov: { comentario: `${T.l} ${num} registrada` } };
  });
  return { pedido, num };
}
/** Anula una entrega o factura. Queda en el historial y sus cantidades vuelven a estar pendientes. */
export const anularDocumento = (id, num, { motivo, ...quien }) => cambiarPedido(id, quien, async (p, tx, firma) => {
  const no = O.impideAnular(p, num);
  if (no) throw errorApp(no);
  return { datos: { anulaciones: [...(p.anulaciones || []), { num, motivo, ...firma }] }, mov: { comentario: `${num} anulada${motivo ? ': ' + motivo : ''}` } };
});
/** Cambia el tipo de entrega o los datos de envío de una entrega ya registrada. */
export const editarEnvio = (id, num, envio, quien) => cambiarPedido(id, quien, async p => {
  if (O.anulacion(p, num)) throw errorApp(`${num} está anulada.`);
  return { datos: { envios: { ...(p.envios || {}), [num]: envio } }, mov: { comentario: `${num}: ${O.TIPOS_ENTREGA[envio.tipo].l}` } };
});
/** Estados que se eligen a mano. Los demás salen de las entregas y devoluciones. */
export const cambiarEstadoPedido = (id, estado, quien) => cambiarPedido(id, quien, async p => {
  const no = estado === 'cancelado' ? O.impideCancelar(p) : '';
  if (no) throw errorApp(no);
  return { datos: { estado }, mov: { estado } };
});

/* ---------- Clientes ---------- */
export async function listarClientes() {
  return (await M.obtener('clientes')).sort((a, b) => (a.empresa || '').localeCompare(b.empresa || ''));
}
export async function guardarCliente(id, datos) {
  if (id) {
    const d = limpio({ ...datos, actualizadoMs: Date.now() });
    await F.updateDoc(ref('clientes', id), d);
    M.reflejar('clientes', id, d, true);
    return id;
  }
  const r = F.doc(col('clientes'));
  const d = limpio({ ...datos, id: r.id, creadoMs: Date.now(), actualizadoMs: Date.now(), creadoPor: auth.currentUser?.uid || '' });
  await F.setDoc(r, d);
  M.reflejar('clientes', r.id, d);
  return r.id;
}
export async function eliminarCliente(id) {
  await F.deleteDoc(ref('clientes', id));
  M.reflejar('clientes', id, null);
}

/* ---------- Referencias (catálogo de precios) ---------- */
export async function listarReferencias() {
  const l = await M.obtener('referencias');
  l.forEach(r => { r.desc = r.descripcion || r.desc || ''; });
  return l;
}
export async function guardarReferencia(id, datos) {
  const d = limpio({ ...datos, descripcion: datos.desc, fechaMs: Date.now() });
  if (id) { await F.updateDoc(ref('referencias', id), d); M.reflejar('referencias', id, d, true); return id; }
  const r = F.doc(col('referencias'));
  await F.setDoc(r, { ...d, id: r.id });
  M.reflejar('referencias', r.id, d);
  return r.id;
}
export async function eliminarReferencia(id) {
  await F.deleteDoc(ref('referencias', id));
  M.reflejar('referencias', id, null);
}
/** Inserta o actualiza en lote. Si `existentes` trae el id de una referencia con el mismo código, la actualiza. */
export async function guardarReferenciasLote(lista, existentes = {}) {
  let n = 0;
  for (let i = 0; i < lista.length; i += 400) {
    const b = F.writeBatch(db), hechas = [];
    lista.slice(i, i + 400).forEach(r => {
      const id = existentes[r.ref];
      const dref = id ? ref('referencias', id) : F.doc(col('referencias'));
      const d = limpio({ ...r, id: dref.id, descripcion: r.desc, fechaMs: Date.now() });
      b.set(dref, d, { merge: true });
      hechas.push([dref.id, d, !!id]);
      n++;
    });
    await b.commit();
    hechas.forEach(([id, d, ya]) => M.reflejar('referencias', id, d, ya));
  }
  if (n) M.publicar('referencias');
  return n;
}

/* ---------- Usuarios ---------- */
export async function listarUsuarios() {
  const s = await F.getDocs(col('usuarios'));
  return s.docs.map(conId).sort((a, b) => (a.nombre || a.email || '').localeCompare(b.nombre || b.email || ''));
}
/** Crea la cuenta con una instancia secundaria para no cerrar la sesión del administrador. */
export async function crearUsuario({ email, pass, nombre, rol }) {
  const sec = initializeApp(firebaseConfig, 'sec_' + Date.now());
  try {
    const a2 = A.getAuth(sec);
    const cred = await A.createUserWithEmailAndPassword(a2, email, pass);
    await A.updateProfile(cred.user, { displayName: nombre }).catch(() => {});
    const uid = cred.user.uid;
    await A.signOut(a2);
    await F.setDoc(ref('usuarios', uid), { id: uid, email, nombre, rol, activo: true, creado_ms: Date.now(), creado_por: auth.currentUser?.uid || '' });
    return uid;
  } finally { await deleteApp(sec).catch(() => {}); }
}
export const actualizarUsuario = (uid, datos) => F.updateDoc(ref('usuarios', uid), limpio(datos));

/* ---------- Configuración ---------- */
export async function leerEmpresa() {
  const s = await F.getDoc(ref('config', 'empresa'));
  return s.exists() ? s.data() : null;
}
export const guardarEmpresa = datos => F.setDoc(ref('config', 'empresa'), limpio(datos), { merge: true });
export const fijarConsecutivo = n => F.setDoc(ref('config', 'consecutivo'), { ultimo: n });

/** Traduce los códigos de error de Firebase a mensajes claros. */
export function mensajeError(e) {
  const m = {
    'auth/invalid-credential': 'Correo o contraseña incorrectos.',
    'auth/user-not-found': 'Correo o contraseña incorrectos.',
    'auth/wrong-password': 'Correo o contraseña incorrectos.',
    'auth/invalid-email': 'El correo no es válido.',
    'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos.',
    'auth/user-disabled': 'Esta cuenta está deshabilitada.',
    'auth/email-already-in-use': 'Ya existe una cuenta con ese correo.',
    'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.',
    'auth/network-request-failed': 'Sin conexión. Revisa tu internet.',
    'permission-denied': 'No tienes permiso para esta acción.',
    'unavailable': 'Sin conexión con la base de datos. Intenta de nuevo.',
    'resource-exhausted': 'Se agotó la cuota diaria gratuita de Firebase. Se renueva cada día a medianoche (hora del Pacífico, 2-3 a.m. en Colombia). Tu borrador queda guardado en este navegador.'
  };
  return m[e?.code] || e?.message || 'Ocurrió un error inesperado.';
}
