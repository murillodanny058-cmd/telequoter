/* Entregas, facturas y devoluciones de un pedido (la orden de venta).
   Funciones puras: calculan cuánto falta de cada material y validan cada documento.
   Las usan datos.js (dentro de la transacción) y las pantallas, para que ambos cuenten igual.

   Todo vive dentro del pedido, para no gastar lecturas adicionales:
     entregas[]     { num, n, fecha, autor, uid, notas, lineas: [{ i, q }] }
     facturas[]     { num, n, fecha, autor, uid, notas, refExterna, lineas, subtotal, iva, total }
     devoluciones[] { num, n, fecha, autor, uid, motivo, reponer, reingresa, origen, lineas: [{ i, q, f }], subtotal, iva, total }
     anulaciones[]  { num, fecha, autor, uid, motivo }
     envios         { 'ENT-001': { tipo, direccion, transportadora, guia, recibe } }  (lo único editable)
   `i` es la posición del material en items[]; `f`, la factura de la que se descuentan esas unidades
   (null si no se habían facturado). Las listas solo crecen: para corregir se anula o se devuelve. */
import { totales, hoyISO } from './util.js';

export const TIPOS_ENTREGA = {
  almacen: { l: 'Reclama en almacén', d: [] },
  local:   { l: 'Despacho local',     d: ['direccion', 'recibe'] },
  remesa:  { l: 'Remesa',             d: ['direccion', 'transportadora', 'guia'] }
};
export const DOCS = {
  entrega:    { lista: 'entregas',     pre: 'ENT', contador: 'consecutivoEntregas',     l: 'Entrega' },
  factura:    { lista: 'facturas',     pre: 'FAC', contador: 'consecutivoFacturas',     l: 'Factura' },
  devolucion: { lista: 'devoluciones', pre: 'DEV', contador: 'consecutivoDevoluciones', l: 'Devolución' }
};

const redondo = n => Math.round((+n || 0) * 1000) / 1000;
const error = m => Object.assign(new Error(m), { code: 'app' });

export const anulacion = (p, num) => (p.anulaciones || []).find(a => a.num === num) || null;
const vigentes = (p, lista) => (p[lista] || []).filter(d => !anulacion(p, d.num));

/** Unidades devueltas de la línea `i` de una factura. */
const devueltoDe = (p, num, i) => (p.devoluciones || []).reduce((s, d) => s + d.lineas.reduce((x, l) => x + (l.f === num && l.i === i ? l.q : 0), 0), 0);

/** Por cada material: pedido, entregado, facturado, devuelto y lo que falta. */
export function resumen(p) {
  const r = (p.items || []).map(it => ({ pedido: +it.qty || 0, entregado: 0, facturado: 0, devuelto: 0, devSinFacturar: 0, repuesto: 0 }));
  vigentes(p, 'entregas').forEach(d => d.lineas.forEach(l => { r[l.i].entregado += l.q; }));
  vigentes(p, 'facturas').forEach(d => d.lineas.forEach(l => { r[l.i].facturado += l.q; }));
  (p.devoluciones || []).forEach(d => d.lineas.forEach(l => {
    r[l.i].devuelto += l.q;
    if (!l.f) r[l.i].devSinFacturar += l.q;
    if (d.reponer) r[l.i].repuesto += l.q;
  }));
  return r.map(x => {
    Object.keys(x).forEach(k => { x[k] = redondo(x[k]); });
    x.porEntregar = redondo(Math.max(0, x.pedido - x.entregado + x.repuesto));
    x.porFacturar = redondo(Math.max(0, x.entregado - x.facturado - x.devSinFacturar));
    x.enCliente = redondo(x.entregado - x.devuelto);
    return x;
  });
}
const alguno = (r, k) => r.some(x => x[k] > 0);

