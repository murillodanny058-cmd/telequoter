/* Indicadores de ventas y alertas de los pedidos para la pantalla de Inicio (funciones puras). */
import * as O from './ordenes.js';
import { hoyISO } from './util.js';

const suma = (l, f) => l.reduce((s, x) => s + (+f(x) || 0), 0);
const valorDe = (p, tipo) => O.totalDe(p, O.disponible(p, tipo).map(x => ({ i: x.i, q: x.max })));

/** Ventas de un mes. `enMes(ms)` dice si una fecha cae en él. Los valores incluyen IVA.
 *  Las devoluciones se restan en el mes en que se registran, aunque la factura sea anterior. */
export function ventasDe(pedidos, enMes) {
  const nuevos = pedidos.filter(p => p.estado !== 'cancelado' && enMes(p.creado_ms));
  const facturas = pedidos.flatMap(p => (p.facturas || []).filter(f => enMes(f.fecha) && !O.anulacion(p, f.num)));
  const devuelto = suma(pedidos.flatMap(p => (p.devoluciones || []).filter(d => enMes(d.fecha))), d => d.total);
  return { pedidos: nuevos.length, vendido: suma(nuevos, p => p.total), facturas: facturas.length, devuelto, facturado: suma(facturas, f => f.total) - devuelto };
}

/** Lo que falta en todos los pedidos vigentes, sin importar el mes. */
export function pendientes(pedidos) {
  const vigentes = pedidos.filter(p => p.estado !== 'cancelado');
  const porFacturar = vigentes.filter(p => O.disponible(p, 'factura').length);
  const porEntregar = vigentes.filter(O.abierto);
  // Primero lo de fecha más próxima (lo atrasado queda arriba); lo que no tiene fecha, al final
  const orden = campo => (a, b) => (a[campo] || '9').localeCompare(b[campo] || '9') || (a.creado_ms || 0) - (b.creado_ms || 0);
  const llegadas = porEntregar.filter(O.espera).sort(orden('llegada'));
  return {
    porFacturar, valorPorFacturar: suma(porFacturar, p => valorDe(p, 'factura')),
    porEntregar: porEntregar.sort(orden('entrega')), valorPorEntregar: suma(porEntregar, p => valorDe(p, 'entrega')),
    atrasados: porEntregar.filter(O.atrasado).length,
    llegadas, llegadasVencidas: llegadas.filter(p => p.llegada < hoyISO()).length
  };
}
