-- Visible title only. The slug stays development-operations.

update public.workspaces
   set name = 'Infrastructure / Dev Ops'
 where slug = 'development-operations'
   and name is distinct from 'Infrastructure / Dev Ops';
