/* Vista: inicio (indicadores, embudo, seguimiento pendiente) */
import * as D from '../datos.js';
import { S, cotizaciones, pedidos, usuarios, nombreUsuario, ESTADOS, estadoDe, TIPOS } from '../estado.js';
import { $, $$, esc, html, raw, icono, cop, copCorto, haceCuanto, hoyISO, fechaCorta } from '../util.js';
import { ventasDe, pendientes as pendientesDe } from '../ventas.js';
import { producto } from '../catalogo.js';
import { filtrar } from './pedidos.js';

const DIA = 86400000;

export async function render(el, params, forzar = false) {
  const h = new Date().getHours();
  el.innerHTML = String(html`
  <div class="page">
    <div class="page-head">
      <div><h1>${h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'}, ${S.nombre.split(' ')[0]}</h1>
      <p>${S.esAdmin ? 'Ventas y pendientes de todo el equipo.' : 'Tus ventas y pendientes.'}</p></div>
      <div class="row"><button class="btn lg" id="i-act" title="Descarga de nuevo cotizaciones, pedidos, clientes y stock desde Firebase">Actualizar</button>
      <a class="btn primary lg" href="#/cotizar">${raw(icono('plus'))} Nueva cotización</a></div>
    </div>
    <div id="i-cuerpo">
      <div class="kpis">${[1, 2, 3, 4].map(() => html`<div class="card kpi"><div class="kpi-label skeleton">Cargando</div><div class="kpi-val skeleton">$0000</div></div>`)}</div>
    </div>
  </div>`);
  $('#i-act', el).onclick = async e => {
    e.currentTarget.disabled = true;
    await D.vencer('cotizaciones', 'clientes', 'pedidos');
    S.clientes = null;
    render(el, params, true);
  };
  let cots, peds;
  // Si fallan los pedidos, lo demás se muestra igual
  const leerPedidos = pedidos(true).catch(e => { console.warn('pedidos:', e.message); return null; });
  try { [cots, peds] = await Promise.all([cotizaciones(true), leerPedidos, usuarios()]); }
  catch (e) { $('#i-cuerpo', el).innerHTML = `<div class="card card-pad">${esc(D.mensajeError(e))}</div>`; return; }
  pintar($('#i-cuerpo', el), cots, peds);
  pintarStock($('#i-stock', el), forzar);
}

/* ---------- Alertas de operación ---------- */
const MAX_ALERTAS = 5;
const diasHasta = iso => Math.round((new Date(iso + 'T12:00:00') - new Date(hoyISO() + 'T12:00:00')) / DIA);
/* Chip con el plazo: rojo si ya pasó, ámbar si es hoy o mañana */
function plazo(iso) {
  if (!iso) return html`<span class="chip">Sin fecha</span>`;
  const d = diasHasta(iso);
  if (d < 0) return html`<span class="chip red">Hace ${-d} ${d === -1 ? 'día' : 'días'}</span>`;
  return html`<span class="chip ${d < 2 ? 'amber' : ''}">${d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : `En ${d} días`}</span>`;
}
const filaPedido = (p, campo) => html`<a class="list-item" href="#/pedidos/${p.id}">${plazo(p[campo])}<div class="li-main"><div class="li-title">${p.empresa || '—'}</div><div class="li-meta">${p.consec}${p[campo] ? ' · ' + fechaCorta(new Date(p[campo] + 'T12:00:00')) : ''}</div></div></a>`;
const alDia = t => html`<div class="empty">${raw(icono('check'))}<div>${t}</div></div>`;
const sobran = n => (n > MAX_ALERTAS ? html`<div class="li-meta" style="padding:10px 20px">y ${n - MAX_ALERTAS} más</div>` : '');

