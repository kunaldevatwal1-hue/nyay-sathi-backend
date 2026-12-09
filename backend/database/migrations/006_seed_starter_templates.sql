INSERT INTO document_templates
(lawyer_id, name, description, category, applicable_case_types, language, content, approval_status)
SELECT NULL, name, description, category, case_types, language, content, 'REVIEW_REQUIRED'
FROM (VALUES
 ('Motor Accident Compensation Claim Petition | मोटरयान दुर्घटना दावा याचिका',
  'Starter structure requiring independent lawyer review and verification.',
  'Compensation petition', ARRAY['Motor Accident','Motor Vehicle Accident','MACT'], 'hi',
  '<h1>Motor Accident Compensation Claim Petition</h1><p>Applicant: {{applicant_name}}</p><p>Respondent: {{respondent_name}}</p><p>Accident date: {{accident_date}}</p><p>Accident location: {{accident_location}}</p><p>Vehicle: {{vehicle_registration_number}}</p><h2>Facts</h2><p>{{case_facts}}</p><h2>Grounds</h2><p>{{legal_grounds}}</p><h2>Prayer</h2><p>{{prayer_section}}</p>'),
 ('Bail Application | जमानत आवेदन पत्र',
  'Starter bail application structure requiring independent lawyer review.',
  'Bail', ARRAY['Criminal','Bail'], 'hi',
  '<h1>Bail Application</h1><p>Before {{court_name}}</p><p>Case: {{case_number}}</p><p>Applicant: {{client_name}}</p><h2>Grounds</h2><p>{{legal_grounds}}</p><h2>Prayer</h2><p>{{prayer_section}}</p>'),
 ('Adjournment Application | स्थगन आवेदन पत्र',
  'Starter adjournment application structure requiring lawyer review.',
  'Adjournment', ARRAY[]::text[], 'hi',
  '<h1>Application for Adjournment</h1><p>Case: {{case_number}}</p><p>Hearing date: {{hearing_date}}</p><p>Reason: {{adjournment_reason}}</p><p>Prayer: {{prayer_section}}</p>'),
 ('Affidavit | शपथ पत्र',
  'Starter affidavit structure; verification and oath formalities require lawyer review.',
  'Affidavit', ARRAY[]::text[], 'hi',
  '<h1>Affidavit</h1><p>I, {{deponent_name}}, aged {{deponent_age}}, resident of {{client_address}}, solemnly affirm:</p><p>{{affidavit_text}}</p><p>Place: {{place}}<br>Date: {{document_date}}</p>'),
 ('Attendance Exemption Application | व्यक्तिगत उपस्थिति से छूट आवेदन',
  'Starter application for exemption from personal attendance.',
  'Attendance exemption', ARRAY[]::text[], 'hi',
  '<h1>Application for Exemption from Personal Attendance</h1><p>Case: {{case_number}}</p><p>Applicant: {{client_name}}</p><p>Grounds: {{attendance_exemption_reason}}</p><p>{{prayer_section}}</p>'),
 ('Written Arguments | लिखित तर्क',
  'Starter written arguments document requiring factual and legal verification.',
  'Written arguments', ARRAY[]::text[], 'hi',
  '<h1>Written Arguments</h1><p>Case: {{case_number}}</p><h2>Background</h2><p>{{case_facts}}</p><h2>Arguments</h2><p>{{written_arguments}}</p><h2>Conclusion</h2><p>{{prayer_section}}</p>'),
 ('Vakalatnama | वकालतनामा',
  'Starter vakalatnama structure requiring lawyer review.',
  'Vakalatnama', ARRAY[]::text[], 'hi',
  '<h1>Vakalatnama</h1><p>Client: {{client_name}}</p><p>Address: {{client_address}}</p><p>Court: {{court_name}}</p><p>Case: {{case_number}}</p><p>Advocate: {{lawyer_name}}, Bar No. {{bar_number}}</p>'),
 ('Legal Notice | विधिक सूचना पत्र',
  'Starter legal notice structure requiring factual and legal verification.',
  'Legal notice', ARRAY[]::text[], 'hi',
  '<h1>Legal Notice</h1><p>To: {{recipient_name}}, {{recipient_address}}</p><p>From: {{lawyer_name}}</p><p>{{notice_facts}}</p><p>{{notice_demand}}</p>'),
 ('Document Submission Application | दस्तावेज प्रस्तुत करने हेतु आवेदन',
  'Starter application for submission of documents.',
  'Document submission', ARRAY[]::text[], 'hi',
  '<h1>Application for Submission of Documents</h1><p>Case: {{case_number}}</p><p>Documents: {{documents_submitted}}</p><p>Reason: {{submission_reason}}</p><p>{{prayer_section}}</p>'),
 ('Witness List | साक्षी सूची',
  'Starter witness list structure.',
  'Witness list', ARRAY[]::text[], 'hi',
  '<h1>Witness List</h1><p>Case: {{case_number}}</p><table><thead><tr><th>Name</th><th>Address</th><th>Purpose</th></tr></thead><tbody>{{#each witnesses}}<tr><td>{{name}}</td><td>{{address}}</td><td>{{purpose}}</td></tr>{{/each}}</tbody></table>')
) AS s(name,description,category,case_types,language,content);

INSERT INTO template_fields (template_id, lawyer_id, field_key, label, required)
SELECT t.id, t.lawyer_id, f.field_key, f.label, f.required
FROM document_templates t
CROSS JOIN (VALUES
 ('court_name','Court name',true),
 ('case_number','Case number',true),
 ('client_name','Client name',true),
 ('client_address','Client address',false),
 ('hearing_date','Hearing date',false),
 ('lawyer_name','Lawyer name',true),
 ('bar_number','Bar Council registration number',true),
 ('legal_grounds','Legal grounds',false),
 ('prayer_section','Prayer',true),
 ('case_facts','Case facts',true)
) AS f(field_key,label,required)
WHERE t.lawyer_id IS NULL;