/** Estado que corresponde a las cantidades. Un pedido cancelado sigue cancelado. */
export function estadoSegun(p) {
  if (p.estado === 'cancelado') return 'cancelado';
  const r = resumen(p);
  if (!alguno(r, 'entregado')) return p.estado === 'en_proceso' ? 'en_proceso' : 'pendiente';
  if (!alguno(r, 'porEntregar')) return alguno(r, 'enCliente') ? 'entregado' : 'devuelto';
  return alguno(r, 'enCliente') ? 'parcial' : 'pendiente';
}
/** Le queda algo por entregar. */
export const abierto = p => !['entregado', 'devuelto', 'cancelado'].includes(p.estado);
export const atrasado = p => abierto(p) && !!p.entrega && p.entrega < hoyISO();
/** Espera material de un proveedor: importa mientras quede algo por entregar. */
export const espera = p => abierto(p) && !!p.llegada;

/** Situación de cobro: null si todavía no hay nada entregado ni facturado. */
export function estadoFactura(p) {
  const r = resumen(p);
  if (alguno(r, 'facturado')) return alguno(r, 'porFacturar') || alguno(r, 'porEntregar') ? { l: 'Facturado parcial', c: 'amber' } : { l: 'Facturado', c: 'green' };
  return alguno(r, 'porFacturar') ? { l: 'Por facturar', c: 'violet' } : null;
}

/** Cuánto admite cada material en un documento nuevo. Devuelve [{ i, max }] solo con lo disponible.
 *  Para devoluciones, `origen` es 'pedido' (todo lo entregado) o el número de una factura. */
export function disponible(p, tipo, origen = 'pedido') {
  const r = resumen(p);
  let l;
  if (tipo === 'entrega') l = r.map((x, i) => ({ i, max: x.porEntregar }));
  else if (tipo === 'factura') l = r.map((x, i) => ({ i, max: x.porFacturar }));
  else if (origen === 'pedido') l = r.map((x, i) => ({ i, max: x.enCliente }));
  else {
    const f = vigentes(p, 'facturas').find(d => d.num === origen);
    l = f ? f.lineas.map(x => ({ i: x.i, max: redondo(x.q - devueltoDe(p, f.num, x.i)) })) : [];
  }
  return l.filter(x => x.max > 0);
}

/* Una devolución desde el pedido descuenta primero lo que no se ha facturado
   y después las facturas, de la más reciente a la más antigua. */
function repartir(p, lineas, origen) {
  if (origen !== 'pedido') return lineas.map(l => ({ ...l, f: origen }));
  const r = resumen(p), out = [];
  lineas.forEach(({ i, q }) => {
    const tomar = (max, f) => {
      const n = redondo(Math.min(q, max));
      if (n > 0) { out.push({ i, q: n, f }); q = redondo(q - n); }
    };
    tomar(r[i].porFacturar, null);
    vigentes(p, 'facturas').reverse().forEach(f => {
      const l = f.lineas.find(x => x.i === i);
      if (l) tomar(l.q - devueltoDe(p, f.num, i), f.num);
    });
  });
  return out;
}

/** Líneas de un documento como materiales, con descripción y precio (para totales, tablas y PDF). */
export const materiales = (p, lineas) => lineas.map(l => ({ ...p.items[l.i], qty: l.q }));
const importe = (p, lineas) => { const { subtotal, iva, total } = totales(materiales(p, lineas)); return { subtotal, iva, total }; };

/** Total previsto de unas cantidades, para mostrarlo mientras se escriben. */
export const totalDe = (p, lineas) => importe(p, lineas).total;
/** Valor devuelto de una factura (nota crédito) y saldo que queda. */
export function saldoFactura(p, f) {
  const dev = (p.devoluciones || []).flatMap(d => d.lineas.filter(l => l.f === f.num));
  const devuelto = importe(p, dev).total;
  return { devuelto, saldo: Math.max(0, f.total - devuelto) };
}

