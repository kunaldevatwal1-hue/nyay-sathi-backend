import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPlaceholders, renderTemplate } from '../src/utils/template.js';

test('extracts unique placeholders',()=>{
  assert.deepEqual(extractPlaceholders('<p>{{client_name}}</p><p>{{case_number}}</p><p>{{client_name}}</p>'),['client_name','case_number']);
});

test('renders escaped template values safely',()=>{
  const html=renderTemplate('<p>{{client_name}}</p>',{client_name:'<script>alert(1)</script>'});
  assert.equal(html,'<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
});
