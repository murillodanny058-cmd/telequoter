/* Arranque: autenticación, estructura de la app y navegación */
import * as D from './datos.js';
import { S, refs, empresa, usuarios } from './estado.js';
import { $, $$, esc, html, raw, icono, toast } from './util.js';

const root = document.getElementById('root');

const RUTAS = {
  inicio:     { t: 'Inicio',       i: 'home',     m: () => import('./vistas/inicio.js') },
  cotizar:    { t: 'Cotizar',      i: 'calc',     m: () => import('./vistas/cotizador.js') },
  historial:  { t: 'Cotizaciones', i: 'list',     m: () => import('./vistas/historial.js') },
  pedidos:    { t: 'Pedidos',      i: 'box',      m: () => import('./vistas/pedidos.js') },
  clientes:   { t: 'Clientes',     i: 'building', m: () => import('./vistas/clientes.js') },
  admin:      { t: 'Administración', tc: 'Admin', i: 'gear',   m: () => import('./vistas/admin.js'), admin: true }
};

/* ---------- Tema claro / oscuro ---------- */
function temaActual() {
  const t = document.documentElement.dataset.theme;
  if (t) return t;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function alternarTema() {
  const n = temaActual() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = n;
  try { localStorage.setItem('tq-tema', n); } catch (e) {}
  $$('[data-tema]').forEach(b => { b.innerHTML = icono(n === 'dark' ? 'sun' : 'moon'); });
}

/* ---------- Login ---------- */
function pantallaLogin() {
  root.innerHTML = String(html`
  <div class="login">
    <aside class="login-side">
      <div class="brand"><div class="brand-mark" style="background:#fff;color:var(--brand)">TQ</div><div><div class="brand-name">TeleQuoter</div></div></div>
      <div style="position:relative;z-index:1">
        <h1>Cotizaciones de telecomunicaciones en minutos, no en horas.</h1>
        <p>Cableado estructurado, fibra óptica y CCTV con cálculo automático de materiales y validación técnica.</p>
      </div>
      <div class="login-feats">
        <div>${raw(icono('check'))} Referencias Panduit, Hikvision y Ruijie</div>
        <div>${raw(icono('check'))} Validación de distancias según norma</div>
        <div>${raw(icono('check'))} PDF profesional y seguimiento de clientes</div>
      </div>
    </aside>
    <main class="login-main">
      <form class="login-box" id="f-login" novalidate>
        <div>
          <h1>Iniciar sesión</h1>
          <p class="muted" style="margin-top:4px">Ingresa con la cuenta que te asignó el administrador.</p>
        </div>
        <div class="field"><label for="li-email">Correo electrónico</label>
          <input id="li-email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" required></div>
        <div class="field"><label for="li-pass">Contraseña</label>
          <input id="li-pass" type="password" autocomplete="current-password" required></div>
        <div class="login-err" id="li-err" role="alert"></div>
        <button class="btn primary lg block" id="li-btn" type="submit">Entrar</button>
        <button class="btn ghost sm" type="button" id="li-olvido" style="align-self:center">¿Olvidaste tu contraseña?</button>
      </form>
    </main>
  </div>`);
  const err = $('#li-err'), btn = $('#li-btn');
  $('#f-login').addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('#li-email').value.trim(), pass = $('#li-pass').value;
    if (!email || !pass) { err.textContent = 'Escribe tu correo y contraseña.'; return; }
    err.textContent = ''; btn.disabled = true; btn.textContent = 'Ingresando…';
    try { await D.login(email, pass); }
    catch (ex) { err.textContent = D.mensajeError(ex); btn.disabled = false; btn.textContent = 'Entrar'; }
  });
  $('#li-olvido').addEventListener('click', async () => {
    const email = $('#li-email').value.trim();
    if (!email) { err.textContent = 'Escribe tu correo y vuelve a tocar "¿Olvidaste tu contraseña?".'; $('#li-email').focus(); return; }
    try { await D.recuperarClave(email); toast('Te enviamos un correo para restablecer la contraseña'); err.textContent = ''; }
    catch (ex) { err.textContent = D.mensajeError(ex); }
  });
  $('#li-email').focus();
}
/* No se pudo leer el perfil (sin red o cuota agotada): no es que la cuenta esté sin habilitar */
function pantallaSinPerfil(e) {
  root.innerHTML = String(html`
  <div class="splash"><div class="card card-pad stack" style="max-width:440px;margin:16px">
    <div class="row">${raw(icono('alert'))}<h2>No se pudo abrir tu cuenta</h2></div>
    <p class="muted">${D.mensajeError(e)}</p>
    <button class="btn primary" id="sp-otra">Intentar de nuevo</button>
    <button class="btn" id="sp-salir">${raw(icono('logout'))} Cerrar sesión</button>
  </div></div>`);
  $('#sp-otra').onclick = () => location.reload();
  $('#sp-salir').onclick = () => D.logout();
}
/* Último perfil leído. Solo decide qué se muestra cuando Firebase no responde;
   los permisos reales los aplican las reglas de Firestore. */
