/* Vista: pedidos (cotizaciones aceptadas) y conversión de cotización a pedido */
import * as D from '../datos.js';
import { S, pedidos, usuarios, nombreUsuario, ESTADOS_PEDIDO } from '../estado.js';
import { generarPDF } from '../pdf.js';
import * as O from '../ordenes.js';
import { celda, llenar, avisarFaltantes } from './stock.js';
import { $, $$, esc, html, raw, icono, cop, copCorto, fechaCorta, fechaHora, fechaLarga, hoyISO, coincide, debounce, toast, confirmar, abrirDialogo, precioVenta } from '../util.js';

let cont, filtros = { q: '', estado: '', cobro: false };
const est = p => ESTADOS_PEDIDO[p.estado] || ESTADOS_PEDIDO.pendiente;
const abierto = p => !['entregado', 'devuelto', 'cancelado'].includes(p.estado);
const atrasado = p => abierto(p) && p.entrega && p.entrega < hoyISO();
const chipCobro = p => { const f = O.estadoFactura(p); return f ? ` <span class="chip ${f.c}">${f.l}</span>` : ''; };
/* Material en camino: importa mientras quede algo por entregar */
const espera = p => !!p.llegada && abierto(p);
const mensaje = e => (e?.code === 'app' ? e.message : D.mensajeError(e));

const opcionesTipo = sel => Object.entries(O.TIPOS_ENTREGA).map(([k, x]) => html`<option value="${k}" ${sel === k ? raw('selected') : ''}>${x.l}</option>`);
const quien = () => ({ autor: S.nombre, fechaStr: fechaHora(Date.now()) });
const camposPedido = p => html`
  <div class="field"><label for="pd-oc">Orden de compra del cliente</label><input id="pd-oc" value="${p.ordenCompra || ''}" placeholder="Opcional"></div>
  <div class="field"><label for="pd-ent">Fecha de entrega</label><input id="pd-ent" type="date" value="${p.entrega || ''}"></div>
  <div class="field span2" id="pd-lleg-caja"><label for="pd-lleg">Llegada estimada del material que falta</label><input id="pd-lleg" type="date" value="${p.llegada || ''}"></div>
  <div class="field span2"><label for="pd-tipo">Tipo de entrega</label><select id="pd-tipo"><option value="">Sin definir</option>${opcionesTipo(p.tipoEntrega)}</select></div>
  <div class="field span2"><label for="pd-notas">Notas del pedido</label><textarea id="pd-notas" rows="2" placeholder="Opcional. Aparecen en el PDF del pedido.">${p.notas || ''}</textarea></div>`;
const leerCampos = body => ({ ordenCompra: $('#pd-oc', body).value.trim(), entrega: $('#pd-ent', body).value, llegada: $('#pd-lleg', body).value, tipoEntrega: $('#pd-tipo', body).value, notas: $('#pd-notas', body).value.trim() });

/* ================== CONVERTIR ================== */
/** Pide los datos del pedido y convierte la cotización `c`. `alCrear` se llama al terminar. */
export function convertir(c, alCrear) {
  if (S.borrador?.id === c.id && !S.borrador.guardado) {
    toast(`Tienes cambios sin guardar en ${c.consec}. Guárdalos antes de convertirla.`, 'err');
    return;
  }
  const { body, cerrar } = abrirDialogo({
    titulo: `Convertir ${c.consec || 'cotización'} en pedido`, ancho: 520, contenido: html`
    <form id="cv" class="grid g2">
      <div class="span2"><b>${c.empresa || '—'}</b><div class="muted">${c.cliente || ''} · ${(c.items || []).length} ítem(s) · <b style="color:var(--text)">${cop(c.total)}</b></div></div>
      <div class="span2" id="cv-stock"></div>
      ${camposPedido({})}
      <p class="muted span2" style="font-size:12.5px">La cotización quedará como ganada y ya no se podrá editar ni eliminar.</p>
      <div class="dlg-actions span2" style="margin-top:0"><button type="button" class="btn ghost" data-cerrar>Cancelar</button><button class="btn primary" id="cv-ok">Crear pedido</button></div>
    </form>`
  });
  /* La fecha de llegada solo se pide, y es obligatoria, cuando falta stock */
  const caja = $('#pd-lleg-caja', body), lleg = $('#pd-lleg', body);
  caja.classList.add('hidden');
  const revisado = avisarFaltantes($('#cv-stock', body), c.items || []).then(falta => {
    if (falta) { caja.classList.remove('hidden'); lleg.required = true; lleg.min = hoyISO(); }
  });
  $('#cv', body).onsubmit = async e => {
    e.preventDefault();
    const btn = $('#cv-ok', body);
    btn.disabled = true; btn.textContent = 'Creando…';
    await revisado;
    if (!e.target.reportValidity()) { btn.disabled = false; btn.textContent = 'Crear pedido'; return; }
    try {
      const { pedido, cambios } = await D.convertirEnPedido(c.id, { ...leerCampos(body), totalVisto: c.total, autor: S.nombre, fechaStr: fechaHora(Date.now()) });
      Object.assign(c, cambios);
      if (S.pedidos) S.pedidos.lista.unshift(pedido);
      if (S.borrador?.id === c.id) S.borrador = null;
      cerrar(); alCrear?.(pedido);
      toast(`Pedido ${pedido.consec} creado`);
    } catch (ex) {
      console.error(ex);
      toast(mensaje(ex), 'err');
      btn.disabled = false; btn.textContent = 'Crear pedido';
    }
  };
}

