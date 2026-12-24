ALTER TABLE public.data_subject_requests DROP CONSTRAINT IF EXISTS data_subject_requests_user_id_fkey

ALTER TABLE public.data_subject_requests ADD CONSTRAINT data_subject_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT

CREATE OR REPLACE FUNCTION public.check_auth_security(...)

CREATE OR REPLACE FUNCTION public.record_auth_attempt(...)

CREATE OR REPLACE FUNCTION public.validate_table_names_for_drill(...)

CREATE OR REPLACE PROCEDURE public.apply_workspace_rls(...)
