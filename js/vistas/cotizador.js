/* Vista: cotizador (crear y editar cotizaciones) */
import * as D from '../datos.js';
import { celda, llenar } from './stock.js';
import { S, clientes, cotizaciones } from '../estado.js';
import { SOLUCIONES, INFRA, calcular, calcularInfra, validar, resumenEjecutivo, sugerirRuijie } from '../calculos.js';
import { todosLosProductos, producto } from '../catalogo.js';
import { generarPDF } from '../pdf.js';
import { campo, leer, marcarInvalidos } from './form.js';
import { $, $$, esc, html, raw, icono, cop, totales, precioVenta, hoyISO, fechaLarga, coincide, debounce, toast, confirmar, abrirDialogo } from '../util.js';

const CLAVE = 'tq-borrador';
let cont, B; // contenedor y borrador actual

const CAMPOS_CLIENTE = [
  ['empresa', 'Empresa / razón social', 'Ej: Soluciones TIC S.A.S.', true],
  ['nit', 'NIT', '900.123.456-7'],
  ['resp', 'Contacto', 'Nombre de la persona de contacto'],
  ['tel', 'Teléfono', '300 123 4567', false, 'tel'],
  ['ciudad', 'Ciudad', 'Bogotá'],
  ['dir', 'Dirección', 'Calle 72 # 10-25'],
];

function nuevoBorrador(sol = 'cable') {
  const linea = Object.keys(SOLUCIONES[sol].lineas)[0];
  return {
    id: null, consec: null, sol, linea, datos: {}, items: [], mg: SOLUCIONES[sol].mgDef,
    cli: { empresa: '', nit: '', resp: '', tel: '', ciudad: '', dir: '' },
    cliente: '', vendedor: S.nombre, fecha: hoyISO(), vigencia: '30',
    resumen: '', rec: '', obs: S.empresa?.condiciones || '', infra: {}, guardado: true
  };
}
function persistir() {
  B.guardado = false;
  try { localStorage.setItem(CLAVE + ':' + S.user.uid, JSON.stringify(B)); } catch (e) {}
}
function olvidar() { try { localStorage.removeItem(CLAVE + ':' + S.user.uid); } catch (e) {} }

/** Convierte un documento guardado en borrador editable. */
function desdeDoc(c) {
  const sol = SOLUCIONES[c.tipo] ? c.tipo : 'cable';
  const b = nuevoBorrador(sol);
  Object.assign(b, {
    id: c.id, consec: c.consec, uid: c.uid, linea: c.linea && SOLUCIONES[sol].lineas[c.linea] ? c.linea : b.linea,
    datos: c.datos || {}, items: (c.items || []).map(i => ({ ref: i.ref || '', desc: i.desc || '', qty: +i.qty || 1, unit: i.unit || 'und', precio: +i.precio || 0, mg: +i.mg || 0, grupo: i.grupo || '' })),
    mg: c.items?.[0]?.mg ?? b.mg, cliente: c.cliente || '', vendedor: c.vendedor || b.vendedor,
    fecha: c.fechaISO || hoyISO(), vigencia: String(c.vigencia || 30), resumen: c.resumen || '', rec: c.rec || '', obs: c.obs || '',
    estado: c.estado, seguimientos: c.seguimientos, guardado: true
  });
  ['empresa', 'nit', 'resp', 'tel', 'ciudad', 'dir'].forEach(k => b.cli[k] = c[k] && c[k] !== '—' ? c[k] : '');
  return b;
}

export async function render(el, [id]) {
  cont = el;
  if (id) {
    if (S.borrador?.id !== id) {
      el.innerHTML = '<div class="page"><div class="spinner"></div></div>';
      const c = await D.obtenerCotizacion(id);
      if (!c) { toast('No se encontró la cotización', 'err'); location.hash = '#/historial'; return; }
      if (c.pedidoId) { toast(`${c.consec} ya es el pedido ${c.pedidoConsec} y no se puede editar. Duplícala para hacer cambios.`, 'err'); location.hash = '#/historial/' + id; return; }
      S.borrador = desdeDoc(c);
    }
  } else if (!S.borrador || S.borrador.id) {
    let guardado = null;
    try { guardado = JSON.parse(localStorage.getItem(CLAVE + ':' + S.user.uid) || 'null'); } catch (e) {}
    S.borrador = guardado && !guardado.id ? guardado : nuevoBorrador();
    if (S.prefillCliente) { Object.assign(S.borrador.cli, S.prefillCliente); S.prefillCliente = null; }
  }
  B = S.borrador;
  dibujar();
  clientes().catch(() => {});
}
export function salir() { }

