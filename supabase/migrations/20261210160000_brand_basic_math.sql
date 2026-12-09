-- Owner (2026-12-10): the institution is now called "Basic Math" (was "EduCentre" / "Musa Sir").
-- Only a title that still has the old default is changed; any title the owner typed in Website Admin is kept.
-- Draft and published copies are updated together (no revision bump needed: same content shape, one field).
update public.app_settings
 set draft_content=case when draft_content->>'siteTitle' in ('EduCentre','Musa Sir','EduCentre Learning Studio') then pg_catalog.jsonb_set(draft_content,'{siteTitle}','"Basic Math"') else draft_content end,
     published_content=case when published_content->>'siteTitle' in ('EduCentre','Musa Sir','EduCentre Learning Studio') then pg_catalog.jsonb_set(published_content,'{siteTitle}','"Basic Math"') else published_content end,
     updated_at=pg_catalog.now()
 where id=1 and (draft_content->>'siteTitle' in ('EduCentre','Musa Sir','EduCentre Learning Studio') or published_content->>'siteTitle' in ('EduCentre','Musa Sir','EduCentre Learning Studio'));