const CLAVE_PERFIL = 'tq-perfil';
function perfilGuardado(uid) {
  try { const p = JSON.parse(localStorage.getItem(CLAVE_PERFIL)); return p?.id === uid ? p : null; } catch (e) { return null; }
}
function pantallaSinAcceso(motivo) {
  root.innerHTML = String(html`
  <div class="splash"><div class="card card-pad stack" style="max-width:440px;margin:16px">
    <div class="row">${raw(icono('ban'))}<h2>${motivo === 'inactivo' ? 'Cuenta desactivada' : 'Cuenta sin habilitar'}</h2></div>
    <p class="muted">${motivo === 'inactivo'
      ? 'Un administrador desactivó tu acceso. Si crees que es un error, comunícate con él.'
      : 'Tu usuario existe pero todavía no tiene perfil en TeleQuoter. Pídele al administrador que te registre y compártele este identificador:'}</p>
    ${motivo !== 'inactivo' ? html`<code class="mono" style="padding:10px;background:var(--sunken);border-radius:8px;word-break:break-all">${S.user.uid}</code>` : ''}
    <button class="btn" id="sa-salir">${raw(icono('logout'))} Cerrar sesión</button>
  </div></div>`);
  $('#sa-salir').onclick = () => D.logout();
}

/* ---------- Estructura principal ---------- */
function shell() {
  const rutas = Object.entries(RUTAS).filter(([, r]) => !r.admin || S.esAdmin);
  const link = (r, k, corto) => `<a href="#/${k}" data-ruta="${k}">${icono(r.i)}<span>${esc((corto && r.tc) || r.t)}</span></a>`;
  const ini = (S.nombre || '?').trim()[0]?.toUpperCase() || '?';
  const temaIco = icono(temaActual() === 'dark' ? 'sun' : 'moon');
  root.innerHTML = `
  <div class="app">
    <aside class="sidebar">
      <div class="brand"><div class="brand-mark">TQ</div><div><div class="brand-name">TeleQuoter</div><div class="brand-sub">${esc(S.empresa?.nombre || 'Cotizador y CRM')}</div></div></div>
      <nav class="nav" aria-label="Principal">${rutas.map(([k, r]) => link(r, k)).join('')}</nav>
      <div class="side-foot">
        <div class="me"><div class="avatar">${esc(ini)}</div><div style="min-width:0"><div class="me-name">${esc(S.nombre)}</div><div class="me-role">${S.esAdmin ? 'Administrador' : 'Vendedor'}</div></div></div>
        <div class="side-actions">
          <button class="icon-btn" data-tema title="Cambiar tema" aria-label="Cambiar tema">${temaIco}</button>
          <button class="btn ghost sm" data-salir style="margin-left:auto">${icono('logout')} Salir</button>
        </div>
      </div>
    </aside>
    <div style="min-width:0">
      <header class="topbar">
        <div class="brand"><div class="brand-mark">TQ</div><div class="brand-name">TeleQuoter</div></div>
        <span class="spacer"></span>
        <button class="icon-btn" data-tema aria-label="Cambiar tema">${temaIco}</button>
        <button class="icon-btn" data-salir aria-label="Cerrar sesión">${icono('logout')}</button>
      </header>
      <main class="main" id="vista" tabindex="-1"></main>
    </div>
    <nav class="tabbar" aria-label="Principal">${rutas.map(([k, r]) => link(r, k, true)).join('')}</nav>
  </div>`;
  $$('[data-tema]').forEach(b => b.onclick = alternarTema);
  $$('[data-salir]').forEach(b => b.onclick = async () => {
    if (S.borrador?.items?.length && !S.borrador.guardado && !confirm('Tienes una cotización sin guardar. ¿Salir de todas formas?')) return;
    await D.logout();
  });
}

