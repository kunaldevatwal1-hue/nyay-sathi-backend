INSERT INTO template_versions(template_id,lawyer_id,version,content,layout,fields_snapshot)
SELECT t.id,NULL,1,t.content,
       jsonb_build_object('page_size',t.page_size,'orientation',t.orientation,'margins',t.margins,'first_page_layout',t.first_page_layout),
       COALESCE((SELECT jsonb_agg(jsonb_build_object('field_key',tf.field_key,'label',tf.label,'required',tf.required,'field_type',tf.field_type))
                 FROM template_fields tf WHERE tf.template_id=t.id),'[]'::jsonb)
FROM document_templates t
WHERE t.lawyer_id IS NULL
ON CONFLICT(template_id,version) DO NOTHING;
