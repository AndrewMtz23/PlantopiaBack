const AppError = require('../utils/AppError');
const { productSchema } = require('../modules/catalog/productSchemas');
const { availableInventory } = require('../modules/catalog/availability.mts');
const ProductRepository = require('../repositories/ProductRepository');
const InventoryRepository = require('../repositories/InventoryRepository');
const prisma = require('../config/prisma');
const { statusNumber } = require('../modules/identity/enums');
const { catalogSelect, productSelect, productDto, inventoryDto } = require('../modules/catalog/catalogDto');
const { id: validateId, object } = require('../shared/http/validate');
const { storeProductImages } = require('../utils/imageStorage');
const { writeActivityLog } = require('../utils/activityLog');

class ProductService {
  formatCatalogItem(inventory) {
    const product = inventory.tproductos;
    const branch = inventory.tsucursales || {};

    return {
      id: inventory.id,
      inventario_id: inventory.id,
      producto_id: product.id,
      producto: product.id,
      estatus: statusNumber(product.estatus),
      inventario_estatus: statusNumber(inventory.estatus),
      sucursal: inventory.sucursal,
      sucursal_nombre: branch.nombre,
      cantidad: inventory.cantidad - inventory.reservado,
      nombre: product.nombre,
      detalles: product.detalles,
      categoria: product.categoria.nombre,
      categoriaId: product.categoriaId,
      sku: product.sku,
      slug: product.slug,
      precioVenta: product.precioVenta,
      imagenes: product.imagenes,
    };
  }

  async createProduct(payload, requestIp, adminId) {
    const { rutaPrincipal, ...data } = productSchema(payload, { create: true });
    if (rutaPrincipal) data.imagenes = { create: { ruta: rutaPrincipal, esPrincipal: true } };
    const product = await prisma.tproductos.create({ data, select: productSelect });

    await writeActivityLog(null, {
      usuario: adminId,
      modulo: "productos",
      accion: "crear_producto",
      descripcion: `Se creó el producto ${product.nombre}.`,
      entidad: "tproductos",
      entidadId: product.id,
      nivel: "info",
      ip: requestIp,
    });

    return productDto(product);
  }

  async getAllProducts() {
    return require('../modules/catalog/listService').smallLegacyList('products');
  }

  async getAllInventory() {
    return require('../modules/catalog/listService').smallLegacyList('inventory');
  }

  async createInventory(payload, requestIp, adminId) {
    return inventoryDto(await require('../modules/inventory/inventoryService').createInventory(payload, adminId));
  }

  async updateInventory(id, payload, requestIp, adminId) {
    return inventoryDto(await require('../modules/inventory/inventoryService').editInventory(id, payload, adminId));
  }

  async deactivateInventory(id, requestIp, adminId) {
    return inventoryDto(await require('../modules/inventory/inventoryService').deactivateInventory(id, adminId));
  }

  async storeSingleProductImage(file) {
    if (!file) throw new AppError(400, 'INVALID_IMAGE', 'No se recibio imagen.');
    const imagePath = await require('../infrastructure/storage/pendingImages').stageProductImage(file);
    return { ok: true, imagePath, url: imagePath };
  }

  async storeProductGallery(productId, files = []) {
    const product = await ProductRepository.findById(validateId(productId), { select: { id: true } });
    if (!product) throw new AppError(404, 'NOT_FOUND', 'Producto no encontrado.');
    try {
      const stored = await storeProductImages({ files });
      const created = await require('../infrastructure/db/transaction').withTransaction(async tx => {
        await tx.$queryRaw`SELECT id FROM tproductos WHERE id = ${product.id} FOR UPDATE`;
        const gallery = await tx.tproducto_imagenes.aggregate({
          where: { producto: product.id }, _max: { orden: true },
        });
        const start = (gallery._max.orden ?? -1) + 1;
        return tx.tproducto_imagenes.createManyAndReturn({
          data: stored.map((image, index) => ({
            producto: product.id, ...image, orden: start + index, esPrincipal: start + index === 0,
          })),
          select: { id: true, ruta: true, esPrincipal: true, orden: true },
        });
      });
      files.forEach(file => { file.committed = true; });
      return created;
    } catch (error) { await require('../infrastructure/storage/imageStore').compensate(files); throw error; }
  }

  async getCatalogProducts() {
    return require('../modules/catalog/listService').smallLegacyList('catalog');
  }

