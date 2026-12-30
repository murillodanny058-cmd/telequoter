/* Generación del PDF de la cotización (A4) con jsPDF + AutoTable */
import { S } from './estado.js';
import { fechaCorta, fechaLarga, precioVenta, totales, slugArchivo } from './util.js';

const ROJO = [200, 40, 28], TXT = [26, 26, 24], GRIS = [110, 110, 104], LINEA = [225, 224, 218], FONDO = [247, 246, 243];
const m = n => '$' + Math.round(+n || 0).toLocaleString('es-CO');
/* Las fuentes estándar de PDF usan WinAnsi: reemplazamos caracteres fuera de ese juego */
const t = s => String(s ?? '').replace(/[≥]/g, '>=').replace(/[≤]/g, '<=').replace(/[→]/g, '->').replace(/[✓]/g, '').replace(/[^\x00-\xFF–—‘’“”•…€]/g, '');

function esperarLib() {
  return new Promise((res, rej) => {
    let n = 0;
    const ok = () => window.jspdf?.jsPDF && window.jspdf.jsPDF.API.autoTable;
    if (ok()) return res(window.jspdf.jsPDF);
    const iv = setInterval(() => {
      if (ok()) { clearInterval(iv); res(window.jspdf.jsPDF); }
      else if (++n > 50) { clearInterval(iv); rej(new Error('No se pudo cargar el generador de PDF. Revisa tu conexión.')); }
    }, 100);
  });
}

/* Documentos de un pedido. `clase` llega en c.clase (ver documentoPDF en vistas/pedidos.js) */
const CLASES = {
  entrega:    { t: 'REMISIÓN DE ENTREGA', notas: 'NOTAS DE LA ENTREGA', firma: 'Recibí a satisfacción', sinPrecios: true, pie: 'Documento de entrega de materiales.' },
  factura:    { t: 'FACTURA (CONTROL INTERNO)', notas: 'NOTAS', firma: 'Recibido por', pie: 'Documento de control interno. No es una factura electrónica ni la reemplaza. Precios en pesos colombianos.' },
  devolucion: { t: 'NOTA DE DEVOLUCIÓN', notas: 'MOTIVO DE LA DEVOLUCIÓN', firma: 'Entregado por el cliente', pie: 'Documento de control interno. Precios en pesos colombianos.' }
};