/** Prepara un borrador nuevo a partir de una cotización existente (para duplicar). */
export function duplicar(c) {
  const b = desdeDoc(c);
  Object.assign(b, { id: null, consec: null, uid: null, estado: null, seguimientos: null, fecha: hoyISO(), vendedor: S.nombre, guardado: false, cliente: (c.cliente || '') + ' (copia)' });
  S.borrador = b;
  try { localStorage.setItem(CLAVE + ':' + S.user.uid, JSON.stringify(b)); } catch (e) {}
}
/** Abre el cotizador con los datos de un cliente precargados. */
export function cotizarPara(cli) {
  const b = nuevoBorrador();
  Object.assign(b.cli, { empresa: cli.empresa || '', nit: cli.nit || '', resp: cli.contacto || '', tel: cli.tel || '', ciudad: cli.ciudad || '', dir: cli.direccion || '' });
  b.clienteId = cli.id; b.guardado = false;
  S.borrador = b;
  try { localStorage.setItem(CLAVE + ':' + S.user.uid, JSON.stringify(b)); } catch (e) {}
}

/* ================== DIBUJO ================== */
function dibujar() {
  const sol = SOLUCIONES[B.sol];
  cont.innerHTML = String(html`
  <div class="page">
    <div class="page-head">
      <div>
        <h1>${B.id ? `Editar ${B.consec}` : 'Nueva cotización'}</h1>
        <p>${B.id ? 'Los cambios se guardan sobre la misma cotización.' : 'Completa los datos, calcula los materiales y ajusta precios antes de guardar.'}</p>
      </div>
      <div class="row">
        ${B.id ? html`<a class="btn" href="#/historial">${raw(icono('list'))} Volver a la lista</a>` : ''}
        <button class="btn" id="c-nueva">${raw(icono('plus'))} Empezar de nuevo</button>
      </div>
    </div>
    <div class="cot-layout">
      <div class="stack">
        <section class="card" aria-labelledby="h-cli">
          <div class="card-head"><div class="step"><span class="step-n">1</span><h2 id="h-cli">Cliente y proyecto</h2></div></div>
          <div class="card-pad stack">
            <div class="pickers">
              <div class="search">${raw(icono('search'))}<input id="c-buscar-cli" placeholder="Buscar un cliente guardado por nombre o NIT…" autocomplete="off" aria-label="Buscar cliente"></div>
              <div class="dropdown hidden" id="c-dd-cli" role="listbox"></div>
            </div>
            <div class="grid g3">
              ${raw(CAMPOS_CLIENTE.map(([k, l, ph, req, type]) => `<div class="field${k === 'empresa' ? ' span2' : ''}"><label for="cl-${k}">${l}${req ? ' *' : ''}</label><input id="cl-${k}" data-cli="${k}" type="${type || 'text'}" placeholder="${esc(ph)}" value="${esc(B.cli[k])}"></div>`).join(''))}
            </div>
            <div class="grid g3">
              <div class="field span2"><label for="c-proy">Nombre del proyecto *</label><input id="c-proy" placeholder="Ej: Red de datos sede norte, piso 3" value="${B.cliente}"></div>
              <div class="field"><label for="c-vend">Asesor</label><input id="c-vend" value="${B.vendedor}"></div>
              <div class="field"><label for="c-fecha">Fecha</label><input id="c-fecha" type="date" value="${B.fecha}"></div>
              <div class="field"><label for="c-vig">Vigencia</label><select id="c-vig">${raw(['15', '30', '45', '60', '90'].map(v => `<option value="${v}"${v === String(B.vigencia) ? ' selected' : ''}>${v} días</option>`).join(''))}</select></div>
              <div class="field"><label>Número</label><input disabled value="${B.consec || 'Se asigna al guardar'}"></div>
            </div>
          </div>
        </section>

        <section class="card" aria-labelledby="h-sol">
          <div class="card-head"><div class="step"><span class="step-n">2</span><h2 id="h-sol">Solución y parámetros</h2></div></div>
          <div class="card-pad stack">
            <div class="sol-pick" role="group" aria-label="Tipo de solución">
              ${Object.entries(SOLUCIONES).map(([k, s]) => html`<button class="sol" data-sol="${k}" aria-pressed="${k === B.sol}">${raw(icono(s.icono))}<span><span class="sol-t">${s.nombre}</span><br><span class="sol-d">${s.desc}</span></span></button>`)}
            </div>
            ${Object.keys(sol.lineas).length > 1 ? html`<div class="seg" role="group" aria-label="Línea de producto">${Object.entries(sol.lineas).map(([k, l]) => html`<button data-linea="${k}" aria-pressed="${k === B.linea}">${l.nombre}</button>`)}</div>` : ''}
            <form id="c-params" class="grid g3" novalidate></form>
            <div class="preview" id="c-preview"></div>
            <div class="alerts" id="c-alertas"></div>
            <div class="row">
              <div class="field margin-ctl"><label for="c-mg" class="label">Utilidad</label><span class="row" style="gap:6px"><input id="c-mg" class="input" type="number" min="0" max="300" value="${B.mg}"> %</span></div>
              <span class="spacer"></span>
              <button class="btn primary lg" id="c-calcular">${raw(icono('calc'))} ${B.items.length ? 'Recalcular materiales' : 'Calcular materiales'}</button>
            </div>
          </div>
        </section>

        <section class="card" aria-labelledby="h-mat" id="c-sec-mat">
          <div class="card-head"><div class="step"><span class="step-n">3</span><h2 id="h-mat">Materiales</h2></div><span class="sub" id="c-nitems"></span></div>
          <div id="c-items"></div>
          <div class="card-pad" style="border-top:1px solid var(--border)">
            <div class="row" style="align-items:flex-end">
              <div class="pickers" style="flex:1;min-width:220px">
                <label class="label" for="c-buscar-prod">Agregar producto del catálogo</label>
                <div class="search" style="margin-top:5px">${raw(icono('search'))}<input id="c-buscar-prod" placeholder="Referencia o descripción…" autocomplete="off"></div>
                <div class="dropdown hidden" id="c-dd-prod" role="listbox"></div>
              </div>
              <button class="btn" id="c-libre">${raw(icono('plus'))} Ítem libre</button>
            </div>
          </div>
          <details class="addon" id="c-ruijie"><summary>${raw(icono('wifi'))} Equipos activos sugeridos (Ruijie)${raw(icono('chevron', 'chev'))}</summary><div id="c-ruijie-body"></div></details>
          <details class="addon" id="c-infra"><summary>${raw(icono('layers'))} Infraestructura: canalización, cajas y rack${raw(icono('chevron', 'chev'))}</summary><div class="addon-body" id="c-infra-body"></div></details>
        </section>

        <section class="card" aria-labelledby="h-txt">
          <div class="card-head"><div class="step"><span class="step-n">4</span><h2 id="h-txt">Textos de la propuesta</h2></div></div>
          <div class="card-pad stack">
            <div class="field"><label for="c-resumen">Resumen de la propuesta</label><textarea id="c-resumen" rows="4" placeholder="Se genera al calcular los materiales. Puedes editarlo.">${B.resumen}</textarea></div>
            <div class="grid g2">
              <div class="field"><label for="c-rec">Recomendaciones técnicas</label><textarea id="c-rec" placeholder="Ej: Certificar todos los puntos con equipo Fluke…">${B.rec}</textarea></div>
              <div class="field"><label for="c-obs">Condiciones comerciales</label><textarea id="c-obs" placeholder="Ej: Forma de pago 50% anticipo. Entrega 15 días hábiles…">${B.obs}</textarea></div>
            </div>
          </div>
        </section>
      </div>

      <aside class="card card-pad summary" aria-label="Resumen de la cotización" id="c-resumen-lat"></aside>
    </div>
  </div>`);

  dibujarParams();
  dibujarItems();
  dibujarInfra();
  enlazar();
}

