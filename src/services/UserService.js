const AppError = require('../utils/AppError');
const { randomUUID } = require('node:crypto');
const { object, id } = require('../shared/http/validate');
const { userSchema, legalAcceptance } = require('../modules/identity/userSchemas');
const { userDto } = require('../modules/identity/enums');
const { withTransaction } = require('../infrastructure/db/transaction');
const { changeAccountAccess, requireActiveAdmin } = require('../modules/identity/accountPolicy');
const { appendAudit } = require('../modules/audit/auditService');
const UserRepository = require('../repositories/UserRepository');
const { hashPassword, comparePassword } = require('../utils/passwords');
const { storeUserProfileImage, cleanupTempFile } = require('../utils/imageStorage');
const { deleteStoredImage } = require('../infrastructure/storage/imageStore');

const select = UserRepository.profileSelect;
const missing = () => new AppError(404, 'NOT_FOUND', 'Usuario no encontrado.');

async function removePhoto(path) {
  if (/^\/uploads\/media\/profile-[0-9a-f-]{36}\.webp$/.test(path)) {
    await deleteStoredImage(path.slice('/uploads/'.length));
  }
}

class UserService {
  async createUser(payload, file, requestIp, adminId) {
    const admin = adminId != null;
    let aceptacionesLegales;
    if (!admin) {
      object(payload, ['nombre', 'correo', 'clave', 'privacyVersion', 'termsVersion']);
      aceptacionesLegales = legalAcceptance(payload);
      const { nombre, correo, clave } = payload;
      payload = { nombre, correo, clave };
    }
    const { clave, tipo = 'CLIENTE', estatus = 'ACTIVO', id: _ignored, ...profile } = userSchema(payload, { admin, create: true });
    const data = { ...profile, tipo, estatus, aceptacionesLegales, clave: await hashPassword(clave),
      fotoPerfil: file ? await storeUserProfileImage({ file }) : null };
    const created = await withTransaction(async tx => {
      if (admin) await requireActiveAdmin(tx, adminId);
      const user = await tx.tusuarios.create({ data, select });
      await appendAudit(tx, { actorId: adminId || user.id, action: 'crear_usuario', entity: 'tusuarios', entityId: user.id });
      return user;
    });
    if (file) file.committed = true;
    return userDto(created);
  }

  async getAllUsers() {
    return require('../modules/catalog/listService').smallLegacyList('users');
  }

  async getProfile(userId) {
    const user = await UserRepository.getProfile(userId);
    if (user?.estatus !== 'ACTIVO') throw missing();
    return userDto(user);
  }

  async getUserById(userId, requesterId, isAdmin) {
    if (!isAdmin && Number(userId) !== Number(requesterId)) {
      throw new AppError(403, 'FORBIDDEN', 'No puedes consultar otro usuario.');
    }
    const user = await UserRepository.getProfile(userId);
    if (!user) throw missing();
    return userDto(user);
  }

  async updateProfile(userId, payload, file) {
    return this.saveProfile(id(userId), userSchema(payload), file);
  }

  async updateUser(userId, payload, file, requestIp, adminId) {
    return this.saveProfile(id(userId), userSchema(payload, { admin: true }), file, id(adminId));
  }

  async saveProfile(userId, { id: _ignored, tipo, estatus, clave, ...fields }, file, adminId) {
    if (clave) fields.clave = await hashPassword(clave);
    if (file) fields.fotoPerfil = await storeUserProfileImage({ file });
    const { user, previous } = await withTransaction(async tx => {
      const current = adminId
        ? await changeAccountAccess(tx, { targetId: userId, actorId: adminId, role: tipo, status: estatus })
        : await tx.tusuarios.findUnique({ where: { id: userId, estatus: 'ACTIVO' }, select: { correo: true, fotoPerfil: true } });
      if (!current) throw missing();
      const data = { ...fields };
      if (current.correo !== fields.correo) {
        data.emailVerifiedAt = null;
        await tx.emailVerification.deleteMany({ where: { userId } });
        await tx.passwordReset.deleteMany({ where: { userId } });
      }
      if (clave) data.tokenVersion = { increment: 1 };
      const user = await tx.tusuarios.update({ where: { id: userId }, data, select });
      await appendAudit(tx, { actorId: adminId || userId, action: adminId ? 'editar_usuario' : 'actualizar_perfil',
        entity: 'tusuarios', entityId: userId });
      return { user, previous: current.fotoPerfil };
    });
    if (file) {
      file.committed = true;
      await removePhoto(previous);
    }
    return userDto(user);
  }

