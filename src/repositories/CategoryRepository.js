const BaseRepository = require('./BaseRepository');

class CategoryRepository extends BaseRepository {
  constructor() {
    super('tcategorias');
  }
}

module.exports = new CategoryRepository();