function alertas(pen) {
  const caja = (titulo, sub, cuerpo, enlace = '') => html`<section class="card"><div class="card-head"><div><h2>${titulo}</h2><div class="sub">${sub}</div></div>${enlace}</div>${cuerpo}</section>`;
  const lista = (l, campo, vacio) => (l.length ? html`<div>${l.slice(0, MAX_ALERTAS).map(p => filaPedido(p, campo))}${sobran(l.length)}</div>` : alDia(vacio));
  const sinLeer = html`<div class="empty">No se pudieron leer los pedidos.</div>`;
  return html`<div class="alertas">
    ${caja('Entregas pendientes', pen ? `${pen.porEntregar.length} por entregar${pen.atrasados ? ` · ${pen.atrasados} con atraso` : ''}` : '', pen ? lista(pen.porEntregar, 'entrega', 'No hay entregas pendientes.') : sinLeer,
      html`<a href="#/pedidos" class="btn ghost sm" data-pedidos="abiertos">Ver todas</a>`)}
    ${caja('Material por llegar', pen?.llegadasVencidas ? `${pen.llegadasVencidas} con la fecha vencida` : 'Pedidos que esperan a un proveedor', pen ? lista(pen.llegadas, 'llegada', 'Ningún pedido espera material.') : sinLeer)}
    ${caja('Poco stock', 'Hasta 10 unidades o 200 m', html`<div id="i-stock"><div class="empty"><div class="spinner" style="margin:auto"></div></div></div>`,
      S.esAdmin ? html`<a href="#/admin/stock" class="btn ghost sm">Ver stock</a>` : '')}
  </div>`;
}
/* Se completa después, para que el resto de Inicio no espere */
async function pintarStock(box, forzar) {
  let l;
  try { l = await D.stockBajo(forzar); }
  catch (e) { console.warn('stock:', e.message); box.innerHTML = '<div class="empty">No se pudo leer el stock.</div>'; return; }
  box.innerHTML = String(l.length ? html`<div>${l.slice(0, MAX_ALERTAS).map(x => {
    const { desc, unit } = producto(x.ref);
    return html`<div class="list-item" style="cursor:default"><span class="chip ${x.disponible <= 0 ? 'red' : 'amber'}">${x.disponible < 0 ? `Faltan ${-x.disponible}` : x.disponible === 0 ? 'Agotado' : `Quedan ${x.disponible}`}${unit === 'm' && x.disponible ? ' m' : ''}</span><div class="li-main"><div class="li-title mono" title="${x.ref}">${x.ref}</div><div class="li-meta" title="${desc}">${desc}</div></div></div>`;
  })}${sobran(l.length)}</div>` : alDia('Hay suficiente de lo que se ha pedido.'));
}

