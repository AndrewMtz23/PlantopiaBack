BEGIN;
/*
  Warnings:

  - The `isActive` column on the `tcategorias` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - You are about to drop the column `cobradoPor` on the `tpagos` table. All the data in the column will be lost.
  - You are about to drop the column `direccionEntrega` on the `tpagos` table. All the data in the column will be lost.
  - You are about to drop the column `envio` on the `tpagos` table. All the data in the column will be lost.
  - You are about to drop the column `estadoEntrega` on the `tpagos` table. All the data in the column will be lost.
  - You are about to drop the column `fechaActualizacion` on the `tpagos` table. All the data in the column will be lost.
  - You are about to drop the column `fechaEstimadaEntrega` on the `tpagos` table. All the data in the column will be lost.
  - You are about to drop the column `fechaRegistro` on the `tpagos` table. All the data in the column will be lost.
  - You are about to drop the column `guiaEntrega` on the `tpagos` table. All the data in the column will be lost.
  - You are about to drop the column `iva` on the `tpagos` table. All the data in the column will be lost.
  - You are about to drop the column `notasEntrega` on the `tpagos` table. All the data in the column will be lost.
  - You are about to drop the column `repartidorId` on the `tpagos` table. All the data in the column will be lost.
  - You are about to drop the column `requestHash` on the `tpagos` table. All the data in the column will be lost.
  - You are about to drop the column `subtotal` on the `tpagos` table. All the data in the column will be lost.
  - You are about to drop the column `total` on the `tpagos` table. All the data in the column will be lost.
  - You are about to drop the column `usuario` on the `tpagos` table. All the data in the column will be lost.
  - The `estado` column on the `tpagos` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - You are about to drop the column `subtotal` on the `tpedido` table. All the data in the column will be lost.
  - You are about to drop the column `fechaRegistro` on the `tproducto_imagenes` table. All the data in the column will be lost.
  - The `esPrincipal` column on the `tproducto_imagenes` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - You are about to drop the column `categoria` on the `tproductos` table. All the data in the column will be lost.
  - You are about to drop the column `imagen` on the `tproductos` table. All the data in the column will be lost.
  - You are about to drop the column `imagenUrl` on the `tproductos` table. All the data in the column will be lost.
  - The `fechaContrato` column on the `tproveedores` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - You are about to drop the column `gerente` on the `tsucursales` table. All the data in the column will be lost.
  - You are about to drop the column `ciudad` on the `tusuarios` table. All the data in the column will be lost.
  - You are about to drop the column `codigoPostal` on the `tusuarios` table. All the data in the column will be lost.
  - You are about to drop the column `domicilio` on the `tusuarios` table. All the data in the column will be lost.
  - You are about to drop the column `estadoDireccion` on the `tusuarios` table. All the data in the column will be lost.
  - You are about to drop the column `latitud` on the `tusuarios` table. All the data in the column will be lost.
  - You are about to drop the column `longitud` on the `tusuarios` table. All the data in the column will be lost.
  - You are about to drop the column `referenciasDomicilio` on the `tusuarios` table. All the data in the column will be lost.
  - The `fechaNacimiento` column on the `tusuarios` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - You are about to drop the column `fechaRegistro` on the `tventas` table. All the data in the column will be lost.
  - You are about to drop the column `pago` on the `tventas` table. All the data in the column will be lost.
  - You are about to drop the column `usuario` on the `tventas` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[idempotencyKey]` on the table `tpagos` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[proveedor,referencia]` on the table `tpagos` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[sku]` on the table `tproductos` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[slug]` on the table `tproductos` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[pedidoId,inventario]` on the table `tventas` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `updatedAt` to the `customer_addresses` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updatedAt` to the `tcategorias` table without a default value. This is not possible if the table is not empty.
  - Made the column `slug` on table `tcategorias` required. This step will fail if there are existing NULL values in that column.
  - Made the column `descripcion` on table `tcategorias` required. This step will fail if there are existing NULL values in that column.
  - Added the required column `updatedAt` to the `tinventario` table without a default value. This is not possible if the table is not empty.
  - Changed the type of `estatus` on the `tinventario` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.
  - Added the required column `monto` to the `tpagos` table without a default value. This is not possible if the table is not empty.
  - Added the required column `pedidoId` to the `tpagos` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updatedAt` to the `tpagos` table without a default value. This is not possible if the table is not empty.
  - Changed the type of `metodo` on the `tpagos` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.
  - Made the column `idempotencyKey` on table `tpagos` required. This step will fail if there are existing NULL values in that column.
  - Added the required column `updatedAt` to the `tpedido` table without a default value. This is not possible if the table is not empty.
  - Added the required column `categoriaId` to the `tproductos` table without a default value. This is not possible if the table is not empty.
  - Added the required column `sku` to the `tproductos` table without a default value. This is not possible if the table is not empty.
  - Added the required column `slug` to the `tproductos` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updatedAt` to the `tproductos` table without a default value. This is not possible if the table is not empty.
  - Changed the type of `estatus` on the `tproductos` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.
  - Added the required column `updatedAt` to the `tproveedores` table without a default value. This is not possible if the table is not empty.
  - Changed the type of `estatus` on the `tproveedores` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.
  - Added the required column `updatedAt` to the `tsucursales` table without a default value. This is not possible if the table is not empty.
  - Changed the type of `estatus` on the `tsucursales` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.
  - Added the required column `updatedAt` to the `tusuarios` table without a default value. This is not possible if the table is not empty.
  - Changed the type of `estatus` on the `tusuarios` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.
  - Changed the type of `tipo` on the `tusuarios` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.
  - Added the required column `nombreProducto` to the `tventas` table without a default value. This is not possible if the table is not empty.
  - Added the required column `pedidoId` to the `tventas` table without a default value. This is not possible if the table is not empty.
  - Added the required column `sku` to the `tventas` table without a default value. This is not possible if the table is not empty.
  - Made the column `costoUnitario` on table `tventas` required. This step will fail if there are existing NULL values in that column.
  - Made the column `inventario` on table `tventas` required. This step will fail if there are existing NULL values in that column.
  - Made the column `precioUnitario` on table `tventas` required. This step will fail if there are existing NULL values in that column.
  - Made the column `sucursal` on table `tventas` required. This step will fail if there are existing NULL values in that column.

*/
-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMINISTRADOR', 'CLIENTE', 'EMPLEADO', 'REPARTIDOR');

