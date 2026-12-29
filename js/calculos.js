/* Motor de cálculo: funciones puras que convierten los parámetros del formulario
   en una lista de materiales. No tocan la interfaz, así se pueden probar aparte. */
import { producto } from './catalogo.js';

const it = (ref, qty, desc) => {
  const p = producto(ref);
  return { ref, desc: desc || p.desc, qty: Math.max(0, Math.ceil(qty)), unit: p.unit, precio: p.precio };
};
const opts = o => Object.entries(o).map(([v, l]) => ({ v, l }));

/* ================== CABLEADO ESTRUCTURADO ================== */
const LINEAS_CABLE = {
  nk6: {
    nombre: 'NETKEY Cat 6', cat: 'Cat 6 U/UTP', gbps: 1, cable: () => 'NUL6C04BU-FE', jack: 'NK688MBL',
    pp: { 24: 'NKFP24Y', 48: 'NKFP48Y' },
    placas: { '1': ['NK1FIWY', 1, '1 puerto — NK1FIWY'], '2': ['NK2FIWY', 2, '2 puertos — NK2FIWY'], caja: ['NK2BXIW-A', 2, 'Caja superficial 2p — NK2BXIW-A'] },
    pcs: { NK6PC3BUY: '3 pies', NK6PC5BUY: '5 pies', NK6PC7BUY: '7 pies', NK6PC10BUY: '10 pies' }
  },
  pn6: {
    nombre: 'PANNET Cat 6', cat: 'Cat 6 U/UTP', gbps: 1, cable: () => 'PUL6004BU-FE', jack: 'CJ688TGBL',
    pp: { 24: 'CPPL24WBLY', 48: 'CPPL48WBLY' },
    placas: { ej1: ['CFPE1IWY', 1, 'Ejecutiva 1 puerto — CFPE1IWY'], ej2: ['CFPE2IWY', 2, 'Ejecutiva 2 puertos — CFPE2IWY'], pl1: ['CFPL1IWY', 1, 'Plana 1 puerto — CFPL1IWY'], pl2: ['CFPL2IWY', 2, 'Plana 2 puertos — CFPL2IWY'] },
    pcs: { 'UTP28SP0.2MBU': '0,2 m', UTP28SP3BU: '0,9 m', UTP28SP5BU: '1,5 m', UTP28SP7BU: '2,1 m', UTP28SP10BU: '3 m', UTPSP10MBUY: '10 m' }
  },
  pa6a: {
    nombre: 'PANNET Cat 6A', cat: 'Cat 6A U/UTP', gbps: 10, cable: d => d.cableTipo === 'hd' ? 'PUL6AHD04BU-EG' : 'PUL6AV04BU-EG', jack: 'CJ6X88TGBL',
    pp: { 24: 'CPPL24WBLY', 48: 'CPPL48WBLY' },
    placas: { ej1: ['CFPE1IWY', 1, 'Ejecutiva 1 puerto — CFPE1IWY'], ej2: ['CFPE2IWY', 2, 'Ejecutiva 2 puertos — CFPE2IWY'], pl2: ['CFPL2IWY', 2, 'Plana 2 puertos — CFPL2IWY'] },
    pcs: { 'UTP28X0.2MBU': '0,2 m', UTP28X1MBU: '1 m', 'UTP28X1.5MBU': '1,5 m', UTP28X2MBU: '2 m', UTP28X3MBU: '3 m', UTP6AX10MBU: '10 m' }
  },
  sh6a: {
    nombre: 'Cat 6A blindado', cat: 'Cat 6A F/UTP blindado', gbps: 10, cable: () => 'PFL6X04BU-CEG', jack: 'CJS6X88TGY', blindado: true,
    pp: { 24: 'CP24BLY', 48: 'CP48BLY' },
    placas: { ej1: ['CFPE1IWY', 1, 'Ejecutiva 1 puerto — CFPE1IWY'], ej2: ['CFPE2IWY', 2, 'Ejecutiva 2 puertos — CFPE2IWY'], pl2: ['CFPL2IWY', 2, 'Plana 2 puertos — CFPL2IWY'] },
    pcs: { 'STP28X0.2MBU': '0,2 m', STP28X1MBU: '1 m', 'STP28X1.5MBU': '1,5 m', STP28X2MBU: '2 m', STP28X3MBU: '3 m' }
  }
};

/** Patch panels mínimos que cubren los puntos. */
export function elegirPatchPanel(pts) {
  if (pts <= 24) return { size: 24, qty: 1 };
  if (pts <= 48) return { size: 48, qty: 1 };
  if (pts <= 72) return { size: 24, qty: 3 };
  return { size: 48, qty: Math.ceil(pts / 48) };
}

