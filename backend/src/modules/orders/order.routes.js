import { Router } from 'express';
import { get } from './order.controller.js';
const router = Router();
router.get('/:caseId', get);
export default router;