-- CreateEnum
CREATE TYPE "RecordStatus" AS ENUM ('ACTIVO', 'INACTIVO');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDIENTE', 'PAGADO', 'PREPARANDO', 'ENVIADO', 'ENTREGADO', 'CANCELADO', 'REEMBOLSADO');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'OTRO');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDIENTE', 'AUTORIZADO', 'PAGADO', 'FALLIDO', 'CANCELADO', 'REEMBOLSADO_PARCIAL', 'REEMBOLSADO');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDIENTE', 'COMPLETADO', 'FALLIDO');

-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('PREPARANDO', 'EN_CAMINO', 'ENTREGADO', 'FALLIDO', 'DEVUELTO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('ACTIVA', 'CONFIRMADA', 'LIBERADA', 'VENCIDA');

-- CreateEnum
CREATE TYPE "AuthProvider" AS ENUM ('GOOGLE', 'APPLE');

-- CreateEnum
CREATE TYPE "LegalDocument" AS ENUM ('AVISO_PRIVACIDAD', 'TERMINOS');

-- DropForeignKey
ALTER TABLE "customer_addresses" DROP CONSTRAINT "customer_addresses_userId_fkey";

-- DropForeignKey
ALTER TABLE "email_verifications" DROP CONSTRAINT "email_verifications_userId_fkey";

-- DropForeignKey
ALTER TABLE "password_resets" DROP CONSTRAINT "password_resets_userId_fkey";

-- DropForeignKey
ALTER TABLE "tinventario" DROP CONSTRAINT "producto";

-- DropForeignKey
ALTER TABLE "tinventario" DROP CONSTRAINT "proveedor";

-- DropForeignKey
ALTER TABLE "tinventario" DROP CONSTRAINT "sucursal";

-- DropForeignKey
ALTER TABLE "tlista" DROP CONSTRAINT "idInventario";

-- DropForeignKey
ALTER TABLE "tlista" DROP CONSTRAINT "idUsuario";

-- DropForeignKey
ALTER TABLE "tpagos" DROP CONSTRAINT "tpagos_repartidorId_fkey";

-- DropForeignKey
ALTER TABLE "tpagos" DROP CONSTRAINT "tpagos_usuario_fkey";

-- DropForeignKey
ALTER TABLE "tpedido" DROP CONSTRAINT "inventario";

-- DropForeignKey
ALTER TABLE "tpedido" DROP CONSTRAINT "usuario";

-- DropForeignKey
ALTER TABLE "tproducto_imagenes" DROP CONSTRAINT "tproducto_imagenes_producto_fkey";

-- DropForeignKey
ALTER TABLE "tventas" DROP CONSTRAINT "fk_idProducto";

-- DropForeignKey
ALTER TABLE "tventas" DROP CONSTRAINT "idCliente";

-- DropForeignKey
ALTER TABLE "tventas" DROP CONSTRAINT "tventas_pago_fkey";

-- DropIndex
DROP INDEX "producto_idx";

-- DropIndex
DROP INDEX "idUsuario_idx";

-- DropIndex
DROP INDEX "idx_tlogs_entidad";

-- DropIndex
DROP INDEX "idx_tpagos_estado";

-- DropIndex
DROP INDEX "idx_tpagos_metodo";

-- DropIndex
DROP INDEX "idx_tpagos_usuario";

-- DropIndex
DROP INDEX "tpagos_usuario_idempotencyKey_key";

-- DropIndex
DROP INDEX "usuario_idx";

-- DropIndex
DROP INDEX "idx_tproducto_imagenes_orden";

-- DropIndex
DROP INDEX "idx_tproducto_imagenes_producto";

-- DropIndex
DROP INDEX "idProducto";

-- DropIndex
DROP INDEX "id_usuario_idx";

-- AlterTable
ALTER TABLE "customer_addresses" ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL;

-- AlterTable
ALTER TABLE "email_verifications" ALTER COLUMN "requestedAt" SET DATA TYPE TIMESTAMPTZ(3),
ALTER COLUMN "expiresAt" SET DATA TYPE TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "inventory_movements" ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "password_resets" ALTER COLUMN "requestedAt" SET DATA TYPE TIMESTAMPTZ(3),
ALTER COLUMN "expiresAt" SET DATA TYPE TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "tcategorias" ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL,
ALTER COLUMN "slug" SET NOT NULL,
ALTER COLUMN "descripcion" SET NOT NULL,
DROP COLUMN "isActive",
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "tinventario" ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "reservado" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL,
DROP COLUMN "estatus",
ADD COLUMN     "estatus" "RecordStatus" NOT NULL,
ALTER COLUMN "cantidad" SET DEFAULT 0;

-- AlterTable
ALTER TABLE "tlista" ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "tlogs" ALTER COLUMN "fechaRegistro" SET DATA TYPE TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "tpagos" DROP COLUMN "cobradoPor",
DROP COLUMN "direccionEntrega",
DROP COLUMN "envio",
DROP COLUMN "estadoEntrega",
DROP COLUMN "fechaActualizacion",
DROP COLUMN "fechaEstimadaEntrega",
DROP COLUMN "fechaRegistro",
DROP COLUMN "guiaEntrega",
DROP COLUMN "iva",
DROP COLUMN "notasEntrega",
DROP COLUMN "repartidorId",
DROP COLUMN "requestHash",
DROP COLUMN "subtotal",
DROP COLUMN "total",
DROP COLUMN "usuario",
ADD COLUMN     "cobradoPorId" INTEGER,
ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "moneda" CHAR(3) NOT NULL DEFAULT 'MXN',
ADD COLUMN     "monto" DECIMAL(12,2) NOT NULL,
ADD COLUMN     "pedidoId" INTEGER NOT NULL,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL,
DROP COLUMN "metodo",
ADD COLUMN     "metodo" "PaymentMethod" NOT NULL,
DROP COLUMN "estado",
ADD COLUMN     "estado" "PaymentStatus" NOT NULL DEFAULT 'PENDIENTE',
ALTER COLUMN "referencia" SET DATA TYPE VARCHAR(160),
ALTER COLUMN "fechaCobro" SET DATA TYPE TIMESTAMPTZ(3),
ALTER COLUMN "idempotencyKey" SET NOT NULL;

-- AlterTable
ALTER TABLE "tpedido" DROP COLUMN "subtotal",
ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL;

-- AlterTable
ALTER TABLE "tproducto_imagenes" DROP COLUMN "fechaRegistro",
ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "textoAlt" VARCHAR(255),
DROP COLUMN "esPrincipal",
ADD COLUMN     "esPrincipal" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "tproductos" DROP COLUMN "categoria",
DROP COLUMN "imagen",
DROP COLUMN "imagenUrl",
ADD COLUMN     "categoriaId" INTEGER NOT NULL,
ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "sku" VARCHAR(64) NOT NULL,
ADD COLUMN     "slug" VARCHAR(180) NOT NULL,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL,
DROP COLUMN "estatus",
ADD COLUMN     "estatus" "RecordStatus" NOT NULL,
ALTER COLUMN "nombre" SET DATA TYPE VARCHAR(150),
ALTER COLUMN "detalles" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "tproveedores" ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL,
DROP COLUMN "estatus",
ADD COLUMN     "estatus" "RecordStatus" NOT NULL,
ALTER COLUMN "marca" SET DATA TYPE VARCHAR(100),
ALTER COLUMN "representante" SET DATA TYPE VARCHAR(100),
ALTER COLUMN "correo" SET DATA TYPE VARCHAR(254),
DROP COLUMN "fechaContrato",
ADD COLUMN     "fechaContrato" DATE;

-- AlterTable
ALTER TABLE "tsucursales" DROP COLUMN "gerente",
ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "gerenteId" INTEGER,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL,
DROP COLUMN "estatus",
ADD COLUMN     "estatus" "RecordStatus" NOT NULL,
ALTER COLUMN "nombre" SET DATA TYPE VARCHAR(100);

-- AlterTable
ALTER TABLE "tusuarios" DROP COLUMN "ciudad",
DROP COLUMN "codigoPostal",
DROP COLUMN "domicilio",
DROP COLUMN "estadoDireccion",
DROP COLUMN "latitud",
DROP COLUMN "longitud",
DROP COLUMN "referenciasDomicilio",
ADD COLUMN     "anonymizedAt" TIMESTAMPTZ(3),
ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL,
DROP COLUMN "estatus",
ADD COLUMN     "estatus" "RecordStatus" NOT NULL,
DROP COLUMN "tipo",
ADD COLUMN     "tipo" "UserRole" NOT NULL,
ALTER COLUMN "clave" DROP NOT NULL,
ALTER COLUMN "nombre" SET DATA TYPE VARCHAR(100),
DROP COLUMN "fechaNacimiento",
ADD COLUMN     "fechaNacimiento" DATE,
ALTER COLUMN "genero" DROP NOT NULL,
ALTER COLUMN "telefono" DROP NOT NULL,
ALTER COLUMN "emailVerifiedAt" SET DATA TYPE TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "tventas" DROP COLUMN "fechaRegistro",
DROP COLUMN "pago",
DROP COLUMN "usuario",
ADD COLUMN     "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "descuento" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "nombreProducto" VARCHAR(150) NOT NULL,
ADD COLUMN     "pedidoId" INTEGER NOT NULL,
ADD COLUMN     "sku" VARCHAR(64) NOT NULL,
ALTER COLUMN "costoUnitario" SET NOT NULL,
ALTER COLUMN "inventario" SET NOT NULL,
ALTER COLUMN "precioUnitario" SET NOT NULL,
ALTER COLUMN "sucursal" SET NOT NULL;

-- CreateTable
CREATE TABLE "auth_accounts" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "proveedor" "AuthProvider" NOT NULL,
    "providerAccountId" VARCHAR(255) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "legal_acceptances" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "documento" "LegalDocument" NOT NULL,
    "version" VARCHAR(30) NOT NULL,
    "ip" VARCHAR(80),
    "aceptadoAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_acceptances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_reservations" (
    "id" SERIAL NOT NULL,
    "inventoryId" INTEGER NOT NULL,
    "orderId" INTEGER NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "estado" "ReservationStatus" NOT NULL DEFAULT 'ACTIVA',
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inventory_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" SERIAL NOT NULL,
    "folio" VARCHAR(30) NOT NULL,
    "userId" INTEGER NOT NULL,
    "estado" "OrderStatus" NOT NULL DEFAULT 'PENDIENTE',
    "moneda" CHAR(3) NOT NULL DEFAULT 'MXN',
    "subtotal" DECIMAL(12,2) NOT NULL,
    "descuento" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "iva" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "envio" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL,
    "direccionEnvio" JSONB NOT NULL,
    "notas" VARCHAR(500),
    "idempotencyKey" VARCHAR(120) NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_status_history" (
    "id" SERIAL NOT NULL,
    "orderId" INTEGER NOT NULL,
    "estadoAnterior" "OrderStatus",
    "estadoNuevo" "OrderStatus" NOT NULL,
    "actorId" INTEGER,
    "nota" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_events" (
    "id" SERIAL NOT NULL,
    "proveedor" VARCHAR(60) NOT NULL,
    "eventId" VARCHAR(160) NOT NULL,
    "tipo" VARCHAR(100) NOT NULL,
    "pagoId" INTEGER,
    "payload" JSONB NOT NULL,
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "ultimoError" VARCHAR(500),
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMPTZ(3),

    CONSTRAINT "payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" SERIAL NOT NULL,
    "pagoId" INTEGER NOT NULL,
    "monto" DECIMAL(12,2) NOT NULL,
    "motivo" VARCHAR(500) NOT NULL,
    "estado" "RefundStatus" NOT NULL DEFAULT 'PENDIENTE',
    "referencia" VARCHAR(160),
    "idempotencyKey" VARCHAR(120) NOT NULL,
    "autorizadoPorId" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipments" (
    "id" SERIAL NOT NULL,
    "pedidoId" INTEGER NOT NULL,
    "estado" "ShipmentStatus" NOT NULL DEFAULT 'PREPARANDO',
    "repartidorId" INTEGER,
    "paqueteria" VARCHAR(80),
    "guia" VARCHAR(120),
    "fechaEstimada" DATE,
    "enviadoAt" TIMESTAMPTZ(3),
    "entregadoAt" TIMESTAMPTZ(3),
    "notas" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipment_items" (
    "id" SERIAL NOT NULL,
    "shipmentId" INTEGER NOT NULL,
    "ventaId" INTEGER NOT NULL,
    "cantidad" INTEGER NOT NULL,

    CONSTRAINT "shipment_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "auth_accounts_proveedor_providerAccountId_key" ON "auth_accounts"("proveedor", "providerAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "auth_accounts_userId_proveedor_key" ON "auth_accounts"("userId", "proveedor");

-- CreateIndex
CREATE UNIQUE INDEX "legal_acceptances_userId_documento_version_key" ON "legal_acceptances"("userId", "documento", "version");

-- CreateIndex
CREATE INDEX "inventory_reservations_inventoryId_idx" ON "inventory_reservations"("inventoryId");

-- CreateIndex
CREATE INDEX "inventory_reservations_estado_expiresAt_idx" ON "inventory_reservations"("estado", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_reservations_orderId_inventoryId_key" ON "inventory_reservations"("orderId", "inventoryId");

-- CreateIndex
CREATE UNIQUE INDEX "orders_folio_key" ON "orders"("folio");

-- CreateIndex
CREATE INDEX "orders_userId_createdAt_idx" ON "orders"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "orders_estado_createdAt_idx" ON "orders"("estado", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "orders_userId_idempotencyKey_key" ON "orders"("userId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "order_status_history_orderId_createdAt_idx" ON "order_status_history"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "order_status_history_actorId_idx" ON "order_status_history"("actorId");

-- CreateIndex
CREATE INDEX "payment_events_pagoId_idx" ON "payment_events"("pagoId");

-- CreateIndex
CREATE INDEX "payment_events_processedAt_receivedAt_idx" ON "payment_events"("processedAt", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "payment_events_proveedor_eventId_key" ON "payment_events"("proveedor", "eventId");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_idempotencyKey_key" ON "refunds"("idempotencyKey");

-- CreateIndex
CREATE INDEX "refunds_autorizadoPorId_idx" ON "refunds"("autorizadoPorId");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_pagoId_referencia_key" ON "refunds"("pagoId", "referencia");

-- CreateIndex
CREATE INDEX "shipments_pedidoId_idx" ON "shipments"("pedidoId");

-- CreateIndex
CREATE INDEX "shipments_repartidorId_estado_idx" ON "shipments"("repartidorId", "estado");

-- CreateIndex
CREATE INDEX "shipments_estado_createdAt_idx" ON "shipments"("estado", "createdAt");

-- CreateIndex
CREATE INDEX "shipment_items_ventaId_idx" ON "shipment_items"("ventaId");

-- CreateIndex
CREATE UNIQUE INDEX "shipment_items_shipmentId_ventaId_key" ON "shipment_items"("shipmentId", "ventaId");

-- CreateIndex
CREATE INDEX "inventory_movements_inventoryId_createdAt_idx" ON "inventory_movements"("inventoryId", "createdAt");

-- CreateIndex
CREATE INDEX "inventory_movements_actorId_idx" ON "inventory_movements"("actorId");

-- CreateIndex
CREATE INDEX "tlogs_entidad_entidadId_idx" ON "tlogs"("entidad", "entidadId");

-- CreateIndex
CREATE UNIQUE INDEX "tpagos_idempotencyKey_key" ON "tpagos"("idempotencyKey");

-- CreateIndex
CREATE INDEX "tpagos_pedidoId_idx" ON "tpagos"("pedidoId");

-- CreateIndex
CREATE INDEX "tpagos_estado_createdAt_idx" ON "tpagos"("estado", "createdAt");

-- CreateIndex
CREATE INDEX "tpagos_cobradoPorId_idx" ON "tpagos"("cobradoPorId");

-- CreateIndex
CREATE UNIQUE INDEX "tpagos_proveedor_referencia_key" ON "tpagos"("proveedor", "referencia");

-- CreateIndex
CREATE INDEX "tproducto_imagenes_producto_orden_idx" ON "tproducto_imagenes"("producto", "orden");

-- CreateIndex
CREATE UNIQUE INDEX "tproductos_sku_key" ON "tproductos"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "tproductos_slug_key" ON "tproductos"("slug");

-- CreateIndex
CREATE INDEX "tproductos_categoriaId_estatus_idx" ON "tproductos"("categoriaId", "estatus");

-- CreateIndex
CREATE INDEX "tsucursales_gerenteId_idx" ON "tsucursales"("gerenteId");

-- CreateIndex
CREATE INDEX "tusuarios_tipo_estatus_idx" ON "tusuarios"("tipo", "estatus");

-- CreateIndex
CREATE INDEX "tventas_producto_createdAt_idx" ON "tventas"("producto", "createdAt");

-- CreateIndex
CREATE INDEX "tventas_inventario_idx" ON "tventas"("inventario");

-- CreateIndex
CREATE INDEX "tventas_sucursal_createdAt_idx" ON "tventas"("sucursal", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "tventas_pedidoId_inventario_key" ON "tventas"("pedidoId", "inventario");

-- AddForeignKey
ALTER TABLE "auth_accounts" ADD CONSTRAINT "auth_accounts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "tusuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "legal_acceptances" ADD CONSTRAINT "legal_acceptances_userId_fkey" FOREIGN KEY ("userId") REFERENCES "tusuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_userId_fkey" FOREIGN KEY ("userId") REFERENCES "tusuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_resets" ADD CONSTRAINT "password_resets_userId_fkey" FOREIGN KEY ("userId") REFERENCES "tusuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_verifications" ADD CONSTRAINT "email_verifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "tusuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tproductos" ADD CONSTRAINT "tproductos_categoriaId_fkey" FOREIGN KEY ("categoriaId") REFERENCES "tcategorias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tproducto_imagenes" ADD CONSTRAINT "tproducto_imagenes_producto_fkey" FOREIGN KEY ("producto") REFERENCES "tproductos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tsucursales" ADD CONSTRAINT "tsucursales_gerenteId_fkey" FOREIGN KEY ("gerenteId") REFERENCES "tusuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tinventario" ADD CONSTRAINT "tinventario_producto_fkey" FOREIGN KEY ("producto") REFERENCES "tproductos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tinventario" ADD CONSTRAINT "tinventario_proveedor_fkey" FOREIGN KEY ("proveedor") REFERENCES "tproveedores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tinventario" ADD CONSTRAINT "tinventario_sucursal_fkey" FOREIGN KEY ("sucursal") REFERENCES "tsucursales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "tusuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "tinventario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tlista" ADD CONSTRAINT "tlista_inventario_fkey" FOREIGN KEY ("inventario") REFERENCES "tinventario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tlista" ADD CONSTRAINT "tlista_usuario_fkey" FOREIGN KEY ("usuario") REFERENCES "tusuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tpedido" ADD CONSTRAINT "tpedido_inventario_fkey" FOREIGN KEY ("inventario") REFERENCES "tinventario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tpedido" ADD CONSTRAINT "tpedido_usuario_fkey" FOREIGN KEY ("usuario") REFERENCES "tusuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "tusuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tventas" ADD CONSTRAINT "tventas_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tventas" ADD CONSTRAINT "tventas_producto_fkey" FOREIGN KEY ("producto") REFERENCES "tproductos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tventas" ADD CONSTRAINT "tventas_inventario_fkey" FOREIGN KEY ("inventario") REFERENCES "tinventario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tventas" ADD CONSTRAINT "tventas_sucursal_fkey" FOREIGN KEY ("sucursal") REFERENCES "tsucursales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "tusuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tpagos" ADD CONSTRAINT "tpagos_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tpagos" ADD CONSTRAINT "tpagos_cobradoPorId_fkey" FOREIGN KEY ("cobradoPorId") REFERENCES "tusuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_pagoId_fkey" FOREIGN KEY ("pagoId") REFERENCES "tpagos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_pagoId_fkey" FOREIGN KEY ("pagoId") REFERENCES "tpagos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_autorizadoPorId_fkey" FOREIGN KEY ("autorizadoPorId") REFERENCES "tusuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_repartidorId_fkey" FOREIGN KEY ("repartidorId") REFERENCES "tusuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipment_items" ADD CONSTRAINT "shipment_items_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "shipments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipment_items" ADD CONSTRAINT "shipment_items_ventaId_fkey" FOREIGN KEY ("ventaId") REFERENCES "tventas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tlogs" ADD CONSTRAINT "tlogs_usuario_fkey" FOREIGN KEY ("usuario") REFERENCES "tusuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "nombre" RENAME TO "tcategorias_nombre_key";

-- RenameIndex
ALTER INDEX "slug" RENAME TO "tcategorias_slug_key";

-- RenameIndex
ALTER INDEX "proveedor_idx" RENAME TO "tinventario_proveedor_idx";

-- RenameIndex
ALTER INDEX "sucursal_idx" RENAME TO "tinventario_sucursal_idx";

-- RenameIndex
ALTER INDEX "idInventario_idx" RENAME TO "tlista_inventario_idx";

-- RenameIndex
ALTER INDEX "uniq_tlista_usuario_inventario" RENAME TO "tlista_usuario_inventario_key";

-- RenameIndex
ALTER INDEX "idx_tlogs_fecha" RENAME TO "tlogs_fechaRegistro_idx";

-- RenameIndex
ALTER INDEX "idx_tlogs_modulo" RENAME TO "tlogs_modulo_idx";

-- RenameIndex
ALTER INDEX "idx_tlogs_usuario" RENAME TO "tlogs_usuario_idx";

-- RenameIndex
ALTER INDEX "inventario_idx" RENAME TO "tpedido_inventario_idx";

DROP INDEX IF EXISTS customer_addresses_one_default;
-- Inventario
ALTER TABLE tinventario
  ADD CONSTRAINT tinventario_cantidad_chk CHECK (cantidad >= 0),
  ADD CONSTRAINT tinventario_reservado_chk CHECK (reservado >= 0 AND reservado <= cantidad);
ALTER TABLE inventory_movements
  ADD CONSTRAINT inventory_movements_saldo_chk
  CHECK ("before" >= 0 AND "after" >= 0 AND "after" = "before" + delta);
ALTER TABLE inventory_reservations
  ADD CONSTRAINT inventory_reservations_cantidad_chk CHECK (cantidad > 0);

-- Catálogo y carrito
ALTER TABLE tproductos
  ADD CONSTRAINT tproductos_precios_chk CHECK ("precioVenta" >= 0 AND "precioCompra" >= 0);
ALTER TABLE tpedido
  ADD CONSTRAINT tpedido_cantidad_chk CHECK (cantidad > 0);

-- Pedidos, pagos y envíos
ALTER TABLE orders
  ADD CONSTRAINT orders_montos_chk
  CHECK (subtotal >= 0 AND descuento >= 0 AND iva >= 0 AND envio >= 0 AND total >= 0);
ALTER TABLE tventas
  ADD CONSTRAINT tventas_montos_chk
  CHECK (cantidad > 0 AND "precioUnitario" >= 0 AND "costoUnitario" >= 0 AND descuento >= 0 AND total >= 0);
ALTER TABLE tpagos
  ADD CONSTRAINT tpagos_monto_chk CHECK (monto > 0),
  ADD CONSTRAINT tpagos_referencia_chk CHECK (referencia IS NULL OR proveedor IS NOT NULL);
ALTER TABLE refunds
  ADD CONSTRAINT refunds_monto_chk CHECK (monto > 0);
ALTER TABLE shipment_items
  ADD CONSTRAINT shipment_items_cantidad_chk CHECK (cantidad > 0);

-- Unicidad que Prisma no expresa en este esquema
CREATE UNIQUE INDEX customer_addresses_predeterminada_key
  ON customer_addresses ("userId") WHERE predeterminada;
CREATE UNIQUE INDEX tproducto_imagenes_principal_key
  ON tproducto_imagenes (producto) WHERE "esPrincipal";
CREATE UNIQUE INDEX tusuarios_correo_lower_key
  ON tusuarios (lower(correo));

COMMIT;
