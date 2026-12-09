-- Orbitarr only. Role filter for follow automation (director vs producer, etc.).

ALTER TABLE "talent_follows"
	ADD COLUMN IF NOT EXISTS "automation_role_types" jsonb DEFAULT '[]'::jsonb NOT NULL;

UPDATE "talent_follows" AS tf
SET "automation_role_types" = CASE lower(coalesce(t.known_for_department, ''))
	WHEN 'acting' THEN '["actor"]'::jsonb
	WHEN 'directing' THEN '["director"]'::jsonb
	WHEN 'writing' THEN '["writer"]'::jsonb
	WHEN 'production' THEN '["producer"]'::jsonb
	WHEN 'editing' THEN '["editor"]'::jsonb
	WHEN 'camera' THEN '["cinematographer"]'::jsonb
	WHEN 'sound' THEN '["composer"]'::jsonb
	ELSE '[]'::jsonb
END
FROM "talents" AS t
WHERE t.id = tf.talent_id
	AND tf.automation_role_types = '[]'::jsonb;
