const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const validate = require('../shared/http/validate');

const threshold = 5;
const logFields = {
  id: true, usuario: true, modulo: true, accion: true, descripcion: true,
  entidad: true, entidadId: true, nivel: true, fechaRegistro: true,
};

// Los reembolsos pertenecen al pago. Sin detalle de piezas devueltas, se prorratea
// su importe entre los renglones y se conservan las unidades y el costo históricos.
const payments = Prisma.sql`
  SELECT p."pedidoId", p."fechaCobro", p.monto, p.monto - COALESCE(r.devuelto, 0) AS neto
  FROM tpagos p JOIN orders o ON o.id = p."pedidoId" AND o.estado NOT IN ('CANCELADO', 'REEMBOLSADO')
  LEFT JOIN (
    SELECT "pagoId", SUM(monto) AS devuelto FROM refunds
    WHERE estado = 'COMPLETADO' GROUP BY "pagoId"
  ) r ON r."pagoId" = p.id
  WHERE p.estado IN ('PAGADO', 'REEMBOLSADO_PARCIAL')`;

const lines = Prisma.sql`
  WITH cobros AS (${payments}), pedidos AS (
    SELECT "pedidoId", MIN("fechaCobro") AS fecha, SUM(neto) / SUM(monto) AS proporcion
    FROM cobros GROUP BY "pedidoId"
  )
  SELECT v.id, v.producto, v."nombreProducto", v.sucursal, v.cantidad,
         v."costoUnitario" * v.cantidad AS costo, v.total * p.proporcion AS total, p.fecha
  FROM tventas v JOIN pedidos p ON p."pedidoId" = v."pedidoId"`;

class MetricService {
  async attachUsers(records) {
    const ids = [...new Set(records.map(row => row.usuario).filter(Boolean))];
    const users = ids.length ? await prisma.tusuarios.findMany({
      where: { id: { in: ids } }, select: { id: true, nombre: true },
    }) : [];
    const names = new Map(users.map(user => [user.id, user.nombre]));
    return records.map(row => ({
      ...Object.fromEntries(Object.keys(logFields).map(key => [key, row[key]])),
      usuario_nombre: names.get(row.usuario) ?? null,
    }));
  }

