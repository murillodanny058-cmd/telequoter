/* Vista: lista de cotizaciones con filtros, detalle y seguimiento */
import * as D from '../datos.js';
import { celda, llenar } from './stock.js';
import { S, cotizaciones, usuarios, nombreUsuario, ESTADOS, estadoDe, TIPOS } from '../estado.js';
import { generarPDF } from '../pdf.js';
import { duplicar } from './cotizador.js';
import { convertir } from './pedidos.js';
import { $, $$, esc, html, raw, icono, cop, copCorto, fechaCorta, fechaHora, coincide, debounce, toast, confirmar, abrirDialogo, precioVenta } from '../util.js';

let cont, filtros = { q: '', estado: '', tipo: '', vend: '' };

export async function render(el, [id]) {
  cont = el;
  try { const f = JSON.parse(sessionStorage.getItem('tq-filtros') || 'null'); if (f) filtros = f; } catch (e) {}
  el.innerHTML = String(html`
  <div class="page">
    <div class="page-head">
      <div><h1>Cotizaciones</h1><p>${S.esAdmin ? 'Todas las cotizaciones del equipo.' : 'Tus cotizaciones guardadas.'}</p></div>
      <a class="btn primary" href="#/cotizar">${raw(icono('plus'))} Nueva cotización</a>
    </div>
    <div class="card">
      <div class="toolbar">
        <div class="search">${raw(icono('search'))}<input id="h-q" placeholder="Buscar por número, cliente, proyecto o NIT…" value="${filtros.q}" aria-label="Buscar"></div>
        <select id="h-estado" aria-label="Estado"><option value="">Todos los estados</option>${Object.entries(ESTADOS).map(([k, e]) => html`<option value="${k}" ${filtros.estado === k ? raw('selected') : ''}>${e.l}</option>`)}</select>
        <select id="h-tipo" aria-label="Tipo"><option value="">Todos los tipos</option>${Object.entries(TIPOS).map(([k, t]) => html`<option value="${k}" ${filtros.tipo === k ? raw('selected') : ''}>${t}</option>`)}</select>
        ${S.esAdmin ? html`<select id="h-vend" aria-label="Vendedor"><option value="">Todos los vendedores</option></select>` : ''}
      </div>
      <div id="h-lista"><div class="empty"><div class="spinner" style="margin:auto"></div></div></div>
    </div>
  </div>`);
  const upd = () => { try { sessionStorage.setItem('tq-filtros', JSON.stringify(filtros)); } catch (e) {} lista(); };
  $('#h-q', el).addEventListener('input', debounce(e => { filtros.q = e.target.value; upd(); }, 150));
  $('#h-estado', el).onchange = e => { filtros.estado = e.target.value; upd(); };
  $('#h-tipo', el).onchange = e => { filtros.tipo = e.target.value; upd(); };
  try {
    await Promise.all([cotizaciones(), usuarios()]);
  } catch (e) { $('#h-lista', el).innerHTML = `<div class="empty">${esc(D.mensajeError(e))}</div>`; return; }
  if (S.esAdmin) {
    const sel = $('#h-vend', el);
    sel.innerHTML += (S.usuarios || []).map(u => `<option value="${esc(u.id)}"${filtros.vend === u.id ? ' selected' : ''}>${esc(u.nombre || u.email)}</option>`).join('');
    sel.onchange = e => { filtros.vend = e.target.value; upd(); };
  }
  lista();
  if (id) abrirDetalle(id);
}