  async changePassword(userId, claveActual, nuevaClave, confirmarClave) {
    for (const [field, value] of Object.entries({ claveActual, nuevaClave, confirmarClave })) {
      if (typeof value !== 'string' || Buffer.byteLength(value) > 72) require('../shared/http/validate').invalid(field);
    }
    if (!claveActual || !nuevaClave || !confirmarClave) throw new AppError(400, 'INVALID_INPUT', "Completa todos los campos de contrasena.");
    if (String(nuevaClave).length < 8) throw new AppError(400, 'INVALID_INPUT', "La nueva contrasena debe tener al menos 8 caracteres.");
    if (nuevaClave !== confirmarClave) throw new AppError(400, 'INVALID_INPUT', "La confirmacion no coincide con la nueva contrasena.");
    if (claveActual === nuevaClave) throw new AppError(400, 'INVALID_INPUT', "La nueva contrasena debe ser diferente a la actual.");

    const user = await UserRepository.findById(userId, {select:{clave:true, estatus:true}});
    if (!user || user.estatus !== 'ACTIVO') throw new AppError(404, 'NOT_FOUND', "Usuario no encontrado.");

    const isCurrentValid = await comparePassword(claveActual, user.clave);
    if (!isCurrentValid) throw new AppError(401, 'INVALID_CREDENTIALS', "La contrasena actual no es correcta.");

    const hashedPassword = await hashPassword(nuevaClave);
    await withTransaction(async tx => {
      const changed = await tx.tusuarios.updateMany({ where: { id: Number(userId), clave: user.clave, estatus: 'ACTIVO' }, data: { clave: hashedPassword, tokenVersion: { increment: 1 } } });
      if (changed.count !== 1) throw new AppError(409, 'ACCOUNT_CHANGED', 'La cuenta cambio. Inicia sesion de nuevo.');
      await appendAudit(tx, { actorId: Number(userId), action: 'cambiar_contrasena', entity: 'tusuarios', entityId: Number(userId) });
    });

    return true;
  }

  async deleteUser(userId, adminId) {
    userId = id(userId);
    const photo = await withTransaction(async tx => {
      const user = await changeAccountAccess(tx, { targetId: userId, actorId: adminId, status: 'INACTIVO' });
      await tx.tusuarios.update({
        where: { id: userId }, select: { id: true },
        data: {
          nombre: 'Usuario eliminado', correo: randomUUID() + '@example.invalid',
          clave: null, telefono: null, fechaNacimiento: null, genero: null, fotoPerfil: null,
          emailVerifiedAt: null, anonymizedAt: new Date(), tokenVersion: { increment: 1 },
          cuentasVinculadas: { deleteMany: {} }, direcciones: { deleteMany: {} },
          tlista: { deleteMany: {} }, tpedido: { deleteMany: {} },
        },
      });
      await tx.passwordReset.deleteMany({ where: { userId } });
      await tx.emailVerification.deleteMany({ where: { userId } });
      await tx.customerOrder.updateMany({ where: { userId }, data: { direccionEnvio: {}, notas: null } });
      await tx.shipment.updateMany({ where: { pedido: { userId } }, data: { notas: null } });
      await appendAudit(tx, { actorId: adminId, action: 'anonimizar_usuario', entity: 'tusuarios', entityId: userId });
      return user.fotoPerfil;
    });
    await removePhoto(photo);
    return true;
  }
}

const service = new UserService();
for (const name of ['createUser', 'updateUser', 'updateProfile']) {
  const method = service[name].bind(service);
  service[name] = async (...args) => {
    const file = name === 'createUser' ? args[1] : args[2];
    try { return await method(...args); }
    catch (error) { await cleanupTempFile(file);
      if (error.code === 'P2002') throw new AppError(409, 'CONFLICT', 'Ya existe un usuario con ese correo.');
      throw error; }
  };
}
module.exports = service;