/** c: documento de cotización o de pedido (mismo formato que se guarda en Firestore). */
export async function generarPDF(c, { descargar = true } = {}) {
  const jsPDF = await esperarLib();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, H = 297, M = 14, ancho = W - M * 2;
  const E = S.empresa || {};
  const items = c.items || [];
  const esPedido = !!c.cotizacionId;
  const K = CLASES[c.clase] || null, sinPrecios = !!K?.sinPrecios;
  const tot = totales(items);

  /* ---- Encabezado ---- */
  doc.setFillColor(...ROJO); doc.rect(0, 0, W, 4, 'F');
  doc.setTextColor(...TXT); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
  doc.text(t(E.nombre || 'TeleQuoter'), M, 17);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.2); doc.setTextColor(...GRIS);
  const emisor = [E.nit && `NIT ${E.nit}`, E.direccion, E.ciudad].filter(Boolean).join('  ·  ');
  const contacto = [E.telefono, E.email, E.web].filter(Boolean).join('  ·  ');
  if (emisor) doc.text(t(emisor), M, 22.5);
  if (contacto) doc.text(t(contacto), M, 27);

  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...ROJO);
  doc.text(K?.t || (esPedido ? 'PEDIDO' : 'COTIZACIÓN'), W - M, 13, { align: 'right' });
  doc.setFontSize(16); doc.setTextColor(...TXT);
  doc.text(t(c.consec || 'Borrador'), W - M, 20, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.2); doc.setTextColor(...GRIS);
  doc.text(t(`Fecha: ${esPedido ? fechaCorta(c.creado_ms) : c.fechaStr || c.fecha_str || ''}`), W - M, 25, { align: 'right' });
  doc.text(t(K ? `Pedido: ${c.pedConsec}` : esPedido ? `Cotización: ${c.cotConsec || '—'}` : `Vigencia: ${c.vigencia || 30} días`), W - M, 29.5, { align: 'right' });

  doc.setDrawColor(...LINEA); doc.setLineWidth(0.3); doc.line(M, 34, W - M, 34);

  /* ---- Cliente y proyecto ---- */
  let y = 41;
  const col2 = M + ancho / 2 + 4;
  const bloque = (x, titulo, filas) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.2); doc.setTextColor(...GRIS);
    doc.text(titulo, x, y);
    let yy = y + 5;
    filas.filter(f => f[1] && f[1] !== '—').forEach(([k, v], i) => {
      doc.setFont('helvetica', i === 0 ? 'bold' : 'normal'); doc.setFontSize(i === 0 ? 10 : 8.4); doc.setTextColor(...(i === 0 ? TXT : [70, 70, 66]));
      const txt = doc.splitTextToSize(t(k ? `${k}: ${v}` : v), ancho / 2 - 6);
      doc.text(txt, x, yy); yy += txt.length * (i === 0 ? 4.6 : 4);
    });
    return yy;
  };
  const y1 = bloque(M, 'CLIENTE', [['', c.empresa], ['NIT', c.nit], ['Contacto', c.resp], ['Teléfono', c.tel], ['Dirección', [c.dir, c.ciudad].filter(x => x && x !== '—').join(', ')]]);
  const y2 = bloque(col2, 'PROYECTO', [['', c.cliente], ['Solución', c.titulo], ['Asesor', c.vendedor], ...(esPedido ? [['Orden de compra', c.ordenCompra], ...(K ? c.datos || [] : [['Entrega', c.entrega && fechaLarga(c.entrega)], ['Llegada estimada del material', c.llegada && fechaLarga(c.llegada)], ['Tipo de entrega', c.tipoEntregaTxt]])] : [])]);
  y = Math.max(y1, y2) + 3;

  /* ---- Resumen ejecutivo ---- */
  if (c.resumen && !esPedido) {
    doc.setFillColor(...FONDO);
    const lineas = doc.splitTextToSize(t(c.resumen.replace(/\n+/g, ' ')), ancho - 8);
    const h = lineas.length * 3.7 + 10;
    doc.roundedRect(M, y, ancho, h, 2, 2, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.2); doc.setTextColor(...ROJO);
    doc.text('RESUMEN DE LA PROPUESTA', M + 4, y + 5.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.2); doc.setTextColor(60, 60, 56);
    doc.text(lineas, M + 4, y + 10);
    y += h + 5;
  }

  /* ---- Tabla de ítems ---- */
  const cuerpo = [];
  let grupo = null;
  items.forEach(it => {
    const g = it.grupo || '';
    if (g !== grupo && items.some(x => (x.grupo || '') !== '')) {
      grupo = g;
      cuerpo.push([{ content: t(g || 'Materiales principales').toUpperCase(), colSpan: sinPrecios ? 4 : 6, styles: { fillColor: [240, 239, 235], textColor: GRIS, fontStyle: 'bold', fontSize: 6.8, cellPadding: { top: 2, bottom: 2, left: 2.5 } } }]);
    }
    const pv = precioVenta(it);
    cuerpo.push([t(it.ref || '—'), t(it.desc || ''), String(it.qty ?? 1), t(it.unit || 'und'), ...(sinPrecios ? [] : [m(pv), m(pv * (+it.qty || 0))])]);
  });
  doc.autoTable({
    startY: y, head: [['Referencia', 'Descripción', 'Cant.', 'Und.', ...(sinPrecios ? [] : ['Valor unit.', 'Total'])]], body: cuerpo,
    margin: { left: M, right: M, top: 16, bottom: 18 }, tableWidth: ancho,
    styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 2.4, textColor: TXT, lineColor: LINEA, lineWidth: { bottom: 0.2 }, valign: 'middle', overflow: 'linebreak' },
    headStyles: { fillColor: TXT, textColor: 255, fontStyle: 'bold', fontSize: 7.4, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 30, font: 'courier', fontSize: 7, textColor: ROJO }, 1: { cellWidth: 'auto' }, 2: { cellWidth: 12, halign: 'center' }, 3: { cellWidth: 12, halign: 'center', textColor: GRIS }, 4: { cellWidth: 24, halign: 'right' }, 5: { cellWidth: 26, halign: 'right', fontStyle: 'bold' } },
    didParseCell: d => { if (d.section === 'head' && d.column.index >= 2) d.cell.styles.halign = d.column.index >= 4 ? 'right' : 'center'; },
    didDrawPage: d => {
      if (d.pageNumber > 1) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...GRIS);
        doc.text(t(`${E.nombre || 'TeleQuoter'} · ${c.consec || ''} · ${c.empresa || ''}`), M, 10);
      }
    }
  });
  y = doc.lastAutoTable.finalY + 4;

  /* ---- Totales ---- */
  const nuevaPag = h => { if (y + h > H - 22) { doc.addPage(); y = 18; } };
  if (!sinPrecios) {
  nuevaPag(26);
  const tx = W - M - 70;
  const fila = (k, v, fuerte) => {
    doc.setFont('helvetica', fuerte ? 'bold' : 'normal'); doc.setFontSize(fuerte ? 10.5 : 8.6); doc.setTextColor(...(fuerte ? TXT : GRIS));
    doc.text(k, tx, y); doc.setTextColor(...TXT); doc.text(v, W - M, y, { align: 'right' }); y += fuerte ? 6 : 5;
  };
  fila('Subtotal', m(tot.subtotal));
  fila('IVA 19%', m(tot.iva));
  doc.setDrawColor(...TXT); doc.setLineWidth(0.4); doc.line(tx, y - 2.2, W - M, y - 2.2); y += 2;
  fila('TOTAL', m(tot.total), true);
  }
  y += 4;

  /* ---- Observaciones ---- */
  const texto = (titulo, cuerpoTxt) => {
    if (!cuerpoTxt) return;
    const l = doc.splitTextToSize(t(cuerpoTxt), ancho);
    nuevaPag(10 + Math.min(l.length, 6) * 3.8);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.2); doc.setTextColor(...GRIS); doc.text(titulo, M, y); y += 4.5;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.2); doc.setTextColor(60, 60, 56);
    l.forEach(li => { nuevaPag(4); doc.text(li, M, y); y += 3.8; });
    y += 4;
  };
  if (esPedido) texto(K?.notas || 'NOTAS DEL PEDIDO', c.notas);
  else texto('RECOMENDACIONES TÉCNICAS', c.rec);
  if (!K) texto('CONDICIONES COMERCIALES', c.obs || E.condiciones);

  /* ---- Firmas ---- */
  nuevaPag(34);
  y += 14;
  const fw = ancho / 2 - 10;
  doc.setDrawColor(150, 150, 145); doc.setLineWidth(0.3);
  doc.line(M, y, M + fw, y); doc.line(col2, y, col2 + fw, y);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...TXT);
  doc.text(K?.firma || 'Aceptación del cliente', M, y + 4.5); doc.text(t(c.vendedor || 'Asesor comercial'), col2, y + 4.5);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.4); doc.setTextColor(...GRIS);
  doc.text(t(c.resp && c.resp !== '—' ? c.resp : 'Nombre, firma y sello'), M, y + 8.5);
  doc.text(t(E.nombre || 'Asesor comercial'), col2, y + 8.5);

  /* ---- Pie en todas las páginas ---- */
  const n = doc.internal.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(...LINEA); doc.setLineWidth(0.3); doc.line(M, H - 13, W - M, H - 13);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...GRIS);
    doc.text(t(K ? K.pie : esPedido ? 'Precios en pesos colombianos.' : `Precios en pesos colombianos. Válida por ${c.vigencia || 30} días desde su emisión, sujeta a disponibilidad de inventario.`), M, H - 8.5);
    doc.text(`${i} / ${n}`, W - M, H - 8.5, { align: 'right' });
  }

  const nombre = `${c.consec || 'cotizacion'}_${slugArchivo(c.empresa || c.cliente)}.pdf`;
  if (descargar) doc.save(nombre);
  return { doc, nombre };
}
