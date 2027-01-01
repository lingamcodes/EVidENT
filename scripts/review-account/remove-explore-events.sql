-- Takes down the public sample events made by explore-events.sql.
-- Run in the Supabase SQL editor of the PRODUCTION project. Deletes only those titles,
-- and only when the review account hosts them. Touches nothing else.

delete from public.events
 where host_id = (select id from public.users where username = 'appreview')
   and title = any (array['Sunset frisbee', 'Hawker crawl', 'Open mic night', 'Bouldering for beginners',
                          'Pottery taster', 'CV clinic', 'Dragon boat try-out', 'Lantern walk']);