function calcCable(d) {
  const L = LINEAS_CABLE[d.linea];
  const pts = d.pts, [placaRef, porPlaca] = L.placas[d.placa] || Object.values(L.placas)[0];
  const metros = Math.ceil(d.distProm * pts * 1.15);
  const pp = elegirPatchPanel(pts);
  const jacksPlaca = porPlaca === 2 ? pts * 2 : pts;
  const placas = porPlaca === 2 ? Math.ceil(pts / 2) : pts;
  const items = [
    it(L.cable(d), metros / 305, `${producto(L.cable(d)).desc} — ${metros} m (15% de reserva)`),
    it(L.jack, pts, `${producto(L.jack).desc} — lado patch panel`),
    it(L.jack, jacksPlaca, `${producto(L.jack).desc} — lado puesto de trabajo (${porPlaca} por placa)`),
    it(L.pp[pp.size], pp.qty),
    it('SRB19BLY', pp.qty),
    it(placaRef, placas),
    it(d.pc, pts, `${producto(d.pc).desc} — lado rack`),
    it('NCMHF1', pp.qty)
  ];
  if (L.blindado) items.push(it('FPS6X88MTG', Math.max(1, pts * 0.05), `${producto('FPS6X88MTG').desc} (5% de reserva)`));
  return {
    titulo: `Cableado estructurado ${L.nombre} — ${pts} puntos`, slug: L.nombre, items,
    resumenPrevio: `${metros} m de cable (${Math.ceil(metros / 305)} cajas) · ${pp.qty}× patch panel ${pp.size}p · ${pts + jacksPlaca} jacks · ${placas} placas`
  };
}

/* ================== FIBRA ÓPTICA ================== */
const FIBRAS = {
  mm3: { nombre: 'Multimodo OM3', cab: 'FO-CAB-OM3', pig: 'FO-PIG-OM3', pc: 'FO-PC-MM-2M', max10g: 300 },
  mm4: { nombre: 'Multimodo OM4', cab: 'FO-CAB-OM4', pig: 'FO-PIG-OM4', pc: 'FO-PC-MM-2M', max10g: 400 },
  sm: { nombre: 'Monomodo OS2', cab: 'FO-CAB-OS2', pig: 'FO-PIG-OS2', pc: 'FO-PC-SM-2M', max10g: 10000 }
};
function calcFibra(d) {
  const F = FIBRAS[d.tipo], t = d.tramos, h = +d.hilos;
  const metros = Math.ceil(d.distProm * t * 1.12);
  const conn = d.conn === 'lc' ? 'LC/UPC' : 'SC/APC';
  const terminaciones = t * h * 2; // cada hilo se termina en ambos extremos
  const items = [
    it(F.cab, metros, `Cable de fibra ${F.nombre} ${h} hilos LSZH — ${metros} m (12% de reserva)`),
    it(F.pig, terminaciones, `Pigtail ${conn} ${F.nombre} (${h} hilos × 2 extremos × ${t} tramo(s))`),
    it(F.pc, t * 2, `Patch cord dúplex ${F.nombre} ${conn} 2 m`),
    it('FO-BANDEJA', t * 2, `Bandeja / ODF de ${h} puertos`),
    it('FO-KIT-EMP', t)
  ];
  if (d.cert === 'si') {
    items.push(it('FO-FUSION', terminaciones));
    items.push(it('FO-OTDR', t));
  }
  return { titulo: `Fibra óptica ${F.nombre} — ${t} tramo(s)`, slug: F.nombre, items, resumenPrevio: `${metros} m de cable · ${terminaciones} terminaciones` };
}

/* ================== CCTV HIKVISION ================== */
/* Cada grabador declara canales y puertos PoE para validar la capacidad. */
const GRAB = {
  'DS-7604NI-K1/4P': { ch: 4, poe: 4, ip: true }, 'DS-7608NI-K1/8P': { ch: 8, poe: 8, ip: true },
  'DS-7608NI-K2': { ch: 8, poe: 0, ip: true }, 'DS-7616NI-K2/16P': { ch: 16, poe: 16, ip: true },
  'DS-7632NI-K2': { ch: 32, poe: 0, ip: true }, 'DS-7716NI-K4/16P': { ch: 16, poe: 16, ip: true },
  'DS-7732NI-K4': { ch: 32, poe: 0, ip: true }, 'DS-7608NXI-I2/8P/S': { ch: 8, poe: 8, ip: true },
  'DS-7616NXI-I2/16P/S': { ch: 16, poe: 16, ip: true }, 'DS-7716NXI-I4/16P/S': { ch: 16, poe: 16, ip: true },
  'DS-7204HQHI-K1/P': { ch: 4 }, 'DS-7208HQHI-K2/P': { ch: 8 }, 'DS-7216HQHI-K2/P': { ch: 16 },
  'DS-7204HUHI-K1/P': { ch: 4 }, 'DS-7208HUHI-K2/P': { ch: 8 }, 'DS-7304HQHI-K4': { ch: 4 },
  'DS-7316HQHI-K4': { ch: 16 }, 'iDS-7204HQHI-M1': { ch: 4 }, 'iDS-7208HQHI-M1': { ch: 8 }
};
const CAMS_IP = new Set(['DS-2CD2143G2-I', 'DS-2CD2T47G2-L', 'DS-2CD2T85G1-I8', 'DS-2CD2347G2-LU', 'DS-2CD2143G2-IU', 'DS-2CD2T47G2-28', 'DS-2DE4425IWG-E', 'DS-2CD2085G1-I']);
const RES = ref => /85G1|U7T/.test(ref) ? '8 MP (4K)' : /H8T|2143|T47|2347|4425/.test(ref) ? (/H8T/.test(ref) ? '5 MP' : '4 MP') : '2 MP (1080p)';

