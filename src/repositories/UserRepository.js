const BaseRepository = require('./BaseRepository');

const profileSelect = {
  id: true, estatus: true, tipo: true, nombre: true, fechaNacimiento: true,
  genero: true, telefono: true, correo: true, emailVerifiedAt: true, fotoPerfil: true,
};

class UserRepository extends BaseRepository {
  constructor() {
    super('tusuarios');
    this.profileSelect = profileSelect;
  }

  findByEmail(correo) {
    return this.model.findUnique({
      where: { correo },
      select: { id: true, estatus: true, tipo: true, correo: true, nombre: true,
        fotoPerfil: true, emailVerifiedAt: true, clave: true, tokenVersion: true },
    });
  }

  getProfile(id) {
    return this.findById(id, { select: profileSelect });
  }
}

module.exports = new UserRepository();
