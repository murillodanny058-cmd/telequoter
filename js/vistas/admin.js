/* Vista: administración (catálogo de precios, usuarios, empresa) */
import * as D from '../datos.js';
import { S, refs, usuarios, empresa } from '../estado.js';
import { BASE, CATEGORIAS, SUBCATS, UNIDADES, todosLosProductos, tienePrecioPropio } from '../catalogo.js';
import { pestana as pStock } from './stock.js';
import { $, $$, esc, html, raw, icono, cop, coincide, debounce, toast, confirmar, abrirDialogo, fechaCorta } from '../util.js';

let cont, tab = 'catalogo', fc = { q: '', cat: '', sub: '' };

export async function render(el, [t]) {
  cont = el;
  if (!S.esAdmin) { el.innerHTML = '<div class="page"><div class="card card-pad">Solo los administradores pueden ver esta sección.</div></div>'; return; }
  if (t) tab = t;
  el.innerHTML = String(html`
  <div class="page">
    <div class="page-head"><div><h1>Administración</h1><p>Precios, usuarios y datos que aparecen en el PDF.</p></div></div>
    <div class="seg" role="tablist" style="margin-bottom:16px">
      ${[['catalogo', 'Catálogo de precios'], ['stock', 'Stock'], ['usuarios', 'Usuarios'], ['empresa', 'Empresa y numeración']].map(([k, l]) => html`<button role="tab" data-t="${k}" aria-pressed="${tab === k}">${l}</button>`)}
    </div>
    <div id="a-body"></div>
  </div>`);
  $$('[data-t]', el).forEach(b => b.onclick = () => { tab = b.dataset.t; $$('[data-t]', el).forEach(x => x.setAttribute('aria-pressed', x === b)); pintar(); });
  pintar();
}
function pintar() {
  const b = $('#a-body', cont);
  b.innerHTML = '<div class="card"><div class="empty"><div class="spinner" style="margin:auto"></div></div></div>';
  ({ catalogo, stock: pStock, usuarios: pUsuarios, empresa: pEmpresa })[tab](b).catch(e => { b.innerHTML = `<div class="card card-pad">${esc(D.mensajeError(e))}</div>`; });
}

