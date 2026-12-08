import repo, { fields } from './client.repository.js';
import { controllers } from '../../utils/crud.js';
export default controllers(repo, fields, ['name']);
