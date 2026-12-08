-- Rename the brand from "Cultured" to "Dear and Daily" in stored settings and message templates.
-- Only the brand name changes; the word "cultured" describing the food (e.g. "cultured yoghurt") is kept.
update public.site_settings
   set value = jsonb_set(value, '{name}', to_jsonb('Dear and Daily'::text)), updated_at = now()
 where key = 'brand' and value ->> 'name' = 'Cultured';

update public.site_settings
   set value = replace(value::text, 'Cultured', 'Dear and Daily')::jsonb, updated_at = now()
 where key = 'seo' and value::text like '%Cultured%';

update public.notification_templates
   set subject = replace(subject, 'Cultured', 'Dear and Daily'),
       body = replace(body, 'Cultured', 'Dear and Daily'),
       updated_at = now()
 where coalesce(subject, '') like '%Cultured%' or body like '%Cultured%';