/* ================== LISTA ================== */
export async function render(el, [id]) {
  cont = el;
  el.innerHTML = String(html`
  <div class="page">
    <div class="page-head"><div><h1>Pedidos</h1><p>${S.esAdmin ? 'Cotizaciones aceptadas de todo el equipo.' : 'Tus cotizaciones aceptadas.'}</p></div></div>
    <div class="card">
      <div class="toolbar">
        <div class="search">${raw(icono('search'))}<input id="p-q" placeholder="Buscar por pedido, factura, entrega, cliente…" value="${filtros.q}" aria-label="Buscar"></div>
        <select id="p-estado" aria-label="Estado"><option value="">Todos los estados</option>${Object.entries(ESTADOS_PEDIDO).map(([k, e]) => html`<option value="${k}" ${filtros.estado === k ? raw('selected') : ''}>${e.l}</option>`)}</select>
        <label class="check"><input type="checkbox" id="p-cobro" ${filtros.cobro ? raw('checked') : ''}> Por facturar</label>
      </div>
      <div id="p-lista"><div class="empty"><div class="spinner" style="margin:auto"></div></div></div>
    </div>
  </div>`);
  $('#p-q', el).addEventListener('input', debounce(e => { filtros.q = e.target.value; lista(); }, 150));
  $('#p-estado', el).onchange = e => { filtros.estado = e.target.value; lista(); };
  $('#p-cobro', el).onchange = e => { filtros.cobro = e.target.checked; lista(); };
  try { await Promise.all([pedidos(), usuarios()]); }
  catch (e) { $('#p-lista', el).innerHTML = `<div class="empty">${esc(D.mensajeError(e))}</div>`; return; }
  lista();
  if (id) {
    try {
      const p = S.pedidos.lista.find(x => x.id === id) || await D.obtenerPedido(id);
      if (p) detalle(p); else toast('No se encontró el pedido', 'err');
    } catch (e) { toast(D.mensajeError(e), 'err'); }
  }
}

