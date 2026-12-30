/* Estado compartido de la sesión y datos en memoria */
import * as D from './datos.js';
import { cargarPrecios } from './catalogo.js';

export const S = {
  user: null,          // usuario de Firebase Auth
  perfil: null,        // documento usuarios/{uid}
  get esAdmin() { return this.perfil?.rol === 'admin'; },
  get nombre() { return this.perfil?.nombre || this.user?.displayName || (this.user?.email || '').split('@')[0]; },
  cotizaciones: null,
  pedidos: null,       // { lista, hayMas }
  clientes: null,
  refs: null,
  usuarios: null,
  empresa: null,
  borrador: null       // cotización en edición en el cotizador
};

export async function cotizaciones(forzar = false) {
  if (!S.cotizaciones || forzar) S.cotizaciones = await D.listarCotizaciones({ uid: S.user.uid, todas: S.esAdmin });
  return S.cotizaciones;
}
export async function pedidos(forzar = false) {
  if (!S.pedidos || forzar) S.pedidos = await D.listarPedidos({ uid: S.user.uid, todos: S.esAdmin });
  return S.pedidos;
}
export async function clientes(forzar = false) {
  if (!S.clientes || forzar) S.clientes = await D.listarClientes();
  return S.clientes;
}
export async function refs(forzar = false) {
  if (!S.refs || forzar) { S.refs = await D.listarReferencias(); cargarPrecios(S.refs); }
  return S.refs;
}
export async function empresa(forzar = false) {
  if (!S.empresa || forzar) {
    try {
      S.empresa = (await D.leerEmpresa()) || {};
      localStorage.setItem('tq-empresa', JSON.stringify(S.empresa));
    } catch (e) {
      // Sin red o sin cuota: el PDF sigue saliendo con los últimos datos de la empresa
      try { S.empresa ??= JSON.parse(localStorage.getItem('tq-empresa')); } catch (e2) {}
      S.empresa ??= {};
    }
  }
  return S.empresa;
}
/** Mapa uid → nombre (solo administradores pueden leer todos los perfiles). */
export async function usuarios(forzar = false) {
  if (!S.esAdmin) return [];
  if (!S.usuarios || forzar) {
    try { S.usuarios = await D.listarUsuarios(); }
    catch (e) {
      // Los nombres son un detalle: si fallan, las cotizaciones se muestran igual
      if (forzar) throw e;
      return [];
    }
  }
  return S.usuarios;
}
export function nombreUsuario(uid, cot) {
  const u = S.usuarios?.find(x => x.id === uid);
  return u?.nombre || u?.email || cot?.vendedor || cot?.email || '—';
}

export const ESTADOS = {
  borrador:       { l: 'Sin enviar',     c: '' },
  enviada:        { l: 'Enviada',        c: 'blue' },
  en_negociacion: { l: 'En negociación', c: 'amber' },
  ganada:         { l: 'Ganada',         c: 'green' },
  perdida:        { l: 'Perdida',        c: 'red' },
  aplazada:       { l: 'Aplazada',       c: 'violet' },
  sin_respuesta:  { l: 'Sin respuesta',  c: '' }
};
export const estadoDe = c => ESTADOS[c?.estado] ? c.estado : 'borrador';
export const ESTADOS_PEDIDO = {
  pendiente:  { l: 'Pendiente',  c: 'amber' },
  en_proceso: { l: 'En proceso', c: 'blue' },
  parcial:    { l: 'Entrega parcial', c: 'violet' },
  entregado:  { l: 'Entregado',  c: 'green' },
  devuelto:   { l: 'Devuelto',   c: '' },
  cancelado:  { l: 'Cancelado',  c: 'red' }
};
export const TIPOS = { cable: 'Cableado', fibra: 'Fibra óptica', cctv: 'CCTV' };