  async getDashboardSummary() {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const active = { where: { estatus: 'ACTIVO' } };
    const [usuariosActivos, productosActivos, sucursalesActivas, critical, [totals], recent,
      logsRecientes, productosTop, rentabilidadPromedio] = await Promise.all([
      prisma.tusuarios.count(active),
      prisma.tproductos.count(active),
      prisma.tsucursales.count(active),
      prisma.$queryRaw`
        SELECT i.id, i.producto, i.sucursal, i.cantidad - i.reservado AS cantidad,
          p.nombre AS producto_nombre, s.nombre AS sucursal_nombre, COUNT(*) OVER()::int AS criticos
        FROM tinventario i JOIN tproductos p ON i.producto = p.id JOIN tsucursales s ON i.sucursal = s.id
        WHERE i.estatus = 'ACTIVO' AND i.cantidad - i.reservado <= ${threshold}
        ORDER BY i.cantidad - i.reservado, i.id LIMIT 5`,
      prisma.$queryRaw`
        SELECT ROUND(COALESCE(SUM(neto), 0), 2)::text AS "ventasTotales", COUNT(*)::int AS "pagosProcesados",
          ROUND(COALESCE(SUM(neto) FILTER (WHERE "fechaCobro" >= ${today}), 0), 2)::text AS "ventasHoy",
          (COUNT(*) FILTER (WHERE "fechaCobro" >= ${today}))::int AS "pagosHoy"
        FROM (${payments}) cobros`,
      prisma.tpagos.findMany({
        take: 5, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, monto: true, createdAt: true, pedido: { select: { user: { select: { nombre: true } } } } },
      }),
      this.getRecentLogs(6),
      prisma.$queryRaw`
        SELECT producto, (ARRAY_AGG("nombreProducto" ORDER BY id DESC))[1] AS nombre,
          SUM(cantidad)::int AS cantidad, ROUND(SUM(total), 2)::text AS total
        FROM (${lines}) ventas GROUP BY producto ORDER BY SUM(cantidad) DESC, producto LIMIT 5`,
      this.getAverageProfitability(),
    ]);
    return {
      threshold, ...totals, rentabilidadPromedio, productosMasVendidos: productosTop, productosTop,
      ventasPorSucursal: [], // El reporte detallado se solicita por separado y tiene límite de filas.
      resumen: { usuariosActivos, productosActivos, sucursalesActivas, inventariosCriticos: critical[0]?.criticos ?? 0, ...totals },
      inventarioCritico: critical.map(item => ({
        id: item.id, producto: item.producto, sucursal: item.sucursal, cantidad: item.cantidad,
        tproductos: { nombre: item.producto_nombre }, tsucursales: { nombre: item.sucursal_nombre },
      })),
      pagosRecientes: recent.map(row => ({
        id: row.id, total: row.monto.toFixed(2), fechaRegistro: row.createdAt, usuario_nombre: row.pedido.user.nombre,
      })),
      logsRecientes,
    };
  }

  async getAverageProfitability() {
    const [row] = await prisma.$queryRaw`
      SELECT COALESCE(AVG(CASE WHEN total > 0 THEN (total - costo) / total * 100 ELSE 0 END), 0)::float8 AS margin
      FROM (${lines}) ventas`;
    return row.margin;
  }

  salesRange({ from, to } = {}) {
    const invalid = new AppError(400, 'INVALID_DATE_RANGE', 'Selecciona un rango válido de hasta un año.');
    function parse(value) {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw invalid;
      const date = new Date(value + 'T00:00:00Z');
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw invalid;
      return date;
    }
    const day = 86400000;
    const end = to === undefined ? new Date() : new Date(parse(to).getTime() + day);
    const start = from === undefined ? new Date(end.getTime() - 30 * day) : parse(from);
    if (start >= end || end - start > 366 * day) throw invalid;
    return { start, end };
  }

  async getSalesByBranch(filters) {
    const { start, end } = this.salesRange(filters);
    const rows = await prisma.$queryRaw`
      SELECT to_char(v.fecha AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS fecha,
        'Sucursal ' || v.sucursal::text AS sucursal, ROUND(SUM(total), 2)::text AS total,
        SUM(cantidad)::int AS cantidad,
        COALESCE((SUM(total) - SUM(costo)) / NULLIF(SUM(total), 0) * 100, 0)::float8 AS rentabilidad
      FROM (${lines}) v WHERE v.fecha >= ${start} AND v.fecha < ${end}
      GROUP BY 1, v.sucursal ORDER BY 1, v.sucursal LIMIT 1001`;
    if (rows.length > 1000) throw new AppError(409, 'REPORT_TOO_LARGE', 'Selecciona un rango de fechas más corto.');
    return rows;
  }

  async getRecentLogs(limit = 20, filters = {}) {
    const where = {};
    for (const field of ['modulo', 'nivel', 'accion']) {
      if (filters[field]) where[field] = validate.text(filters[field], field, 1, 80);
    }
    if (filters.q) {
      const contains = validate.text(filters.q, 'q', 1, 100);
      where.OR = ['descripcion', 'accion', 'modulo'].map(field => ({ [field]: { contains, mode: 'insensitive' } }));
    }
    const logs = await prisma.tlogs.findMany({
      take: Math.min(validate.id(limit, 'limit'), 100), where, select: logFields,
      orderBy: [{ fechaRegistro: 'desc' }, { id: 'desc' }],
    });
    return this.attachUsers(logs);
  }

  async getLogById(id) {
    const log = await prisma.tlogs.findUnique({ where: { id: validate.id(id) }, select: { ...logFields, metadata: true } });
    if (!log) return null;
    const [detail] = await this.attachUsers([log]);
    const metadata = {};
    for (const key of ['delta', 'before', 'after', 'version', 'previousSupplier', 'supplier']) {
      if (Number.isFinite(log.metadata?.[key])) metadata[key] = log.metadata[key];
    }
    return { ...detail, metadata };
  }
}

module.exports = new MetricService();