function lista() {
  const box = $('#p-lista', cont);
  if (!box || !S.pedidos) return;
  const { lista: todos, hayMas } = S.pedidos;
  const l = todos.filter(p =>
    coincide(filtros.q, p.consec, p.cotConsec, p.cliente, p.empresa, p.nit, p.ordenCompra, p.vendedor, ...['entregas', 'facturas', 'devoluciones'].flatMap(k => (p[k] || []).flatMap(d => [d.num, d.refExterna]))) &&
    (!filtros.estado || p.estado === filtros.estado) &&
    (!filtros.cobro || O.disponible(p, 'factura').length));
  const tabla = l.length ? `<div class="table-wrap"><table class="t"><thead><tr>
      <th>Número</th><th>Cliente / proyecto</th><th>Estado</th>${S.esAdmin ? '<th class="hide-sm">Vendedor</th>' : ''}<th class="hide-sm">Entrega</th><th class="num">Total</th></tr></thead>
    <tbody>${l.map(p => `<tr data-id="${esc(p.id)}" style="cursor:pointer" tabindex="0">
        <td><div class="mono" style="color:var(--brand);font-weight:600">${esc(p.consec)}</div><div class="li-meta mono">${esc(p.cotConsec)}</div></td>
        <td style="max-width:320px"><div class="li-title">${esc(p.empresa || '—')}</div><div class="li-meta">${esc(p.cliente || p.titulo || '')}</div></td>
        <td><span class="chip ${est(p).c}"><span class="dot"></span>${esc(est(p).l)}</span>${chipCobro(p)}</td>
        ${S.esAdmin ? `<td class="hide-sm muted">${esc(nombreUsuario(p.uid, p))}</td>` : ''}
        <td class="hide-sm" style="white-space:nowrap;color:var(--${atrasado(p) ? 'red' : 'text-2'})">${p.entrega ? esc(fechaLarga(p.entrega)) + (atrasado(p) ? ' · atrasado' : '') : '—'}${espera(p) ? `<div class="li-meta">Material llega ${esc(fechaLarga(p.llegada))}</div>` : ''}</td>
        <td class="num" style="font-weight:600">${cop(p.total)}</td></tr>`).join('')}</tbody></table></div>`
    : `<div class="empty">${icono('box')}<div>${todos.length ? 'Ningún pedido coincide con los filtros.' : 'Todavía no hay pedidos. Abre una <a href="#/historial">cotización</a> y pulsa "Convertir en pedido".'}</div></div>`;
  const suma = l.filter(p => p.estado !== 'cancelado').reduce((s, p) => s + (+p.total || 0), 0);
  box.innerHTML = tabla + (todos.length ? `<div class="row" style="padding:12px 20px;border-top:1px solid var(--border);font-size:12px;color:var(--text-3)"><span>${l.length} pedido(s)${hayMas ? ` de los ${todos.length} más recientes` : ''}</span>${hayMas ? '<button class="btn sm" id="p-mas">Cargar anteriores</button>' : ''}<span class="spacer"></span><span>Suma sin cancelados: <b style="color:var(--text)">${copCorto(suma)}</b></span></div>` : '');
  $$('tr[data-id]', box).forEach(tr => {
    const abrir = () => detalle(todos.find(p => p.id === tr.dataset.id));
    tr.onclick = abrir;
    tr.onkeydown = e => { if (e.key === 'Enter') abrir(); };
  });
  const mas = $('#p-mas', box);
  if (mas) mas.onclick = async () => {
    mas.disabled = true;
    try {
      const r = await D.listarPedidos({ todos: true, antesDe: todos[todos.length - 1].creado_ms });
      S.pedidos = { lista: [...todos, ...r.lista], hayMas: r.hayMas };
      lista();
    } catch (e) { toast(D.mensajeError(e), 'err'); mas.disabled = false; }
  };
}

/* ================== DETALLE ================== */
const chipEstado = p => html`<span class="chip ${est(p).c}"><span class="dot"></span>${est(p).l}</span>${raw(chipCobro(p))}`;
const tipoDe = (p, num) => O.TIPOS_ENTREGA[p.envios?.[num]?.tipo]?.l || 'Sin definir';
const ETIQUETAS = { direccion: 'Dirección', recibe: 'Recibe', transportadora: 'Transportadora', guia: 'Guía' };
const datosEnvio = e => (O.TIPOS_ENTREGA[e?.tipo]?.d || []).filter(k => e[k]).map(k => [ETIQUETAS[k], e[k]]);

/** Arma lo que necesita pdf.js para una entrega, factura o devolución. */
function documentoPDF(p, clase, d) {
  const datos = clase === 'entrega' ? [['Tipo de entrega', tipoDe(p, d.num)], ...datosEnvio(p.envios?.[d.num])]
    : clase === 'factura' ? [['Factura externa', d.refExterna]]
    : [['Origen', d.origen === 'pedido' ? p.consec : d.origen], ['Facturas afectadas', [...new Set(d.lineas.map(l => l.f).filter(Boolean))].join(', ')]];
  // Las unidades devueltas sin facturar no tienen valor que descontar
  const items = O.materiales(p, d.lineas).map((it, k) => (clase === 'devolucion' && !d.lineas[k].f ? { ...it, precio: 0 } : it));
  return { ...p, clase, consec: d.num, pedConsec: p.consec, creado_ms: d.fecha, items, notas: d.notas || d.motivo || '', datos: O.anulacion(p, d.num) ? [['Estado', 'ANULADA'], ...datos] : datos };
}