  async getCatalogProductByInventoryId(inventoryId) {
    const id = validateId(inventoryId);
    const inventory = await prisma.tinventario.findUnique({
      where: { id, ...availableInventory },
      select: {
        ...catalogSelect,
        tproductos: { select: {
          ...catalogSelect.tproductos.select,
          tinventario: {
            where: availableInventory,
            select: { id: true, sucursal: true, cantidad: true, reservado: true, tsucursales: catalogSelect.tsucursales }
          }
        } }
      }
    });

    if (!inventory || !inventory.tproductos) throw new AppError(404, 'NOT_FOUND', 'Producto no encontrado.');

    const product = this.formatCatalogItem(inventory);
    product.disponibilidad = inventory.tproductos.tinventario.map((item) => ({
      id: item.id,
      sucursal: item.sucursal,
      sucursal_nombre: item.tsucursales?.nombre,
      cantidad: item.cantidad - item.reservado
    }));

    return product;
  }

  async getProductById(id) {
    const product = await ProductRepository.findById(validateId(id), { select: productSelect });
    if (!product) throw new AppError(404, 'NOT_FOUND', 'Producto no encontrado.');
    return productDto(product);
  }

  async updateProduct(id, payload, requestIp, adminId) {
    const { rutaPrincipal, ...data } = productSchema(payload);
    const productId = validateId(id);
    const updated = await prisma.$transaction(async tx => {
      const where = { id: productId };
      await tx.tproductos.update({ where, data, select: { id: true } });
      if (rutaPrincipal !== undefined) {
        await tx.$queryRaw`SELECT id FROM tproductos WHERE id = ${productId} FOR UPDATE`;
        const primary = await tx.tproducto_imagenes.findFirst({
          where: { producto: productId, esPrincipal: true }, select: { id: true },
        });
        if (primary && rutaPrincipal) {
          await tx.tproducto_imagenes.update({ where: { id: primary.id }, data: { ruta: rutaPrincipal } });
        } else if (rutaPrincipal) {
          await tx.tproducto_imagenes.create({ data: { producto: productId, ruta: rutaPrincipal, esPrincipal: true } });
        } else if (primary) {
          await tx.tproducto_imagenes.delete({ where: { id: primary.id } });
          const next = await tx.tproducto_imagenes.findFirst({
            where: { producto: productId }, orderBy: [{ orden: 'asc' }, { id: 'asc' }], select: { id: true },
          });
          if (next) await tx.tproducto_imagenes.update({ where: { id: next.id }, data: { esPrincipal: true } });
        }
      }
      return tx.tproductos.findUniqueOrThrow({ where, select: productSelect });
    });

    await writeActivityLog(null, {
      usuario: adminId,
      modulo: "productos",
      accion: "actualizar_producto",
      descripcion: `Se actualizó el producto ${updated.nombre}.`,
      entidad: "tproductos",
      entidadId: productId,
      nivel: "info",
      ip: requestIp,
    });

    return productDto(updated);
  }

  async deactivateProduct(id, requestIp, adminId) {
    const productId = validateId(id);
    const updated = await prisma.tproductos.update({
      where: { id: productId }, data: { estatus: 'INACTIVO' }, select: productSelect,
    });

    await writeActivityLog(null, {
      usuario: adminId,
      modulo: "productos",
      accion: "desactivar_producto",
      descripcion: `Se desactivó el producto ${updated.nombre}.`,
      entidad: "tproductos",
      entidadId: productId,
      nivel: "info",
      ip: requestIp,
    });

    return productDto(updated);
  }

  async updateProductFromLegacyPayload(payload, requestIp, adminId) {
    if (!payload.id) throw new AppError(400, 'INVALID_INPUT', 'El id del producto es obligatorio.');
    return this.updateProduct(payload.id, payload, requestIp, adminId);
  }

  // Lógica de Inventario
  async updateStock(payload, requestIp, adminId) {
    object(payload, ['productoId', 'sucursalId', 'operacion', 'cantidad', 'expectedVersion', 'reason']);
    const { integer } = require('../modules/inventory/inventoryValidation');
    const inventory = await InventoryRepository.findByProductAndBranch(integer(payload.productoId, 'producto', 1), integer(payload.sucursalId, 'sucursal', 1));
    if (!inventory) throw new (require('../utils/AppError'))(404, 'NOT_FOUND', 'Crea el inventario antes de ajustar existencias.');
    return inventoryDto(await require('../modules/inventory/inventoryService').adjustStock({ inventoryId: inventory.id, operation: payload.operacion, quantity: payload.cantidad, expectedVersion: payload.expectedVersion, reason: payload.reason, actorId: adminId }));
  }
}

const service = new ProductService();
for (const name of ['createProduct', 'updateProduct']) {
  const method = service[name].bind(service);
  service[name] = (...args) => {
    const index = name === 'createProduct' ? 0 : 1;
    return require('../infrastructure/storage/pendingImages').withProductImages(args[index], payload => { args[index] = payload; return method(...args); });
  };
}
module.exports = service;
