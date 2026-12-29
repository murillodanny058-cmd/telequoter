/* Vista: pedidos (cotizaciones aceptadas) y conversión de cotización a pedido */
import * as D from '../datos.js';
import { S, pedidos, usuarios, nombreUsuario, ESTADOS_PEDIDO } from '../estado.js';
import { generarPDF } from '../pdf.js';
import { $, $$, esc, html, raw, icono, cop, copCorto, fechaCorta, fechaHora, fechaLarga, hoyISO, coincide, debounce, toast, confirmar, abrirDialogo, precioVenta } from '../util.js';

let cont, filtros = { q: '', estado: '' };
const est = p => ESTADOS_PEDIDO[p.estado] || ESTADOS_PEDIDO.pendiente;
const abierto = p => p.estado !== 'entregado' && p.estado !== 'cancelado';
const atrasado = p => abierto(p) && p.entrega && p.entrega < hoyISO();
const mensaje = e => (e?.code === 'app' ? e.message : D.mensajeError(e));

const camposPedido = p => html`
  <div class="field"><label for="pd-oc">Orden de compra del cliente</label><input id="pd-oc" value="${p.ordenCompra || ''}" placeholder="Opcional"></div>
  <div class="field"><label for="pd-ent">Fecha de entrega</label><input id="pd-ent" type="date" value="${p.entrega || ''}"></div>
  <div class="field span2"><label for="pd-notas">Notas del pedido</label><textarea id="pd-notas" rows="2" placeholder="Opcional. Aparecen en el PDF del pedido.">${p.notas || ''}</textarea></div>`;