const LINEAS_CCTV = {
  ip: { nombre: 'IP PoE', cams: ['DS-2CD2143G2-I', 'DS-2CD2T47G2-L', 'DS-2CD2T85G1-I8', 'DS-2CD2347G2-LU', 'DS-2CD2143G2-IU', 'DS-2CD2T47G2-28', 'DS-2DE4425IWG-E', 'DS-2CD2085G1-I'],
    grab: ['DS-7604NI-K1/4P', 'DS-7608NI-K1/8P', 'DS-7616NI-K2/16P', 'DS-7632NI-K2', 'DS-7716NI-K4/16P', 'DS-7732NI-K4'], ups: true, cam: 8 },
  ahd: { nombre: 'TurboHD', cams: ['DS-2CE16D8T-IT3F', 'DS-2CE16D8T-IT5F', 'DS-2CE16H8T-IT3F', 'DS-2CE16U7T-IT3F', 'DS-2CE56D8T-IT3F', 'DS-2CE76H8T-ITMF', 'DS-2CE57H8T-VPITF', 'DS-2CE16D8T-IT3ZF'],
    grab: ['DS-7204HQHI-K1/P', 'DS-7208HQHI-K2/P', 'DS-7216HQHI-K2/P', 'DS-7204HUHI-K1/P', 'DS-7208HUHI-K2/P', 'DS-7304HQHI-K4', 'DS-7316HQHI-K4'], fuente: true, cam: 8 },
  colorvu: { nombre: 'ColorVu', cams: ['DS-2CE10DFT-F28', 'DS-2CE12DFT-F', 'DS-2CE56D8T-VPITF', 'DS-2CD2T47G2-L', 'DS-2CD2347G2-LU', 'DS-2CE10DF0T-F'],
    grab: ['DS-7208HQHI-K2/P', 'DS-7216HQHI-K2/P', 'DS-7608NI-K2', 'DS-7616NI-K2/16P'], fuente: true, cam: 6 },
  acusense: { nombre: 'AcuSense', cams: ['DS-2CD2143G2-I', 'DS-2CD2T47G2-28', 'DS-2CD2143G2-IU', 'DS-2CD2T85G1-I8'],
    grab: ['DS-7608NXI-I2/8P/S', 'DS-7616NXI-I2/16P/S', 'DS-7716NXI-I4/16P/S', 'iDS-7204HQHI-M1', 'iDS-7208HQHI-M1'], ups: true, cam: 8 }
};
export const esCamIP = ref => CAMS_IP.has(ref);
/** Grabador más pequeño de la línea con canales suficientes y tecnología compatible. */
export function grabadorSugerido(linea, cams, modelo) {
  const ip = esCamIP(modelo);
  const lista = LINEAS_CCTV[linea].grab.filter(r => (GRAB[r].ip === true) === ip);
  const cand = lista.filter(r => GRAB[r].ch >= cams).sort((a, b) => GRAB[a].ch - GRAB[b].ch || producto(a).precio - producto(b).precio);
  return cand[0] || lista.sort((a, b) => GRAB[b].ch - GRAB[a].ch)[0] || 'no';
}
export const infoGrabador = ref => GRAB[ref];

