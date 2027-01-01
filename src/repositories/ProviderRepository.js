const BaseRepository = require('./BaseRepository');

class ProviderRepository extends BaseRepository {
  constructor() {
    super('tproveedores');
  }
}

module.exports = new ProviderRepository();
