ALTER TABLE "tusuarios" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3);
CREATE TABLE "email_verifications" (
  "userId" INTEGER PRIMARY KEY REFERENCES "tusuarios"("id") ON DELETE CASCADE,
  "tokenHash" CHAR(64) NOT NULL UNIQUE,
  "email" VARCHAR(254) NOT NULL,
  "tokenVersion" INTEGER NOT NULL,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE FUNCTION clear_email_verification_on_change() RETURNS trigger AS $$
BEGIN
  IF NEW.correo IS DISTINCT FROM OLD.correo THEN
    NEW."emailVerifiedAt" := NULL;
    DELETE FROM "email_verifications" WHERE "userId" = OLD.id;
    DELETE FROM "password_resets" WHERE "userId" = OLD.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER clear_email_verification BEFORE UPDATE OF correo ON "tusuarios"
FOR EACH ROW EXECUTE FUNCTION clear_email_verification_on_change();
