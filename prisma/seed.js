require('dotenv').config({ quiet: true });
const prisma = require('../src/config/prisma');
const { hashPassword } = require('../src/utils/passwords');

async function seed() {
  if (process.env.NODE_ENV === 'production') throw new Error('Seed exclusivo para desarrollo.');
  const roles = ['ADMINISTRADOR', 'CLIENTE', 'EMPLEADO', 'REPARTIDOR'];
  const hashes = new Map();
  for (const role of roles) {
    const password = process.env['SEED_PASSWORD_' + role] || process.env.SEED_PASSWORD;
    if (password && (password.length < 12 || Buffer.byteLength(password) > 72)) throw new Error('Revisa SEED_PASSWORD.');
    hashes.set(role, password ? await hashPassword(password) : null);
  }
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(231065)`;
    const common = { estatus: 'ACTIVO', telefono: '4420000000' };
    let gerenteId;
    for (const tipo of roles) {
      const correo = tipo.toLowerCase() + '@plantopia.example';
      const user = await tx.tusuarios.upsert({
        where: { correo }, update: {},
        create: { estatus: 'ACTIVO', nombre: tipo, correo, tipo, clave: hashes.get(tipo) },
      });
      if (tipo === 'ADMINISTRADOR') gerenteId = user.id;
    }
    const branch = await tx.tsucursales.findFirst({ where: { nombre: 'Vivero demo' } }) ||
      await tx.tsucursales.create({ data: { ...common, nombre: 'Vivero demo', direccion: 'Sucursal de prueba', gerenteId } });
    const correo = 'proveedor@plantopia.example';
    const supplier = await tx.tproveedores.findFirst({ where: { correo } }) ||
      await tx.tproveedores.create({ data: { ...common, marca: 'Vivero', representante: 'Demo', direccion: 'Vivero demo', correo } });
    for (const [nombre, slug, sku, familia] of [['Monstera', 'monstera', 'PL-001', 'Interior'], ['Lavanda', 'lavanda', 'PL-002', 'Exterior']]) {
      const category = await tx.tcategorias.upsert({ where: { slug: familia.toLowerCase() }, update: {},
        create: { nombre: familia, slug: familia.toLowerCase() } });
      const product = await tx.tproductos.upsert({ where: { sku }, update: {},
        create: { estatus: 'ACTIVO', sku, slug, nombre, detalles: nombre, categoriaId: category.id,
          precioVenta: '120.00', precioCompra: '60.00' } });
      const producto = product.id, sucursal = branch.id;
      await tx.tinventario.upsert({ where: { producto_sucursal: { producto, sucursal } }, update: {},
        create: { estatus: 'ACTIVO', producto, sucursal, proveedor: supplier.id, cantidad: 10,
          movements: { create: { before: 0, after: 10, delta: 10, sourceType: 'opening', reason: 'Existencia inicial' } } } });
    }
  });
}
seed().catch(() => { console.error('No se pudo completar el seed.'); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
