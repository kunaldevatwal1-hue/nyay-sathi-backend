import repo, { fields } from './case.repository.js';
import { controllers } from '../../utils/crud.js';

// Share the CRUD handlers while requiring a case number when creating a case.
export default controllers(repo, fields, ['case_number']);