/* ================== CATÁLOGO ================== */
async function catalogo(b) {
  await refs(true);
  const propios = S.refs.length, repetidas = propios - new Set(S.refs.map(r => r.ref)).size;
  b.innerHTML = String(html`
  <div class="card">
    <div class="card-head"><div><h2>Catálogo de precios</h2><div class="sub">${propios} referencias con precio propio${repetidas ? ` (${repetidas} repetidas)` : ''} · ${BASE.length} en el catálogo base. Los precios que edites aquí se usan automáticamente al calcular.</div></div></div>
    <div class="toolbar">
      <div class="search">${raw(icono('search'))}<input id="k-q" placeholder="Buscar referencia o descripción…" value="${fc.q}" aria-label="Buscar"></div>
      <select id="k-cat" aria-label="Marca"><option value="">Todas las marcas</option>${Object.entries(CATEGORIAS).map(([k, v]) => html`<option value="${k}" ${fc.cat === k ? raw('selected') : ''}>${v}</option>`)}</select>
      <select id="k-sub" aria-label="Tipo"><option value="">Todos los tipos</option>${Object.entries(SUBCATS).map(([k, v]) => html`<option value="${k}" ${fc.sub === k ? raw('selected') : ''}>${v}</option>`)}</select>
      <button class="btn" id="k-nueva">${raw(icono('plus'))} Referencia</button>
      <button class="btn" id="k-imp">${raw(icono('upload'))} Importar</button>
      <button class="btn" id="k-act" title="Descarga de nuevo todo el catálogo desde Firebase">Actualizar</button>
      <button class="btn" id="k-exp">${raw(icono('download'))} Exportar</button>
    </div>
    <div id="k-lista"></div>
  </div>`);
  const lista = () => {
    const l = todosLosProductos().filter(p => coincide(fc.q, p.ref, p.desc) && (!fc.cat || p.categoria === fc.cat) && (!fc.sub || p.subcat === fc.sub))
      .sort((a, c) => (a.categoria || '').localeCompare(c.categoria || '') || a.ref.localeCompare(c.ref));
    $('#k-lista', b).innerHTML = l.length ? `<div class="table-wrap" style="max-height:62vh;overflow:auto"><table class="t"><thead><tr><th>Referencia</th><th>Descripción</th><th class="hide-sm">Tipo</th><th class="num">Precio (sin IVA)</th><th class="hide-sm">Origen</th><th></th></tr></thead><tbody>${l.map(p => `
      <tr><td class="mono" style="color:var(--brand)">${esc(p.ref)}</td><td>${esc(p.desc)}</td><td class="hide-sm muted">${esc(SUBCATS[p.subcat] || p.subcat || '—')}</td>
      <td class="num"><b>${cop(p.precio)}</b> <span class="faint">/ ${esc(p.unit || 'und')}</span></td>
      <td class="hide-sm">${tienePrecioPropio(p.ref) ? '<span class="chip green">Precio propio</span>' : '<span class="chip">Base</span>'}</td>
      <td style="white-space:nowrap"><button class="icon-btn" data-ed="${esc(p.ref)}" aria-label="Editar">${icono('edit')}</button>${tienePrecioPropio(p.ref) ? `<button class="icon-btn danger" data-del="${esc(p.ref)}" aria-label="Quitar precio propio">${icono('trash')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
      <div style="padding:12px 20px;border-top:1px solid var(--border);font-size:12px;color:var(--text-3)">${l.length} referencia(s)</div>` : '<div class="empty">Sin resultados.</div>';
    $$('[data-ed]', b).forEach(x => x.onclick = () => editarRef(x.dataset.ed, lista));
    $$('[data-del]', b).forEach(x => x.onclick = async () => {
      const r = S.refs.find(y => y.ref === x.dataset.del);
      const enBase = BASE.some(y => y.ref === r.ref);
      if (!await confirmar(enBase ? `¿Quitar el precio propio de ${r.ref}? Volverá al precio del catálogo base.` : `¿Eliminar la referencia ${r.ref}?`, { titulo: 'Catálogo', ok: enBase ? 'Quitar' : 'Eliminar', peligro: true })) return;
      try {
        await Promise.all(S.refs.filter(y => y.ref === r.ref).map(y => D.eliminarReferencia(y.id)));
        await refs(true); lista(); toast('Listo');
      } catch (e) { toast(D.mensajeError(e), 'err'); }
    });
  };
  $('#k-q', b).addEventListener('input', debounce(e => { fc.q = e.target.value; lista(); }, 150));
  $('#k-cat', b).onchange = e => { fc.cat = e.target.value; lista(); };
  $('#k-sub', b).onchange = e => { fc.sub = e.target.value; lista(); };
  $('#k-nueva', b).onclick = () => editarRef(null, lista);
  $('#k-imp', b).onclick = () => importar(lista);
  $('#k-exp', b).onclick = exportar;
  $('#k-act', b).onclick = async () => {
    if (!await confirmar(`Esto vuelve a leer las ${propios} referencias una por una y gasta ${propios} de las 50.000 lecturas gratuitas del día. Úsalo solo si cambiaste precios a mano en Firebase Console.`, { titulo: 'Actualizar catálogo', ok: 'Actualizar' })) return;
    await D.vencer('referencias'); pintar();
  };
  lista();
}

function editarRef(refCod, despues) {
  const p = refCod ? todosLosProductos().find(x => x.ref === refCod) : { categoria: fc.cat || 'panduit', unit: 'und' };
  const { body, cerrar } = abrirDialogo({
    titulo: refCod ? `Editar ${refCod}` : 'Nueva referencia', ancho: 560, contenido: html`
    <form id="kr" class="grid g2" novalidate>
      <div class="field"><label for="kr-ref">Referencia *</label><input id="kr-ref" value="${p.ref || ''}" ${refCod ? raw('readonly') : ''}></div>
      <div class="field"><label for="kr-precio">Precio sin IVA (COP) *</label><input id="kr-precio" type="number" min="0" value="${p.precio ?? ''}"></div>
      <div class="field span2"><label for="kr-desc">Descripción *</label><input id="kr-desc" value="${p.desc || ''}"></div>
      <div class="field"><label for="kr-cat">Marca</label><select id="kr-cat">${Object.entries(CATEGORIAS).map(([k, v]) => html`<option value="${k}" ${p.categoria === k ? raw('selected') : ''}>${v}</option>`)}</select></div>
      <div class="field"><label for="kr-sub">Tipo</label><select id="kr-sub"><option value="">—</option>${Object.entries(SUBCATS).map(([k, v]) => html`<option value="${k}" ${p.subcat === k ? raw('selected') : ''}>${v}</option>`)}</select></div>
      <div class="field"><label for="kr-unit">Unidad</label><select id="kr-unit">${UNIDADES.map(u => html`<option ${p.unit === u ? raw('selected') : ''}>${u}</option>`)}</select></div>
      <div class="dlg-actions span2"><button type="button" class="btn ghost" data-cerrar>Cancelar</button><button class="btn primary">Guardar</button></div>
    </form>`
  });
  $(refCod ? '#kr-precio' : '#kr-ref', body).focus();
  $('#kr', body).onsubmit = async e => {
    e.preventDefault();
    const d = { ref: $('#kr-ref', body).value.trim(), desc: $('#kr-desc', body).value.trim(), precio: Math.max(0, +$('#kr-precio', body).value || 0), categoria: $('#kr-cat', body).value, subcat: $('#kr-sub', body).value, unit: $('#kr-unit', body).value };
    if (!d.ref || !d.desc || !$('#kr-precio', body).value) { toast('Completa referencia, descripción y precio', 'err'); return; }
    const ex = S.refs.find(r => r.ref === d.ref);
    if (!refCod && (ex || BASE.some(r => r.ref === d.ref)) && !await confirmar(`La referencia ${d.ref} ya existe. ¿Actualizar su precio?`, { titulo: 'Referencia existente', ok: 'Actualizar' })) return;
    try { await D.guardarReferencia(ex?.id || null, d); await refs(true); cerrar(); despues(); toast(`${d.ref} guardada`); }
    catch (ex2) { toast(D.mensajeError(ex2), 'err'); }
  };
}

function cargarXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error('No se pudo cargar el lector de Excel.'));
    document.head.appendChild(s);
  });
}
async function exportar() {
  try {
    const X = await cargarXLSX();
    const filas = todosLosProductos().map(p => ({ referencia: p.ref, descripcion: p.desc, precio: p.precio, unidad: p.unit, categoria: p.categoria, subcategoria: p.subcat || '' }));
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.json_to_sheet(filas), 'Referencias');
    X.writeFile(wb, 'catalogo_telequoter.xlsx');
  } catch (e) { toast(e.message, 'err'); }
}
function importar(despues) {
  const { body, cerrar } = abrirDialogo({
    titulo: 'Importar precios desde Excel o CSV', ancho: 560, contenido: html`
    <div class="stack">
      <p class="muted">El archivo debe tener las columnas <b>referencia</b>, <b>descripcion</b> y <b>precio</b>. Opcionales: <b>unidad</b>, <b>categoria</b>, <b>subcategoria</b>. Si una referencia ya existe, se actualiza su precio en vez de duplicarla.</p>
      <p class="faint" style="font-size:12px">Consejo: usa <b>Exportar</b> para descargar el catálogo actual, cambia los precios y vuelve a importarlo.</p>
      <input type="file" id="im-f" accept=".xlsx,.xls,.csv" class="input" style="padding:7px">
      <div id="im-prev"></div>
      <div class="dlg-actions"><button class="btn ghost" data-cerrar>Cancelar</button><button class="btn primary" id="im-ok" disabled>Importar</button></div>
    </div>`
  });
  let filas = [];
  $('#im-f', body).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const X = await cargarXLSX();
      const wb = X.read(await f.arrayBuffer(), { type: 'array' });
      const rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      const k = pos => Object.keys(rows[0] || {}).find(h => pos.some(p => h.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(p)));
      const kR = k(['referencia', 'ref', 'codigo']), kD = k(['descripcion', 'desc', 'nombre']), kP = k(['precio', 'valor', 'costo']), kU = k(['unidad', 'und']), kC = k(['categoria', 'marca']), kS = k(['subcat', 'tipo']);
      if (!kR || !kD || !kP) throw new Error('Faltan columnas: referencia, descripcion y precio.');
      const precio = v => typeof v === 'number' ? v : +String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.') || 0;
      filas = rows.filter(r => String(r[kR]).trim()).map(r => ({
        ref: String(r[kR]).trim(), desc: String(r[kD]).trim(), precio: Math.round(precio(r[kP])),
        unit: kU ? String(r[kU]).trim() || 'und' : 'und',
        categoria: kC && CATEGORIAS[String(r[kC]).trim().toLowerCase()] ? String(r[kC]).trim().toLowerCase() : (fc.cat || 'otros'),
        subcat: kS ? String(r[kS]).trim().toLowerCase() : ''
      }));
      /* Solo se escriben las filas que cambian: el plan gratuito permite 20.000 escrituras al día */
      const leidas = filas.length, actual = Object.fromEntries(S.refs.map(r => [r.ref, r]));
      filas = filas.filter(r => {
        const x = actual[r.ref];
        return !x || +x.precio !== r.precio || x.desc !== r.desc || (x.unit || 'und') !== r.unit || x.categoria !== r.categoria || (x.subcat || '') !== r.subcat;
      });
      const nuevos = filas.filter(r => !actual[r.ref]).length;
      $('#im-prev', body).innerHTML = `<div class="alert ok">${icono('check')}<div><b>${leidas} filas leídas</b><span>${nuevos} nuevas · ${filas.length - nuevos} actualizaciones · ${leidas - filas.length} sin cambios. Primeras: ${filas.slice(0, 3).map(r => esc(`${r.ref} ${cop(r.precio)}`)).join(', ')}</span></div></div>`;
      $('#im-ok', body).disabled = !filas.length;
    } catch (ex) { $('#im-prev', body).innerHTML = `<div class="alert error">${icono('ban')}<div><b>No se pudo leer el archivo</b><span>${esc(ex.message)}</span></div></div>`; }
  };
  $('#im-ok', body).onclick = async () => {
    const btn = $('#im-ok', body); btn.disabled = true; btn.textContent = 'Importando…';
    try {
      const ids = Object.fromEntries(S.refs.map(r => [r.ref, r.id]));
      const n = await D.guardarReferenciasLote(filas, ids);
      await refs(true); cerrar(); despues(); toast(`${n} referencias importadas`);
    } catch (e) { toast(D.mensajeError(e), 'err'); btn.disabled = false; btn.textContent = 'Importar'; }
  };
}

