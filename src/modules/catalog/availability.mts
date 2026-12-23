import type { Prisma } from '@prisma/client';
import prisma from '../../config/prisma.js';

export const availableInventory = {
  estatus: 'ACTIVO',
  cantidad: { gt: prisma.tinventario.fields.reservado },
  tproductos: { estatus: 'ACTIVO', categoria: { isActive: true } },
  tsucursales: { estatus: 'ACTIVO' },
} satisfies Prisma.tinventarioWhereInput;

// Existing carts must still show unavailable items for removal.
export const saleRelations = {
  tproductos: { select: {
    id: true, estatus: true, sku: true, nombre: true, precioVenta: true, precioCompra: true,
    categoria: { select: { isActive: true, nombre: true } },
    imagenes: { select: { ruta: true, esPrincipal: true }, orderBy: { esPrincipal: 'desc' }, take: 1 },
  } },
  tsucursales: { select: { estatus: true, nombre: true } },
} satisfies Prisma.tinventarioInclude;

type Inventory = Prisma.tinventarioGetPayload<{ include: typeof saleRelations }>;

export function isActiveForSale(stock: Inventory): boolean {
  return stock.estatus === 'ACTIVO' && stock.tproductos.estatus === 'ACTIVO'
    && stock.tproductos.categoria.isActive && stock.tsucursales.estatus === 'ACTIVO';
}
