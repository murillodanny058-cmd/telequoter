/* Catálogo base de productos (precios de referencia en COP, sin IVA).
   Los precios que el administrador guarde en Firestore (colección "referencias")
   reemplazan a estos automáticamente al cotizar, buscando por el código de referencia. */

const L = (categoria, subcat, filas) =>
  filas.map(([ref, desc, precio, unit = 'und']) => ({ ref, desc, precio, unit, categoria, subcat }));

export const BASE = [
  /* ===== PANDUIT — NETKEY Cat 6 ===== */
  ...L('panduit', 'cable', [['NUL6C04BU-FE', 'Cable Cat 6 U/UTP NETKEY LSZH 24AWG (caja 305 m)', 385000, 'caja']]),
  ...L('panduit', 'jack', [['NK688MBL', 'Jack RJ45 Cat 6 NETKEY Keystone', 32000]]),
  ...L('panduit', 'panel', [
    ['NKFP24Y', 'Patch panel 1RU 24 puertos Keystone NETKEY', 245000],
    ['NKFP48Y', 'Patch panel 2RU 48 puertos Keystone NETKEY', 395000]]),
  ...L('panduit', 'placa', [
    ['NK1FIWY', 'Placa de pared NETKEY 1 puerto', 7500],
    ['NK2FIWY', 'Placa de pared NETKEY 2 puertos', 9500],
    ['NK2BXIW-A', 'Caja superficial NETKEY 2 puertos', 22000]]),
  ...L('panduit', 'patchcord', [
    ['NK6PC3BUY', 'Patch cord Cat 6 NETKEY 3 pies', 14000],
    ['NK6PC5BUY', 'Patch cord Cat 6 NETKEY 5 pies', 16000],
    ['NK6PC7BUY', 'Patch cord Cat 6 NETKEY 7 pies', 18000],
    ['NK6PC10BUY', 'Patch cord Cat 6 NETKEY 10 pies', 22000]]),
  /* ===== PANDUIT — PANNET Cat 6 / 6A / Blindado ===== */
  ...L('panduit', 'cable', [
    ['PUL6004BU-FE', 'Cable Cat 6 U/UTP PANNET LSZH 23AWG (caja 305 m)', 395000, 'caja'],
    ['PUL6AV04BU-EG', 'Cable Cat 6A U/UTP VariMatrix LSZH (caja 305 m)', 620000, 'caja'],
    ['PUL6AHD04BU-EG', 'Cable Cat 6A U/UTP diámetro reducido LSZH (caja 305 m)', 620000, 'caja'],
    ['PFL6X04BU-CEG', 'Cable Cat 6A F/UTP blindado LSZH 23AWG (caja 305 m)', 780000, 'caja']]),
  ...L('panduit', 'jack', [
    ['CJ688TGBL', 'Jack RJ45 Cat 6 Mini-Com PANNET', 28000],
    ['CJ6X88TGBL', 'Jack RJ45 Cat 6A UTP Mini-Com', 52000],
    ['CJS6X88TGY', 'Jack RJ45 Cat 6A blindado Mini-Com', 30000],
    ['FPS6X88MTG', 'Plug RJ45 Cat 6A blindado para campo', 35000]]),
  ...L('panduit', 'panel', [
    ['CPPL24WBLY', 'Patch panel modular 24 puertos Mini-Com', 265000],
    ['CPPL48WBLY', 'Patch panel modular 48 puertos Mini-Com', 430000],
    ['CP24BLY', 'Patch panel blindado 24 puertos', 420000],
    ['CP48BLY', 'Patch panel blindado 48 puertos', 720000]]),
  ...L('panduit', 'placa', [
    ['CFPE1IWY', 'Placa Mini-Com ejecutiva 1 puerto', 8500],
    ['CFPE2IWY', 'Placa Mini-Com ejecutiva 2 puertos', 11000],
    ['CFPL1IWY', 'Placa Mini-Com plana 1 puerto', 6500],
    ['CFPL2IWY', 'Placa Mini-Com plana 2 puertos', 8000]]),
  ...L('panduit', 'patchcord', [
    ['UTP28SP0.2MBU', 'Patch cord Cat 6 28AWG LSZH 0,2 m', 8000],
    ['UTP28SP3BU', 'Patch cord Cat 6 28AWG LSZH 0,9 m', 12000],
    ['UTP28SP5BU', 'Patch cord Cat 6 28AWG LSZH 1,5 m', 14000],
    ['UTP28SP7BU', 'Patch cord Cat 6 28AWG LSZH 2,1 m', 16000],
    ['UTP28SP10BU', 'Patch cord Cat 6 28AWG LSZH 3 m', 19000],
    ['UTPSP10MBUY', 'Patch cord Cat 6 LSZH 10 m', 38000],
    ['UTP28X0.2MBU', 'Patch cord Cat 6A 28AWG LSZH 0,2 m', 14000],
    ['UTP28X1MBU', 'Patch cord Cat 6A 28AWG LSZH 1 m', 18000],
    ['UTP28X1.5MBU', 'Patch cord Cat 6A 28AWG LSZH 1,5 m', 20000],
    ['UTP28X2MBU', 'Patch cord Cat 6A 28AWG LSZH 2 m', 22000],
    ['UTP28X3MBU', 'Patch cord Cat 6A 28AWG LSZH 3 m', 26000],
    ['UTP6AX10MBU', 'Patch cord Cat 6A LSZH 10 m', 55000],
    ['STP28X0.2MBU', 'Patch cord Cat 6A blindado 0,2 m', 22000],
    ['STP28X1MBU', 'Patch cord Cat 6A blindado 1 m', 28000],
    ['STP28X1.5MBU', 'Patch cord Cat 6A blindado 1,5 m', 32000],
    ['STP28X2MBU', 'Patch cord Cat 6A blindado 2 m', 36000],
    ['STP28X3MBU', 'Patch cord Cat 6A blindado 3 m', 42000]]),
  ...L('panduit', 'accesorio', [
    ['SRB19BLY', 'Barra de alivio de tensión 19"', 28000],
    ['NCMHF1', 'Organizador horizontal 1RU frontal', 95000]]),

  /* ===== FIBRA ÓPTICA ===== */
  ...L('fibra', 'fibra', [
    ['FO-CAB-OM3', 'Cable de fibra óptica multimodo OM3 LSZH', 3200, 'm'],
    ['FO-CAB-OM4', 'Cable de fibra óptica multimodo OM4 LSZH', 4500, 'm'],
    ['FO-CAB-OS2', 'Cable de fibra óptica monomodo OS2 LSZH', 2800, 'm'],
    ['FO-PIG-OM3', 'Pigtail / conector OM3', 38000],
    ['FO-PIG-OM4', 'Pigtail / conector OM4', 45000],
    ['FO-PIG-OS2', 'Pigtail / conector OS2', 32000],
    ['FO-PC-MM-2M', 'Patch cord dúplex multimodo 2 m', 42000],
    ['FO-PC-SM-2M', 'Patch cord dúplex monomodo 2 m', 38000],
    ['FO-BANDEJA', 'Bandeja / ODF de distribución de fibra', 85000],
    ['FO-KIT-EMP', 'Kit de empalme: manga y protección', 45000, 'tramo']]),
  ...L('fibra', 'mano_obra', [
    ['FO-FUSION', 'Fusión de hilo de fibra', 18000, 'fusión'],
    ['FO-OTDR', 'Certificación OTDR con informe por tramo', 280000, 'tramo']]),

  /* ===== HIKVISION ===== */
  ...L('hikvision', 'camara', [
    ['DS-2CD2143G2-I', 'Cámara IP domo AcuSense 4MP IR 40 m', 320000],
    ['DS-2CD2T47G2-L', 'Cámara IP bullet ColorVu 4MP IR 60 m', 380000],
    ['DS-2CD2T85G1-I8', 'Cámara IP bullet 8MP 4K IR 80 m', 520000],
    ['DS-2CD2347G2-LU', 'Cámara IP domo ColorVu 4MP luz blanca', 360000],
    ['DS-2CD2143G2-IU', 'Cámara IP domo AcuSense 4MP con micrófono', 345000],
    ['DS-2CD2T47G2-28', 'Cámara IP bullet AcuSense 4MP IR 60 m', 350000],
    ['DS-2DE4425IWG-E', 'Cámara IP PTZ 4MP zoom óptico 25x IR 100 m', 2800000],
    ['DS-2CD2085G1-I', 'Cámara IP domo 8MP 4K IR 30 m', 480000],
    ['DS-2CE16D8T-IT3F', 'Cámara TurboHD bullet 2MP IR 60 m 4 en 1', 185000],
    ['DS-2CE16D8T-IT5F', 'Cámara TurboHD bullet 2MP IR 80 m 4 en 1', 210000],
    ['DS-2CE16H8T-IT3F', 'Cámara TurboHD bullet 5MP IR 60 m 4 en 1', 265000],
    ['DS-2CE16U7T-IT3F', 'Cámara TurboHD bullet 4K 8MP IR 60 m', 380000],
    ['DS-2CE56D8T-IT3F', 'Cámara TurboHD turret 2MP IR 60 m', 175000],
    ['DS-2CE76H8T-ITMF', 'Cámara TurboHD turret 5MP IR 30 m', 245000],
    ['DS-2CE57H8T-VPITF', 'Cámara TurboHD mini domo 5MP IK10', 255000],
    ['DS-2CE16D8T-IT3ZF', 'Cámara TurboHD bullet 2MP varifocal motorizada', 320000],
    ['DS-2CE10DFT-F28', 'Cámara ColorVu bullet 2MP color 24 h', 195000],
    ['DS-2CE12DFT-F', 'Cámara ColorVu bullet 2MP con audio', 215000],
    ['DS-2CE56D8T-VPITF', 'Cámara ColorVu mini domo 2MP IK10', 205000],
    ['DS-2CE10DF0T-F', 'Cámara ColorVu bullet 2MP económica', 165000]]),
  ...L('hikvision', 'nvr', [
    ['DS-7604NI-K1/4P', 'NVR 4 canales, 4 PoE, 8MP', 680000],
    ['DS-7608NI-K1/8P', 'NVR 8 canales, 8 PoE, 8MP', 980000],
    ['DS-7608NI-K2', 'NVR 8 canales IP, 2 HDD', 900000],
    ['DS-7616NI-K2/16P', 'NVR 16 canales, 16 PoE, 2 HDD', 1650000],
    ['DS-7632NI-K2', 'NVR 32 canales sin PoE, 2 HDD', 1480000],
    ['DS-7716NI-K4/16P', 'NVR 16 canales, 16 PoE, 4 HDD', 2200000],
    ['DS-7732NI-K4', 'NVR 32 canales sin PoE, 4 HDD', 2850000],
    ['DS-7608NXI-I2/8P/S', 'NVR AcuSense 8 canales, 8 PoE, 12MP', 1850000],
    ['DS-7616NXI-I2/16P/S', 'NVR AcuSense 16 canales, 16 PoE, 12MP', 2600000],
    ['DS-7716NXI-I4/16P/S', 'NVR AcuSense 16 canales, 4 HDD, 16 PoE', 3400000]]),
  ...L('hikvision', 'dvr', [
    ['DS-7204HQHI-K1/P', 'DVR TurboHD 4 canales 4MP PoC', 580000],
    ['DS-7208HQHI-K2/P', 'DVR TurboHD 8 canales 4MP PoC', 850000],
    ['DS-7216HQHI-K2/P', 'DVR TurboHD 16 canales 4MP PoC', 1250000],
    ['DS-7204HUHI-K1/P', 'DVR TurboHD 4 canales 8MP 4K PoC', 820000],
    ['DS-7208HUHI-K2/P', 'DVR TurboHD 8 canales 8MP 4K PoC', 1180000],
    ['DS-7304HQHI-K4', 'DVR TurboHD 4 canales serie 7300, 4 HDD rack', 950000],
    ['DS-7316HQHI-K4', 'DVR TurboHD 16 canales serie 7300, 4 HDD rack', 1680000],
    ['iDS-7204HQHI-M1', 'DVR AcuSense 4 canales 4MP con IA', 890000],
    ['iDS-7208HQHI-M1', 'DVR AcuSense 8 canales con filtro de falsas alarmas', 1250000]]),
  ...L('hikvision', 'accesorio', [
    ['DS-1280ZJ-DM18', 'Soporte de pared para cámara', 22000],
    ['UTP-C5E-PoE', 'Cable UTP Cat 5e para PoE', 1800, 'm'],
    ['COAX-RG59', 'Cable coaxial RG-59 con alimentación', 2200, 'm'],
    ['PC-RJ45-C5E', 'Patch cord RJ45 Cat 5e 1 m', 1200],
    ['BNC-COMP', 'Conector BNC de compresión con alimentación', 2800],
    ['PSU-12V-10A', 'Fuente regulada 12 VDC 10 A', 52000],
    ['HDD-1TB', 'Disco duro de videovigilancia 1 TB', 190000],
    ['HDD-2TB', 'Disco duro de videovigilancia 2 TB', 310000],
    ['HDD-4TB', 'Disco duro de videovigilancia 4 TB', 550000],
    ['HDD-8TB', 'Disco duro de videovigilancia 8 TB', 980000],
    ['UPS-500VA', 'UPS 500 VA para protección de equipos', 320000],
    ['UPS-1000VA', 'UPS 1000 VA para protección de equipos', 580000]]),

  /* ===== RUIJIE ===== */
  ...L('ruijie', 'switch', [
    ['RG-S1910-24GT4SFP-P-E', 'Switch PoE+ 24 puertos Gigabit + 4 SFP, 370 W, gestión en la nube', 1850000],
    ['RG-S1910-48GT4SFP-P-E', 'Switch PoE+ 48 puertos Gigabit + 4 SFP, 740 W, gestión en la nube', 3200000],
    ['RG-S2910-24GT4SFP-UP-H', 'Switch PoE++ 24 puertos capa 3, 740 W', 3800000],
    ['RG-S5010-24GT4XS-P-H', 'Switch core 24 puertos + 4×10G SFP+, capa 3', 8900000]]),
  ...L('ruijie', 'router', [
    ['RG-NBR3000PE', 'Router gateway 3 WAN, 8 LAN (4 PoE), VPN, hasta 200 usuarios', 980000],
    ['RG-NBR6120-E', 'Router multi-WAN, VPN IPsec/SSL, hasta 300 usuarios', 1280000],
    ['RG-EG3230', 'Gateway empresarial, portal cautivo, hasta 500 usuarios', 2100000]]),
  ...L('ruijie', 'ap', [
    ['RG-AP180', 'Punto de acceso WiFi 6 interior, 1775 Mbps, 128 clientes', 520000],
    ['RG-AP840-I', 'Punto de acceso WiFi 6 alta densidad, 512 clientes', 980000]]),

  /* ===== INFRAESTRUCTURA ===== */
  ...L('otros', 'canalizacion', [
    ['CAN-PVC-4025', 'Canaleta PVC 40×25 mm con tapa (tira 2 m)', 18500, 'tira'],
    ['CAN-PVC-6040', 'Canaleta PVC 60×40 mm con tapa (tira 2 m)', 28000, 'tira'],
    ['EMT-3/4-3M', 'Tubería EMT 3/4" (tubo 3 m)', 22000, 'tubo'],
    ['PVC-3/4-3M', 'Tubería PVC conduit 3/4" (tubo 3 m)', 8500, 'tubo'],
    ['BAND-100-3M', 'Bandeja portacable 100 mm (tramo 3 m)', 65000, 'tramo'],
    ['EMT-1-3M', 'Tubería EMT 1" (tubo 3 m)', 32000, 'tubo'],
    ['EMT-1.5-3M', 'Tubería EMT 1½" (tubo 3 m)', 48000, 'tubo'],
    ['PVC-1-3M', 'Tubería PVC conduit 1" (tubo 3 m)', 12500, 'tubo'],
    ['BAND-150-3M', 'Bandeja portacable vertical 150 mm (tramo 3 m)', 85000, 'tramo']]),
  ...L('otros', 'rack', [
    ['RACK-PARED-6U', 'Rack de pared abierto 6U 19"', 280000],
    ['RACK-PARED-12U', 'Rack de pared abierto 12U 19"', 380000],
    ['RACK-PARED-18U', 'Rack de pared abierto 18U 19"', 520000],
    ['RACK-PISO-12U', 'Rack de piso 12U 19" con ruedas', 650000],
    ['RACK-PISO-24U', 'Rack de piso 24U 19" con ruedas', 950000],
    ['GAB-CERR-12U', 'Gabinete cerrado 12U con puerta de vidrio y ventilación', 980000],
    ['GAB-CERR-24U', 'Gabinete cerrado 24U con puerta de vidrio y ventilación', 1650000],
    ['REGL-TOMAC-8', 'Regleta de 8 tomas para rack', 95000],
    ['VENT-RACK-1U', 'Bandeja de ventiladores 1RU', 85000],
    ['BAND-ACC-1U', 'Bandeja accesoria 1RU', 65000],
    ['PASAC-1U', 'Pasacables horizontal 1RU con tapa', 48000],
    ['BARRA-TIERRA', 'Barra de puesta a tierra para rack', 75000]]),
  ...L('otros', 'caja', [
    ['CAJA-SAL-1S', 'Caja de salida PVC 1 servicio con tapa', 8500],
    ['CAJA-SAL-2S', 'Caja de salida PVC 2 servicios con tapa', 11000],
    ['CAJA-OCT', 'Caja octogonal PVC para techo', 6500],
    ['CAJA-PVC-10', 'Caja PVC 10×10 cm con tapa', 9500],
    ['PASO-10x10', 'Caja de paso PVC 10×10 cm', 14000],
    ['PASO-15x15', 'Caja de paso PVC 15×15 cm', 19500],
    ['PASO-EMP', 'Caja de empalme rectangular PVC', 9800],
    ['CAJA-EMPALME-FO', 'Caja de empalme / distribución de fibra', 125000],
    ['MANGA-SELLANTE', 'Manga sellante pasamuros entre pisos', 45000]]),
  ...L('otros', 'accesorio', [
    ['CURV-EMT-3/4', 'Curva 90° EMT 3/4"', 4500],
    ['CURV-EMT-1', 'Curva 90° EMT 1"', 6500],
    ['UNION-EMT', 'Unión EMT 3/4"', 2800],
    ['CURV-PVC-3/4', 'Curva 90° PVC conduit 3/4"', 1800],
    ['UNION-PVC', 'Unión PVC conduit 3/4"', 1200],
    ['CURV-CAN', 'Esquinero para canaleta PVC', 3200],
    ['ABRAZ-BAND', 'Abrazadera de fijación para bandeja', 1800],
    ['LABEL-FO', 'Etiqueta de identificación de fibra', 800],
    ['TACOS-TORNILLOS', 'Tornillo con chazo para fijación', 250],
    ['SELLANTE-PARED', 'Sellante acrílico (tubo 150 ml)', 12000]])
];