function pintar(box, cots, peds) {
  const ahora = new Date(), mes = ahora.getMonth(), anio = ahora.getFullYear();
  const enMes = (c, m, a) => { const d = new Date(c.creado_ms || 0); return d.getMonth() === m && d.getFullYear() === a; };
  const delMes = cots.filter(c => enMes(c, mes, anio));
  const mesAnt = cots.filter(c => enMes(c, (mes + 11) % 12, mes === 0 ? anio - 1 : anio));
  const suma = l => l.reduce((s, c) => s + (+c.total || 0), 0);
  const totMes = suma(delMes), totAnt = suma(mesAnt);
  const ganadas = cots.filter(c => estadoDe(c) === 'ganada'), perdidas = cots.filter(c => estadoDe(c) === 'perdida');
  const cierre = ganadas.length + perdidas.length ? Math.round(ganadas.length / (ganadas.length + perdidas.length) * 100) : null;
  const abiertas = cots.filter(c => ['enviada', 'en_negociacion', 'sin_respuesta', 'aplazada'].includes(estadoDe(c)));

  /* Ventas reales */
  const enEsteMes = (m, a) => ms => enMes({ creado_ms: ms }, m, a);
  const ven = peds && ventasDe(peds, enEsteMes(mes, anio)), venAnt = peds && ventasDe(peds, enEsteMes((mes + 11) % 12, mes === 0 ? anio - 1 : anio));
  const pen = peds && pendientesDe(peds);
  const cambio = (a, b) => { const d = Math.round((a - b) / b * 100); return html`<span class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d)}%</span> vs. mes anterior`; };
  const contar = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const kpi = (titulo, valor, sub, filtro) => html`<a class="card kpi" href="#/pedidos" data-pedidos="${filtro}" style="text-decoration:none;color:inherit"><div class="kpi-label">${titulo}</div><div class="kpi-val">${peds ? copCorto(valor()) : '—'}</div><div class="kpi-sub">${peds ? sub() : 'No se pudieron leer los pedidos'}</div></a>`;

  /* Últimos 6 meses */
  const meses = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(anio, mes - i, 1);
    const l = cots.filter(c => enMes(c, d.getMonth(), d.getFullYear()));
    meses.push({ l: d.toLocaleDateString('es-CO', { month: 'short' }).replace('.', ''), n: l.length, t: suma(l), cur: i === 0 });
  }
  const maxT = Math.max(1, ...meses.map(m => m.t));

  /* Embudo por estado */
  const porEstado = Object.keys(ESTADOS).map(k => ({ k, ...ESTADOS[k], l2: cots.filter(c => estadoDe(c) === k) })).filter(x => x.l2.length);
  const maxE = Math.max(1, ...porEstado.map(x => suma(x.l2)));
  const colorVar = c => c ? `var(--${c === 'blue' ? 'blue' : c === 'green' ? 'green' : c === 'amber' ? 'amber' : c === 'red' ? 'red' : 'violet'})` : 'var(--text-3)';

  /* Pendientes de seguimiento: enviadas o en negociación sin movimiento hace más de 7 días */
  const ultimaAct = c => Math.max(c.creado_ms || 0, ...(c.seguimientos || []).map(s => s.fecha || 0));
  const pendientes = abiertas.filter(c => Date.now() - ultimaAct(c) > 7 * DIA).sort((a, b) => ultimaAct(a) - ultimaAct(b)).slice(0, 6);
  const sinEnviar = cots.filter(c => estadoDe(c) === 'borrador' && Date.now() - (c.creado_ms || 0) > 2 * DIA).slice(0, 4);

  /* Segmentos de clientes */
  const mapa = {};
  cots.forEach(c => {
    const k = (c.empresa || c.cliente || '').trim().toLowerCase(); if (!k) return;
    mapa[k] ??= { nombre: c.empresa || c.cliente, n: 0, t: 0, ult: 0 };
    mapa[k].n++; mapa[k].t += +c.total || 0; mapa[k].ult = Math.max(mapa[k].ult, c.creado_ms || 0);
  });
  const clis = Object.values(mapa), prom = clis.length ? suma(clis.map(c => ({ total: c.t }))) / clis.length : 0;
  const seg = { campeon: [], riesgo: [], potencial: [], inactivo: [] };
  clis.forEach(c => {
    const rec = Date.now() - c.ult <= 90 * DIA, alto = c.t >= prom;
    if (alto && c.n >= 2 && rec) seg.campeon.push(c); else if (alto && !rec) seg.riesgo.push(c); else if (rec) seg.potencial.push(c); else seg.inactivo.push(c);
  });
  const SEG = { campeon: ['Frecuentes', 'Alto valor y actividad reciente', 'green'], riesgo: ['En riesgo', 'Alto valor, sin actividad en 90 días', 'amber'], potencial: ['Por desarrollar', 'Activos, valor aún bajo', 'blue'], inactivo: ['Inactivos', 'Sin actividad en 90 días', ''] };

  /* Mezcla por tipo para sugerencias */
  const porTipo = Object.fromEntries(Object.keys(TIPOS).map(k => [k, cots.filter(c => (c.tipo || 'cable') === k).length]));
  const tips = [];
  if (porTipo.cable && porTipo.cctv < porTipo.cable / 3) tips.push('Pocos proyectos de CCTV frente a cableado: ofrece videovigilancia IP a clientes que ya tienen red instalada.');
  if (porTipo.cable >= 3 && porTipo.fibra < porTipo.cable / 4) tips.push('Ofrece backbone de fibra OM4 a clientes con cableado en varios pisos.');
  if (seg.riesgo.length) tips.push(`${seg.riesgo.length} cliente(s) de alto valor llevan más de 90 días sin cotizar: ${seg.riesgo.slice(0, 2).map(c => c.nombre).join(', ')}.`);
  if (cierre !== null && cierre < 30) tips.push(`Tu tasa de cierre es ${cierre}%. Registra el motivo de las cotizaciones perdidas para detectar patrones de precio o tiempo.`);
  if (!tips.length) tips.push('Registra el estado de cada cotización (enviada, ganada, perdida) para obtener indicadores de cierre y sugerencias.');

  box.innerHTML = String(html`
    <div class="kpis">
      <a class="card kpi" href="#/historial" style="text-decoration:none;color:inherit"><div class="kpi-label">Cotizado este mes</div><div class="kpi-val">${copCorto(totMes)}</div>
        <div class="kpi-sub">${totAnt ? cambio(totMes, totAnt) : 'Sin datos del mes anterior'}</div></a>
      ${kpi('Pedidos del mes', () => ven.vendido, () => html`${contar(ven.pedidos, 'pedido', 'pedidos')}${venAnt.vendido ? html` · ${cambio(ven.vendido, venAnt.vendido)}` : ''}`, '')}
      ${kpi('Facturado este mes', () => ven.facturado, () => `${contar(ven.facturas, 'factura', 'facturas')}${ven.devuelto ? ` · menos ${copCorto(ven.devuelto)} devueltos` : ''}`, '')}
      ${kpi('Por facturar', () => pen.valorPorFacturar, () => `${contar(pen.porFacturar.length, 'pedido', 'pedidos')} con entregas sin factura`, 'cobro')}
    </div>
    ${alertas(pen)}
    <div class="kpis">
      ${kpi('Por entregar', () => pen.valorPorEntregar, () => contar(pen.porEntregar.length, 'pedido abierto', 'pedidos abiertos'), 'abiertos')}
      <div class="card kpi"><div class="kpi-label">Cotizaciones del mes</div><div class="kpi-val">${delMes.length}</div><div class="kpi-sub">Promedio ${copCorto(delMes.length ? totMes / delMes.length : 0)}</div></div>
      <div class="card kpi"><div class="kpi-label">En curso</div><div class="kpi-val">${copCorto(suma(abiertas))}</div><div class="kpi-sub">${abiertas.length} enviadas o en negociación</div></div>
      <div class="card kpi"><div class="kpi-label">Tasa de cierre</div><div class="kpi-val">${cierre === null ? '—' : cierre + '%'}</div><div class="kpi-sub">${ganadas.length} ganadas · ${copCorto(suma(ganadas))}</div></div>
    </div>

    <div class="home-grid">
      <div class="stack">
        <section class="card"><div class="card-head"><h2>Valor cotizado por mes</h2><span class="sub">Últimos 6 meses</span></div>
          <div class="bars" role="img" aria-label="${meses.map(m => `${m.l}: ${cop(m.t)}`).join(', ')}">
            ${meses.map(m => html`<div class="bar-col"><span class="bar-v">${m.t ? copCorto(m.t) : ''}</span><div class="bar ${m.cur ? 'cur' : ''}" style="height:${Math.max(1, m.t / maxT * 100)}%" title="${m.n} cotizaciones"></div><span class="bar-l">${m.l}</span></div>`)}
          </div></section>
        <section class="card"><div class="card-head"><h2>Embudo comercial</h2><span class="sub">Valor por estado</span></div>
          ${porEstado.length ? html`<div class="funnel">${porEstado.map(x => html`
            <a class="fn-row" href="#/historial" data-estado="${x.k}" style="text-decoration:none;color:inherit"><span>${x.l} <span class="faint">(${x.l2.length})</span></span>
            <span class="fn-track"><span class="fn-fill" style="display:block;width:${Math.max(2, suma(x.l2) / maxE * 100)}%;background:${colorVar(x.c)}"></span></span>
            <span class="num" style="font-weight:600">${copCorto(suma(x.l2))}</span></a>`)}</div>` : html`<div class="empty">Aún no hay cotizaciones.</div>`}
        </section>
        <section class="card"><div class="card-head"><h2>Clientes por segmento</h2><span class="sub">Según valor y actividad</span></div>
          <div class="segs">${Object.entries(SEG).map(([k, [t, d, c]]) => html`
            <div class="seg-cell" title="${seg[k].map(x => x.nombre).join(', ')}"><span class="chip ${c}"><span class="dot"></span>${t}</span>
            <div class="seg-n">${seg[k].length}</div><div class="seg-d">${d}</div>
            <div class="seg-d" style="margin-top:6px;color:var(--text-2)">${seg[k].slice(0, 3).map(x => x.nombre).join(' · ') || '—'}</div></div>`)}</div></section>
      </div>

      <div class="stack">
        <section class="card"><div class="card-head"><h2>Por hacer seguimiento</h2><span class="sub">Sin movimiento hace más de 7 días</span></div>
          ${pendientes.length || sinEnviar.length ? html`<div>
            ${pendientes.map(c => html`<a class="list-item" href="#/historial/${c.id}"><span class="chip ${ESTADOS[estadoDe(c)].c}">${ESTADOS[estadoDe(c)].l}</span><div class="li-main"><div class="li-title">${c.empresa}</div><div class="li-meta">${c.consec} · ${haceCuanto(ultimaAct(c))}</div></div><b class="num">${copCorto(c.total)}</b></a>`)}
            ${sinEnviar.map(c => html`<a class="list-item" href="#/historial/${c.id}"><span class="chip">Sin enviar</span><div class="li-main"><div class="li-title">${c.empresa}</div><div class="li-meta">${c.consec} · creada ${haceCuanto(c.creado_ms)}</div></div><b class="num">${copCorto(c.total)}</b></a>`)}
          </div>` : html`<div class="empty">${raw(icono('check'))}<div>Todo al día.</div></div>`}
        </section>
        <section class="card"><div class="card-head"><h2>Recientes</h2><a href="#/historial" class="btn ghost sm">Ver todas</a></div>
          ${cots.length ? html`<div>${cots.slice(0, 6).map(c => html`<a class="list-item" href="#/historial/${c.id}"><span class="mono" style="color:var(--brand);font-weight:600">${c.consec || '—'}</span><div class="li-main"><div class="li-title">${c.empresa || '—'}</div><div class="li-meta">${S.esAdmin ? nombreUsuario(c.uid, c) + ' · ' : ''}${haceCuanto(c.creado_ms)}</div></div><b class="num">${copCorto(c.total)}</b></a>`)}</div>`
            : html`<div class="empty">${raw(icono('doc'))}<div>Aún no hay cotizaciones. <a href="#/cotizar">Crea la primera</a>.</div></div>`}
        </section>
        <section class="card"><div class="card-head"><h2>Sugerencias</h2></div>
          ${tips.slice(0, 3).map(t => html`<div class="tip">${raw(icono('alert'))}<span>${t}</span></div>`)}
        </section>
      </div>
    </div>`);
  $$('[data-pedidos]', box).forEach(a => a.addEventListener('click', () => {
    const f = a.dataset.pedidos;
    filtrar(f === 'cobro' ? { cobro: true } : { estado: f });
  }));
  $$('[data-estado]', box).forEach(a => a.addEventListener('click', () => {
    try { sessionStorage.setItem('tq-filtros', JSON.stringify({ q: '', estado: a.dataset.estado, tipo: '', vend: '' })); } catch (e) {}
  }));
}