function calcCCTV(d) {
  const L = LINEAS_CCTV[d.linea], n = d.cam;
  const ip = esCamIP(d.modelo);
  const metros = Math.ceil(d.distProm * n * 1.12);
  const items = [
    it(d.modelo, n),
    ip ? it('UTP-C5E-PoE', metros, `Cable UTP Cat 5e para PoE — ${metros} m (12% de reserva)`)
      : it('COAX-RG59', metros, `Cable coaxial RG-59 con alimentación — ${metros} m (12% de reserva)`),
    it('DS-1280ZJ-DM18', n),
    ip ? it('PC-RJ45-C5E', n * 2) : it('BNC-COMP', n * 2)
  ];
  if (!ip && d.fuente === 'si') items.push(it('PSU-12V-10A', Math.ceil(n / 4), `Fuente regulada 12 VDC 10 A (1 cada 4 cámaras)`));
  if (d.grabador !== 'no') items.push(it(d.grabador, 1));
  if (+d.hdd > 0) items.push(it(`HDD-${d.hdd}TB`, 1));
  if (+d.ups > 0) items.push(it(d.ups === '1' ? 'UPS-500VA' : 'UPS-1000VA', 1));
  return { titulo: `CCTV Hikvision ${L.nombre} — ${n} cámara(s)`, slug: `Hikvision ${L.nombre}`, items, resumenPrevio: `${n} cámaras ${RES(d.modelo)} · ${metros} m de cable ${ip ? 'UTP' : 'coaxial'}` };
}

/* ================== DEFINICIÓN DE FORMULARIOS ================== */
/* La interfaz se construye a partir de estas definiciones. */
const camposComunesCable = l => [
  { id: 'pts', label: 'Puntos de red', tipo: 'num', def: 24, min: 1, ayuda: 'Total de salidas a instalar' },
  { id: 'distProm', label: 'Distancia promedio (m)', tipo: 'num', def: l === 'nk6' || l === 'pn6' ? 30 : 35, min: 1, ayuda: 'Para calcular metros de cable' },
  { id: 'distMax', label: 'Punto más lejano (m)', tipo: 'num', def: l === 'nk6' || l === 'pn6' ? 45 : 50, min: 1, ayuda: 'Para validar el límite de 90 m' },
  { id: 'placa', label: 'Placa de pared', tipo: 'sel', opciones: Object.entries(LINEAS_CABLE[l].placas).map(([v, p]) => ({ v, l: p[2] })) },
  { id: 'pc', label: 'Patch cord (lado rack)', tipo: 'sel', opciones: Object.entries(LINEAS_CABLE[l].pcs).map(([v, t]) => ({ v, l: `${t} — ${v}` })) },
  ...(l === 'pa6a' ? [{ id: 'cableTipo', label: 'Tipo de cable', tipo: 'sel', opciones: opts({ vm: 'VariMatrix — PUL6AV04BU-EG', hd: 'Diámetro reducido — PUL6AHD04BU-EG' }) }] : [])
];
const camposCCTV = l => {
  const L = LINEAS_CCTV[l];
  return [
    { id: 'cam', label: 'Número de cámaras', tipo: 'num', def: L.cam, min: 1 },
    { id: 'distProm', label: 'Distancia promedio (m)', tipo: 'num', def: 25, min: 1 },
    { id: 'distMax', label: 'Cámara más lejana (m)', tipo: 'num', def: 40, min: 1 },
    { id: 'modelo', label: 'Modelo de cámara', tipo: 'sel', opciones: L.cams.map(r => ({ v: r, l: `${r} — ${producto(r).desc.replace(/^Cámara /, '')}` })) },
    { id: 'grabador', label: 'Grabador', tipo: 'sel', auto: d => grabadorSugerido(l, d.cam, d.modelo), opciones: [...L.grab.map(r => ({ v: r, l: `${r} — ${producto(r).desc}` })), { v: 'no', l: 'No incluir grabador' }] },
    { id: 'hdd', label: 'Disco duro', tipo: 'sel', opciones: opts({ 0: 'No incluir', 1: '1 TB', 2: '2 TB', 4: '4 TB', 8: '8 TB' }), def: '2' },
    ...(L.ups ? [{ id: 'ups', label: 'UPS', tipo: 'sel', opciones: opts({ 0: 'No incluir', 1: 'UPS 500 VA', 2: 'UPS 1000 VA' }) }] : []),
    ...(L.fuente ? [{ id: 'fuente', label: 'Fuente 12 V (cámaras análogas)', tipo: 'sel', opciones: opts({ si: 'Incluir', no: 'No (alimentación PoC del DVR)' }) }] : [])
  ];
};

