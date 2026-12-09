import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { readFile, unlink } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const pdfParse=require('pdf-parse');
const mammoth=require('mammoth');
import { pool } from '../../config/db.js';
import { ensureDirectory, safeStoredName } from '../../utils/files.js';
import { renderTemplate } from '../../utils/template.js';
import { buildHtml, renderPdf, renderDocx } from '../../utils/render.js';

const router = Router();
const allowed = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'image/jpeg',
  'image/png',
]);

await ensureDirectory(path.resolve('uploads/cases'));
await ensureDirectory(path.resolve('uploads/generated'));

const upload = multer({
  storage:multer.memoryStorage(),
  limits:{fileSize:25*1024*1024,files:5},
  fileFilter:(_req,file,cb)=>cb(null,allowed.has(file.mimetype)),
});

async function ownedCase(lawyerId, caseId) {
  const r = await pool.query(
    `SELECT c.*, cl.name AS client_name,cl.phone AS client_phone,cl.address AS client_address,cl.village AS village,
            l.name AS lawyer_name,l.bar_number AS bar_number
     FROM cases c
     LEFT JOIN clients cl ON cl.id=c.client_id AND cl.lawyer_id=c.lawyer_id
     LEFT JOIN lawyers l ON l.id=c.lawyer_id
     WHERE c.id=$1 AND c.lawyer_id=$2`,
    [caseId,lawyerId]
  );
  return r.rows[0];
}

async function ownedDraft(lawyerId, id) {
  const r = await pool.query('SELECT * FROM generated_documents WHERE id=$1 AND lawyer_id=$2',[id,lawyerId]);
  return r.rows[0];
}

async function caseMapping(lawyerId, caseId, hearingId) {
  const caseRow = await ownedCase(lawyerId,caseId);
  if (!caseRow) return null;
  const hearings = await pool.query('SELECT * FROM hearings WHERE case_id=$1 ORDER BY hearing_date DESC',[caseId]);
  const hearing = hearingId
    ? hearings.rows.find(h=>String(h.id)===String(hearingId))
    : hearings.rows[0];
  const orders = await pool.query('SELECT * FROM court_orders WHERE case_id=$1 ORDER BY order_date DESC',[caseId]);
  return {
    lawyer_name:caseRow.lawyer_name,
    bar_number:caseRow.bar_number,
    client_name:caseRow.client_name,
    client_phone:caseRow.client_phone,
    client_address:caseRow.client_address,
    village:caseRow.village,
    case_number:caseRow.case_number,
    cnr_number:caseRow.cnr_number,
    court_name:caseRow.court_name,
    case_type:caseRow.case_type,
    party_name:caseRow.party_name,
    petitioners:caseRow.petitioners,
    respondents:caseRow.respondents,
    case_status:caseRow.case_status,
    case_stage:caseRow.case_stage,
    next_hearing_date:caseRow.next_hearing_date,
    previous_hearing_dates:hearings.rows.map(h=>h.hearing_date).filter(Boolean),
    hearing_date:hearing?.hearing_date ?? caseRow.next_hearing_date,
    hearing_purpose:hearing?.purpose,
    judge_name:hearing?.judge_name,
    previous_court_orders:orders.rows,
  };
}

function chunkText(text, size=1500) {
  const chunks=[];
  for (let i=0;i<(text?.length||0);i+=size) chunks.push(text.slice(i,i+size));
  return chunks;
}

async function extractText(buffer,mimeType,originalPath) {
  if (mimeType==='application/pdf') return (await pdfParse(buffer)).text;
  if (mimeType==='application/vnd.openxmlformats-officedocument.wordprocessingml.document') return (await mammoth.extractRawText({buffer})).value;
  if (mimeType==='text/plain') return buffer.toString('utf8');
  if (mimeType==='image/jpeg'||mimeType==='image/png') {
    return await new Promise((resolve,reject)=>{
      const child=spawn('tesseract',['stdin','stdout','-l','eng+hin'],{stdio:['pipe','pipe','pipe']});
      let out='',err='';
      child.stdout.on('data',d=>out+=d);
      child.stderr.on('data',d=>err+=d);
      child.on('error',reject);
      child.on('close',code=>code===0?resolve(out):reject(new Error(err||'OCR failed')));
      child.stdin.end(buffer);
    });
  }
  return '';
}

