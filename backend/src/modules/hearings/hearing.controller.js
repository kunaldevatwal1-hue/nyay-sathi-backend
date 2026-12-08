import { list } from './hearing.repository.js';
export async function get(req, res) {
  res.json(await list(req.lawyerId, req.params.caseId));
}