export const SOLUCIONES = {
  cable: {
    nombre: 'Cableado estructurado', icono: 'cable', desc: 'Panduit Cat 6 / Cat 6A, UTP y blindado',
    lineas: Object.fromEntries(Object.entries(LINEAS_CABLE).map(([k, L]) => [k, { nombre: L.nombre, campos: camposComunesCable(k) }])),
    calcular: calcCable, mgDef: 25
  },
  fibra: {
    nombre: 'Fibra óptica', icono: 'fiber', desc: 'Monomodo OS2, multimodo OM3 / OM4',
    lineas: {
      fo: {
        nombre: 'Backbone de fibra', campos: [
          { id: 'tramos', label: 'Tramos / enlaces', tipo: 'num', def: 3, min: 1 },
          { id: 'distProm', label: 'Distancia promedio por tramo (m)', tipo: 'num', def: 200, min: 1 },
          { id: 'distMax', label: 'Tramo más largo (m)', tipo: 'num', def: 220, min: 1 },
          { id: 'tipo', label: 'Tipo de fibra', tipo: 'sel', opciones: opts({ mm3: 'Multimodo OM3 (10G hasta 300 m)', mm4: 'Multimodo OM4 (10G hasta 400 m)', sm: 'Monomodo OS2 (10G hasta 10 km)' }) },
          { id: 'hilos', label: 'Hilos por tramo', tipo: 'sel', opciones: opts({ 6: '6 hilos', 12: '12 hilos', 24: '24 hilos' }), def: '12' },
          { id: 'conn', label: 'Conector', tipo: 'sel', opciones: opts({ sc: 'SC/APC', lc: 'LC/UPC (alta densidad)' }) },
          { id: 'cert', label: 'Fusión y certificación OTDR', tipo: 'sel', opciones: opts({ si: 'Incluir', no: 'No incluir' }) }
        ]
      }
    },
    calcular: calcFibra, mgDef: 25
  },
  cctv: {
    nombre: 'Videovigilancia CCTV', icono: 'camera', desc: 'Hikvision IP PoE, TurboHD, ColorVu y AcuSense',
    lineas: Object.fromEntries(Object.entries(LINEAS_CCTV).map(([k, L]) => [k, { nombre: L.nombre, campos: camposCCTV(k) }])),
    calcular: calcCCTV, mgDef: 25
  }
};

export function calcular(sol, linea, datos) {
  const r = SOLUCIONES[sol].calcular({ ...datos, linea });
  r.items = r.items.filter(i => i.qty > 0);
  return r;
}

/* ================== VALIDACIÓN TÉCNICA ================== */
export function validar(sol, linea, d) {
  const a = [];
  const err = (t, m) => a.push({ nivel: 'error', titulo: t, msg: m });
  const warn = (t, m) => a.push({ nivel: 'warn', titulo: t, msg: m });
  const ok = (t, m) => a.push({ nivel: 'ok', titulo: t, msg: m });
  if (+d.distMax < +d.distProm) warn('La distancia máxima es menor que el promedio', 'Revisa los datos: el punto más lejano no puede estar más cerca que el promedio.');

  if (sol === 'cable') {
    const max = +d.distMax;
    if (max > 90) err(`Enlace permanente de ${max} m: supera los 90 m`, 'ANSI/TIA-568 limita el enlace horizontal de cobre a 90 m (100 m de canal con patch cords). Agrega un cuarto de telecomunicaciones intermedio o usa fibra para esos puntos.');
    else if (max > 80) warn(`El punto más lejano (${max} m) está cerca del límite de 90 m`, `Quedan ${90 - max} m de margen. Mide la ruta real, incluyendo bajantes y recorridos en bandeja.`);
    else ok('Distancias dentro de la norma', `El punto más lejano está a ${max} m (límite 90 m).`);
    if (+d.pts > 96) warn('Proyecto grande', 'Con más de 96 puntos considera dividir en varios cuartos de telecomunicaciones.');
  }
  if (sol === 'fibra') {
    const F = FIBRAS[d.tipo], max = +d.distMax;
    if (max > F.max10g) err(`${F.nombre} no alcanza ${max} m a 10 Gbps`, `El alcance de 10GBASE-SR en ${F.nombre} es de ${F.max10g} m. ${d.tipo === 'mm3' ? 'Usa OM4 (400 m) o monomodo OS2.' : 'Usa monomodo OS2.'}`);
    else if (max > F.max10g * 0.8 && d.tipo !== 'sm') warn(`Tramo de ${max} m cerca del límite de ${F.nombre}`, `Usas el ${Math.round(max / F.max10g * 100)}% del alcance a 10 Gbps. Considera una fibra de mayor categoría.`);
    else ok('Distancias dentro del alcance', `${F.nombre}: tramo más largo de ${max} m.`);
  }
  if (sol === 'cctv') {
    const ip = esCamIP(d.modelo), g = GRAB[d.grabador], max = +d.distMax, n = +d.cam;
    if (ip && max > 100) err(`Cámara a ${max} m: supera los 100 m de Ethernet`, 'IEEE 802.3 limita el canal PoE a 100 m. Usa un switch PoE intermedio o fibra con conversor de medios.');
    else if (!ip && max > 400) warn(`Cámara a ${max} m por coaxial`, 'A más de 400 m el RG-59 puede degradar la señal HD. Considera cable de mejor calidad o un amplificador.');
    if (g) {
      if (g.ip !== undefined && !ip) err('Grabador incompatible', `El ${d.grabador} es un NVR (cámaras IP), pero la cámara elegida es análoga TurboHD. Elige un DVR.`);
      else if (g.ip === undefined && ip) err('Grabador incompatible', `El ${d.grabador} es un DVR (cámaras análogas), pero la cámara elegida es IP. Elige un NVR.`);
      if (n > g.ch) err(`El grabador tiene ${g.ch} canales para ${n} cámaras`, 'Elige un grabador con más canales o agrega un segundo equipo.');
      else if (ip && g.poe !== undefined && n > g.poe) warn(`${n} cámaras y ${g.poe} puertos PoE en el NVR`, `Necesitas un switch PoE para ${n - g.poe} cámara(s). Lo puedes agregar desde las sugerencias de equipos activos.`);
    }
    if (d.grabador !== 'no' && +d.hdd === 0) warn('Sin disco duro', 'El grabador no almacenará video sin disco duro.');
    if (!a.some(x => x.nivel !== 'ok')) ok('Configuración compatible', `${n} cámaras, grabador y distancias dentro de los límites.`);
  }
  return a;
}

