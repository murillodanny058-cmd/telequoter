/* Stock: celda para las tablas de materiales, aviso de faltantes y pestaña de Administración.
   Se lee solo el stock de las referencias que están en pantalla, para cuidar la cuota de lecturas. */
import * as D from '../datos.js';
import { S } from '../estado.js';
import { todosLosProductos } from '../catalogo.js';
import { sumarPorRef } from '../ordenes.js';
import { $, $$, esc, html, raw, icono, coincide, debounce, toast, confirmar, abrirDialogo, fechaHora } from '../util.js';

/** Celda vacía que luego completa `llenar`. `falta`: unidades que se necesitan ('disponible' o 'bodega'). */
export const celda = (ref, necesita = 0, contra = 'disponible') => html`<td class="num" data-stock="${ref || ''}" data-necesita="${necesita}" data-contra="${contra}"><span class="faint">…</span></td>`;

function pintarCelda(td, x) {
  if (!x || x.bodega === null) {
    td.innerHTML = `<span class="faint" title="${td.dataset.stock ? 'Servicio o ítem fuera del catálogo: no lleva stock' : 'Ítem sin referencia'}">—</span>`;
    return;
  }
  const falta = +td.dataset.necesita > x[td.dataset.contra];
  td.innerHTML = `<b style="color:var(--${falta ? 'red' : 'green'})">${x.disponible}</b>${x.comprometido || td.dataset.contra === 'bodega' ? `<div class="faint" style="font-size:11px">${x.bodega} en bodega</div>` : ''}`;
  td.title = `Disponible: ${x.disponible}. En bodega: ${x.bodega}. Apartado en pedidos: ${x.comprometido}.`;
}
/** Completa las celdas de stock dentro de `root`. */
export async function llenar(root) {
  const celdas = $$('[data-stock]', root);
  if (!celdas.length) return;
  let m = {};
  try { m = await D.leerStock(celdas.map(c => c.dataset.stock)); } catch (e) { console.warn('stock:', e.message); }
  celdas.forEach(c => pintarCelda(c, m[c.dataset.stock]));
}

/** Aviso con las referencias que no alcanzan. Devuelve si falta algo: el pedido se puede crear,
 *  pero con la fecha estimada de llegada del material. */
export async function avisarFaltantes(box, items) {
  const pedido = sumarPorRef(items.map(i => ({ ref: i.ref, q: +i.qty || 0 })));
  let m;
  try { m = await D.leerStock(Object.keys(pedido)); } catch (e) { console.warn('stock:', e.message); return false; }
  const f = Object.entries(pedido).filter(([r, q]) => m[r] && m[r].bodega !== null && q > m[r].disponible);
  if (f.length) box.innerHTML = String(html`<div class="alert warn">${raw(icono('alert'))}<div><b>No hay stock suficiente de ${f.length} referencia(s)</b><span>${f.slice(0, 6).map(([r, q]) => `${r}: pides ${q}, hay ${m[r].disponible}`).join(' · ')}${f.length > 6 ? ' …' : ''}. El pedido se puede crear: indica cuándo llega el material que falta.</span></div></div>`);
  return f.length > 0;
}