function lista() {
  const box = $('#h-lista', cont);
  if (!box || !S.cotizaciones) return;
  const l = S.cotizaciones.filter(c =>
    coincide(filtros.q, c.consec, c.cliente, c.empresa, c.nit, c.titulo, c.vendedor, c.pedidoConsec) &&
    (!filtros.estado || estadoDe(c) === filtros.estado) &&
    (!filtros.tipo || (c.tipo || 'cable') === filtros.tipo) &&
    (!filtros.vend || c.uid === filtros.vend));
  if (!l.length) {
    box.innerHTML = `<div class="empty">${icono('doc')}<div>${S.cotizaciones.length ? 'Ninguna cotización coincide con los filtros.' : 'Todavía no hay cotizaciones. <a href="#/cotizar">Crea la primera</a>.'}</div></div>`;
    return;
  }
  const total = l.reduce((s, c) => s + (+c.total || 0), 0);
  box.innerHTML = `<div class="table-wrap"><table class="t"><thead><tr>
      <th>Número</th><th>Cliente / proyecto</th><th class="hide-sm">Tipo</th><th>Estado</th>${S.esAdmin ? '<th class="hide-sm">Vendedor</th>' : ''}<th class="hide-sm">Fecha</th><th class="num">Total</th></tr></thead>
    <tbody>${l.map(c => {
      const e = ESTADOS[estadoDe(c)];
      return `<tr data-id="${esc(c.id)}" style="cursor:pointer" tabindex="0">
        <td class="mono" style="color:var(--brand);font-weight:600">${esc(c.consec || '—')}</td>
        <td style="max-width:320px"><div class="li-title">${esc(c.empresa || '—')}</div><div class="li-meta">${esc(c.cliente || c.titulo || '')}</div></td>
        <td class="hide-sm"><span class="chip">${esc(TIPOS[c.tipo] || 'Cableado')}</span></td>
        <td><span class="chip ${e.c}"><span class="dot"></span>${esc(e.l)}</span>${c.pedidoId ? `<div class="li-meta mono" style="margin-top:3px">${esc(c.pedidoConsec)}</div>` : ''}</td>
        ${S.esAdmin ? `<td class="hide-sm muted">${esc(nombreUsuario(c.uid, c))}</td>` : ''}
        <td class="hide-sm muted" style="white-space:nowrap">${esc(fechaCorta(c.creado_ms))}</td>
        <td class="num" style="font-weight:600">${cop(c.total)}</td></tr>`;
    }).join('')}</tbody></table></div>
    <div class="row" style="padding:12px 20px;border-top:1px solid var(--border);font-size:12px;color:var(--text-3)"><span>${l.length} cotización(es)</span><span class="spacer"></span><span>Suma: <b style="color:var(--text)">${copCorto(total)}</b></span></div>`;
  $$('tr[data-id]', box).forEach(tr => {
    tr.onclick = () => abrirDetalle(tr.dataset.id);
    tr.onkeydown = e => { if (e.key === 'Enter') abrirDetalle(tr.dataset.id); };
  });
}