function dibujarParams() {
  const L = SOLUCIONES[B.sol].lineas[B.linea];
  const f = $('#c-params', cont);
  const d = B.datos[B.sol + ':' + B.linea] || {};
  f.innerHTML = L.campos.map(c => campo(c, d[c.id], 'p')).join('');
  actualizarPrevia();
}
function datosActuales() {
  return leer($('#c-params', cont), SOLUCIONES[B.sol].lineas[B.linea].campos);
}
function actualizarPrevia() {
  const d = datosActuales();
  const r = calcular(B.sol, B.linea, d);
  const total = r.items.reduce((s, i) => s + i.precio * i.qty, 0);
  $('#c-preview', cont).innerHTML = `<b>Vista previa:</b> ${esc(r.resumenPrevio)} · ${r.items.length} referencias · costo aprox. ${cop(total)}`;
  $('#c-alertas', cont).innerHTML = validar(B.sol, B.linea, d).map(alertaHTML).join('');
}
const alertaHTML = a => `<div class="alert ${a.nivel}" role="${a.nivel === 'error' ? 'alert' : 'status'}">${icono(a.nivel === 'ok' ? 'check' : a.nivel === 'error' ? 'ban' : 'alert')}<div><b>${esc(a.titulo)}</b><span>${esc(a.msg)}</span></div></div>`;

