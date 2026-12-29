/* Vista: clientes */
import * as D from '../datos.js';
import { S, clientes, cotizaciones, ESTADOS, estadoDe } from '../estado.js';
import { cotizarPara } from './cotizador.js';
import { $, $$, esc, html, raw, icono, cop, copCorto, fechaCorta, haceCuanto, coincide, normalizar, debounce, toast, confirmar, abrirDialogo } from '../util.js';

let cont, q = '';
const SECTORES = ['Gobierno / entidad pública', 'Educación', 'Salud', 'Industria / manufactura', 'Comercio / retail', 'Tecnología', 'Construcción / propiedad horizontal', 'Financiero / seguros', 'Telecomunicaciones', 'Otro'];

/** Cotizaciones de un cliente: por id, NIT o nombre de empresa. */
export function cotsDeCliente(cl) {
  const nit = normalizar(cl.nit).replace(/[^0-9]/g, '');
  const emp = normalizar(cl.empresa).trim();
  return (S.cotizaciones || []).filter(c =>
    c.clienteId === cl.id ||
    (nit && normalizar(c.nit).replace(/[^0-9]/g, '') === nit) ||
    (emp && normalizar(c.empresa).trim() === emp));
}

export async function render(el) {
  cont = el;
  el.innerHTML = String(html`
  <div class="page">
    <div class="page-head">
      <div><h1>Clientes</h1><p>Directorio compartido del equipo comercial.</p></div>
      <button class="btn primary" id="cl-nuevo">${raw(icono('plus'))} Nuevo cliente</button>
    </div>
    <div class="card">
      <div class="toolbar"><div class="search">${raw(icono('search'))}<input id="cl-q" placeholder="Buscar por empresa, NIT, ciudad o contacto…" value="${q}" aria-label="Buscar clientes"></div></div>
      <div id="cl-lista"><div class="empty"><div class="spinner" style="margin:auto"></div></div></div>
    </div>
  </div>`);
  $('#cl-nuevo', el).onclick = () => formulario();
  $('#cl-q', el).addEventListener('input', debounce(e => { q = e.target.value; lista(); }, 150));
  try { await Promise.all([clientes(), cotizaciones()]); }
  catch (e) { $('#cl-lista', el).innerHTML = `<div class="empty">${esc(D.mensajeError(e))}</div>`; return; }
  lista();
}

function lista() {
  const box = $('#cl-lista', cont);
  const l = (S.clientes || []).filter(c => coincide(q, c.empresa, c.nit, c.ciudad, c.contacto, c.sector));
  if (!l.length) { box.innerHTML = `<div class="empty">${icono('building')}<div>${S.clientes?.length ? 'Ningún cliente coincide con la búsqueda.' : 'Aún no hay clientes. Agrega el primero o guárdalo al crear una cotización.'}</div></div>`; return; }
  box.innerHTML = `<div class="table-wrap"><table class="t"><thead><tr><th>Empresa</th><th class="hide-sm">Contacto</th><th class="hide-sm">Ciudad</th><th class="num">Cotizado</th><th class="hide-sm">Última actividad</th></tr></thead><tbody>${l.map(c => {
    const cs = cotsDeCliente(c);
    const tot = cs.reduce((s, x) => s + (+x.total || 0), 0);
    const ult = Math.max(0, ...cs.map(x => x.creado_ms || 0));
    return `<tr data-id="${esc(c.id)}" tabindex="0" style="cursor:pointer">
      <td><div class="li-title">${esc(c.empresa)}</div><div class="li-meta">${c.nit ? 'NIT ' + esc(c.nit) : ''}${c.sector ? ' · ' + esc(c.sector) : ''}</div></td>
      <td class="hide-sm"><div>${esc(c.contacto || '—')}</div><div class="li-meta">${esc(c.tel || c.email || '')}</div></td>
      <td class="hide-sm muted">${esc(c.ciudad || '—')}</td>
      <td class="num"><b>${tot ? copCorto(tot) : '—'}</b><div class="li-meta">${cs.length} cot.</div></td>
      <td class="hide-sm muted">${ult ? esc(haceCuanto(ult)) : 'Sin cotizaciones'}</td></tr>`;
  }).join('')}</tbody></table></div>
  <div style="padding:12px 20px;border-top:1px solid var(--border);font-size:12px;color:var(--text-3)">${l.length} cliente(s)</div>`;
  $$('tr[data-id]', box).forEach(tr => { tr.onclick = () => perfil(tr.dataset.id); tr.onkeydown = e => { if (e.key === 'Enter') perfil(tr.dataset.id); }; });
}