export function abrirDetalle(id, tab = 'resumen') {
  const c = S.cotizaciones?.find(x => x.id === id);
  if (!c) { toast('No se encontró la cotización', 'err'); return; }
  const puedeEditar = S.esAdmin || c.uid === S.user.uid;
  const { body, cerrar, el } = abrirDialogo({ titulo: `${c.consec || 'Cotización'} · ${c.empresa || ''}`, ancho: 760 });
  const pintar = t => {
    tab = t;
    const e = ESTADOS[estadoDe(c)];
    body.innerHTML = String(html`
      <div class="tabs" role="tablist">
        <button role="tab" data-tab="resumen" aria-selected="${t === 'resumen'}">Resumen</button>
        <button role="tab" data-tab="seg" aria-selected="${t === 'seg'}">Seguimiento ${(c.seguimientos || []).length ? `(${c.seguimientos.length})` : ''}</button>
      </div>
      ${t === 'resumen' ? html`
        <div class="stack">
          <div class="row"><span class="chip ${e.c}"><span class="dot"></span>${e.l}</span><span class="chip">${TIPOS[c.tipo] || 'Cableado'}</span><span class="faint" style="font-size:12px">Creada ${fechaCorta(c.creado_ms)}${c.actualizado_ms > c.creado_ms ? ' · editada ' + fechaCorta(c.actualizado_ms) : ''}</span></div>
          ${c.pedidoId ? html`<div class="alert ok">${raw(icono('box'))}<div style="flex:1"><b>Convertida en pedido ${c.pedidoConsec}</b><span>Ya no se puede editar ni eliminar. Para hacer cambios, duplícala.</span></div><button class="btn sm" data-acc="verped">Ver pedido</button></div>` : ''}
          <div class="grid g2">
            <div><div class="section-title" style="margin-bottom:4px">Cliente</div><b>${c.empresa || '—'}</b><div class="muted">${[c.nit && 'NIT ' + c.nit, c.resp, c.tel, c.ciudad].filter(x => x && x !== '—').join(' · ')}</div></div>
            <div><div class="section-title" style="margin-bottom:4px">Proyecto</div><b>${c.cliente || '—'}</b><div class="muted">${c.titulo || ''} · Asesor: ${c.vendedor || nombreUsuario(c.uid, c)}</div></div>
          </div>
          <div class="card" style="box-shadow:none"><div class="table-wrap" style="max-height:320px;overflow:auto"><table class="t">
            <thead><tr><th>Ref.</th><th>Descripción</th><th class="num">Cant.</th>${c.pedidoId ? '' : html`<th class="num">Stock</th>`}<th class="num">Total</th></tr></thead>
            <tbody>${(c.items || []).map(i => html`<tr><td class="mono" style="color:var(--brand)">${i.ref || '—'}</td><td>${i.desc}</td><td class="num">${i.qty}</td>${c.pedidoId ? '' : celda(i.ref, i.qty)}<td class="num">${cop(precioVenta(i) * (+i.qty || 0))}</td></tr>`)}</tbody>
          </table></div></div>
          <div class="row" style="justify-content:flex-end;gap:24px;font-size:13px"><span class="muted">Subtotal <b style="color:var(--text)">${cop(c.subtotal)}</b></span><span class="muted">IVA <b style="color:var(--text)">${cop(c.iva)}</b></span><span style="font-size:17px;font-weight:700">${cop(c.total)}</span></div>
          <div class="dlg-actions" style="justify-content:space-between">
            ${puedeEditar && !c.pedidoId ? html`<button class="btn danger" data-acc="borrar">${raw(icono('trash'))} Eliminar</button>` : html`<span></span>`}
            <div class="row">
              <button class="btn" data-acc="dup">${raw(icono('duplicate'))} Duplicar</button>
              <button class="btn" data-acc="pdf">${raw(icono('download'))} PDF</button>
              ${puedeEditar && !c.pedidoId ? html`<button class="btn" data-acc="editar">${raw(icono('edit'))} Editar</button>
              ${estadoDe(c) !== 'perdida' ? html`<button class="btn primary" data-acc="pedido">${raw(icono('box'))} Convertir en pedido</button>` : ''}` : ''}
            </div>
          </div>
        </div>` : html`
        <div class="stack">
          ${puedeEditar ? html`
          <div class="field"><span class="label">Estado de la cotización</span>
            <div class="estados" role="group" aria-label="Estado">${Object.entries(ESTADOS).map(([k, x]) => html`<button data-est="${k}" aria-pressed="${estadoDe(c) === k}" class="chip ${x.c}" style="height:30px">${x.l}</button>`)}</div></div>
          <div class="field"><label for="sg-txt">Nota de seguimiento</label><textarea id="sg-txt" rows="3" placeholder="Ej: Llamé al cliente, pide descuento del 5% en el cable…"></textarea></div>
          <div class="row" style="justify-content:flex-end"><button class="btn primary" data-acc="nota">${raw(icono('chat'))} Registrar</button></div>` : ''}
          <div class="timeline">${(c.seguimientos || []).slice().reverse().map(s => html`
            <div class="tl"><div class="avatar">${(s.autor || '?')[0].toUpperCase()}</div><div class="tl-body">
              <div class="tl-top"><b>${s.autor || 'Usuario'}</b>${s.estado ? html`<span class="chip ${ESTADOS[s.estado]?.c || ''}">${ESTADOS[s.estado]?.l || s.estado}</span>` : ''}<span>${s.fechaStr || fechaHora(s.fecha)}</span></div>
              ${s.comentario ? html`<div>${s.comentario}</div>` : ''}</div></div>`)}
            ${(c.seguimientos || []).length ? '' : html`<div class="empty">${raw(icono('chat'))}<div>Sin seguimientos todavía.</div></div>`}
          </div>
        </div>`}`);
    llenar(body);
    $$('[data-tab]', body).forEach(b => b.onclick = () => pintar(b.dataset.tab));
    $$('[data-est]', body).forEach(b => b.onclick = () => registrar(b.dataset.est, ''));
    const acc = a => $(`[data-acc="${a}"]`, body);
    if (acc('pdf')) acc('pdf').onclick = async () => { try { await generarPDF(c); } catch (e) { toast(e.message, 'err'); } };
    if (acc('editar')) acc('editar').onclick = () => { cerrar(); location.hash = '#/cotizar/' + c.id; };
    if (acc('dup')) acc('dup').onclick = () => { duplicar(c); cerrar(); location.hash = '#/cotizar'; toast('Copia lista para editar'); };
    if (acc('verped')) acc('verped').onclick = () => { cerrar(); location.hash = '#/pedidos/' + c.pedidoId; };
    if (acc('pedido')) acc('pedido').onclick = () => convertir(c, () => { pintar('resumen'); lista(); });
    if (acc('borrar')) acc('borrar').onclick = async () => {
      if (!await confirmar(`¿Eliminar la cotización ${c.consec}? Esta acción no se puede deshacer.`, { titulo: 'Eliminar', ok: 'Eliminar', peligro: true })) return;
      try { await D.eliminarCotizacion(c.id); S.cotizaciones = S.cotizaciones.filter(x => x.id !== c.id); cerrar(); lista(); toast(`${c.consec} eliminada`); }
      catch (e) { toast(D.mensajeError(e), 'err'); }
    };
    if (acc('nota')) acc('nota').onclick = () => registrar('', $('#sg-txt', body).value.trim());
  };
  const registrar = async (estado, comentario) => {
    if (!estado && !comentario) { toast('Escribe una nota o elige un estado', 'err'); return; }
    const entrada = { fecha: Date.now(), fechaStr: fechaHora(Date.now()), autor: S.nombre, uid: S.user.uid, comentario, estado: estado || '' };
    const segs = [...(c.seguimientos || []), entrada];
    const nuevoEstado = estado || c.estado || 'borrador';
    try {
      await D.actualizarCotizacion(c.id, { seguimientos: segs, estado: nuevoEstado });
      c.seguimientos = segs; c.estado = nuevoEstado;
      pintar('seg'); lista();
      toast(estado ? `Estado: ${ESTADOS[estado].l}` : 'Nota registrada');
    } catch (e) { toast(D.mensajeError(e), 'err'); }
  };
  pintar(tab);
}