/* Campos de envío: según el tipo se muestran dirección, transportadora, guía… */
const camposEnvio = (e, p) => html`
  <div class="field span2"><label for="en-tipo">Tipo de entrega</label><select id="en-tipo" required><option value="">Elige una opción</option>${opcionesTipo(e.tipo)}</select></div>
  ${Object.entries(ETIQUETAS).map(([k, l]) => html`<div class="field" data-envio="${k}"><label for="en-${k}">${l}</label><input id="en-${k}" value="${e[k] ?? (k === 'direccion' ? [p.dir, p.ciudad].filter(x => x && x !== '—').join(', ') : '')}"></div>`)}`;
function activarEnvio(body) {
  const sel = $('#en-tipo', body);
  const ver = () => $$('[data-envio]', body).forEach(x => x.classList.toggle('hidden', !(O.TIPOS_ENTREGA[sel.value]?.d || []).includes(x.dataset.envio)));
  sel.onchange = ver; ver();
  return () => ({ tipo: sel.value, ...Object.fromEntries((O.TIPOS_ENTREGA[sel.value]?.d || []).map(k => [k, $(`#en-${k}`, body).value.trim()])) });
}

/** Formulario común: cantidades por material (todo por defecto) más los datos propios de cada documento. */
function registrar(p, tipo, origen, alGuardar, alCambiar) {
  const lineas = O.disponible(p, tipo, origen);
  const T = {
    entrega: { titulo: `Registrar entrega de ${p.consec}`, ok: 'Registrar entrega', max: 'Pendiente', ayuda: 'Deja las cantidades completas para una entrega total, o cámbialas para una parcial.' },
    factura: { titulo: `Facturar ${p.consec}`, ok: 'Crear factura', max: 'Por facturar', ayuda: 'Se factura lo entregado que aún no tiene factura. Es un registro de control interno.' },
    devolucion: { titulo: `Devolución de ${origen === 'pedido' ? p.consec : origen}`, ok: 'Registrar devolución', max: 'Se puede devolver', ayuda: origen === 'pedido' ? 'Se descuenta primero lo que no se ha facturado y luego las facturas, de la más reciente a la más antigua.' : 'El valor devuelto se descuenta del saldo de la factura.' }
  }[tipo];
  const { body, cerrar } = abrirDialogo({ titulo: T.titulo, ancho: 640, contenido: html`
    <form id="rg" class="stack">
      <p class="muted" style="font-size:12.5px">${T.ayuda}</p>
      <div class="card" style="box-shadow:none"><div class="table-wrap" style="max-height:300px;overflow:auto"><table class="t">
        <thead><tr><th>Material</th><th class="num" style="white-space:normal">${T.max}</th>${tipo === 'entrega' ? html`<th class="num">Stock</th>` : ''}<th class="num">Cantidad</th></tr></thead>
        <tbody>${lineas.map(({ i, max }) => html`<tr><td><div class="mono" style="color:var(--brand)">${p.items[i].ref || '—'}</div><div style="font-size:12.5px">${p.items[i].desc}</div></td><td class="num">${max}</td>${tipo === 'entrega' ? celda(p.items[i].ref, max, 'bodega') : ''}
          <td class="num"><input class="input num" style="width:76px" type="number" inputmode="decimal" min="0" max="${max}" step="${Number.isInteger(max) ? 1 : 'any'}" value="${max}" data-i="${i}" aria-label="Cantidad de ${p.items[i].ref || p.items[i].desc}"></td></tr>`)}</tbody>
      </table></div></div>
      <div class="row"><button type="button" class="btn sm" data-todo>Todo</button><button type="button" class="btn sm" data-nada>Nada</button><span class="spacer"></span>${tipo === 'entrega' ? '' : html`<span class="muted">${tipo === 'factura' ? 'Total con IVA' : 'Valor con IVA'} <b id="rg-total" style="color:var(--text)"></b></span>`}</div>
      <div class="grid g2">
        ${tipo === 'entrega' ? html`${camposEnvio({ tipo: p.tipoEntrega }, p)}<div class="field span2"><label for="rg-notas">Notas</label><input id="rg-notas" placeholder="Opcional"></div>` : ''}
        ${tipo === 'factura' ? html`<div class="field"><label for="rg-ext">Número de factura externa</label><input id="rg-ext" placeholder="Opcional"></div><div class="field"><label for="rg-notas">Notas</label><input id="rg-notas" placeholder="Opcional"></div>` : ''}
        ${tipo === 'devolucion' ? html`<div class="field span2"><label for="rg-motivo">Motivo</label><input id="rg-motivo" required placeholder="Ej: equipo defectuoso, material sobrante…"></div>
          <label class="check span2"><input type="checkbox" id="rg-stock" checked> El material vuelve al stock (desmárcalo si está dañado)</label>
          <label class="check span2"><input type="checkbox" id="rg-rep"> Enviar reemplazo: estas unidades vuelven a quedar pendientes por entregar</label>` : ''}
      </div>
      <div class="dlg-actions" style="margin-top:0"><button type="button" class="btn ghost" data-cerrar>Cancelar</button><button class="btn primary" id="rg-ok">${T.ok}</button></div>
    </form>` });
  llenar(body);
  const campos = $$('[data-i]', body), leer = () => campos.map(x => ({ i: +x.dataset.i, q: +x.value || 0 }));
  const sumar = () => { const t = $('#rg-total', body); if (t) t.textContent = cop(O.totalDe(p, leer())); };
  const poner = f => { campos.forEach(x => { x.value = f(x); }); sumar(); };
  campos.forEach(x => { x.oninput = sumar; });
  $('[data-todo]', body).onclick = () => poner(x => x.max);
  $('[data-nada]', body).onclick = () => poner(() => 0);
  sumar();
  const envio = tipo === 'entrega' ? activarEnvio(body) : null;
  const val = s => $(s, body)?.value.trim() || '';
  $('#rg', body).onsubmit = async e => {
    e.preventDefault();
    const btn = $('#rg-ok', body);
    btn.disabled = true; btn.textContent = 'Guardando…';
    try {
      const { pedido, num } = await D.registrarDocumento(p.id, tipo, {
        ...quien(), lineas: leer(), origen, notas: val('#rg-notas'), refExterna: val('#rg-ext'), motivo: val('#rg-motivo'),
        reponer: !!$('#rg-rep', body)?.checked, reingresa: $('#rg-stock', body)?.checked, envio: envio?.()
      });
      cerrar(); alGuardar(pedido, `${O.DOCS[tipo].l} ${num} registrada`);
    } catch (ex) {
      console.error(ex);
      if (ex.code === 'app') { cerrar(); await alCambiar(); toast(mensaje(ex), 'err'); return; }
      toast(mensaje(ex), 'err');
      btn.disabled = false; btn.textContent = T.ok;
    }
  };
}

