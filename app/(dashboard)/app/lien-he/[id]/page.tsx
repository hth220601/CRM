import { notFound, redirect } from "next/navigation";
import { ContactDetail } from "@/src/components/contacts/contact-detail";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  getContactDetail,
  getContactDuplicateSuggestions,
  getContactTagOptions,
} from "@/src/server/queries/contacts";

export default async function ContactDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect(`/dang-nhap?redirectTo=/app/lien-he/${id}`);
  }
  if (!hasPermission(session.context.permissions, "contacts.read")) {
    redirect("/app?error=forbidden");
  }
  const [contact, tagOptions] = await Promise.all([
    getContactDetail(session.context, id),
    getContactTagOptions(session.context),
  ]);
  if (!contact) notFound();
  const suggestions = await getContactDuplicateSuggestions(session.context, {
    contactId: contact.id,
    fullName: contact.fullName,
    email: contact.email,
    phone: contact.phone,
  });

  return (
    <ContactDetail
      contact={contact}
      suggestions={suggestions}
      tagOptions={tagOptions}
      canWrite={hasPermission(session.context.permissions, "contacts.write")}
      canDelete={hasPermission(session.context.permissions, "contacts.delete")}
    />
  );
}
