import { Router } from 'express';
import { get } from './order.controller.js';
import { pool } from '../../config/db.js';
const router = Router();
router.param('caseId', (req,res,next,id) =>
  /^\d+$/.test(id) && Number(id)>0 && Number(id)<=2147483647 ? next() : res.status(400).json({message:'Invalid case id'})
);
router.param('orderId', (req,res,next,id) =>
  /^\d+$/.test(id) && Number(id)>0 && Number(id)<=2147483647 ? next() : res.status(400).json({message:'Invalid order id'})
);
router.get('/:caseId', get);
router.post('/:caseId', async(req,res)=>{
  const allowed=['order_date','order_type','order_url','source','title','notes'];
  const body=req.body??{};
  if(Object.keys(body).some(k=>!allowed.includes(k))) return res.status(400).json({message:'Unknown court order field'});
  const owned=await pool.query('SELECT id FROM cases WHERE id=$1 AND lawyer_id=$2 AND deleted_at IS NULL',[req.params.caseId,req.lawyerId]);
  if(!owned.rowCount)return res.sendStatus(404);
  const keys=allowed.filter(k=>Object.hasOwn(body,k));
  if(!keys.length)return res.status(400).json({message:'No court order fields supplied'});
  const r=await pool.query(
    `INSERT INTO court_orders(case_id,${keys.join(',')}) VALUES($1${keys.map((_,i)=>',$'+(i+2)).join('')}) RETURNING *`,
    [req.params.caseId,...keys.map(k=>body[k])]
  );
  res.status(201).json(r.rows[0]);
});
router.patch('/:caseId/:orderId',async(req,res)=>{
  const allowed=['order_date','order_type','order_url','source','title','notes','archived_at'];
  const keys=Object.keys(req.body??{}).filter(k=>allowed.includes(k));
  if(!keys.length)return res.status(400).json({message:'No editable court order fields supplied'});
  const r=await pool.query(
    `UPDATE court_orders o SET ${keys.map((k,i)=>`${k}=$${i+3}`).join(',')},updated_at=now()
     FROM cases c
     WHERE o.case_id=c.id AND c.lawyer_id=$1 AND c.id=$2 AND c.deleted_at IS NULL AND o.id=$${keys.length+3}
     RETURNING o.*`,
    [req.lawyerId,req.params.caseId,...keys.map(k=>req.body[k]),req.params.orderId]
  );
  r.rowCount?res.json(r.rows[0]):res.sendStatus(404);
});
router.delete('/:caseId/:orderId',async(req,res)=>{
  const r=await pool.query(
    `DELETE FROM court_orders o USING cases c
     WHERE o.case_id=c.id AND c.lawyer_id=$1 AND c.id=$2 AND o.id=$3 RETURNING o.id`,
    [req.lawyerId,req.params.caseId,req.params.orderId]
  );
  r.rowCount?res.sendStatus(204):res.sendStatus(404);
});
export default router;