/* ================== PESTAÑA DE ADMINISTRACIÓN ================== */
const MAX = 30;
let q = '';
export async function pestana(b) {
  b.innerHTML = String(html`
  <div class="card">
    <div class="card-head"><div><h2>Stock</h2><div class="sub">Cada referencia empieza con 50 unidades, o 1.000 si se mide en metros. Cuando llegue material de un proveedor, registra la entrada y se suma a lo que queda.</div></div></div>
    <div class="toolbar">
      <div class="search">${raw(icono('search'))}<input id="s-q" placeholder="Buscar referencia o descripción…" value="${q}" aria-label="Buscar"></div>
      <button class="btn primary" id="s-ent">${raw(icono('plus'))} Registrar entrada</button>
      <button class="btn" id="s-imp">${raw(icono('upload'))} Importar</button>
    </div>
    <div id="s-lista"></div>
  </div>
  <div class="card" style="margin-top:16px"><div class="card-head"><div><h2>Últimas entradas</h2></div></div><div id="s-ent-lista"></div></div>`);
  $('#s-q', b).addEventListener('input', debounce(e => { q = e.target.value; lista(); }, 400));
  const refrescar = () => { lista(); entradas(); };
  $('#s-imp', b).onclick = () => importar(refrescar);
  $('#s-ent', b).onclick = () => entrada([], refrescar);
  const entradas = async () => {
    const box = $('#s-ent-lista', b);
    try {
      const l = await D.listarEntradas();
      box.innerHTML = l.length ? String(html`${l.map(x => html`<div class="list-item" style="cursor:default"><div class="li-main"><div class="li-title">${x.proveedor || 'Sin proveedor'}${x.documento ? ` · ${x.documento}` : ''}</div>
        <div class="li-meta">${x.lineas.slice(0, 4).map(i => `${i.ref} +${i.q}`).join(', ')}${x.lineas.length > 4 ? ` y ${x.lineas.length - 4} más` : ''}</div></div><span class="faint" style="font-size:12px">${x.autor} · ${x.fechaStr || fechaHora(x.fecha)}</span></div>`)}`) : '<div class="empty">Todavía no hay entradas de material.</div>';
    } catch (e) { box.innerHTML = `<div class="empty">${esc(D.mensajeError(e))}</div>`; }
  };
  let turno = 0;
  const lista = async () => {
    const t = ++turno, box = $('#s-lista', b);
    if (q.trim().length < 2) { box.innerHTML = `<div class="empty">${icono('box')}<div>Busca una referencia para ver su stock.</div></div>`; return; }
    const todos = todosLosProductos().filter(p => coincide(q, p.ref, p.desc)), l = todos.slice(0, MAX);
    let m;
    try { m = await D.leerStock(l.map(p => p.ref)); } catch (e) { if (t === turno) box.innerHTML = `<div class="empty">${esc(D.mensajeError(e))}</div>`; return; }
    if (t !== turno) return;
    box.innerHTML = l.length ? String(html`<div class="table-wrap"><table class="t"><thead><tr><th>Referencia</th><th class="num">En bodega</th><th class="num">Apartado</th><th class="num">Disponible</th><th></th></tr></thead><tbody>
      ${l.map(p => { const x = m[p.ref]; return html`<tr><td><div class="mono" style="color:var(--brand)">${p.ref}</div><div class="li-meta" style="white-space:normal">${p.desc}</div></td>
        <td class="num">${x.bodega ?? '—'}</td><td class="num">${x.comprometido}</td><td class="num" style="font-weight:600">${x.disponible ?? '—'}</td>
        <td style="white-space:nowrap"><button class="btn sm" data-en="${p.ref}" aria-label="Registrar entrada de ${p.ref}">${raw(icono('plus'))} Entrada</button> <button class="icon-btn" title="Corregir el conteo" data-aj="${p.ref}" aria-label="Cambiar stock de ${p.ref}">${raw(icono('edit'))}</button></td></tr>`; })}</tbody></table></div>
      <div style="padding:12px 20px;border-top:1px solid var(--border);font-size:12px;color:var(--text-3)">${todos.length > MAX ? `Primeras ${MAX} de ${todos.length} referencias. Escribe más para afinar la búsqueda.` : `${todos.length} referencia(s)`}</div>`) : '<div class="empty">Sin resultados.</div>';
    $$('[data-en]', box).forEach(x => x.onclick = () => entrada([x.dataset.en], refrescar));
    $$('[data-aj]', box).forEach(x => x.onclick = () => ajustar(x.dataset.aj, m[x.dataset.aj], lista));
  };
  refrescar();
}

function ajustar(ref, x, despues) {
  const { body, cerrar } = abrirDialogo({ titulo: `Corregir stock de ${ref}`, ancho: 420, contenido: html`<form class="stack">
    <div class="field"><label for="aj-n">Cantidad en bodega</label><input id="aj-n" type="number" min="0" step="any" required value="${x.bodega ?? ''}"><span class="hint">${x.comprometido ? `Hay ${x.comprometido} apartadas en pedidos sin entregar. Cuéntalas también aquí.` : 'Lo que hay físicamente hoy. Reemplaza el valor actual.'}</span></div>
    <div class="dlg-actions" style="margin-top:0"><button type="button" class="btn ghost" data-cerrar>Cancelar</button><button class="btn primary">Guardar</button></div></form>` });
  $('#aj-n', body).focus();
  $('form', body).onsubmit = async e => {
    e.preventDefault();
    const btn = $('.btn.primary', body); btn.disabled = true;
    try { await D.contarStock([{ ref, cantidad: +$('#aj-n', body).value }], S.nombre); cerrar(); toast(`Stock de ${ref} guardado`); despues(); }
    catch (ex) { toast(D.mensajeError(ex), 'err'); btn.disabled = false; }
  };
}