/* ---------- Tabla de materiales ---------- */
function dibujarItems() {
  const box = $('#c-items', cont);
  $('#c-nitems', cont).textContent = B.items.length ? `${B.items.length} ítems` : '';
  if (!B.items.length) {
    box.innerHTML = `<div class="empty">${icono('calc')}<div>Aún no hay materiales. Elige la solución y toca <b>Calcular materiales</b>, o agrega productos del catálogo.</div></div>`;
    dibujarResumen(); dibujarRuijie(); return;
  }
  let grupo = null;
  const hayGrupos = B.items.some(i => i.grupo);
  const filas = B.items.map((it, i) => {
    let cab = '';
    if (hayGrupos && (it.grupo || '') !== grupo) { grupo = it.grupo || ''; cab = `<tr class="grupo"><td colspan="9">${esc(grupo || 'Materiales principales')}</td></tr>`; }
    const pv = precioVenta(it);
    return cab + `<tr data-i="${i}">
      <td class="ref">${esc(it.ref || '—')}</td>
      <td class="desc"><input data-k="desc" value="${esc(it.desc)}" aria-label="Descripción"></td>
      <td class="num"><input class="cell qty" data-k="qty" type="number" min="0" inputmode="numeric" value="${it.qty}" aria-label="Cantidad"></td>
      ${celda(it.ref, it.qty)}
      <td class="faint hide-sm">${esc(it.unit)}</td>
      <td class="num"><input class="cell precio" data-k="precio" type="number" min="0" inputmode="numeric" value="${Math.round(it.precio)}" aria-label="Costo unitario"></td>
      <td class="num"><input class="cell mg" data-k="mg" type="number" min="0" inputmode="decimal" value="${it.mg}" aria-label="Utilidad %"></td>
      <td class="num" data-pv>${cop(pv * it.qty)}</td>
      <td><button class="icon-btn danger" data-del aria-label="Quitar ítem">${icono('trash')}</button></td>
    </tr>`;
  }).join('');
  box.innerHTML = `<div class="table-wrap"><table class="t items"><thead><tr><th>Ref.</th><th>Descripción</th><th class="num">Cant.</th><th class="num">Stock</th><th class="hide-sm">Und.</th><th class="num">Costo unit.</th><th class="num">Util. %</th><th class="num">Total venta</th><th><span class="sr">Acciones</span></th></tr></thead><tbody>${filas}</tbody></table></div>`;
  llenar(box);
  dibujarResumen();
  dibujarRuijie();
}

function dibujarResumen() {
  const t = totales(B.items);
  const margen = t.subtotal ? (t.utilidad / t.subtotal * 100) : 0;
  const lat = $('#c-resumen-lat', cont);
  lat.innerHTML = String(html`
    <div class="section-title">Resumen</div>
    <div class="sum-row"><span>Costo de materiales</span><b>${cop(t.costo)}</b></div>
    <div class="sum-row"><span>Utilidad</span><b>${cop(t.utilidad)} <span class="faint">(${margen.toFixed(1)}%)</span></b></div>
    <div class="sum-row"><span>Subtotal</span><b>${cop(t.subtotal)}</b></div>
    <div class="sum-row"><span>IVA 19%</span><b>${cop(t.iva)}</b></div>
    <div class="sum-total"><span>Total</span><b>${cop(t.total)}</b></div>
    <div class="sum-actions">
      <button class="btn primary lg block" id="c-guardar">${raw(icono('save'))} ${B.id ? 'Guardar cambios' : 'Guardar cotización'}</button>
      <button class="btn block" id="c-pdf">${raw(icono('download'))} Descargar PDF</button>
      <div class="row" style="gap:8px">
        <button class="btn" style="flex:1" id="c-wa">WhatsApp</button>
        <button class="btn" style="flex:1" id="c-mail">Correo</button>
        <button class="icon-btn" id="c-copiar" title="Copiar resumen" aria-label="Copiar resumen">${raw(icono('copy'))}</button>
      </div>
    </div>
    <p class="faint" style="font-size:12px;margin-top:12px">${B.guardado ? (B.id ? 'Sin cambios pendientes.' : '') : 'Hay cambios sin guardar. El borrador se conserva en este navegador.'}</p>`);
  $('#c-guardar', lat).onclick = guardar;
  $('#c-pdf', lat).onclick = () => pdf();
  $('#c-wa', lat).onclick = () => compartir('wa');
  $('#c-mail', lat).onclick = () => compartir('mail');
  $('#c-copiar', lat).onclick = () => compartir('copiar');
}

function dibujarRuijie() {
  const body = $('#c-ruijie-body', cont);
  const det = $('#c-ruijie', cont);
  const d = B.datos[B.sol + ':' + B.linea] || datosActuales();
  const pts = B.sol === 'cable' ? d.pts : B.sol === 'cctv' ? d.cam : (d.tramos || 1) * 4;
  det.classList.toggle('hidden', !pts);
  if (!pts) return;
  const s = sugerirRuijie(pts);
  body.innerHTML = `<p class="faint" style="padding:0 20px;font-size:12px">Según ${pts} ${B.sol === 'cctv' ? 'cámaras' : B.sol === 'fibra' ? 'puertos estimados' : 'puntos'}. Precios de referencia, sin IVA.</p><div class="suggest">${s.map((r, i) => `
    <div class="sug"><span class="mono" style="color:var(--blue)">${esc(r.ref)}</span><div class="sug-name">${esc(r.desc)}</div><div class="sug-why">${esc(r.motivo)}</div>
    <div class="sug-foot"><span><b>${r.qty} ×</b> ${cop(r.precio)}</span><button class="btn sm" data-rj="${i}">${icono('plus')} Agregar</button></div></div>`).join('')}</div>`;
  $$('[data-rj]', body).forEach(b => b.onclick = () => {
    const r = s[+b.dataset.rj];
    agregarItems([{ ref: r.ref, desc: r.desc, qty: r.qty, unit: r.unit, precio: r.precio, grupo: 'Equipos activos' }]);
    toast(`${r.ref} agregado`);
  });
}

