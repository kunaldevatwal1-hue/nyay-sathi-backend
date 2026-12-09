import { Router } from 'express';
import { pool } from '../../config/db.js';
const router=Router();

router.get('/',async(req,res)=>{
  const r=await pool.query(
    `SELECT f.*,
            COALESCE((SELECT SUM(p.amount) FROM fee_payments p WHERE p.fee_id=f.id),0) AS paid_amount,
            f.amount-COALESCE((SELECT SUM(p.amount) FROM fee_payments p WHERE p.fee_id=f.id),0) AS balance
     FROM professional_fees f
     WHERE f.lawyer_id=$1
     ORDER BY f.created_at DESC`,
    [req.lawyerId]
  );
  res.json(r.rows);
});

router.post('/',async(req,res)=>{
  const {case_id,client_id,description,amount,due_date,status='PENDING'}=req.body??{};
  if(!Number.isInteger(case_id)||typeof amount!=='number'||amount<0) return res.status(400).json({message:'Valid case_id and non-negative amount required'});
  if(client_id!=null&&!Number.isInteger(client_id)) return res.status(400).json({message:'Valid client_id required'});
  const owned=await pool.query('SELECT id FROM cases WHERE id=$1 AND lawyer_id=$2',[case_id,req.lawyerId]);
  if(!owned.rowCount)return res.status(404).json({message:'Case not found'});
  if(client_id!=null){
    const client=await pool.query('SELECT id FROM clients WHERE id=$1 AND lawyer_id=$2',[client_id,req.lawyerId]);
    if(!client.rowCount)return res.status(400).json({message:'Client not owned by lawyer'});
  }
  const r=await pool.query(
    `INSERT INTO professional_fees(lawyer_id,case_id,client_id,description,amount,due_date,status)
     VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [req.lawyerId,case_id,client_id??null,description??null,amount,due_date??null,status]
  );
  res.status(201).json(r.rows[0]);
});

router.post('/:id/payments',async(req,res)=>{
  const {amount,payment_date,payment_method,reference,notes}=req.body??{};
  if(typeof amount!=='number'||amount<=0)return res.status(400).json({message:'Positive amount required'});
  const fee=await pool.query('SELECT id FROM professional_fees WHERE id=$1 AND lawyer_id=$2',[req.params.id,req.lawyerId]);
  if(!fee.rowCount)return res.status(404).json({message:'Fee not found'});
  const r=await pool.query(
    `INSERT INTO fee_payments(lawyer_id,fee_id,amount,payment_date,payment_method,reference,notes)
     VALUES($1,$2,$3,COALESCE($4,CURRENT_DATE),$5,$6,$7) RETURNING *`,
    [req.lawyerId,req.params.id,amount,payment_date||null,payment_method||null,reference||null,notes||null]
  );
  await pool.query(
    `UPDATE professional_fees SET status=CASE WHEN amount <= COALESCE((SELECT SUM(amount) FROM fee_payments WHERE fee_id=$1),0) THEN 'PAID' ELSE 'PARTIAL' END,updated_at=now()
     WHERE id=$1`,
    [req.params.id]
  );
  res.status(201).json(r.rows[0]);
});

export default router;