/* ================== RESUMEN EJECUTIVO ================== */
export function resumenEjecutivo(sol, linea, d) {
  if (sol === 'cable') {
    const L = LINEAS_CABLE[linea];
    return `Se propone una red de cableado estructurado ${L.cat} marca Panduit (${L.nombre}) conforme a la norma ANSI/TIA-568, con capacidad de transmisión de hasta ${L.gbps} Gbps${L.blindado ? ' y blindaje F/UTP para entornos con interferencia electromagnética' : ''}. La solución contempla ${d.pts} puntos de red con una distancia promedio de ${d.distProm} m al rack, incluyendo patch panels, organización y patch cords.\n\nLa infraestructura soporta las necesidades actuales y el crecimiento de la organización. Se recomienda certificar cada punto al finalizar la instalación.`;
  }
  if (sol === 'fibra') {
    const F = FIBRAS[d.tipo];
    return `Se propone un backbone de fibra óptica ${F.nombre} de ${d.hilos} hilos en ${d.tramos} tramo(s) con distancia promedio de ${d.distProm} m, inmune a interferencias electromagnéticas.\n\n${d.cert === 'si' ? 'Incluye fusión de hilos y certificación OTDR con informe técnico por tramo.' : 'No incluye fusión ni certificación OTDR.'}`;
  }
  if (sol === 'cctv') {
    const ip = esCamIP(d.modelo);
    return `Se propone un sistema de videovigilancia Hikvision con ${d.cam} cámara(s) de ${RES(d.modelo)} en tecnología ${ip ? 'IP sobre red PoE, sin cableado de alimentación independiente' : 'análoga HD (TurboHD) sobre cable coaxial'}.\n\nEl sistema permite monitoreo en tiempo real desde dispositivos móviles${d.grabador !== 'no' ? ' y grabación local continua' : ''}.`;
  }
  return '';
}

/* ================== EQUIPOS ACTIVOS RUIJIE ================== */
export function sugerirRuijie(pts) {
  const s = [];
  const sw = pts > 24 ? 'RG-S1910-48GT4SFP-P-E' : 'RG-S1910-24GT4SFP-P-E';
  s.push({ ...it(sw, Math.ceil(pts / (pts > 24 ? 48 : 24))), motivo: `Conecta los ${pts} puntos con PoE` });
  if (pts > 48) s.push({ ...it('RG-S5010-24GT4XS-P-H', 1), motivo: 'Switch core para el backbone (más de 48 puntos)' });
  s.push({ ...it(pts <= 50 ? 'RG-NBR3000PE' : pts <= 150 ? 'RG-NBR6120-E' : 'RG-EG3230', 1), motivo: 'Gateway: VPN y control de ancho de banda' });
  s.push({ ...it(pts > 30 ? 'RG-AP840-I' : 'RG-AP180', Math.max(1, Math.ceil(pts / 9))), motivo: 'Cobertura WiFi 6: 1 AP cada ~9 puntos' });
  return s;
}