function dibujarInfra() {
  const I = INFRA[B.sol];
  const body = $('#c-infra-body', cont);
  const v = B.infra[B.sol] || {};
  const base = B.datos[B.sol + ':' + B.linea] || {};
  body.innerHTML = `<form class="grid g4" id="c-infra-f" novalidate>${I.campos.map(c => campo(c, v[c.id] ?? (c.auto && base.pts ? c.auto(base) : undefined), 'in')).join('')}</form>
    <div class="row" style="margin-top:14px"><span class="faint" style="font-size:12px">Incluye 20% de desperdicio en canalización y una caja de paso cada 15 m.</span><span class="spacer"></span><button class="btn" id="c-infra-add">${icono('plus')} Calcular y agregar</button></div>`;
  $('#c-infra-add', body).onclick = () => {
    const f = $('#c-infra-f', body);
    if (!marcarInvalidos(f, I.campos)) { toast('Revisa los valores marcados', 'err'); return; }
    const d = leer(f, I.campos);
    B.infra[B.sol] = d;
    const base2 = datosActuales();
    const nuevos = calcularInfra(B.sol, d, base2).map(i => ({ ...i, mg: B.mg }));
    B.items = B.items.filter(i => i.grupo !== 'Infraestructura').concat(nuevos);
    persistir(); dibujarItems();
    toast(`${nuevos.length} ítems de infraestructura agregados`);
  };
}

