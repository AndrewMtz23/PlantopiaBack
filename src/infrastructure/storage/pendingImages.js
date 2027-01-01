const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { uploadsRoot, validateImage } = require('./imageStore');
const AppError = require('../../utils/AppError');
const root = path.join(path.dirname(uploadsRoot), '.pending-product-images');
const prefix = '/uploads/pending/';
const pattern = /^[0-9a-f-]{36}\.webp$/;
const lifetime = 60 * 60 * 1000;
function pendingPath(url) {
  const name = typeof url === 'string' && url.startsWith(prefix) ? url.slice(prefix.length) : '';
  if (!pattern.test(name)) throw new AppError(400, 'INVALID_IMAGE', 'Referencia de imagen invalida.');
  return path.join(root, name);
}
async function stageProductImage(file) {
  const image = file.validatedImage || await validateImage(file);
  const name = `${randomUUID()}.webp`;
  await fs.mkdir(root, { recursive: true });
  const target = path.join(root, name);
  try { await fs.writeFile(target, image.data, { flag: 'wx' }); }
  catch (error) { if (error.code !== 'EEXIST') await removeFile(target); throw error; }
  return prefix + name;
}
async function getPendingImage(url) {
  const target = pendingPath(url);
  const stat = await fs.stat(target).catch(() => null);
  if (!stat || Date.now() - stat.mtimeMs > lifetime) throw new AppError(404, 'IMAGE_EXPIRED', 'La imagen temporal expiro. Vuelve a seleccionarla.');
  return target;
}
async function removeFile(target) {
  try { await fs.unlink(target); }
  catch (error) {
    if (error.code !== 'ENOENT') require('../logging/logger').writeTechnicalLog({ level: 'error', event: 'image_cleanup_failed' });
  }
}
async function withProductImages(payload, work) {
  const url = payload?.rutaPrincipal;
  if (typeof url !== 'string' || !url.startsWith(prefix)) return work(payload);
  const source = await getPendingImage(url);
  const key = `media/product-${path.basename(source)}`;
  const target = path.join(uploadsRoot, key);
  await fs.mkdir(path.join(uploadsRoot, 'media'), { recursive: true });
  // A deterministic key lets the expiry worker reconcile interrupted promotions.
  await fs.copyFile(source, target, require('node:fs').constants.COPYFILE_EXCL);
  try {
    const result = await work({ ...payload, rutaPrincipal: `/uploads/${key}` });
    await removeFile(source);
    return result;
  } catch (error) {
    await removeFile(target);
    throw error;
  }
}
async function cleanupPendingImages(client) {
  const names = await fs.readdir(root).catch(error => { if (error.code === 'ENOENT') return []; throw error; });
  for (const name of names) {
    if (!pattern.test(name)) continue;
    const pending = path.join(root, name);
    const stat = await fs.stat(pending).catch(() => null);
    if (!stat || Date.now() - stat.mtimeMs <= lifetime) continue;
    const url = `/uploads/media/product-${name}`;
    // If DB is unavailable, leave both files for a later reconciliation.
    const used = await client.tproducto_imagenes.count({ where: { ruta: url } });
    if (!used) await fs.unlink(path.join(uploadsRoot, 'media', `product-${name}`)).catch(error => { if (error.code !== 'ENOENT') throw error; });
    await fs.unlink(pending).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}
module.exports = { stageProductImage, getPendingImage, pendingPath, withProductImages, cleanupPendingImages };