/* ================== INFRAESTRUCTURA ================== */
const CANAL_H = { canaleta: ['CAN-PVC-4025', 2], canaleta60: ['CAN-PVC-6040', 2], emt: ['EMT-3/4-3M', 3], pvc: ['PVC-3/4-3M', 3], bandeja: ['BAND-100-3M', 3] };
const CANAL_V = { emt1: 'EMT-1-3M', emt1_5: 'EMT-1.5-3M', pvc1: 'PVC-1-3M', bandeja_v: 'BAND-150-3M' };
const RACKS = { pared6u: 'RACK-PARED-6U', pared12u: 'RACK-PARED-12U', pared18u: 'RACK-PARED-18U', piso12u: 'RACK-PISO-12U', piso24u: 'RACK-PISO-24U', gab12u: 'GAB-CERR-12U', gab24u: 'GAB-CERR-24U' };
const CAJA_SAL = { sal1: 'CAJA-SAL-1S', sal2: 'CAJA-SAL-2S', est: 'CAJA-OCT', cajapvc: 'CAJA-PVC-10' };
const CAJA_PASO = { '10x10': 'PASO-10x10', '15x15': 'PASO-15x15', empalme: 'PASO-EMP' };
const optRack = { pared6u: 'Rack de pared 6U', pared12u: 'Rack de pared 12U', pared18u: 'Rack de pared 18U', piso12u: 'Rack de piso 12U', piso24u: 'Rack de piso 24U', gab12u: 'Gabinete cerrado 12U', gab24u: 'Gabinete cerrado 24U', no: 'No incluir rack' };