/* ================== EVENTOS ================== */
function enlazar() {
  // Datos del cliente
  $$('[data-cli]', cont).forEach(i => i.addEventListener('input', () => { B.cli[i.dataset.cli] = i.value; i.closest('.field').classList.remove('invalid'); persistir(); }));
  const bind = (sel, k) => $(sel, cont).addEventListener('input', e => { B[k] = e.target.value; e.target.closest('.field')?.classList.remove('invalid'); persistir(); });
  bind('#c-proy', 'cliente'); bind('#c-vend', 'vendedor'); bind('#c-fecha', 'fecha'); bind('#c-vig', 'vigencia');
  bind('#c-resumen', 'resumen'); bind('#c-rec', 'rec'); bind('#c-obs', 'obs');

  // Buscador de clientes
  const bc = $('#c-buscar-cli', cont), dd = $('#c-dd-cli', cont);
  const mostrarCli = () => {
    const q = bc.value.trim();
    const lista = (S.clientes || []).filter(c => coincide(q, c.empresa, c.nit, c.ciudad, c.contacto)).slice(0, 8);
    if (!q || !lista.length) { dd.innerHTML = q ? '<div class="dd-item faint">Sin resultados. Escribe los datos abajo; puedes guardarlo como cliente al final.</div>' : ''; dd.classList.toggle('hidden', !q); return; }
    dd.innerHTML = lista.map(c => `<button class="dd-item" data-id="${esc(c.id)}"><b>${esc(c.empresa)}</b> <span class="faint">· NIT ${esc(c.nit || '—')} · ${esc(c.ciudad || '')}</span></button>`).join('');
    dd.classList.remove('hidden');
    $$('[data-id]', dd).forEach(b => b.onclick = () => {
      const c = S.clientes.find(x => x.id === b.dataset.id);
      Object.assign(B.cli, { empresa: c.empresa || '', nit: c.nit || '', resp: c.contacto || '', tel: c.tel || '', ciudad: c.ciudad || '', dir: c.direccion || '' });
      B.clienteId = c.id;
      CAMPOS_CLIENTE.forEach(([k]) => { $('#cl-' + k, cont).value = B.cli[k]; });
      bc.value = ''; dd.classList.add('hidden'); persistir();
      toast(`Cliente ${c.empresa} cargado`);
    });
  };
  bc.addEventListener('input', debounce(mostrarCli, 120));
  bc.addEventListener('blur', () => setTimeout(() => dd.classList.add('hidden'), 180));

  // Solución y línea
  $$('[data-sol]', cont).forEach(b => b.onclick = () => {
    if (b.dataset.sol === B.sol) return;
    guardarParams();
    B.sol = b.dataset.sol; B.linea = Object.keys(SOLUCIONES[B.sol].lineas)[0];
    persistir(); dibujar();
  });
  $$('[data-linea]', cont).forEach(b => b.onclick = () => {
    guardarParams();
    B.linea = b.dataset.linea;
    $$('[data-linea]', cont).forEach(x => x.setAttribute('aria-pressed', x === b));
    persistir(); dibujarParams();
  });
  const params = $('#c-params', cont);
  params.addEventListener('input', debounce(e => {
    autoCompletar(e.target.name);
    e.target.closest('.field')?.classList.remove('invalid');
    guardarParams(); persistir(); actualizarPrevia();
  }, 150));
  params.addEventListener('change', e => { autoCompletar(e.target.name); guardarParams(); persistir(); actualizarPrevia(); });
  params.addEventListener('submit', e => e.preventDefault());

  $('#c-mg', cont).addEventListener('change', async e => {
    const v = Math.max(0, +e.target.value || 0);
    B.mg = v;
    if (B.items.length && await confirmar(`¿Aplicar ${v}% de utilidad a todos los ítems de la tabla?`, { titulo: 'Utilidad', ok: 'Aplicar a todos' })) {
      B.items.forEach(i => i.mg = v); dibujarItems();
    }
    persistir();
  });

  $('#c-calcular', cont).onclick = calcularMateriales;
  $('#c-nueva', cont).onclick = async () => {
    if (B.items.length && !B.guardado && !await confirmar('Se descartará la cotización actual que no has guardado.', { titulo: 'Empezar de nuevo', ok: 'Descartar', peligro: true })) return;
    olvidar(); S.borrador = nuevoBorrador(B.sol);
    if (B.id) { location.hash = '#/cotizar'; return; }
    B = S.borrador; dibujar();
  };

  // Tabla editable (delegación de eventos)
  const items = $('#c-items', cont);
  const stockPronto = debounce(() => llenar(items), 300);
  items.addEventListener('input', e => {
    const tr = e.target.closest('tr[data-i]'); if (!tr) return;
    const it = B.items[+tr.dataset.i], k = e.target.dataset.k;
    it[k] = k === 'desc' ? e.target.value : Math.max(0, +e.target.value || 0);
    $('[data-pv]', tr).textContent = cop(precioVenta(it) * it.qty);
    if (k === 'qty') { $('[data-stock]', tr).dataset.necesita = it.qty; stockPronto(); }
    persistir(); dibujarResumen();
  });
  items.addEventListener('click', e => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    const i = +b.closest('tr').dataset.i;
    const [q] = B.items.splice(i, 1);
    persistir(); dibujarItems();
    toast(`${q.ref || 'Ítem'} quitado`);
  });

  // Catálogo
  const bp = $('#c-buscar-prod', cont), ddp = $('#c-dd-prod', cont);
  bp.addEventListener('input', debounce(() => {
    const q = bp.value.trim();
    if (q.length < 2) { ddp.classList.add('hidden'); return; }
    const lista = todosLosProductos().filter(p => coincide(q, p.ref, p.desc)).slice(0, 12);
    ddp.innerHTML = lista.length ? lista.map(p => `<button class="dd-item" data-ref="${esc(p.ref)}"><span class="mono">${esc(p.ref)}</span> <span class="faint">· ${cop(p.precio)} / ${esc(p.unit || 'und')}</span><br>${esc(p.desc)}</button>`).join('') : '<div class="dd-item faint">Sin resultados</div>';
    ddp.classList.remove('hidden');
    $$('[data-ref]', ddp).forEach(b => b.onclick = () => {
      const p = producto(b.dataset.ref);
      agregarItems([{ ...p, qty: 1, grupo: 'Adicionales' }]);
      bp.value = ''; ddp.classList.add('hidden');
      toast(`${p.ref} agregado`);
    });
  }, 120));
  bp.addEventListener('blur', () => setTimeout(() => ddp.classList.add('hidden'), 180));
  $('#c-libre', cont).onclick = itemLibre;
}

/* Recalcula sugerencias automáticas (ej. grabador según cámaras) */
function autoCompletar(cambiado) {
  const campos = SOLUCIONES[B.sol].lineas[B.linea].campos;
  const d = datosActuales();
  campos.filter(c => c.auto && c.id !== cambiado).forEach(c => {
    const el = $(`#c-params [name="${c.id}"]`, cont);
    if (el && !el.dataset.manual) el.value = c.auto(d);
  });
  const el = $(`#c-params [name="${cambiado}"]`, cont);
  if (el && campos.find(c => c.id === cambiado)?.auto) el.dataset.manual = '1';
}
function guardarParams() { B.datos[B.sol + ':' + B.linea] = datosActuales(); }

