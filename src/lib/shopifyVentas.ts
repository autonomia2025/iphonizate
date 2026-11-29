import type { VentaShopify } from "@/lib/shopify.server";

const TIPO_PAGO: Record<string, string> = {
  SALE: "Venta",
  CAPTURE: "Cobro",
  AUTHORIZATION: "Autorización",
  EMV_AUTHORIZATION: "Autorización",
  REFUND: "Devolución",
  CHANGE: "Vuelto",
  VOID: "Anulación",
};

const ESTADO_PAGO: Record<string, string> = {
  PAID: "Pagado",
  PENDING: "Pendiente",
  PARTIALLY_PAID: "Pago parcial",
  REFUNDED: "Devuelto",
  PARTIALLY_REFUNDED: "Devolución parcial",
  VOIDED: "Anulado",
  AUTHORIZED: "Autorizado",
  EXPIRED: "Expirado",
};

const CANAL: Record<string, string> = {
  pos: "Tienda (POS)",
  web: "Web",
  shopify_draft_order: "Pedido manual",
};

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("es-CL", { timeZone: "America/Santiago" }) : "";
const hora = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString("es-CL", {
        timeZone: "America/Santiago",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

/** Pagos que cuentan: los que resultaron bien, sin las autorizaciones (que se cobran aparte). */
const pagosValidos = (v: VentaShopify) =>
  v.pagos.filter(
    (p) => p.estado === "SUCCESS" && p.tipo !== "AUTHORIZATION" && p.tipo !== "EMV_AUTHORIZATION",
  );

const clp = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

/** Excel con dos hojas: una fila por venta y una fila por pago (con el nombre exacto del método). */
export async function exportarVentasShopify(
  ventas: VentaShopify[],
  nombreTienda: string,
  desde: string,
  hasta: string,
) {
  const XLSX = await import("xlsx");

  const hojaVentas = XLSX.utils.aoa_to_sheet([
    [
      "Pedido",
      "Fecha",
      "Hora",
      "Canal",
      "Ubicación",
      "Estado del pago",
      "Anulada",
      "Productos",
      "Unidades",
      "Descuentos",
      "Total",
      "Métodos de pago",
      "Nota del pedido",
      "Datos adicionales",
      "Etiquetas",
    ],
    ...ventas.map((v) => [
      v.pedido,
      fecha(v.fecha),
      hora(v.fecha),
      CANAL[v.canal] ?? v.canal,
      v.ubicacion ?? "",
      v.estado_pago ? (ESTADO_PAGO[v.estado_pago] ?? v.estado_pago) : "",
      v.anulada ? "Sí" : "",
      v.productos,
      v.unidades,
      v.descuentos,
      v.total,
      pagosValidos(v)
        .map(
          (p) =>
            `${p.tipo === "SALE" || p.tipo === "CAPTURE" ? "" : `${TIPO_PAGO[p.tipo] ?? p.tipo}: `}${p.metodo} ${clp(p.monto)}`,
        )
        .join(" · "),
      v.nota ?? "",
      v.datos_adicionales ?? "",
      v.etiquetas,
    ]),
  ]);
  hojaVentas["!cols"] = [10, 11, 7, 14, 22, 16, 8, 60, 8, 11, 12, 50, 40, 30, 20].map((wch) => ({
    wch,
  }));
  hojaVentas["!autofilter"] = { ref: `A1:O${ventas.length + 1}` };

  const filasPagos = ventas.flatMap((v) =>
    pagosValidos(v).map((p) => [
      v.pedido,
      fecha(p.fecha ?? v.fecha),
      hora(p.fecha ?? v.fecha),
      p.metodo,
      TIPO_PAGO[p.tipo] ?? p.tipo,
      p.tipo === "REFUND" || p.tipo === "CHANGE" ? -p.monto : p.monto,
      p.manual ? "Sí" : "",
      v.nota ?? "",
    ]),
  );
  const hojaPagos = XLSX.utils.aoa_to_sheet([
    [
      "Pedido",
      "Fecha",
      "Hora",
      "Método de pago",
      "Tipo",
      "Monto",
      "Pago manual",
      "Nota del pedido",
    ],
    ...filasPagos,
  ]);
  hojaPagos["!cols"] = [10, 11, 7, 36, 12, 12, 11, 40].map((wch) => ({ wch }));
  hojaPagos["!autofilter"] = { ref: `A1:H${filasPagos.length + 1}` };

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hojaVentas, "Ventas");
  XLSX.utils.book_append_sheet(libro, hojaPagos, "Pagos");
  const slug = nombreTienda.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  XLSX.writeFile(libro, `ventas-${slug}-${desde}${hasta !== desde ? `-al-${hasta}` : ""}.xlsx`);
}
