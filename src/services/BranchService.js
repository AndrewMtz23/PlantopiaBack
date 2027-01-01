const BranchRepository = require('../repositories/BranchRepository');
const ProviderRepository = require('../repositories/ProviderRepository');
const prisma = require('../config/prisma');
const { writeActivityLog } = require('../utils/activityLog');
const { id, invalid } = require('../shared/http/validate');
const { branchData, providerData } = require('../modules/catalog/productSchemas');
const { directory } = require('../modules/catalog/directory');
const { statusDto } = require('../modules/catalog/catalogDto');

const managers = { estatus: 'ACTIVO', tipo: { in: ['ADMINISTRADOR', 'EMPLEADO'] } };
const branchSelect = { id: true, nombre: true, telefono: true, direccion: true, latitud: true, longitud: true, estatus: true };

async function save(repository, recordId, data, actorId, action) {
  const branch = repository === BranchRepository;
  if (data.gerenteId) {
    const manager = await prisma.tusuarios.findFirst({ where: { id: data.gerenteId, ...managers }, select: { id: true } });
    if (!manager) invalid('gerenteId');
  }
  const row = recordId === null ? await repository.create(data) : await repository.update(recordId, data);
  await writeActivityLog(null, {
    usuario: actorId, modulo: branch ? 'sucursales' : 'proveedores', accion: action, descripcion: action,
    entidad: branch ? 'tsucursales' : 'tproveedores', entidadId: row.id,
  });
  return statusDto(row);
}

class BranchService {
  createBranch(payload, requestIp, adminId) {
    return save(BranchRepository, null, branchData(payload, true), adminId, 'crear_sucursal');
  }

  getAllBranches(query) {
    return directory(BranchRepository.model, query, { select: { ...branchSelect, gerenteId: true }, dto: statusDto });
  }

  getPublicBranches(query) {
    return directory(BranchRepository.model, query, { where: { estatus: 'ACTIVO' }, select: branchSelect, dto: statusDto });
  }

  getManagers(query) {
    return directory(prisma.tusuarios, query, { where: managers, select: { id: true, nombre: true } });
  }

  updateBranch(branchId, payload, requestIp, adminId) {
    return save(BranchRepository, id(branchId), branchData(payload), adminId, 'actualizar_sucursal');
  }

  deactivateBranch(branchId, requestIp, adminId) {
    return save(BranchRepository, id(branchId), { estatus: 'INACTIVO' }, adminId, 'desactivar_sucursal');
  }

  createProvider(payload, requestIp, adminId) {
    return save(ProviderRepository, null, providerData(payload, true), adminId, 'crear_proveedor');
  }

  getAllProviders(query) {
    return directory(ProviderRepository.model, query, {
      select: { id: true, marca: true, representante: true, direccion: true, telefono: true, correo: true, fechaContrato: true, estatus: true },
      order: 'marca', dto: statusDto,
    });
  }

  updateProvider(providerId, payload, requestIp, adminId) {
    return save(ProviderRepository, id(providerId), providerData(payload), adminId, 'actualizar_proveedor');
  }

  deactivateProvider(providerId, requestIp, adminId) {
    return save(ProviderRepository, id(providerId), { estatus: 'INACTIVO' }, adminId, 'desactivar_proveedor');
  }
}
module.exports = new BranchService();