/* ---------- Precios vigentes ---------- */
const base = Object.fromEntries(BASE.map(r => [r.ref, r]));
let vivos = {};
/** Recibe las referencias guardadas en Firestore; sus precios tienen prioridad. */
export function cargarPrecios(refs) {
  vivos = {};
  refs.forEach(r => { if (r.ref) vivos[r.ref] = r; });
}
/** Devuelve { ref, desc, precio, unit } con el precio vigente. */
export function producto(ref) {
  const v = vivos[ref], b = base[ref];
  if (!v && !b) return { ref, desc: ref, precio: 0, unit: 'und' };
  return {
    ref,
    desc: v?.desc || b?.desc || ref,
    precio: +(v?.precio ?? b?.precio ?? 0),
    unit: v?.unit || b?.unit || 'und'
  };
}
/** Stock con el que empieza cada referencia mientras nadie la cuente: 50, o 1000 si se mide en metros.
 *  Se calcula aquí en vez de guardarse, para no gastar una escritura por cada referencia del catálogo.
 *  null = no lleva stock (servicios, o ítems que no están en el catálogo). */
export function stockInicial(ref) {
  const v = vivos[ref], b = base[ref];
  if ((!v && !b) || (v?.subcat || b?.subcat) === 'mano_obra') return null;
  const u = String(v?.unit || b?.unit || 'und').trim().toLowerCase();
  if (/^(fusi[oó]n|global|punto|servicio)/.test(u)) return null;
  return /^(m|mt|mts|ml|metros?)\.?$/.test(u) ? 1000 : 50;
}
/** Con esta cantidad disponible o menos, Inicio avisa que queda poco: la quinta parte del stock inicial. */
export const stockMinimo = ref => (stockInicial(ref) ?? 50) / 5;
/** Lista para el buscador: base + referencias propias del administrador. */
export function todosLosProductos() {
  const m = { ...base };
  Object.values(vivos).forEach(v => { m[v.ref] = { ...m[v.ref], ...v }; });
  return Object.values(m);
}
export const tienePrecioPropio = ref => !!vivos[ref];

export const CATEGORIAS = { panduit: 'Panduit', hikvision: 'Hikvision', ruijie: 'Ruijie', fibra: 'Fibra óptica', otros: 'Infraestructura y otros' };
export const SUBCATS = {
  cable: 'Cable', jack: 'Jack RJ45', panel: 'Patch panel', patchcord: 'Patch cord', placa: 'Placa', camara: 'Cámara',
  nvr: 'NVR', dvr: 'DVR', switch: 'Switch', router: 'Router', ap: 'Punto de acceso', fibra: 'Fibra',
  canalizacion: 'Canalización', rack: 'Rack', caja: 'Caja', accesorio: 'Accesorio', mano_obra: 'Mano de obra'
};
export const UNIDADES = ['und', 'm', 'caja', 'tubo', 'tira', 'tramo', 'pack', 'punto', 'fusión', 'global'];
