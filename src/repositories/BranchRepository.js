const BaseRepository = require('./BaseRepository');

class BranchRepository extends BaseRepository {
  constructor() {
    super('tsucursales');
  }
}

module.exports = new BranchRepository();