function perfil(id) {
  const c = S.clientes.find(x => x.id === id);
  const cs = cotsDeCliente(c);
  const ganadas = cs.filter(x => estadoDe(x) === 'ganada');
  const { body, cerrar } = abrirDialogo({
    titulo: c.empresa, ancho: 720, contenido: html`
    <div class="stack">
      <div class="grid g3">
        <div><div class="label">Total cotizado</div><div style="font-size:20px;font-weight:650">${copCorto(cs.reduce((s, x) => s + (+x.total || 0), 0))}</div></div>
        <div><div class="label">Cotizaciones</div><div style="font-size:20px;font-weight:650">${cs.length}</div></div>
        <div><div class="label">Ganadas</div><div style="font-size:20px;font-weight:650">${ganadas.length} <span class="faint" style="font-size:13px">${copCorto(ganadas.reduce((s, x) => s + (+x.total || 0), 0))}</span></div></div>
      </div>
      <div class="grid g2" style="font-size:13px">
        <div><span class="label">NIT</span><div>${c.nit || '—'}</div></div>
        <div><span class="label">Sector</span><div>${c.sector || '—'}</div></div>
        <div><span class="label">Contacto</span><div>${c.contacto || '—'}</div></div>
        <div><span class="label">Teléfono / correo</span><div>${[c.tel, c.email].filter(Boolean).join(' · ') || '—'}</div></div>
        <div class="span2"><span class="label">Dirección</span><div>${[c.direccion, c.ciudad].filter(Boolean).join(', ') || '—'}</div></div>
        ${c.notas ? html`<div class="span2"><span class="label">Notas</span><div>${c.notas}</div></div>` : ''}
      </div>
      <div class="card" style="box-shadow:none">${cs.length ? html`<div>${cs.map(x => html`
        <a class="list-item" href="#/historial/${x.id}" data-cerrar>
          <span class="mono" style="color:var(--brand);font-weight:600">${x.consec}</span>
          <div class="li-main"><div class="li-title">${x.cliente || x.titulo}</div><div class="li-meta">${fechaCorta(x.creado_ms)}</div></div>
          <span class="chip ${ESTADOS[estadoDe(x)].c}">${ESTADOS[estadoDe(x)].l}</span><b class="num">${cop(x.total)}</b></a>`)}</div>`
        : html`<div class="empty">Este cliente aún no tiene cotizaciones.</div>`}</div>
      <div class="dlg-actions" style="justify-content:space-between">
        ${S.esAdmin || c.creadoPor === S.user.uid ? html`<button class="btn danger" data-a="borrar">${raw(icono('trash'))} Eliminar</button>` : html`<span></span>`}
        <div class="row"><button class="btn" data-a="editar">${raw(icono('edit'))} Editar</button><button class="btn primary" data-a="cotizar">${raw(icono('calc'))} Nueva cotización</button></div>
      </div>
    </div>`
  });
  $('[data-a="editar"]', body).onclick = () => { cerrar(); formulario(c); };
  $('[data-a="cotizar"]', body).onclick = () => { cotizarPara(c); cerrar(); location.hash = '#/cotizar'; };
  const b = $('[data-a="borrar"]', body);
  if (b) b.onclick = async () => {
    if (!await confirmar(`¿Eliminar a ${c.empresa}? Sus cotizaciones no se borran.`, { titulo: 'Eliminar cliente', ok: 'Eliminar', peligro: true })) return;
    try { await D.eliminarCliente(c.id); S.clientes = S.clientes.filter(x => x.id !== c.id); cerrar(); lista(); toast('Cliente eliminado'); }
    catch (e) { toast(D.mensajeError(e), 'err'); }
  };
}

function formulario(c = null) {
  const v = c || {};
  const f = (k, l, extra = '') => html`<div class="field ${extra}"><label for="fc-${k}">${l}</label><input id="fc-${k}" name="${k}" value="${v[k] || ''}"></div>`;
  const { body, cerrar } = abrirDialogo({
    titulo: c ? 'Editar cliente' : 'Nuevo cliente', ancho: 640, contenido: html`
    <form id="fc" class="grid g2" novalidate>
      ${f('empresa', 'Empresa / razón social *', 'span2')}
      ${f('nit', 'NIT')}
      <div class="field"><label for="fc-sector">Sector</label><select id="fc-sector" name="sector"><option value="">Seleccionar…</option>${SECTORES.map(s => html`<option ${v.sector === s ? raw('selected') : ''}>${s}</option>`)}</select></div>
      ${f('contacto', 'Contacto')}${f('tel', 'Teléfono')}${f('email', 'Correo')}${f('ciudad', 'Ciudad')}
      ${f('direccion', 'Dirección', 'span2')}
      <div class="field span2"><label for="fc-notas">Notas</label><textarea id="fc-notas" name="notas" rows="2">${v.notas || ''}</textarea></div>
      <div class="dlg-actions span2"><button type="button" class="btn ghost" data-cerrar>Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>
    </form>`
  });
  const form = $('#fc', body);
  $('#fc-empresa', body).focus();
  form.onsubmit = async e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form).entries());
    Object.keys(d).forEach(k => d[k] = String(d[k]).trim());
    if (!d.empresa) { $('#fc-empresa', body).closest('.field').classList.add('invalid'); return; }
    const dup = (S.clientes || []).find(x => x.id !== c?.id && ((d.nit && x.nit === d.nit) || normalizar(x.empresa) === normalizar(d.empresa)));
    if (dup && !await confirmar(`Ya existe un cliente parecido: ${dup.empresa}${dup.nit ? ' (NIT ' + dup.nit + ')' : ''}. ¿Guardar de todas formas?`, { titulo: 'Posible duplicado', ok: 'Guardar' })) return;
    try {
      await D.guardarCliente(c?.id || null, d);
      await clientes(true); cerrar(); lista(); toast(c ? 'Cliente actualizado' : 'Cliente agregado');
    } catch (ex) { toast(D.mensajeError(ex), 'err'); }
  };
}
