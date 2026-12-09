import repo, { fields } from './client.repository.js';
import { clientSchema, controllers } from '../../utils/crud.js';
export default controllers(repo, fields, ['name'], clientSchema);
