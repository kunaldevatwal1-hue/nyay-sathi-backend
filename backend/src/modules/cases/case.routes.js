import { Router } from 'express';
import c from './case.controller.js';
const router = Router();
import { fetchCaseByCNR } from '../../integrations/ecourts/ecourts.service.js';
import { importCase } from './case.repository.js';
import rateLimit from 'express-rate-limit';
// External lookups are limited because the provider may charge per request.
const limit = rateLimit({ windowMs: 60000, limit: 5 });
router.get('/external/:cnr', limit, async (req, res) =>
  res.json(await fetchCaseByCNR(req.params.cnr))
);
router.post('/import/:cnr', limit, async (req, res) => {
  // Require an explicit confirmation before replacing imported case metadata.
  if (req.body?.confirm !== true)
    return res.status(400).json({ message: 'Confirm case import first' });
  res.json(await importCase(req.lawyerId, await fetchCaseByCNR(req.params.cnr)));
});
router.param('id', (req, res, next, id) =>
  /^\d+$/.test(id) && Number(id) > 0 && Number(id) <= 2147483647 ? next() : res.sendStatus(400)
);
router.get('/', c.list);
router.post('/', c.create);
router.get('/:id', c.get);
router.patch('/:id', c.update);
router.delete('/:id', c.remove);
export default router;