/* ================== USUARIOS ================== */
async function pUsuarios(b) {
  await usuarios(true);
  b.innerHTML = String(html`
  <div class="card">
    <div class="card-head"><div><h2>Usuarios</h2><div class="sub">Los vendedores ven solo sus cotizaciones. Los administradores ven todo y gestionan precios.</div></div><button class="btn primary" id="u-nuevo">${raw(icono('plus'))} Nuevo usuario</button></div>
    <div class="table-wrap"><table class="t"><thead><tr><th>Nombre</th><th class="hide-sm">Correo</th><th>Rol</th><th>Acceso</th><th class="hide-sm">Creado</th></tr></thead><tbody>
    ${S.usuarios.map(u => html`<tr><td><b>${u.nombre || '—'}</b>${u.id === S.user.uid ? html` <span class="chip blue">Tú</span>` : ''}<div class="li-meta">${u.email}</div></td><td class="hide-sm muted">${u.email}</td>
      <td><select class="input" style="height:32px;width:auto" data-rol="${u.id}" ${u.id === S.user.uid ? raw('disabled') : ''}><option value="vendedor" ${u.rol !== 'admin' ? raw('selected') : ''}>Vendedor</option><option value="admin" ${u.rol === 'admin' ? raw('selected') : ''}>Administrador</option></select></td>
      <td>${u.id === S.user.uid ? html`<span class="chip green">Activo</span>` : html`<label class="check"><input type="checkbox" data-act="${u.id}" ${u.activo !== false ? raw('checked') : ''}> ${u.activo !== false ? 'Activo' : 'Desactivado'}</label>`}</td>
      <td class="hide-sm muted">${fechaCorta(u.creado_ms)}</td></tr>`)}
    </tbody></table></div>
    <div class="card-pad faint" style="font-size:12px;border-top:1px solid var(--border)">Desactivar a un usuario le bloquea el acceso de inmediato y conserva sus cotizaciones. Para cambiar su contraseña, la persona puede usar "¿Olvidaste tu contraseña?" en la pantalla de inicio.</div>
  </div>`);
  $$('[data-rol]', b).forEach(s => s.onchange = async () => {
    try { await D.actualizarUsuario(s.dataset.rol, { rol: s.value }); toast('Rol actualizado'); await usuarios(true); }
    catch (e) { toast(D.mensajeError(e), 'err'); }
  });
  $$('[data-act]', b).forEach(c => c.onchange = async () => {
    try { await D.actualizarUsuario(c.dataset.act, { activo: c.checked }); toast(c.checked ? 'Acceso activado' : 'Acceso desactivado'); pUsuarios(b); }
    catch (e) { toast(D.mensajeError(e), 'err'); c.checked = !c.checked; }
  });
  $('#u-nuevo', b).onclick = () => {
    const { body, cerrar } = abrirDialogo({
      titulo: 'Nuevo usuario', ancho: 520, contenido: html`
      <form id="nu" class="grid g2" novalidate>
        <div class="field span2"><label for="nu-n">Nombre completo *</label><input id="nu-n" autocomplete="off"></div>
        <div class="field span2"><label for="nu-e">Correo *</label><input id="nu-e" type="email" autocomplete="off"></div>
        <div class="field"><label for="nu-p">Contraseña temporal *</label><input id="nu-p" type="text" autocomplete="new-password" placeholder="Mínimo 6 caracteres"></div>
        <div class="field"><label for="nu-r">Rol</label><select id="nu-r"><option value="vendedor">Vendedor</option><option value="admin">Administrador</option></select></div>
        <div class="dlg-actions span2"><button type="button" class="btn ghost" data-cerrar>Cancelar</button><button class="btn primary" id="nu-ok">Crear usuario</button></div>
      </form>`
    });
    $('#nu-n', body).focus();
    $('#nu', body).onsubmit = async e => {
      e.preventDefault();
      const d = { nombre: $('#nu-n', body).value.trim(), email: $('#nu-e', body).value.trim(), pass: $('#nu-p', body).value, rol: $('#nu-r', body).value };
      if (!d.nombre || !d.email || d.pass.length < 6) { toast('Completa los datos (contraseña de mínimo 6 caracteres)', 'err'); return; }
      const btn = $('#nu-ok', body); btn.disabled = true; btn.textContent = 'Creando…';
      try { await D.crearUsuario(d); cerrar(); toast(`Usuario ${d.nombre} creado`); pUsuarios(b); }
      catch (ex) { toast(D.mensajeError(ex), 'err'); btn.disabled = false; btn.textContent = 'Crear usuario'; }
    };
  };
}

