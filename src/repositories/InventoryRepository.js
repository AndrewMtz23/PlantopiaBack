const BaseRepository = require('./BaseRepository');

class InventoryRepository extends BaseRepository {
  constructor() {
    super('tinventario');
  }

  async findByProductAndBranch(producto, sucursal) {
    return this.findOne({ where: { producto, sucursal }, select: { id: true } });
  }
}

module.exports = new InventoryRepository();
