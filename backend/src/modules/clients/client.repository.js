import { repository } from '../../utils/crud.js';
export const fields = ['name', 'phone', 'village', 'address'];
export default repository('clients', fields);
