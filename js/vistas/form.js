/* Construcción de campos de formulario a partir de definiciones */
import { esc } from '../util.js';

export function campo(f, valor, pref = 'f') {
  const id = `${pref}-${f.id}`;
  const v = valor ?? (f.tipo === 'num' ? f.def : (f.def ?? f.opciones?.[0]?.v));
  let ctl;
  if (f.tipo === 'sel') {
    ctl = `<select id="${id}" name="${esc(f.id)}">${f.opciones.map(o => `<option value="${esc(o.v)}"${String(o.v) === String(v) ? ' selected' : ''}>${esc(o.l)}</option>`).join('')}</select>`;
  } else {
    ctl = `<input id="${id}" name="${esc(f.id)}" type="number" inputmode="decimal" min="${f.min ?? 0}" step="${f.step ?? 1}" value="${esc(v)}">`;
  }
  return `<div class="field"><label for="${id}">${esc(f.label)}</label>${ctl}${f.ayuda ? `<span class="hint">${esc(f.ayuda)}</span>` : ''}</div>`;
}

export function leer(cont, campos) {
  const d = {};
  campos.forEach(f => {
    const el = cont.querySelector(`[name="${f.id}"]`);
    if (!el) return;
    d[f.id] = f.tipo === 'num' ? Math.max(f.min ?? 0, +el.value || 0) : el.value;
  });
  return d;
}

export function marcarInvalidos(cont, campos) {
  let ok = true;
  campos.forEach(f => {
    const el = cont.querySelector(`[name="${f.id}"]`);
    const malo = f.tipo === 'num' && (!(+el?.value > 0) || +el.value < (f.min ?? 0));
    el?.closest('.field')?.classList.toggle('invalid', malo);
    if (malo) ok = false;
  });
  return ok;
}
