import 'dotenv/config';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { pool } from '../config/db.js';

const server=new McpServer({name:'nyay-sathi-local',version:'1.0.0'});

async function lawyerCase(lawyerId,caseId) {
  const r=await pool.query('SELECT id FROM cases WHERE id=$1 AND lawyer_id=$2',[caseId,lawyerId]);
  return r.rowCount>0;
}

server.tool('get_case_details','Get a lawyer-owned case',
  {lawyer_id:z.number().int().positive(),case_id:z.number().int().positive()},
  async({lawyer_id,case_id})=>{
    const r=await pool.query('SELECT * FROM cases WHERE id=$1 AND lawyer_id=$2',[case_id,lawyer_id]);
    if (!r.rowCount) throw new Error('Case not found or unauthorized');
    return {content:[{type:'text',text:JSON.stringify(r.rows[0])}]};
  });

server.tool('get_client_details','Get a lawyer-owned client',
  {lawyer_id:z.number().int().positive(),client_id:z.number().int().positive()},
  async({lawyer_id,client_id})=>{
    const r=await pool.query('SELECT * FROM clients WHERE id=$1 AND lawyer_id=$2',[client_id,lawyer_id]);
    if (!r.rowCount) throw new Error('Client not found or unauthorized');
    return {content:[{type:'text',text:JSON.stringify(r.rows[0])}]};
  });

server.tool('get_hearing_history','Get hearing history for a lawyer-owned case',
  {lawyer_id:z.number().int().positive(),case_id:z.number().int().positive()},
  async({lawyer_id,case_id})=>{
    if (!await lawyerCase(lawyer_id,case_id)) throw new Error('Case not found or unauthorized');
    const r=await pool.query('SELECT * FROM hearings WHERE case_id=$1 ORDER BY hearing_date DESC',[case_id]);
    return {content:[{type:'text',text:JSON.stringify(r.rows)}]};
  });

server.tool('get_court_orders','Get court orders for a lawyer-owned case',
  {lawyer_id:z.number().int().positive(),case_id:z.number().int().positive()},
  async({lawyer_id,case_id})=>{
    if (!await lawyerCase(lawyer_id,case_id)) throw new Error('Case not found or unauthorized');
    const r=await pool.query('SELECT * FROM court_orders WHERE case_id=$1 ORDER BY order_date DESC',[case_id]);
    return {content:[{type:'text',text:JSON.stringify(r.rows)}]};
  });

server.tool('list_document_templates','List available templates',
  {lawyer_id:z.number().int().positive()},
  async({lawyer_id})=>{
    const r=await pool.query('SELECT id,name,category,language,approval_status FROM document_templates WHERE lawyer_id=$1 OR lawyer_id IS NULL ORDER BY name',[lawyer_id]);
    return {content:[{type:'text',text:JSON.stringify(r.rows)}]};
  });

server.tool('get_template_fields','Get fields for an accessible template',
  {lawyer_id:z.number().int().positive(),template_id:z.number().int().positive()},
  async({lawyer_id,template_id})=>{
    const t=await pool.query('SELECT id FROM document_templates WHERE id=$1 AND (lawyer_id=$2 OR lawyer_id IS NULL)',[template_id,lawyer_id]);
    if (!t.rowCount) throw new Error('Template not found or unauthorized');
    const r=await pool.query('SELECT * FROM template_fields WHERE template_id=$1 ORDER BY id',[template_id]);
    return {content:[{type:'text',text:JSON.stringify(r.rows)}]};
  });

await server.connect(new StdioServerTransport());
