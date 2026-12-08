import { Router } from 'express';
import c from './client.controller.js';
const router = Router();
// Reject IDs that cannot be represented by the database's positive integer key.
router.param('id', (req, res, next, id) =>
  /^\d+$/.test(id) && Number(id) > 0 && Number(id) <= 2147483647 ? next() : res.sendStatus(400)
);
router.get('/', c.list);
router.post('/', c.create);
router.get('/:id', c.get);
router.patch('/:id', c.update);
router.delete('/:id', c.remove);
export default router;
