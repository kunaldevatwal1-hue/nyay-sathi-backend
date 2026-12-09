import { Router } from 'express';
import { get } from './hearing.controller.js';
import { pool } from '../../config/db.js';
const router = Router();
router.param('caseId', (req,res,next,id) =>
  /^\d+$/.test(id) && Number(id)>0 && Number(id)<=2147483647 ? next() : res.status(400).json({message:'Invalid case id'})
);
router.param('hearingId', (req,res,next,id) =>
  /^\d+$/.test(id) && Number(id)>0 && Number(id)<=2147483647 ? next() : res.status(400).json({message:'Invalid hearing id'})
);
router.get('/:caseId', get);

router.post('/:caseId', async (req, res) => {
  const body = req.body ?? {};
  const allowed = ['business_date','hearing_date','judge_name','purpose','source','hearing_type','outcome','next_action','appearance_status','notes','reminder_at'];
  if (Object.keys(body).some(k=>!allowed.includes(k))) return res.status(400).json({ message:'Unknown hearing field' });
  const owned = await pool.query('SELECT id FROM cases WHERE id=$1 AND lawyer_id=$2 AND deleted_at IS NULL',[req.params.caseId,req.lawyerId]);
  if (!owned.rowCount) return res.sendStatus(404);
  const keys = allowed.filter(k=>Object.hasOwn(body,k));
  if (!keys.length) return res.status(400).json({message:'No hearing fields supplied'});
  const r = await pool.query(
    `INSERT INTO hearings(case_id,${keys.join(',')})
     VALUES($1${keys.map((_,i)=>',$'+(i+2)).join('')}) RETURNING *`,
    [req.params.caseId,...keys.map(k=>body[k])]
  );
  res.status(201).json(r.rows[0]);
});

router.patch('/:caseId/:hearingId', async (req, res) => {
  const allowed = ['business_date','hearing_date','judge_name','purpose','source','hearing_type','outcome','next_action','appearance_status','notes','reminder_at'];
  const keys = Object.keys(req.body ?? {}).filter(k=>allowed.includes(k));
  if (!keys.length) return res.status(400).json({message:'No editable hearing fields supplied'});
  const r = await pool.query(
    `UPDATE hearings h SET ${keys.map((k,i)=>`${k}=$${i+3}`).join(',')},updated_at=now()
     FROM cases c
     WHERE h.case_id=c.id AND c.lawyer_id=$1 AND c.id=$2 AND c.deleted_at IS NULL AND h.id=$${keys.length+3}
     RETURNING h.*`,
    [req.lawyerId,req.params.caseId,...keys.map(k=>req.body[k]),req.params.hearingId]
  );
  r.rowCount ? res.json(r.rows[0]) : res.sendStatus(404);
});

router.delete('/:caseId/:hearingId', async (req,res)=>{
  const r=await pool.query(
    `DELETE FROM hearings h USING cases c
     WHERE h.case_id=c.id AND c.lawyer_id=$1 AND c.id=$2 AND h.id=$3
     RETURNING h.id`,
    [req.lawyerId,req.params.caseId,req.params.hearingId]
  );
  r.rowCount ? res.sendStatus(204) : res.sendStatus(404);
});
export default router;