/** Valida y arma un documento nuevo sobre el pedido `p` recién leído. */
export function armar(p, tipo, { lineas, origen = 'pedido', ...datos }) {
  if (p.estado === 'cancelado') throw error('Este pedido está cancelado.');
  const max = Object.fromEntries(disponible(p, tipo, origen).map(x => [x.i, x.max]));
  const l = lineas.map(x => ({ i: x.i, q: redondo(x.q) })).filter(x => x.q !== 0);
  if (!l.length) throw error('Indica al menos una cantidad.');
  l.forEach(x => {
    if (x.q < 0 || x.q > (max[x.i] || 0)) throw error(`${p.items[x.i]?.ref || 'Un material'}: la cantidad máxima ahora es ${max[x.i] || 0}. Revisa si otra persona cambió el pedido.`);
  });
  if (tipo === 'entrega') return { notas: datos.notas || '', lineas: l };
  if (tipo === 'factura') return { notas: datos.notas || '', refExterna: datos.refExterna || '', lineas: l, ...importe(p, l) };
  const rep = repartir(p, l, origen);
  // El valor de la nota es solo lo que ya se había facturado
  return { motivo: datos.motivo || '', reponer: !!datos.reponer, reingresa: datos.reingresa !== false, origen, lineas: rep, ...importe(p, rep.filter(x => x.f)) };
}

/** Suma cantidades por referencia: { ref: q }. Los ítems sin referencia no llevan stock. */
export const sumarPorRef = lista => lista.reduce((m, { ref, q }) => { if (ref && ref !== '—') m[ref] = redondo((m[ref] || 0) + q); return m; }, {});

/* Lo que un pedido le quita al stock, por material:
     comprometido: apartado y sin entregar (nada, si está cancelado)
     salidas:      lo que salió de bodega menos lo devuelto que volvió a ella
   Disponible = bodega − comprometido. */
function consumo(p) {
  const r = resumen(p), cancelado = p.estado === 'cancelado';
  const reingreso = r.map(() => 0);
  (p.devoluciones || []).forEach(d => { if (d.reingresa !== false) d.lineas.forEach(l => { reingreso[l.i] += l.q; }); });
  const por = f => sumarPorRef(p.items.map((it, i) => ({ ref: it.ref, q: f(r[i], i) })));
  return { comprometido: por(x => (cancelado ? 0 : x.porEntregar)), salidas: por((x, i) => x.entregado - reingreso[i]) };
}
/** Cambios de stock al pasar un pedido de `antes` a `despues`: [{ ref, comprometido, salidas }].
 *  Un pedido anterior al control de stock (sin p.stock) se cuenta completo la primera vez que cambia. */
export function cambiosStock(antes, despues) {
  const vacio = { comprometido: {}, salidas: {} };
  const a = antes?.stock ? consumo(antes) : vacio, d = consumo(despues);
  return Object.keys(d.comprometido).map(ref => ({
    ref,
    comprometido: redondo(d.comprometido[ref] - (a.comprometido[ref] || 0)),
    salidas: redondo(d.salidas[ref] - (a.salidas[ref] || 0))
  })).filter(x => x.comprometido || x.salidas);
}

/** Motivo por el que no se puede anular un documento, o '' si se puede. */
export function impideAnular(p, num) {
  if (anulacion(p, num)) return `${num} ya está anulada.`;
  const f = (p.facturas || []).find(d => d.num === num);
  if (f) return (p.devoluciones || []).some(d => d.lineas.some(l => l.f === num)) ? `${num} tiene devoluciones y no se puede anular.` : '';
  const e = (p.entregas || []).find(d => d.num === num);
  if (!e) return `No se encontró ${num}.`;
  const r = resumen(p);
  return e.lineas.some(l => l.q > r[l.i].porFacturar) ? `${num} ya tiene unidades facturadas o devueltas. Anula primero la factura o registra una devolución.` : '';
}
/** Motivo por el que no se puede cancelar el pedido, o ''. */
export const impideCancelar = p => resumen(p).some(x => x.enCliente > 0 || x.porFacturar > 0) || vigentes(p, 'facturas').some(f => saldoFactura(p, f).saldo > 1)
  ? 'El pedido tiene materiales entregados o facturados. Registra la devolución o anula esos documentos antes de cancelarlo.' : '';
