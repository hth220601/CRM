begin;

grant execute on function public.next_document_number(uuid, text)
  to authenticated;

commit;
