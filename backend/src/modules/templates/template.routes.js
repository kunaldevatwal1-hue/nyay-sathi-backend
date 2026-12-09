import { Router } from 'express';
import multer from 'multer';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const pdfParse=require('pdf-parse');
const mammoth=require('mammoth');
import { pool } from '../../config/db.js';
import { ensureDirectory, safeStoredName } from '../../utils/files.js';
import { extractPlaceholders } from '../../utils/template.js';

const router = Router();
const allowed = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
]);

await ensureDirectory(path.resolve('uploads/templates'));
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, allowed.has(file.mimetype)),
});

async function getOwnedTemplate(lawyerId, id) {
  const { rows } = await pool.query(
    `SELECT * FROM document_templates
     WHERE id=$1 AND (lawyer_id=$2 OR lawyer_id IS NULL)`,
    [id, lawyerId]
  );
  return rows[0];
}

router.get('/', async (req, res) => {
  const { category, language, search } = req.query;
  const params = [req.lawyerId];
  const filters = ['(t.lawyer_id=$1 OR t.lawyer_id IS NULL)'];
  if (category) { params.push(category); filters.push(`t.category=$${params.length}`); }
  if (language) { params.push(language); filters.push(`t.language=$${params.length}`); }
  if (search) { params.push(`%${search}%`); filters.push(`(t.name ILIKE $${params.length} OR t.description ILIKE $${params.length})`); }
  const r = await pool.query(
    `SELECT t.*, COALESCE(json_agg(tf.*) FILTER (WHERE tf.id IS NOT NULL),'[]') AS fields
     FROM document_templates t
     LEFT JOIN template_fields tf ON tf.template_id=t.id
     WHERE ${filters.join(' AND ')}
     GROUP BY t.id ORDER BY t.created_at DESC`,
    params
  );
  res.json(r.rows);
});

