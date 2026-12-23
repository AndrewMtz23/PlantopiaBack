CREATE TABLE "customer_addresses" (
  "id" SERIAL PRIMARY KEY,
  "userId" INTEGER NOT NULL REFERENCES "tusuarios"("id") ON DELETE CASCADE,
  "etiqueta" VARCHAR(40) NOT NULL,
  "nombre" VARCHAR(100) NOT NULL,
  "telefono" VARCHAR(10) NOT NULL,
  "domicilio" VARCHAR(450) NOT NULL,
  "ciudad" VARCHAR(120) NOT NULL,
  "estadoDireccion" VARCHAR(120) NOT NULL,
  "codigoPostal" VARCHAR(5) NOT NULL,
  "referenciasDomicilio" VARCHAR(500) NOT NULL DEFAULT '',
  "latitud" DECIMAL(10,8),
  "longitud" DECIMAL(11,8),
  "predeterminada" BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT "customer_addresses_coordinates" CHECK (
    ("latitud" IS NULL AND "longitud" IS NULL) OR
    ("latitud" IS NOT NULL AND "longitud" IS NOT NULL AND "latitud" BETWEEN -90 AND 90 AND "longitud" BETWEEN -180 AND 180)
  )
);
CREATE INDEX "customer_addresses_userId_idx" ON "customer_addresses"("userId");
CREATE UNIQUE INDEX "customer_addresses_one_default" ON "customer_addresses"("userId") WHERE "predeterminada";