async function calcularMateriales() {
  const campos = SOLUCIONES[B.sol].lineas[B.linea].campos;
  if (!marcarInvalidos($('#c-params', cont), campos)) { toast('Revisa los valores marcados', 'err'); return; }
  const d = datosActuales();
  guardarParams();
  const r = calcular(B.sol, B.linea, d);
  const extras = B.items.filter(i => i.grupo);
  const principales = B.items.filter(i => !i.grupo);
  if (principales.length && !await confirmar(`Se reemplazarán los ${principales.length} materiales calculados antes (se conservan los adicionales, equipos activos e infraestructura).`, { titulo: 'Recalcular', ok: 'Recalcular' })) return;
  B.items = r.items.map(i => ({ ...i, mg: B.mg, grupo: '' })).concat(extras);
  B.titulo = r.titulo; B.slug = r.slug;
  B.resumen = resumenEjecutivo(B.sol, B.linea, d);
  $('#c-resumen', cont).value = B.resumen;
  $('#c-calcular', cont).innerHTML = `${icono('calc')} Recalcular materiales`;
  persistir(); dibujarItems(); dibujarInfra();
  $('#c-sec-mat', cont).scrollIntoView({ behavior: 'smooth', block: 'start' });
  toast(`${r.items.length} materiales calculados`);
}

function agregarItems(lista) {
  lista.forEach(n => {
    const ex = B.items.find(i => i.ref && i.ref === n.ref && (i.grupo || '') === (n.grupo || ''));
    if (ex) ex.qty += n.qty;
    else B.items.push({ ref: n.ref, desc: n.desc, qty: n.qty, unit: n.unit || 'und', precio: n.precio, mg: B.mg, grupo: n.grupo || '' });
  });
  persistir(); dibujarItems();
}

function itemLibre() {
  const { body, cerrar } = abrirDialogo({
    titulo: 'Agregar ítem libre', ancho: 520, contenido: html`
    <form class="grid g2" id="il">
      <div class="field"><label for="il-ref">Referencia</label><input id="il-ref" placeholder="Opcional"></div>
      <div class="field"><label for="il-unit">Unidad</label><select id="il-unit">${['und', 'm', 'global', 'punto', 'caja', 'servicio'].map(u => html`<option>${u}</option>`)}</select></div>
      <div class="field span2"><label for="il-desc">Descripción *</label><input id="il-desc" required placeholder="Ej: Mano de obra de instalación"></div>
      <div class="field"><label for="il-qty">Cantidad</label><input id="il-qty" type="number" min="1" value="1"></div>
      <div class="field"><label for="il-precio">Costo unitario (COP)</label><input id="il-precio" type="number" min="0" value="0"></div>
      <div class="dlg-actions span2"><button type="button" class="btn ghost" data-cerrar>Cancelar</button><button class="btn primary">Agregar</button></div>
    </form>`
  });
  $('#il-desc', body).focus();
  $('#il', body).onsubmit = e => {
    e.preventDefault();
    const desc = $('#il-desc', body).value.trim();
    if (!desc) { $('#il-desc', body).closest('.field').classList.add('invalid'); return; }
    agregarItems([{ ref: $('#il-ref', body).value.trim(), desc, qty: Math.max(1, +$('#il-qty', body).value || 1), unit: $('#il-unit', body).value, precio: Math.max(0, +$('#il-precio', body).value || 0), grupo: 'Adicionales' }]);
    cerrar();
  };
}

/* ================== GUARDAR / PDF / COMPARTIR ================== */
function aDocumento() {
  const t = totales(B.items);
  const sol = SOLUCIONES[B.sol];
  const titulo = B.titulo || `${sol.nombre}${B.slug ? ' — ' + B.slug : ''}`;
  return {
    titulo, slug: B.slug || sol.lineas[B.linea]?.nombre || '', tipo: B.sol, linea: B.linea,
    datos: B.datos[B.sol + ':' + B.linea] || {},
    empresa: B.cli.empresa.trim(), nit: B.cli.nit.trim(), resp: B.cli.resp.trim(), tel: B.cli.tel.trim(), ciudad: B.cli.ciudad.trim(), dir: B.cli.dir.trim(),
    cliente: B.cliente.trim(), vendedor: B.vendedor.trim(), clienteId: B.clienteId || null,
    fechaISO: B.fecha, fechaStr: fechaLarga(B.fecha), fecha_str: fechaLarga(B.fecha), vigencia: B.vigencia,
    items: B.items.map(i => ({ ref: i.ref || '', desc: i.desc || '', qty: +i.qty || 0, unit: i.unit || 'und', precio: +i.precio || 0, mg: +i.mg || 0, grupo: i.grupo || '', pventa: Math.round(precioVenta(i)), totalItem: Math.round(precioVenta(i) * (+i.qty || 0)) })),
    subtotal: Math.round(t.subtotal), iva: Math.round(t.iva), total: Math.round(t.total), costo: Math.round(t.costo),
    resumen: B.resumen, rec: B.rec, obs: B.obs
  };
}