router.post('/', upload.single('file'), async (req, res, next) => {
  try {
    const body = req.body?.data ? JSON.parse(req.body.data) : req.body;
    if (!body?.name || typeof body.name !== 'string') return res.status(400).json({ message: 'Template name is required' });
    let content = typeof body.content === 'string' ? body.content : '';
    let originalFilePath = null;
    let originalFileName = null;
    if (req.file) {
      const stored = safeStoredName(req.file.originalname);
      const directory = path.resolve('uploads/templates');
      originalFilePath = path.join(directory, stored);
      await ensureDirectory(directory);
      await (await import('node:fs/promises')).writeFile(originalFilePath, req.file.buffer);
      originalFileName = req.file.originalname;
      try {
        if (req.file.mimetype === 'application/pdf') content = (await pdfParse(req.file.buffer)).text;
        if (req.file.mimetype.includes('wordprocessingml')) content = (await mammoth.extractRawText({ buffer: req.file.buffer })).value;
      } catch {
        content = body.content ?? '';
      }
    }
    const placeholders = extractPlaceholders(content);
    const r = await pool.query(
      `INSERT INTO document_templates
       (lawyer_id,name,description,category,applicable_case_types,applicable_hearing_stages,court_name,jurisdiction,language,content,original_file_path,original_file_name,page_size,orientation,margins,font_family,font_size,line_spacing,first_page_layout,header_footer,signature_sections)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
       RETURNING *`,
      [req.lawyerId, body.name.trim(), body.description ?? null, body.category ?? null,
       body.applicable_case_types ?? [], body.applicable_hearing_stages ?? [], body.court_name ?? null,
       body.jurisdiction ?? null, body.language ?? 'en', content, originalFilePath, originalFileName,
       body.page_size ?? 'A4', body.orientation ?? 'portrait', body.margins ?? {top:20,right:20,bottom:20,left:20},
       body.font_family ?? 'Noto Sans Devanagari', body.font_size ?? 12, body.line_spacing ?? 1.5,
       body.first_page_layout ?? {mode:'full'}, body.header_footer ?? {}, body.signature_sections ?? []]
    );
    const template = r.rows[0];
    await pool.query(
      `INSERT INTO template_versions(template_id,lawyer_id,version,content,layout,fields_snapshot)
       VALUES($1,$2,1,$3,$4,$5)`,
      [template.id, req.lawyerId, content, {page_size:template.page_size,orientation:template.orientation,margins:template.margins,first_page_layout:template.first_page_layout},
       placeholders.map(key => ({field_key:key,label:key.replaceAll('_',' '),required:false,field_type:'text'}))]
    );
    for (const key of placeholders) await pool.query(
      `INSERT INTO template_fields(template_id,lawyer_id,field_key,label,required)
       VALUES($1,$2,$3,$4,false) ON CONFLICT(template_id,field_key) DO NOTHING`,
      [template.id, req.lawyerId, key, key.replaceAll('_',' ')]
    );
    res.status(201).json({...template, extracted_placeholders:placeholders});
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res) => {
  const template = await getOwnedTemplate(req.lawyerId, req.params.id);
  if (!template) return res.sendStatus(404);
  const fields = await pool.query('SELECT * FROM template_fields WHERE template_id=$1 ORDER BY id', [template.id]);
  res.json({...template, fields:fields.rows});
});

router.patch('/:id', async (req, res) => {
  const template = await getOwnedTemplate(req.lawyerId, req.params.id);
  if (!template) return res.sendStatus(404);
  if (template.lawyer_id === null) return res.status(403).json({ message:'Starter templates can be copied but not edited globally' });
  const allowedFields = new Set(['name','description','category','applicable_case_types','applicable_hearing_stages','court_name','jurisdiction','language','content','page_size','orientation','margins','font_family','font_size','line_spacing','first_page_layout','header_footer','signature_sections','approval_status']);
  const keys = Object.keys(req.body ?? {}).filter(k => allowedFields.has(k));
  if (!keys.length) return res.status(400).json({ message:'No editable fields supplied' });
  const set = keys.map((key,i)=>`${key}=$${i+2}`).join(',');
  const r = await pool.query(
    `UPDATE document_templates SET ${set}, updated_at=now(), version=version+1
     WHERE id=$1 AND lawyer_id=$${keys.length+2} RETURNING *`,
    [template.id, ...keys.map(k=>req.body[k]), req.lawyerId]
  );
  const updated = r.rows[0];
  await pool.query(
    `INSERT INTO template_versions(template_id,lawyer_id,version,content,layout,fields_snapshot)
     VALUES($1,$2,$3,$4,$5,$6)`,
    [updated.id, req.lawyerId, updated.version, updated.content,
     {page_size:updated.page_size,orientation:updated.orientation,margins:updated.margins,first_page_layout:updated.first_page_layout},
     (await pool.query('SELECT field_key,label,field_type,required,options,default_value FROM template_fields WHERE template_id=$1',[updated.id])).rows]
  );
  res.json(updated);
});

router.delete('/:id', async (req, res) => {
  const r = await pool.query('DELETE FROM document_templates WHERE id=$1 AND lawyer_id=$2 RETURNING id',[req.params.id,req.lawyerId]);
  r.rowCount ? res.sendStatus(204) : res.sendStatus(404);
});

router.post('/:id/extract-fields', async (req, res) => {
  const template = await getOwnedTemplate(req.lawyerId, req.params.id);
  if (!template) return res.sendStatus(404);
  let content = template.content;
  if (template.original_file_path) {
    try {
      const buffer = await readFile(template.original_file_path);
      if (template.original_file_name?.toLower?.().endsWith('.pdf')) content = (await pdfParse(buffer)).text;
      if (template.original_file_name?.toLower?.().endsWith('.docx')) content = (await mammoth.extractRawText({buffer})).value;
    } catch {
      // Keep the template usable if extraction of an existing file fails.
    }
  }
  const placeholders = extractPlaceholders(content);
  for (const key of placeholders) await pool.query(
    `INSERT INTO template_fields(template_id,lawyer_id,field_key,label,required)
     VALUES($1,$2,$3,$4,false) ON CONFLICT(template_id,field_key) DO NOTHING`,
    [template.id,req.lawyerId,key,key.replaceAll('_',' ')]
  );
  res.json({placeholders, fields: (await pool.query('SELECT * FROM template_fields WHERE template_id=$1',[template.id])).rows});
});

router.post('/:id/approve', async (req, res) => {
  const r = await pool.query(
    `UPDATE document_templates SET approval_status='APPROVED',updated_at=now()
     WHERE id=$1 AND lawyer_id=$2 RETURNING *`,
    [req.params.id,req.lawyerId]
  );
  r.rowCount ? res.json(r.rows[0]) : res.sendStatus(404);
});

export default router;