export const INFRA = {
  cable: {
    campos: [
      { id: 'pisos', label: 'Pisos / niveles', tipo: 'num', def: 2, min: 1 },
      { id: 'ptsPiso', label: 'Puntos por piso', tipo: 'num', def: 8, min: 1, auto: d => Math.ceil(d.pts / 2) },
      { id: 'altura', label: 'Altura por piso (m)', tipo: 'num', def: 3, min: 2 },
      { id: 'canalH', label: 'Canalización horizontal', tipo: 'sel', opciones: opts({ canaleta: 'Canaleta PVC 40×25', canaleta60: 'Canaleta PVC 60×40', emt: 'Tubería EMT 3/4"', pvc: 'Tubería PVC 3/4"', bandeja: 'Bandeja 100 mm' }) },
      { id: 'canalV', label: 'Canalización vertical', tipo: 'sel', opciones: opts({ emt1: 'Tubería EMT 1"', emt1_5: 'Tubería EMT 1½"', pvc1: 'Tubería PVC 1"', bandeja_v: 'Bandeja vertical 150 mm' }) },
      { id: 'rack', label: 'Rack / gabinete', tipo: 'sel', opciones: opts(optRack), def: 'pared12u' },
      { id: 'cajaSal', label: 'Caja de salida', tipo: 'sel', opciones: opts({ sal1: '1 servicio', sal2: '2 servicios', est: 'Octogonal (techo)', cajapvc: 'PVC 10×10' }) },
      { id: 'cajaPaso', label: 'Cajas de paso', tipo: 'sel', opciones: opts({ '10x10': '10×10 cm', '15x15': '15×15 cm', empalme: 'Empalme rectangular', no: 'No incluir' }) }
    ],
    calcular(d) {
      const pts = d.pisos * d.ptsPiso, items = [];
      const mH = Math.ceil(pts * 8 * 1.2);
      const [hRef, largo] = CANAL_H[d.canalH];
      items.push(it(hRef, mH / largo, `${producto(hRef).desc} — ${mH} m horizontales`));
      const mV = Math.ceil((d.pisos - 1) * d.altura * 1.25);
      if (d.pisos > 1) items.push(it(CANAL_V[d.canalV], mV / 3, `${producto(CANAL_V[d.canalV]).desc} — ${mV} m verticales`));
      const curvas = pts * 0.3, uniones = Math.ceil(mH / largo) / 2;
      if (d.canalH === 'emt') items.push(it('CURV-EMT-3/4', curvas), it('UNION-EMT', uniones));
      if (d.canalH === 'pvc') items.push(it('CURV-PVC-3/4', curvas), it('UNION-PVC', uniones));
      if (d.canalH.startsWith('canaleta')) items.push(it('CURV-CAN', curvas));
      if (d.pisos > 1 && d.canalV.startsWith('emt')) items.push(it('CURV-EMT-1', (d.pisos - 1) * 2));
      items.push(it(CAJA_SAL[d.cajaSal], pts, `${producto(CAJA_SAL[d.cajaSal]).desc} (1 por punto)`));
      if (d.cajaPaso !== 'no') items.push(it(CAJA_PASO[d.cajaPaso], Math.ceil(mH / 15) + (d.pisos - 1), `${producto(CAJA_PASO[d.cajaPaso]).desc} (1 cada 15 m)`));
      agregarRack(items, d.rack, pts, true);
      return items;
    }
  },
  fibra: {
    campos: [
      { id: 'pisos', label: 'Pisos que atraviesa', tipo: 'num', def: 2, min: 1 },
      { id: 'odf', label: 'Puntos de distribución (ODF)', tipo: 'num', def: 4, min: 1 },
      { id: 'canal', label: 'Canalización', tipo: 'sel', opciones: opts({ bandeja_v: 'Bandeja 150 mm (recomendado)', emt1: 'Tubería EMT 1"', emt1_5: 'Tubería EMT 1½"', pvc1: 'Tubería PVC 1"' }) },
      { id: 'rack', label: 'Rack / gabinete', tipo: 'sel', opciones: opts(optRack), def: 'pared12u' }
    ],
    calcular(d, base) {
      const items = [], m = Math.ceil(base.tramos * base.distProm * 1.15);
      items.push(it(CANAL_V[d.canal], m / 3, `${producto(CANAL_V[d.canal]).desc} — ${m} m`));
      if (d.canal === 'bandeja_v') {
        const mE = Math.ceil(m * 0.2);
        items.push(it('EMT-1-3M', mE / 3, `Tubería EMT 1" para cruces expuestos — ${mE} m`), it('CURV-EMT-1', base.tramos * 2));
        items.push(it('ABRAZ-BAND', m / 0.6, 'Abrazadera de fijación para bandeja (cada 60 cm)'));
      }
      items.push(it('LABEL-FO', base.hilos * base.tramos * 2));
      items.push(it('CAJA-EMPALME-FO', Math.max(d.odf, base.tramos * 2)));
      if (d.pisos > 1) items.push(it('MANGA-SELLANTE', d.pisos - 1));
      agregarRack(items, d.rack, 0, false);
      return items;
    }
  },
  cctv: {
    campos: [
      { id: 'pisos', label: 'Pisos', tipo: 'num', def: 1, min: 1 },
      { id: 'canalH', label: 'Canalización', tipo: 'sel', opciones: opts({ canaleta: 'Canaleta interior + EMT exterior', canaleta60: 'Canaleta 60×40 + EMT exterior', emt: 'Solo tubería EMT 3/4"' }) },
      { id: 'cajaPaso', label: 'Cajas de paso', tipo: 'sel', opciones: opts({ '10x10': '10×10 cm', '15x15': '15×15 cm', no: 'No incluir' }) },
      { id: 'rack', label: 'Gabinete para el grabador', tipo: 'sel', opciones: opts({ gab12u: 'Gabinete cerrado 12U', gab24u: 'Gabinete cerrado 24U', pared12u: 'Rack de pared 12U', no: 'No incluir' }) }
    ],
    calcular(d, base) {
      const n = base.cam, items = [], m = Math.ceil(n * base.distProm * 1.15);
      const soloEMT = d.canalH === 'emt';
      const mCan = soloEMT ? 0 : Math.ceil(m * 0.7), mEMT = soloEMT ? m : Math.ceil(m * 0.3);
      if (mCan) items.push(it(CANAL_H[d.canalH][0], mCan / 2, `${producto(CANAL_H[d.canalH][0]).desc} — ${mCan} m interiores`), it('CURV-CAN', mCan / 2 * 0.4));
      items.push(it('EMT-3/4-3M', mEMT / 3, `Tubería EMT 3/4" exteriores y fachadas — ${mEMT} m`), it('CURV-EMT-3/4', n * 1.5));
      if (d.pisos > 1) items.push(it('EMT-1-3M', (d.pisos - 1) * 3.5 / 3, `Tubería EMT 1" para cruces entre ${d.pisos} pisos`));
      if (d.cajaPaso !== 'no') items.push(it(CAJA_PASO[d.cajaPaso], n + Math.ceil(m / 15), `${producto(CAJA_PASO[d.cajaPaso]).desc} (1 por cámara + 1 cada 15 m)`));
      items.push(it('TACOS-TORNILLOS', m / 0.5), it('SELLANTE-PARED', n / 4));
      agregarRack(items, d.rack, 0, false);
      return items;
    }
  }
};
function agregarRack(items, rack, pts, completo) {
  if (rack === 'no') return;
  items.push(it(RACKS[rack], 1), it('REGL-TOMAC-8', 1), it('BARRA-TIERRA', 1));
  if (completo) {
    items.push(it('PASAC-1U', Math.max(1, pts / 24)), it('BAND-ACC-1U', 1));
    if (/^(gab|piso)/.test(rack)) items.push(it('VENT-RACK-1U', 1));
  }
}
export function calcularInfra(sol, d, base) {
  return INFRA[sol].calcular(d, base).filter(i => i.qty > 0).map(i => ({ ...i, grupo: 'Infraestructura' }));
}
