import { Router } from 'express';
import { pool } from '../../config/db.js';
const router=Router();

router.get('/:id/notes',async(req,res)=>{
  const owned=await pool.query('SELECT id FROM cases WHERE id=$1 AND lawyer_id=$2',[req.params.id,req.lawyerId]);
  if(!owned.rowCount)return res.sendStatus(404);
  const r=await pool.query('SELECT * FROM case_notes WHERE case_id=$1 AND lawyer_id=$2 ORDER BY pinned DESC,created_at DESC',[req.params.id,req.lawyerId]);
  res.json(r.rows);
});
router.post('/:id/notes',async(req,res)=>{
  const {title,content,pinned=false}=req.body??{};
  if(typeof content!=='string'||!content.trim())return res.status(400).json({message:'Note content is required'});
  const owned=await pool.query('SELECT id FROM cases WHERE id=$1 AND lawyer_id=$2',[req.params.id,req.lawyerId]);
  if(!owned.rowCount)return res.sendStatus(404);
  const r=await pool.query(
    `INSERT INTO case_notes(lawyer_id,case_id,title,content,pinned)
     VALUES($1,$2,$3,$4,$5) RETURNING *`,
    [req.lawyerId,req.params.id,title||null,content.trim(),pinned===true]
  );
  res.status(201).json(r.rows[0]);
});
router.get('/:id/activity',async(req,res)=>{
  const owned=await pool.query('SELECT id FROM cases WHERE id=$1 AND lawyer_id=$2',[req.params.id,req.lawyerId]);
  if(!owned.rowCount)return res.sendStatus(404);
  const r=await pool.query('SELECT * FROM case_activity WHERE case_id=$1 AND lawyer_id=$2 ORDER BY created_at DESC LIMIT 200',[req.params.id,req.lawyerId]);
  res.json(r.rows);
});
export default router;