async function audit(lawyerId,action,type,id,metadata={}) {
  await pool.query('INSERT INTO audit_logs(lawyer_id,action,entity_type,entity_id,metadata) VALUES($1,$2,$3,$4,$5)',
    [lawyerId,action,type,id,metadata]);
}

router.get('/cases/:id/suggested-templates', async (req,res) => {
  const c=await ownedCase(req.lawyerId,req.params.id);
  if (!c) return res.sendStatus(404);
  const r=await pool.query(
    `SELECT * FROM document_templates
     WHERE lawyer_id=$1 OR lawyer_id IS NULL
     ORDER BY CASE WHEN $2::text IS NOT NULL AND $2::text = ANY(applicable_case_types) THEN 0 ELSE 1 END,name`,
    [req.lawyerId,c.case_type]
  );
  res.json(r.rows);
});

router.post('/cases/:id/documents',upload.array('files',5),async(req,res,next)=>{
  try {
    const c=await ownedCase(req.lawyerId,req.params.id);
    if (!c) return res.sendStatus(404);
    if (!req.files?.length) return res.status(400).json({message:'At least one file is required'});
    const documents=[];
    for (const file of req.files) {
      const stored=safeStoredName(file.originalname);
      const dir=path.resolve('uploads/cases');
      const filePath=path.join(dir,stored);
      await (await import('node:fs/promises')).writeFile(filePath,file.buffer);
      const r=await pool.query(
        `INSERT INTO case_documents(lawyer_id,case_id,document_type,original_name,stored_name,file_path,mime_type,file_size,processing_status)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,'PROCESSING') RETURNING *`,
        [req.lawyerId,req.params.id,req.body.document_type??null,file.originalname,stored,filePath,file.mimetype,file.size]
      );
      const doc=r.rows[0];
      try {
        const text=await extractText(file.buffer,file.mimetype,filePath);
        await pool.query(
          `INSERT INTO document_extractions(document_id,lawyer_id,extracted_text,page_count,processing_status)
           VALUES($1,$2,$3,$4,'COMPLETED')`,
          [doc.id,req.lawyerId,text,1]
        );
        await pool.query('UPDATE case_documents SET processing_status=$1 WHERE id=$2',['COMPLETED',doc.id]);
        for (let i=0;i<chunkText(text).length;i++) {
          const chunk=chunkText(text)[i];
          await pool.query(
            `INSERT INTO document_chunks(document_id,lawyer_id,case_id,chunk_index,page_number,content,search_vector)
             VALUES($1,$2,$3,$4,$5,$6,to_tsvector('english',$6))`,
            [doc.id,req.lawyerId,req.params.id,i,1,chunk]
          );
        }
      } catch(e) {
        await pool.query('UPDATE case_documents SET processing_status=$1,extraction_error=$2 WHERE id=$3',['FAILED',e.message,doc.id]);
        await pool.query(
          `INSERT INTO document_extractions(document_id,lawyer_id,processing_status,error)
           VALUES($1,$2,'FAILED',$3)`,
          [doc.id,req.lawyerId,e.message]
        );
      }
      await audit(req.lawyerId,'CASE_DOCUMENT_UPLOADED','case_document',doc.id,{case_id:req.params.id,mime:file.mimetype});
      documents.push(doc);
    }
    res.status(201).json(documents);
  } catch(e){next(e);}
});

router.get('/cases/:id/documents',async(req,res)=>{
  const c=await ownedCase(req.lawyerId,req.params.id);
  if (!c) return res.sendStatus(404);
  const r=await pool.query('SELECT id,document_type,original_name,mime_type,file_size,processing_status,extraction_error,metadata,created_at FROM case_documents WHERE case_id=$1 AND lawyer_id=$2 ORDER BY created_at DESC',[req.params.id,req.lawyerId]);
  res.json(r.rows);
});

router.post('/cases/:id/documents/search',async(req,res)=>{
  const c=await ownedCase(req.lawyerId,req.params.id);
  if (!c) return res.sendStatus(404);
  const query=typeof req.body?.q==='string'?req.body.q.trim().slice(0,500):'';
  if (!query) return res.status(400).json({message:'Search query is required'});
  const r=await pool.query(
    `SELECT dc.id,dc.document_id,dc.page_number,dc.content,cd.original_name,
            ts_rank(dc.search_vector,plainto_tsquery('english',$3)) AS rank
     FROM document_chunks dc
     JOIN case_documents cd ON cd.id=dc.document_id
     WHERE dc.case_id=$1 AND dc.lawyer_id=$2
       AND dc.search_vector @@ plainto_tsquery('english',$3)
     ORDER BY rank DESC LIMIT 20`,
    [req.params.id,req.lawyerId,query]
  );
  res.json(r.rows);
});