const leerCampos = body => ({ ordenCompra: $('#pd-oc', body).value.trim(), entrega: $('#pd-ent', body).value, notas: $('#pd-notas', body).value.trim() });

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
      ${camposPedido({})}
      <p class="muted span2" style="font-size:12.5px">La cotización quedará como ganada y ya no se podrá editar ni eliminar.</p>
      <div class="dlg-actions span2" style="margin-top:0"><button type="button" class="btn ghost" data-cerrar>Cancelar</button><button class="btn primary" id="cv-ok">Crear pedido</button></div>
    </form>`
  });
  $('#cv', body).onsubmit = async e => {
    e.preventDefault();
    const btn = $('#cv-ok', body);
    btn.disabled = true; btn.textContent = 'Creando…';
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
        <div class="search">${raw(icono('search'))}<input id="p-q" placeholder="Buscar por número, cliente u orden de compra…" value="${filtros.q}" aria-label="Buscar"></div>
        <select id="p-estado" aria-label="Estado"><option value="">Todos los estados</option>${Object.entries(ESTADOS_PEDIDO).map(([k, e]) => html`<option value="${k}" ${filtros.estado === k ? raw('selected') : ''}>${e.l}</option>`)}</select>
      </div>
      <div id="p-lista"><div class="empty"><div class="spinner" style="margin:auto"></div></div></div>
    </div>
  </div>`);
  $('#p-q', el).addEventListener('input', debounce(e => { filtros.q = e.target.value; lista(); }, 150));
  $('#p-estado', el).onchange = e => { filtros.estado = e.target.value; lista(); };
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
    coincide(filtros.q, p.consec, p.cotConsec, p.cliente, p.empresa, p.nit, p.ordenCompra, p.vendedor) &&
    (!filtros.estado || p.estado === filtros.estado));
  const tabla = l.length ? `<div class="table-wrap"><table class="t"><thead><tr>
      <th>Número</th><th>Cliente / proyecto</th><th>Estado</th>${S.esAdmin ? '<th class="hide-sm">Vendedor</th>' : ''}<th class="hide-sm">Entrega</th><th class="num">Total</th></tr></thead>
    <tbody>${l.map(p => `<tr data-id="${esc(p.id)}" style="cursor:pointer" tabindex="0">
        <td><div class="mono" style="color:var(--brand);font-weight:600">${esc(p.consec)}</div><div class="li-meta mono">${esc(p.cotConsec)}</div></td>
        <td style="max-width:320px"><div class="li-title">${esc(p.empresa || '—')}</div><div class="li-meta">${esc(p.cliente || p.titulo || '')}</div></td>
        <td><span class="chip ${est(p).c}"><span class="dot"></span>${esc(est(p).l)}</span></td>
        ${S.esAdmin ? `<td class="hide-sm muted">${esc(nombreUsuario(p.uid, p))}</td>` : ''}
        <td class="hide-sm" style="white-space:nowrap;color:var(--${atrasado(p) ? 'red' : 'text-2'})">${p.entrega ? esc(fechaLarga(p.entrega)) + (atrasado(p) ? ' · atrasado' : '') : '—'}</td>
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
function detalle(p) {
  const { body, cerrar } = abrirDialogo({ titulo: `${p.consec} · ${p.empresa || ''}`, ancho: 760 });
  const guardar = async (datos, movimiento, aviso) => {
    const mov = { fecha: Date.now(), fechaStr: fechaHora(Date.now()), autor: S.nombre, uid: S.user.uid, ...movimiento };
    try {
      await D.actualizarPedido(p.id, datos, mov);
      Object.assign(p, datos, { movimientos: [...(p.movimientos || []), mov] });
      pintar(); lista(); toast(aviso);
    } catch (e) { toast(D.mensajeError(e), 'err'); }
  };
  const pintar = () => {
    body.innerHTML = String(html`
    <div class="stack">
      <div class="row"><span class="chip ${est(p).c}"><span class="dot"></span>${est(p).l}</span>${atrasado(p) ? html`<span class="chip red">Entrega atrasada</span>` : ''}
        <span class="faint" style="font-size:12px">Creado ${fechaCorta(p.creado_ms)} desde <a href="#/historial/${p.cotizacionId}" data-cerrar>${p.cotConsec || 'la cotización'}</a></span></div>
      <div class="field"><span class="label">Estado del pedido</span>
        <div class="estados" role="group" aria-label="Estado">${Object.entries(ESTADOS_PEDIDO).map(([k, x]) => html`<button data-est="${k}" aria-pressed="${p.estado === k}" class="chip ${x.c}" style="height:30px">${x.l}</button>`)}</div></div>
      <div class="grid g2">
        <div><div class="section-title" style="margin-bottom:4px">Cliente</div><b>${p.empresa || '—'}</b><div class="muted">${[p.nit && 'NIT ' + p.nit, p.resp, p.tel, p.dir, p.ciudad].filter(x => x && x !== '—').join(' · ')}</div></div>
        <div><div class="section-title" style="margin-bottom:4px">Proyecto</div><b>${p.cliente || '—'}</b><div class="muted">${p.titulo || ''} · Asesor: ${p.vendedor || nombreUsuario(p.uid, p)}</div></div>
      </div>
      <form id="pd" class="grid g2">${camposPedido(p)}<div class="span2 row" style="justify-content:flex-end"><button class="btn sm">${raw(icono('save'))} Guardar datos</button></div></form>
      <div class="card" style="box-shadow:none"><div class="table-wrap" style="max-height:320px;overflow:auto"><table class="t">
        <thead><tr><th>Ref.</th><th>Descripción</th><th class="num">Cant.</th><th class="num">Total</th></tr></thead>
        <tbody>${(p.items || []).map(i => html`<tr><td class="mono" style="color:var(--brand)">${i.ref || '—'}</td><td>${i.desc}</td><td class="num">${i.qty}</td><td class="num">${cop(precioVenta(i) * (+i.qty || 0))}</td></tr>`)}</tbody>
      </table></div></div>
      <div class="row" style="justify-content:flex-end;gap:24px;font-size:13px"><span class="muted">Subtotal <b style="color:var(--text)">${cop(p.subtotal)}</b></span><span class="muted">IVA <b style="color:var(--text)">${cop(p.iva)}</b></span><span style="font-size:17px;font-weight:700">${cop(p.total)}</span></div>
      <div><div class="section-title" style="margin-bottom:8px">Movimientos</div>
        ${(p.movimientos || []).slice().reverse().map(m => html`<div class="row" style="font-size:12.5px;padding:4px 0">${m.estado ? html`<span class="chip ${ESTADOS_PEDIDO[m.estado]?.c || ''}">${ESTADOS_PEDIDO[m.estado]?.l || m.estado}</span>` : html`<span>${m.comentario}</span>`}<span class="faint">${m.autor} · ${m.fechaStr || fechaHora(m.fecha)}</span></div>`)}</div>
      <div class="dlg-actions"><button class="btn primary" data-acc="pdf">${raw(icono('download'))} PDF del pedido</button></div>
    </div>`);
    $$('[data-est]', body).forEach(b => b.onclick = async () => {
      const k = b.dataset.est;
      if (k === p.estado) return;
      if (k === 'cancelado' && !await confirmar(`¿Cancelar el pedido ${p.consec}? La cotización ${p.cotConsec} seguirá como ganada; si la venta se perdió, cambia también su estado.`, { titulo: 'Cancelar pedido', ok: 'Cancelar pedido', peligro: true })) return;
      guardar({ estado: k }, { estado: k }, `Pedido ${ESTADOS_PEDIDO[k].l.toLowerCase()}`);
    });
    $('#pd', body).onsubmit = e => { e.preventDefault(); guardar(leerCampos(body), { comentario: 'Actualizó los datos del pedido' }, 'Datos guardados'); };
    $('[data-acc="pdf"]', body).onclick = async () => { try { await generarPDF(p); } catch (e) { toast(e.message, 'err'); } };
  };
  pintar();
}
