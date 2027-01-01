const BaseRepository = require('./BaseRepository');

class ProductRepository extends BaseRepository {
  constructor() {
    super('tproductos');
  }
}

module.exports = new ProductRepository();