router.get('/documents/:id/download',async(req,res)=>{
  const r=await pool.query('SELECT * FROM case_documents WHERE id=$1 AND lawyer_id=$2',[req.params.id,req.lawyerId]);
  if (!r.rowCount) return res.sendStatus(404);
  res.download(r.rows[0].file_path,r.rows[0].original_name);
});

router.delete('/documents/:id',async(req,res)=>{
  const r=await pool.query('DELETE FROM case_documents WHERE id=$1 AND lawyer_id=$2 RETURNING file_path',[req.params.id,req.lawyerId]);
  if (!r.rowCount) return res.sendStatus(404);
  await unlink(r.rows[0].file_path).catch(()=>{});
  res.sendStatus(204);
});

router.post('/drafts',async(req,res,next)=>{
  try {
    const {case_id,hearing_id,template_id,title,field_values={}}=req.body??{};
    if (!Number.isInteger(case_id)||!Number.isInteger(template_id)) return res.status(400).json({message:'Valid case_id and template_id are required'});
    const c=await ownedCase(req.lawyerId,case_id);
    if (!c) return res.status(404).json({message:'Case not found'});
    if (hearing_id) {
      const h=await pool.query('SELECT id FROM hearings WHERE id=$1 AND case_id=$2',[hearing_id,case_id]);
      if (!h.rowCount) return res.status(400).json({message:'Hearing does not belong to case'});
    }
    const t=await pool.query('SELECT * FROM document_templates WHERE id=$1 AND (lawyer_id=$2 OR lawyer_id IS NULL)',[template_id,req.lawyerId]);
    if (!t.rowCount) return res.status(404).json({message:'Template not found'});
    const template=t.rows[0];
    const tv=await pool.query('SELECT * FROM template_versions WHERE template_id=$1 AND version=$2',[template.id,template.version]);
    const mapping=await caseMapping(req.lawyerId,case_id,hearing_id);
    const fields=(await pool.query('SELECT * FROM template_fields WHERE template_id=$1',[template.id])).rows;
    const values={...mapping,...field_values};
    const missing=[];
    for (const f of fields) {
      if (f.required && (values[f.field_key]==null||String(values[f.field_key]).trim()==='')) missing.push(f);
    }
    const r=await pool.query(
      `INSERT INTO generated_documents(lawyer_id,case_id,hearing_id,template_id,template_version_id,title,field_values,input_snapshot,state)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [req.lawyerId,case_id,hearing_id||null,template.id,tv.rows[0]?.id||null,title||template.name,
       values,{case:mapping,fields},missing.length?'MISSING_INFORMATION':'DRAFT']
    );
    for (const f of fields) {
      const value=values[f.field_key];
      if (value!=null&&String(value).trim()) await pool.query(
        `INSERT INTO document_field_values(document_id,lawyer_id,field_key,field_value,source)
         VALUES($1,$2,$3,$4,$5) ON CONFLICT(document_id,field_key) DO UPDATE SET field_value=excluded.field_value,source=excluded.source`,
        [r.rows[0].id,req.lawyerId,f.field_key,String(value),Object.hasOwn(field_values,f.field_key)?'MANUAL':'DATABASE']
      );
    }
    await audit(req.lawyerId,'DOCUMENT_DRAFT_CREATED','generated_document',r.rows[0].id,{case_id,template_id});
    res.status(201).json({...r.rows[0],missing_fields:missing});
  }catch(e){next(e);}
});

router.get('/drafts/:id',async(req,res)=>{
  const d=await ownedDraft(req.lawyerId,req.params.id);
  if (!d) return res.sendStatus(404);
  const fields=await pool.query('SELECT * FROM document_field_values WHERE document_id=$1',[d.id]);
  res.json({...d,field_sources:fields.rows});
});

router.patch('/drafts/:id',async(req,res)=>{
  const d=await ownedDraft(req.lawyerId,req.params.id);
  if (!d) return res.sendStatus(404);
  if (d.state==='APPROVED') return res.status(409).json({message:'Approved documents require a new revision; create or render a revision'});
  const allowed=new Set(['title','field_values','rendered_html']);
  const keys=Object.keys(req.body??{}).filter(k=>allowed.has(k));
  if (!keys.length) return res.status(400).json({message:'No editable fields supplied'});
  const set=keys.map((k,i)=>`${k}=$${i+2}`).join(',');
  const values={...d.field_values,...(req.body.field_values??{})};
  const template=await pool.query('SELECT id FROM document_templates WHERE id=$1',[d.template_id]);
  const required=(await pool.query('SELECT * FROM template_fields WHERE template_id=$1 AND required=true',[d.template_id])).rows;
  const missing=required.filter(f=>values[f.field_key]==null||String(values[f.field_key]).trim()==='');
  const r=await pool.query(
    `UPDATE generated_documents SET ${set},field_values=$${keys.length+2},state=$${keys.length+3},pdf_path=NULL,docx_path=NULL,updated_at=now()
     WHERE id=$1 AND lawyer_id=$${keys.length+4} RETURNING *`,
    [d.id,...keys.map(k=>k==='field_values'?values:req.body[k]),values,missing.length?'MISSING_INFORMATION':'DRAFT',req.lawyerId]
  );
  for (const [key,value] of Object.entries(req.body.field_values??{})) await pool.query(
    `INSERT INTO document_field_values(document_id,lawyer_id,field_key,field_value,source)
     VALUES($1,$2,$3,$4,'MANUAL') ON CONFLICT(document_id,field_key)
     DO UPDATE SET field_value=excluded.field_value,source='MANUAL',updated_at=now()`,
    [d.id,req.lawyerId,key,String(value)]
  );
  res.json({...r.rows[0],missing_fields:missing});
});

router.get('/drafts/:id/missing-fields',async(req,res)=>{
  const d=await ownedDraft(req.lawyerId,req.params.id);
  if (!d) return res.sendStatus(404);
  const fields=(await pool.query('SELECT * FROM template_fields WHERE template_id=$1 ORDER BY id',[d.template_id])).rows;
  const missing=fields.filter(f=>f.required&&(d.field_values[f.field_key]==null||String(d.field_values[f.field_key]).trim()===''));
  res.json({missing_fields:missing,field_values:d.field_values});
});

async function prepareDraft(req,draft) {
  const template=await pool.query('SELECT * FROM document_templates WHERE id=$1',[draft.template_id]);
  const t=template.rows[0];
  const layout={page_size:t.page_size,orientation:t.orientation,margins:t.margins,font_family:t.font_family,font_size:t.font_size,line_spacing:t.line_spacing,first_page_layout:t.first_page_layout};
  const html=renderTemplate(draft.rendered_html||t.content,draft.field_values);
  return {template:t,layout,html};
}

router.post('/drafts/:id/generate',async(req,res)=>{
  const d=await ownedDraft(req.lawyerId,req.params.id);
  if (!d) return res.sendStatus(404);
  const required=(await pool.query('SELECT * FROM template_fields WHERE template_id=$1 AND required=true',[d.template_id])).rows;
  const missing=required.filter(f=>d.field_values[f.field_key]==null||String(d.field_values[f.field_key]).trim()==='');
  if (missing.length) return res.status(400).json({message:'Required information is missing',missing_fields:missing});
  const {html,layout}=await prepareDraft(req,d);
  await pool.query(`UPDATE generated_documents SET rendered_html=$1,state='REVIEW_REQUIRED',updated_at=now() WHERE id=$2`,[html,d.id]);
  res.json({id:d.id,state:'REVIEW_REQUIRED',html});
});

router.post('/drafts/:id/preview',async(req,res)=>{
  const d=await ownedDraft(req.lawyerId,req.params.id);
  if (!d) return res.sendStatus(404);
  const {html,layout}=await prepareDraft(req,d);
  res.json({html:buildHtml(html,layout)});
});

router.post('/drafts/:id/render',async(req,res,next)=>{
  try {
    const d=await ownedDraft(req.lawyerId,req.params.id);
    if (!d) return res.sendStatus(404);
    const required=(await pool.query('SELECT * FROM template_fields WHERE template_id=$1 AND required=true',[d.template_id])).rows;
    if (required.some(f=>d.field_values[f.field_key]==null||String(d.field_values[f.field_key]).trim()==='')) return res.status(400).json({message:'Required information is missing'});
    const {html,layout}=await prepareDraft(req,d);
    const base=path.resolve('uploads/generated',`document-${d.id}-${Date.now()}`);
    const pdfPath=`${base}.pdf`,docxPath=`${base}.docx`;
    await renderPdf(buildHtml(html,layout),pdfPath);
    await renderDocx(html,docxPath,layout);
    await pool.query(`UPDATE generated_documents SET rendered_html=$1,pdf_path=$2,docx_path=$3,state='REVIEW_REQUIRED',updated_at=now() WHERE id=$4`,[html,pdfPath,docxPath,d.id]);
    await audit(req.lawyerId,'DOCUMENT_RENDERED','generated_document',d.id,{pdf:true,docx:true});
    res.json({id:d.id,state:'REVIEW_REQUIRED',pdf_url:`/api/drafts/${d.id}/download?format=pdf`,docx_url:`/api/drafts/${d.id}/download?format=docx`});
  }catch(e){next(e);}
});

router.post('/drafts/:id/approve',async(req,res)=>{
  const d=await ownedDraft(req.lawyerId,req.params.id);
  if (!d) return res.sendStatus(404);
  const required=(await pool.query('SELECT * FROM template_fields WHERE template_id=$1 AND required=true',[d.template_id])).rows;
  if (required.some(f=>d.field_values[f.field_key]==null||String(d.field_values[f.field_key]).trim()==='')) return res.status(400).json({message:'Cannot approve: required information is missing'});
  if (!d.pdf_path&&!d.docx_path) return res.status(400).json({message:'Render the document before approval'});
  const rev=(await pool.query('SELECT COALESCE(MAX(revision),0)+1 revision FROM document_revisions WHERE document_id=$1',[d.id])).rows[0].revision;
  await pool.query('BEGIN');
  try {
    await pool.query(`UPDATE generated_documents SET state='APPROVED',approved_at=now(),updated_at=now() WHERE id=$1`,[d.id]);
    await pool.query(
      `INSERT INTO document_revisions(document_id,lawyer_id,revision,field_values,rendered_html,pdf_path,docx_path,state)
       VALUES($1,$2,$3,$4,$5,$6,$7,'APPROVED')`,
      [d.id,req.lawyerId,rev,d.field_values,d.rendered_html,d.pdf_path,d.docx_path]
    );
    await pool.query(
      `INSERT INTO document_approvals(document_id,lawyer_id,approved,revision,snapshot)
       VALUES($1,$2,true,$3,$4)`,
      [d.id,req.lawyerId,rev,{field_values:d.field_values,pdf_path:d.pdf_path,docx_path:d.docx_path}]
    );
    await pool.query('COMMIT');
  } catch(e){await pool.query('ROLLBACK');throw e;}
  await audit(req.lawyerId,'DOCUMENT_APPROVED','generated_document',d.id,{revision:rev});
  res.json({id:d.id,state:'APPROVED',revision:rev});
});

router.get('/drafts/:id/download',async(req,res)=>{
  const d=await ownedDraft(req.lawyerId,req.params.id);
  if (!d) return res.sendStatus(404);
  const format=req.query.format==='docx'?'docx':'pdf';
  const filePath=format==='docx'?d.docx_path:d.pdf_path;
  if (!filePath) return res.status(404).json({message:`Rendered ${format.toUpperCase()} not available`});
  res.download(filePath,`nyay-sathi-document-${d.id}.${format}`);
});

router.get('/cases/:id/generated-documents',async(req,res)=>{
  const c=await ownedCase(req.lawyerId,req.params.id);
  if (!c) return res.sendStatus(404);
  const r=await pool.query('SELECT * FROM generated_documents WHERE case_id=$1 AND lawyer_id=$2 ORDER BY created_at DESC',[req.params.id,req.lawyerId]);
  res.json(r.rows);
});

router.get('/drafts/:id/versions',async(req,res)=>{
  const d=await ownedDraft(req.lawyerId,req.params.id);
  if (!d) return res.sendStatus(404);
  const r=await pool.query('SELECT * FROM document_revisions WHERE document_id=$1 ORDER BY revision DESC',[d.id]);
  res.json(r.rows);
});

export default router;