/** Diálogo corto con un formulario; `guardar(body)` devuelve el pedido actualizado. */
function formulario({ titulo, contenido, ok, peligro, preparar, guardar, alCambiar }) {
  const { body, cerrar } = abrirDialogo({ titulo, ancho: 460, contenido: html`<form class="grid g2">${contenido}
    <div class="dlg-actions span2" style="margin-top:0"><button type="button" class="btn ghost" data-cerrar>Cancelar</button><button class="btn ${peligro ? 'danger' : 'primary'}" data-ok>${ok}</button></div></form>` });
  preparar?.(body);
  $('form', body).onsubmit = async e => {
    e.preventDefault();
    const btn = $('[data-ok]', body);
    btn.disabled = true;
    try { await guardar(body); cerrar(); }
    catch (ex) { console.error(ex); if (ex.code === 'app') { cerrar(); await alCambiar?.(); } toast(mensaje(ex), 'err'); btn.disabled = false; }
  };
}

function detalle(p) {
  const { body } = abrirDialogo({ titulo: `${p.consec} · ${p.empresa || ''}`, ancho: 940 });
  let tab = 'pedido';
  const aplicar = (nuevo, aviso) => { Object.assign(p, nuevo); pintar(); lista(); toast(aviso); };
  const guardar = async (datos, movimiento, aviso) => {
    const mov = { fecha: Date.now(), uid: S.user.uid, ...quien(), ...movimiento };
    try {
      await D.actualizarPedido(p.id, datos, mov);
      aplicar({ ...datos, movimientos: [...(p.movimientos || []), mov] }, aviso);
    } catch (e) { toast(D.mensajeError(e), 'err'); }
  };
  /* Otra persona cambió el pedido: se vuelve a leer para mostrar las cantidades reales */
  const releer = async () => {
    try { const x = await D.obtenerPedido(p.id); if (x) { Object.assign(p, x); pintar(); lista(); } } catch (e) { console.warn('pedido:', e.message); }
  };
  const pdf = async doc => { try { await generarPDF(doc); } catch (e) { toast(e.message, 'err'); } };

  const tarjeta = (clase, d) => {
    const an = O.anulacion(p, d.num);
    const saldo = clase === 'factura' ? O.saldoFactura(p, d) : null;
    const envio = p.envios?.[d.num];
    return html`<div class="card card-pad stack" style="box-shadow:none;gap:10px${an ? ';opacity:.65' : ''}" data-doc="${d.num}">
      <div class="row"><b class="mono" style="color:var(--brand);font-size:14px">${d.num}</b>
        ${an ? html`<span class="chip red">Anulada</span>` : ''}
        ${clase === 'entrega' ? html`<span class="chip blue">${tipoDe(p, d.num)}</span>` : ''}
        ${clase === 'devolucion' ? html`<span class="chip">Desde ${d.origen === 'pedido' ? 'el pedido' : d.origen}</span>${d.reponer ? html`<span class="chip amber">Con reemplazo</span>` : ''}${d.reingresa === false ? html`<span class="chip">No volvió al stock</span>` : ''}` : ''}
        ${saldo?.devuelto && !an ? html`<span class="chip amber">${saldo.saldo > 1 ? 'Devolución parcial' : 'Devuelta'}</span>` : ''}
        <span class="spacer"></span><span class="faint" style="font-size:12px">${d.autor} · ${d.fechaStr || fechaHora(d.fecha)}</span></div>
      <div style="font-size:12.5px">${d.lineas.map(l => html`<div class="row" style="flex-wrap:nowrap"><span class="num" style="min-width:52px">${l.q} ${p.items[l.i].unit || 'und'}</span><span class="mono" style="color:var(--brand)">${p.items[l.i].ref || '—'}</span><span class="muted li-meta" style="flex:1">${p.items[l.i].desc}</span>${l.f && l.f !== d.origen ? html`<span class="faint">${l.f}</span>` : ''}</div>`)}</div>
      ${clase === 'entrega' ? datosEnvio(envio).map(([k, v]) => html`<div class="muted" style="font-size:12.5px">${k}: ${v}</div>`) : ''}
      ${d.refExterna ? html`<div class="muted" style="font-size:12.5px">Factura externa: ${d.refExterna}</div>` : ''}
      ${d.notas || d.motivo ? html`<div class="muted" style="font-size:12.5px">${d.motivo ? 'Motivo: ' : ''}${d.notas || d.motivo}</div>` : ''}
      ${an ? html`<div class="muted" style="font-size:12.5px">Anulada por ${an.autor}${an.motivo ? ': ' + an.motivo : ''}</div>` : ''}
      <div class="row">
        ${clase === 'factura' ? html`<span><b>${cop(d.total)}</b>${saldo.devuelto ? html` <span class="muted" style="font-size:12.5px">· devuelto ${cop(saldo.devuelto)} · saldo ${cop(saldo.saldo)}</span>` : ''}</span>` : ''}
        ${clase === 'devolucion' && d.total ? html`<span>Se descuenta <b>${cop(d.total)}</b></span>` : ''}
        <span class="spacer"></span>
        ${!an && clase === 'entrega' ? html`<button class="btn sm" data-envio-de="${d.num}">${raw(icono('edit'))} Tipo de entrega</button>` : ''}
        ${!an && clase === 'factura' && O.disponible(p, 'devolucion', d.num).length ? html`<button class="btn sm" data-devolver="${d.num}">${raw(icono('refresh'))} Devolver</button>` : ''}
        ${!an && clase !== 'devolucion' && !O.impideAnular(p, d.num) ? html`<button class="btn sm danger" data-anular="${d.num}">Anular</button>` : ''}
        <button class="btn sm" data-pdf="${clase}|${d.num}">${raw(icono('download'))} PDF</button>
      </div></div>`;
  };
  const vacio = { entrega: 'Todavía no hay entregas.', factura: 'Todavía no hay facturas. Se factura lo que ya se entregó.', devolucion: 'No hay devoluciones.' };
  const listaDocs = clase => {
    const l = (p[O.DOCS[clase].lista] || []).slice().reverse();
    return html`<div class="stack">${l.length ? l.map(d => tarjeta(clase, d)) : html`<div class="empty">${raw(icono('doc'))}<div>${vacio[clase]}</div></div>`}</div>`;
  };
  const vistaPedido = () => {
    const r = O.resumen(p), aMano = !(p.entregas || []).some(d => !O.anulacion(p, d.num)) && p.estado !== 'cancelado';
    return html`<div class="stack">
      ${aMano || p.estado === 'cancelado' ? html`<div class="field"><span class="label">Estado del pedido</span>
        <div class="estados" role="group" aria-label="Estado">${['pendiente', 'en_proceso'].map(k => html`<button data-est="${k}" aria-pressed="${p.estado === k}" class="chip ${ESTADOS_PEDIDO[k].c}" style="height:30px">${ESTADOS_PEDIDO[k].l}</button>`)}</div>
        <span class="hint">Los demás estados cambian solos al registrar entregas y devoluciones.</span></div>` : ''}
      <div class="grid g2">
        <div><div class="section-title" style="margin-bottom:4px">Cliente</div><b>${p.empresa || '—'}</b><div class="muted">${[p.nit && 'NIT ' + p.nit, p.resp, p.tel, p.dir, p.ciudad].filter(x => x && x !== '—').join(' · ')}</div></div>
        <div><div class="section-title" style="margin-bottom:4px">Proyecto</div><b>${p.cliente || '—'}</b><div class="muted">${p.titulo || ''} · Asesor: ${p.vendedor || nombreUsuario(p.uid, p)}</div></div>
      </div>
      <div class="card" style="box-shadow:none"><div class="table-wrap" style="max-height:320px;overflow:auto"><table class="t">
        <thead><tr><th>Material</th><th class="num">Pedido</th><th class="num">Entregado</th><th class="num">Facturado</th><th class="num">Devuelto</th><th class="num">Pendiente</th><th class="num">Stock</th><th class="num">Total</th></tr></thead>
        <tbody>${(p.items || []).map((i, k) => html`<tr><td style="min-width:200px"><div class="mono" style="color:var(--brand)">${i.ref || '—'}</div><div>${i.desc}</div></td><td class="num">${i.qty}</td><td class="num">${r[k].entregado}</td><td class="num">${r[k].facturado}</td><td class="num">${r[k].devuelto}</td><td class="num" style="font-weight:600">${p.estado === 'cancelado' ? 0 : r[k].porEntregar}</td>${celda(i.ref, p.estado === 'cancelado' ? 0 : r[k].porEntregar, 'bodega')}<td class="num">${cop(precioVenta(i) * (+i.qty || 0))}</td></tr>`)}</tbody>
      </table></div></div>
      <div class="row" style="justify-content:flex-end;gap:24px;font-size:13px"><span class="muted">Subtotal <b style="color:var(--text)">${cop(p.subtotal)}</b></span><span class="muted">IVA <b style="color:var(--text)">${cop(p.iva)}</b></span><span style="font-size:17px;font-weight:700">${cop(p.total)}</span></div>
      <form id="pd" class="grid g2">${camposPedido(p)}<div class="span2 row" style="justify-content:flex-end"><button class="btn sm">${raw(icono('save'))} Guardar datos</button></div></form>
      <div><div class="section-title" style="margin-bottom:8px">Movimientos</div>
        ${(p.movimientos || []).slice().reverse().map(m => html`<div class="row" style="font-size:12.5px;padding:4px 0">${m.estado ? html`<span class="chip ${ESTADOS_PEDIDO[m.estado]?.c || ''}">${ESTADOS_PEDIDO[m.estado]?.l || m.estado}</span>` : html`<span>${m.comentario}</span>`}<span class="faint">${m.autor} · ${m.fechaStr || fechaHora(m.fecha)}</span></div>`)}</div>
      <div class="dlg-actions">${p.estado !== 'cancelado' && !O.impideCancelar(p) ? html`<button class="btn danger" data-est="cancelado">${raw(icono('ban'))} Cancelar pedido</button>` : ''}<button class="btn" data-acc="pdf">${raw(icono('download'))} PDF del pedido</button></div>
    </div>`;
  };
  const pintar = () => {
    const activo = p.estado !== 'cancelado', hay = (t, o) => activo && O.disponible(p, t, o).length > 0;
    const n = k => { const x = (p[k] || []).length; return x ? ` (${x})` : ''; };
    body.innerHTML = String(html`
      <div class="tabs" role="tablist">${[['pedido', 'Pedido'], ['entrega', 'Entregas' + n('entregas')], ['factura', 'Facturas' + n('facturas')], ['devolucion', 'Devoluciones' + n('devoluciones')]].map(([k, l]) => html`<button role="tab" data-tab="${k}" aria-selected="${tab === k}">${l}</button>`)}</div>
      <div class="stack">
        <div class="row">${chipEstado(p)}${atrasado(p) ? html`<span class="chip red">Entrega atrasada</span>` : ''}${espera(p) ? html`<span class="chip amber">Material llega ${fechaLarga(p.llegada)}</span>` : ''}
          <span class="faint" style="font-size:12px">Creado ${fechaCorta(p.creado_ms)} desde <a href="#/historial/${p.cotizacionId}" data-cerrar>${p.cotConsec || 'la cotización'}</a></span></div>
        <div class="row">
          ${hay('entrega') ? html`<button class="btn primary" data-nuevo="entrega">${raw(icono('box'))} Registrar entrega</button>` : ''}
          ${hay('factura') ? html`<button class="btn ${hay('entrega') ? '' : 'primary'}" data-nuevo="factura">${raw(icono('doc'))} Facturar</button>` : ''}
          ${hay('devolucion') ? html`<button class="btn" data-nuevo="devolucion">${raw(icono('refresh'))} Devolución</button>` : ''}
        </div>
        ${tab === 'pedido' ? vistaPedido() : listaDocs(tab)}
      </div>`);
    llenar(body);
    $$('[data-tab]', body).forEach(b => b.onclick = () => { tab = b.dataset.tab; pintar(); });
    const nuevo = (tipo, origen) => registrar(p, tipo, origen, (ped, aviso) => { tab = tipo; aplicar(ped, aviso); }, releer);
    $$('[data-nuevo]', body).forEach(b => b.onclick = () => nuevo(b.dataset.nuevo, 'pedido'));
    $$('[data-devolver]', body).forEach(b => b.onclick = () => nuevo('devolucion', b.dataset.devolver));
    $$('[data-pdf]', body).forEach(b => b.onclick = () => {
      const [clase, num] = b.dataset.pdf.split('|');
      pdf(documentoPDF(p, clase, p[O.DOCS[clase].lista].find(d => d.num === num)));
    });
    $$('[data-anular]', body).forEach(b => b.onclick = () => {
      const num = b.dataset.anular;
      formulario({
        alCambiar: releer, titulo: `Anular ${num}`, ok: 'Anular', peligro: true,
        contenido: html`<p class="muted span2">${num} quedará en el historial como anulada y sus cantidades volverán a estar pendientes. No se puede deshacer.</p><div class="field span2"><label for="an-m">Motivo</label><input id="an-m" required></div>`,
        guardar: async b2 => aplicar(await D.anularDocumento(p.id, num, { ...quien(), motivo: $('#an-m', b2).value.trim() }), `${num} anulada`)
      });
    });
    $$('[data-envio-de]', body).forEach(b => b.onclick = () => {
      const num = b.dataset.envioDe;
      let leer;
      formulario({
        alCambiar: releer, titulo: `Tipo de entrega de ${num}`, ok: 'Guardar', contenido: camposEnvio(p.envios?.[num] || {}, p),
        preparar: b2 => { leer = activarEnvio(b2); },
        guardar: async () => aplicar(await D.editarEnvio(p.id, num, leer(), quien()), 'Entrega actualizada')
      });
    });
    $$('[data-est]', body).forEach(b => b.onclick = async () => {
      const k = b.dataset.est;
      if (k === p.estado) return;
      if (k === 'cancelado' && !await confirmar(`¿Cancelar el pedido ${p.consec}? El material pendiente vuelve a quedar disponible en el stock. La cotización ${p.cotConsec} seguirá como ganada; si la venta se perdió, cambia también su estado.`, { titulo: 'Cancelar pedido', ok: 'Cancelar pedido', peligro: true })) return;
      try { aplicar(await D.cambiarEstadoPedido(p.id, k, quien()), `Pedido ${ESTADOS_PEDIDO[k].l.toLowerCase()}`); }
      catch (e) { toast(mensaje(e), 'err'); }
    });
    const form = $('#pd', body);
    if (form) form.onsubmit = e => {
      e.preventDefault();
      const nuevos = leerCampos(body);
      guardar(Object.fromEntries(Object.entries(nuevos).filter(([k, v]) => v !== (p[k] || ''))), { comentario: 'Actualizó los datos del pedido' }, 'Datos guardados');
    };
    const bp = $('[data-acc="pdf"]', body);
    if (bp) bp.onclick = () => pdf({ ...p, tipoEntregaTxt: O.TIPOS_ENTREGA[p.tipoEntrega]?.l });
  };
  pintar();
}
