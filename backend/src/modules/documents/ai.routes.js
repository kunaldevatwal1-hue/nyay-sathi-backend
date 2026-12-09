import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/db.js';
import { LocalOllamaProvider } from '../../integrations/ai/provider.js';

const router=Router();
const resultSchema=z.object({
  legal_grounds:z.string().optional(),
  prayer_section:z.string().optional(),
  missing_information:z.array(z.string()).optional(),
  verification_required:z.array(z.string()).optional(),
});

router.post('/:id/ai-assist',async(req,res)=>{
  const d=await pool.query('SELECT * FROM generated_documents WHERE id=$1 AND lawyer_id=$2',[req.params.id,req.lawyerId]);
  if (!d.rowCount) return res.sendStatus(404);
  const provider=new LocalOllamaProvider();
  const prompt=`You assist a lawyer. Use only supplied facts. Never invent facts, dates, citations, amounts or legal provisions.
Respond JSON with keys legal_grounds, prayer_section, missing_information, verification_required.
Facts: ${JSON.stringify(d.rows[0].field_values).slice(0,12000)}
Task: ${typeof req.body?.task==='string'?req.body.task:'draft concise grounds and prayer; flag verification needs'}`;
  try {
    const parsed=resultSchema.parse(await provider.generate(prompt));
    await pool.query(`INSERT INTO agent_runs(lawyer_id,document_id,workflow,step,status,state)
      VALUES($1,$2,'legal-drafting','AI_ASSIST','COMPLETED',$3)`,
      [req.lawyerId,d.rows[0].id,parsed]);
    res.json(parsed);
  } catch(e) {
    await pool.query(`INSERT INTO agent_runs(lawyer_id,document_id,workflow,step,status,state,error)
      VALUES($1,$2,'legal-drafting','AI_ASSIST','FAILED','{}',$3)`,
      [req.lawyerId,d.rows[0].id,e.message]);
    res.status(503).json({message:'AI unavailable; manual workflow remains available',error:e.message});
  }
});

export default router;
