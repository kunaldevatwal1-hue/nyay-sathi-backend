import { repository } from '../../utils/crud.js';
export const fields = ['name', 'phone', 'village', 'district', 'address', 'notes', 'archived_at'];
export default repository('clients', fields);