/** Entrada de material de un proveedor: varias referencias, cada una con la cantidad recibida. */
function entrada(refs, despues) {
  const lineas = new Map(refs.map(r => [r, '']));
  const { body, cerrar } = abrirDialogo({ titulo: 'Registrar entrada de material', ancho: 600, contenido: html`<form class="stack">
    <div class="grid g2"><div class="field"><label for="ent-p">Proveedor</label><input id="ent-p" placeholder="Opcional"></div>
      <div class="field"><label for="ent-d">Factura u orden de compra</label><input id="ent-d" placeholder="Opcional"></div></div>
    <div class="pickers"><label class="label" for="ent-q">Agregar referencia</label><div class="search" style="margin-top:5px">${raw(icono('search'))}<input id="ent-q" placeholder="Referencia o descripción…" autocomplete="off"></div><div class="dropdown hidden" id="ent-dd"></div></div>
    <div id="ent-l"></div>
    <div class="dlg-actions" style="margin-top:0"><button type="button" class="btn ghost" data-cerrar>Cancelar</button><button class="btn primary" id="ent-ok">Registrar entrada</button></div></form>` });
  const bq = $('#ent-q', body), dd = $('#ent-dd', body), ok = $('#ent-ok', body);
  const pintar = async foco => {
    ok.disabled = !lineas.size;
    $('#ent-l', body).innerHTML = lineas.size ? String(html`<table class="t"><thead><tr><th>Referencia</th><th class="num">En bodega</th><th class="num">Llegaron</th><th class="num">Quedan</th><th></th></tr></thead><tbody>
      ${[...lineas].map(([r, v]) => html`<tr data-r="${r}"><td class="mono" style="color:var(--brand)">${r}</td><td class="num" data-hay>…</td><td class="num"><input class="input num" style="width:84px" type="number" min="0" step="any" required value="${v}" aria-label="Cantidad recibida de ${r}"></td><td class="num" data-queda style="font-weight:600">…</td><td><button type="button" class="icon-btn danger" aria-label="Quitar ${r}">${raw(icono('x'))}</button></td></tr>`)}</tbody></table>`) : '<p class="faint">Busca y agrega las referencias que llegaron.</p>';
    let m = {};
    const filas = $$('tr[data-r]', body);
    const sumar = tr => { const x = m[tr.dataset.r]; if (x) { $('[data-hay]', tr).textContent = x.bodega ?? 0; $('[data-queda]', tr).textContent = Math.round(((x.bodega ?? 0) + (+$('input', tr).value || 0)) * 1000) / 1000; } };
    filas.forEach(tr => {
      $('input', tr).oninput = e => { lineas.set(tr.dataset.r, e.target.value); sumar(tr); };
      $('button', tr).onclick = () => { lineas.delete(tr.dataset.r); pintar(); };
    });
    if (foco) filas.find(tr => tr.dataset.r === foco)?.querySelector('input').focus();
    try { m = await D.leerStock([...lineas.keys()]); filas.forEach(sumar); } catch (e) { console.warn('stock:', e.message); }
  };
  bq.addEventListener('input', debounce(() => {
    const t = bq.value.trim(), l = t.length < 2 ? [] : todosLosProductos().filter(p => coincide(t, p.ref, p.desc)).slice(0, 10);
    dd.classList.toggle('hidden', t.length < 2);
    dd.innerHTML = l.length ? l.map(p => `<button type="button" class="dd-item" data-ref="${esc(p.ref)}"><span class="mono">${esc(p.ref)}</span><br>${esc(p.desc)}</button>`).join('') : '<div class="dd-item faint">Sin resultados</div>';
    $$('[data-ref]', dd).forEach(x => x.onclick = () => { if (!lineas.has(x.dataset.ref)) lineas.set(x.dataset.ref, ''); bq.value = ''; dd.classList.add('hidden'); pintar(x.dataset.ref); });
  }, 150));
  bq.onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
  $('form', body).onsubmit = async e => {
    e.preventDefault();
    const l = [...lineas].map(([ref, v]) => ({ ref, q: +v || 0 })).filter(x => x.q > 0);
    if (!l.length) { toast('Escribe cuánto llegó de cada referencia', 'err'); return; }
    ok.disabled = true;
    try {
      await D.registrarEntrada(l, { proveedor: $('#ent-p', body).value.trim(), documento: $('#ent-d', body).value.trim(), autor: S.nombre, fechaStr: fechaHora(Date.now()) });
      cerrar(); toast('Entrada registrada'); despues();
    } catch (ex) { toast(D.mensajeError(ex), 'err'); ok.disabled = false; }
  };
  pintar(refs[0]);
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
function importar(despues) {
  const { body, cerrar } = abrirDialogo({ titulo: 'Importar cantidades desde Excel o CSV', ancho: 560, contenido: html`<div class="stack">
    <p class="muted">El archivo debe tener las columnas <b>referencia</b> y <b>stock</b> (también sirve <b>cantidad</b> o <b>existencias</b>). Las filas sin cantidad se ignoran.</p>
    <div class="field"><label for="is-modo">Qué hacer con las cantidades</label><select id="is-modo"><option value="entrada">Sumarlas como entrada de material</option><option value="conteo">Reemplazar lo que hay en bodega</option></select></div>
    <div class="field"><label for="is-p">Proveedor o nota</label><input id="is-p" placeholder="Opcional"></div>
    <input type="file" id="is-f" accept=".xlsx,.xls,.csv" class="input" style="padding:7px" aria-label="Archivo">
    <div id="is-prev"></div>
    <div class="dlg-actions"><button class="btn ghost" data-cerrar>Cancelar</button><button class="btn primary" id="is-ok" disabled>Importar</button></div></div>` });
  let filas = [];
  const prev = $('#is-prev', body), ok = $('#is-ok', body);
  $('#is-f', body).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    ok.disabled = true;
    try {
      const X = await cargarXLSX();
      const wb = X.read(await f.arrayBuffer(), { type: 'array', raw: true }); // raw: en CSV, "1.200" no se lee como 1,2
      const rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      const k = pos => Object.keys(rows[0] || {}).find(h => pos.some(p => h.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(p)));
      const kR = k(['referencia', 'ref', 'codigo']), kS = k(['stock', 'cantidad', 'existencia', 'disponible', 'bodega']);
      if (!kR || !kS) throw new Error('Faltan columnas: referencia y stock.');
      const m = new Map();
      let malas = 0;
      rows.forEach(r => {
        const ref = String(r[kR]).trim(), v = String(r[kS]).trim();
        if (!ref || !v) return;
        // En texto, "1.200" son mil doscientos y "1,5" es uno y medio
        const n = typeof r[kS] === 'number' ? r[kS] : +v.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
        if (Number.isFinite(n) && n >= 0) m.set(ref, [...(m.get(ref) || []), n]); else malas++;
      });
      // Una referencia repetida se suma
      filas = [...m].map(([ref, l]) => ({ ref, cantidad: Math.round(l.reduce((a, c) => a + c, 0) * 1000) / 1000 }));
      const cat = new Set(todosLosProductos().map(p => p.ref)), fuera = filas.filter(r => !cat.has(r.ref)).length;
      prev.innerHTML = `<div class="alert ${malas || fuera ? 'warn' : 'ok'}">${icono(malas || fuera ? 'alert' : 'check')}<div><b>${filas.length} cantidades para guardar</b><span>${fuera ? `${fuera} no están en el catálogo de precios. ` : ''}${malas ? `${malas} filas tienen una cantidad que no se entiende y se ignoran. ` : ''}Primeras: ${filas.slice(0, 3).map(r => esc(`${r.ref}: ${r.cantidad}`)).join(', ')}</span></div></div>`;
      ok.disabled = !filas.length;
    } catch (ex) { filas = []; prev.innerHTML = `<div class="alert error">${icono('ban')}<div><b>No se pudo leer el archivo</b><span>${esc(ex.message)}</span></div></div>`; }
  };
  ok.onclick = async () => {
    if (filas.length > 10000 && !await confirmar(`Son ${filas.length} cantidades y el plan gratuito de Firebase permite 20.000 escrituras al día para todo el equipo. Si se agota, nadie podrá guardar hasta la madrugada. Puedes dividir el archivo en varios días.`, { titulo: 'Importación grande', ok: 'Importar igual' })) return;
    ok.disabled = true;
    if ($('#is-modo', body).value === 'entrada') filas = filas.filter(x => x.cantidad > 0);
    const modo = $('#is-modo', body), avance = n => { hechas = n; ok.textContent = `Importando ${n} de ${filas.length}…`; };
    modo.disabled = true; // si se corta a la mitad, lo que falta sigue con el mismo modo
    let hechas = 0;
    try {
      if (modo.value === 'conteo') await D.contarStock(filas, S.nombre, avance);
      else await D.registrarEntrada(filas.map(x => ({ ref: x.ref, q: x.cantidad })), { proveedor: $('#is-p', body).value.trim(), documento: 'Archivo importado', autor: S.nombre, fechaStr: fechaHora(Date.now()) }, avance);
      cerrar(); toast(`${filas.length} cantidades importadas`); despues();
    } catch (e) {
      filas = filas.slice(hechas);
      toast(`${hechas ? `Se guardaron ${hechas}. ` : ''}${D.mensajeError(e)}`, 'err'); ok.disabled = false; ok.textContent = `Importar las ${filas.length} que faltan`;
    }
  };
}