let vistaActual = null, navegacion = 0;
export function irA(ruta) { location.hash = '#/' + ruta; }

async function navegar() {
  const turno = ++navegacion;
  const [k = 'inicio', ...params] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const r = RUTAS[k] && (!RUTAS[k].admin || S.esAdmin) ? k : 'inicio';
  $$('[data-ruta]').forEach(a => { if (a.dataset.ruta === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.title = `${RUTAS[r].t} · TeleQuoter`;
  const vista = $('#vista');
  if (!vista) return;
  /* Cada navegación pinta en su propia caja: si la anterior termina tarde, no pisa la actual */
  const cont = document.createElement('div');
  try {
    vistaActual?.salir?.();
    const mod = await RUTAS[r].m();
    vistaActual = mod;
    if (turno !== navegacion) return;
    vista.replaceChildren(cont);
    await mod.render(cont, params);
    if (turno === navegacion) window.scrollTo(0, 0);
  } catch (e) {
    if (turno !== navegacion) return;
    console.error(e);
    vista.replaceChildren(cont);
    cont.innerHTML = `<div class="page"><div class="card card-pad"><h2>No se pudo cargar esta sección</h2><p class="muted" style="margin-top:6px">${esc(D.mensajeError(e))}</p></div></div>`;
  }
}

/* La primera vez que entra un administrador, el contador global arranca
   desde el número más alto ya usado, para no repetir consecutivos antiguos. */
async function iniciarConsecutivo() {
  try {
    if (await D.leerConsecutivo() !== null) return;
    const todas = await D.listarCotizaciones({ todas: true });
    const max = Math.max(0, ...todas.map(c => +(String(c.consec || '').match(/(\d+)$/)?.[1] || 0)));
    await D.fijarConsecutivo(max);
  } catch (e) { console.warn('consecutivo:', e); }
}

/* ---------- Ciclo de sesión ---------- */
let ultimoAviso = 0;
D.alUsarCopia(e => {
  if (Date.now() - ultimoAviso < 60000) return;
  ultimoAviso = Date.now();
  toast(e.code === 'resource-exhausted'
    ? 'Se agotó la cuota diaria de Firebase. Ves los últimos datos guardados en este equipo y no podrás guardar cambios hasta que se renueve (2-3 a.m. en Colombia).'
    : 'Firebase no responde. Ves los últimos datos guardados en este equipo.', 'err');
});
D.onAuth(async user => {
  S.user = user; S.perfil = null; S.cotizaciones = S.pedidos = S.clientes = S.usuarios = null; S.borrador = null;
  if (!user) {
    try { localStorage.removeItem(CLAVE_PERFIL); localStorage.removeItem('tq-empresa'); } catch (e) {}
    S.refs = S.empresa = null; D.cambiarDueno(null);
    pantallaLogin(); return;
  }
  root.innerHTML = '<div class="splash"><div class="spinner" aria-label="Cargando"></div></div>';
  try {
    S.perfil = await D.perfil(user.uid);
    try { if (S.perfil) localStorage.setItem(CLAVE_PERFIL, JSON.stringify(S.perfil)); } catch (e) {}
  } catch (e) {
    console.error(e);
    S.perfil = e.code === 'permission-denied' ? null : perfilGuardado(user.uid);
    if (!S.perfil) return pantallaSinPerfil(e);
  }
  if (!S.perfil) return pantallaSinAcceso('sin-perfil');
  if (S.perfil.activo === false) return pantallaSinAcceso('inactivo');
  await D.cambiarDueno(`${user.uid}|${S.perfil.rol}`); // la copia de un vendedor no sirve para un administrador
  await Promise.all([empresa(), refs().catch(e => console.warn('referencias:', e)), usuarios().catch(() => {})]);
  shell();
  navegar();
  if (S.esAdmin) iniciarConsecutivo();
});
window.addEventListener('hashchange', navegar);
window.addEventListener('beforeunload', e => {
  if (S.borrador?.items?.length && !S.borrador.guardado) { e.preventDefault(); e.returnValue = ''; }
});