function validarAntes() {
  const faltan = [];
  if (!B.cli.empresa.trim()) { faltan.push('empresa'); $('#cl-empresa', cont).closest('.field').classList.add('invalid'); }
  if (!B.cliente.trim()) { faltan.push('nombre del proyecto'); $('#c-proy', cont).closest('.field').classList.add('invalid'); }
  if (faltan.length) { toast('Falta: ' + faltan.join(' y '), 'err'); $('#cl-empresa', cont).scrollIntoView({ behavior: 'smooth', block: 'center' }); return false; }
  if (!B.items.length) { toast('Agrega al menos un material', 'err'); return false; }
  return true;
}

async function guardar() {
  if (!validarAntes()) return;
  const errores = validar(B.sol, B.linea, B.datos[B.sol + ':' + B.linea] || datosActuales()).filter(a => a.nivel === 'error');
  if (errores.length && !B.items.every(i => i.grupo) && !await confirmar(`La validación técnica encontró ${errores.length} error(es): ${errores.map(e => e.titulo).join('; ')}. ¿Guardar de todas formas?`, { titulo: 'Errores técnicos', ok: 'Guardar igual' })) return;
  const btn = $('#c-guardar', cont); btn.disabled = true; btn.textContent = 'Guardando…';
  const doc = aDocumento();
  try {
    if (B.id) {
      await D.actualizarCotizacion(B.id, doc);
      toast(`${B.consec} actualizada`);
    } else {
      const cots = await cotizaciones().catch(() => []);
      const semilla = Math.max(0, ...cots.map(c => +(String(c.consec || '').match(/(\d+)$/)?.[1] || 0)));
      const r = await D.crearCotizacion({ ...doc, uid: S.user.uid, email: S.user.email, estado: 'borrador', seguimientos: [] }, semilla);
      B.id = r.id; B.consec = r.consec; B.uid = S.user.uid;
      toast(`Cotización ${r.consec} guardada`);
      await ofrecerGuardarCliente();
    }
    B.guardado = true; olvidar();
    S.cotizaciones = null;
    if (location.hash !== '#/cotizar/' + B.id) { history.replaceState(null, '', '#/cotizar/' + B.id); }
    dibujar();
  } catch (e) {
    console.error(e);
    toast('No se pudo guardar: ' + D.mensajeError(e), 'err');
    btn.disabled = false; btn.innerHTML = `${icono('save')} Reintentar`;
  }
}

async function ofrecerGuardarCliente() {
  if (B.clienteId) return;
  const ya = (S.clientes || []).find(c => (c.nit && c.nit === B.cli.nit.trim()) || (c.empresa || '').toLowerCase() === B.cli.empresa.trim().toLowerCase());
  if (ya) { B.clienteId = ya.id; return; }
  if (!await confirmar(`¿Agregar "${B.cli.empresa}" a tu lista de clientes para cotizarle más rápido la próxima vez?`, { titulo: 'Nuevo cliente', ok: 'Agregar cliente' })) return;
  try {
    B.clienteId = await D.guardarCliente(null, { empresa: B.cli.empresa.trim(), nit: B.cli.nit.trim(), contacto: B.cli.resp.trim(), tel: B.cli.tel.trim(), ciudad: B.cli.ciudad.trim(), direccion: B.cli.dir.trim(), email: '', sector: '', notas: '' });
    await D.actualizarCotizacion(B.id, { clienteId: B.clienteId });
    S.clientes = null; toast('Cliente agregado');
  } catch (e) { toast('No se pudo guardar el cliente: ' + D.mensajeError(e), 'err'); }
}

async function pdf() {
  if (!validarAntes()) return;
  try { await generarPDF({ ...aDocumento(), consec: B.consec || 'BORRADOR' }); }
  catch (e) { toast(e.message, 'err'); }
}

function textoResumen() {
  const d = aDocumento();
  const top = d.items.slice(0, 6).map(i => `• ${i.desc} ×${i.qty}`).join('\n');
  return `*${d.titulo}*\n${B.consec ? B.consec + ' · ' : ''}${d.fechaStr}\n\nCliente: ${d.empresa}\nProyecto: ${d.cliente}\n\n${top}${d.items.length > 6 ? `\n…y ${d.items.length - 6} ítems más` : ''}\n\nSubtotal: ${cop(d.subtotal)}\nIVA 19%: ${cop(d.iva)}\n*Total: ${cop(d.total)}*\nVigencia: ${d.vigencia} días\n\n${d.vendedor}${S.empresa?.nombre ? ' · ' + S.empresa.nombre : ''}`;
}
async function compartir(medio) {
  if (!validarAntes()) return;
  const txt = textoResumen();
  if (medio === 'wa') window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener');
  if (medio === 'mail') location.href = `mailto:?subject=${encodeURIComponent(`Cotización ${B.consec || ''} — ${B.cliente}`)}&body=${encodeURIComponent(txt.replace(/\*/g, '') + '\n\nAdjunto encontrará el PDF con el detalle.')}`;
  if (medio === 'copiar') {
    try { await navigator.clipboard.writeText(txt); toast('Resumen copiado'); } catch (e) { toast('No se pudo copiar', 'err'); }
  }
}
