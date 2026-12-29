/* Capa de datos: toda la comunicación con Firebase pasa por este archivo.
   Colecciones (compatibles con la versión anterior):
     usuarios/{uid}      → { email, nombre, rol: 'admin'|'vendedor', activo }
     cotizaciones/{id}   → { uid, consec, cliente, empresa, items[], total, estado, seguimientos[] ... }
     clientes/{id}       → { empresa, nit, contacto, tel, email, ciudad, direccion, sector, notas }
     referencias/{id}    → { ref, desc, descripcion, precio, unit, subcat, categoria }
     config/empresa      → datos de la empresa que emite las cotizaciones
     config/consecutivo  → { ultimo: n }  (numeración global COT-xxx) */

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
  const q = todas ? col('cotizaciones') : F.query(col('cotizaciones'), F.where('uid', '==', uid));
  const s = await F.getDocs(q);
  return s.docs.map(conId).sort((a, b) => (b.creado_ms || 0) - (a.creado_ms || 0));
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
  const consec = await F.runTransaction(db, async tx => {
    const cRef = ref('config', 'consecutivo');
    const c = await tx.get(cRef);
    const n = c.exists() ? (c.data().ultimo || 0) + 1 : semilla + 1;
    const consec = 'COT-' + String(n).padStart(3, '0');
    if (c.exists()) tx.update(cRef, { ultimo: n });
    else tx.set(cRef, { ultimo: n });
    tx.set(nuevo, limpio({ ...datos, id: nuevo.id, consec, creado_ms: Date.now() }));
    return consec;
  });
  return { id: nuevo.id, consec };
}
export const actualizarCotizacion = (id, datos) =>
  F.updateDoc(ref('cotizaciones', id), limpio({ ...datos, actualizado_ms: Date.now() }));
export const eliminarCotizacion = id => F.deleteDoc(ref('cotizaciones', id));

/* ---------- Clientes ---------- */
export async function listarClientes() {
  const s = await F.getDocs(col('clientes'));
  return s.docs.map(conId).sort((a, b) => (a.empresa || '').localeCompare(b.empresa || ''));
}
export async function guardarCliente(id, datos) {
  if (id) { await F.updateDoc(ref('clientes', id), limpio({ ...datos, actualizadoMs: Date.now() })); return id; }
  const r = F.doc(col('clientes'));
  await F.setDoc(r, limpio({ ...datos, id: r.id, creadoMs: Date.now(), actualizadoMs: Date.now(), creadoPor: auth.currentUser?.uid || '' }));
  return r.id;
}
export const eliminarCliente = id => F.deleteDoc(ref('clientes', id));

/* ---------- Referencias (catálogo de precios) ---------- */
export async function listarReferencias() {
  const s = await F.getDocs(col('referencias'));
  return s.docs.map(d => { const r = conId(d); r.desc = r.descripcion || r.desc || ''; return r; });
}
export async function guardarReferencia(id, datos) {
  const d = limpio({ ...datos, descripcion: datos.desc, fechaMs: Date.now() });
  if (id) { await F.updateDoc(ref('referencias', id), d); return id; }
  const r = F.doc(col('referencias'));
  await F.setDoc(r, { ...d, id: r.id });
  return r.id;
}
export const eliminarReferencia = id => F.deleteDoc(ref('referencias', id));
/** Inserta o actualiza en lote. Si `existentes` trae el id de una referencia con el mismo código, la actualiza. */
export async function guardarReferenciasLote(lista, existentes = {}) {
  let n = 0;
  for (let i = 0; i < lista.length; i += 400) {
    const b = F.writeBatch(db);
    lista.slice(i, i + 400).forEach(r => {
      const id = existentes[r.ref];
      const dref = id ? ref('referencias', id) : F.doc(col('referencias'));
      b.set(dref, limpio({ ...r, id: dref.id, descripcion: r.desc, fechaMs: Date.now() }), { merge: true });
      n++;
    });
    await b.commit();
  }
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
