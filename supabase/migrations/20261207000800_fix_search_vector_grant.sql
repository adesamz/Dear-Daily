-- products.search_vector is a generated column that calls immutable_tags_text(); every role that
-- inserts or updates products (staff through RLS) must be able to execute it. It is a pure,
-- side-effect-free helper, so granting it is safe.
grant execute on function public.immutable_tags_text(text[]) to anon, authenticated;