/* ================== EMPRESA ================== */
async function pEmpresa(b) {
  const E = await empresa(true);
  const ult = await D.leerConsecutivo().catch(() => null);
  const f = (k, l, extra = '', ph = '') => html`<div class="field ${extra}"><label for="em-${k}">${l}</label><input id="em-${k}" name="${k}" value="${E[k] || ''}" placeholder="${ph}"></div>`;
  b.innerHTML = String(html`
  <div class="stack">
  <form class="card" id="em">
    <div class="card-head"><div><h2>Datos de la empresa</h2><div class="sub">Aparecen en el encabezado y las condiciones del PDF.</div></div></div>
    <div class="card-pad grid g2">
      ${f('nombre', 'Razón social', 'span2', 'Materiales Eléctricos y Mecánicos')}
      ${f('nit', 'NIT')}${f('telefono', 'Teléfono')}${f('email', 'Correo')}${f('web', 'Sitio web')}
      ${f('direccion', 'Dirección')}${f('ciudad', 'Ciudad', '', 'Bogotá D.C.')}
      <div class="field span2"><label for="em-cond">Condiciones comerciales por defecto</label><textarea id="em-cond" name="condiciones" rows="4" placeholder="Ej: Forma de pago: 50% anticipo y 50% contra entrega. Tiempo de entrega: 15 días hábiles. Garantía de instalación: 1 año.">${E.condiciones || ''}</textarea><span class="hint">Se copian a cada cotización nueva; el vendedor puede editarlas.</span></div>
      <div class="span2 row" style="justify-content:flex-end"><button class="btn primary">${raw(icono('save'))} Guardar</button></div>
    </div>
  </form>
  <div class="card">
    <div class="card-head"><div><h2>Numeración de cotizaciones</h2><div class="sub">Consecutivo global para todo el equipo. Se asigna automáticamente al guardar.</div></div></div>
    <div class="card-pad row" style="align-items:flex-end">
      <div class="field"><label for="cn-n">Última cotización emitida</label><input id="cn-n" class="input" type="number" min="0" value="${ult ?? ''}" placeholder="Aún no inicializado" style="width:200px"></div>
      <span class="muted" style="padding-bottom:9px">La siguiente será <b id="cn-sig">COT-${String((ult ?? 0) + 1).padStart(3, '0')}</b></span>
      <span class="spacer"></span><button class="btn" id="cn-ok">Actualizar</button>
    </div>
  </div>
  </div>`);
  $('#em', b).onsubmit = async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target).entries());
    try { await D.guardarEmpresa(d); await empresa(true); toast('Datos de la empresa guardados'); }
    catch (ex) { toast(D.mensajeError(ex), 'err'); }
  };
  $('#cn-n', b).oninput = e => { $('#cn-sig', b).textContent = 'COT-' + String((+e.target.value || 0) + 1).padStart(3, '0'); };
  $('#cn-ok', b).onclick = async () => {
    const n = Math.max(0, Math.floor(+$('#cn-n', b).value || 0));
    if (!await confirmar(`La próxima cotización será COT-${String(n + 1).padStart(3, '0')}. Si eliges un número ya usado, habrá números repetidos.`, { titulo: 'Cambiar numeración', ok: 'Actualizar' })) return;
    try { await D.fijarConsecutivo(n); toast('Numeración actualizada'); } catch (e) { toast(D.mensajeError(e), 'err'); }
  };
}
