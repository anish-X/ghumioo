import { AccountField, AccountSelect, MutationForm } from "@/components/accounts/mutation-form";
import { changeMembership, createInvitation, removeInvitation } from "@/server/accounts/actions";
import type { readOrganization } from "@/server/organizations/memberships";
import type { OrganizationRole } from "@/server/organizations/policy";

export const organizationRoleLabels = {
  owner: "Owner",
  admin: "Administrator",
  member: "Member",
} satisfies Record<OrganizationRole, string>;

const organizationRoleHelp: Record<OrganizationRole, string> = {
  owner: "You can invite members and administrators, change their roles and revoke their access.",
  admin: "You can invite members and revoke member access. Owners manage administrator access.",
  member: "You can view the organization information available to members. An owner or administrator manages invitations and member access.",
};

export function OrganizationRoleSummary({ role }: { role: OrganizationRole }) {
  return <section aria-label="Your access" className="space-y-1 rounded-xl border bg-muted/40 p-4">
    <p className="text-label font-semibold">Your role is {organizationRoleLabels[role].toLowerCase()}.</p>
    <p className="text-label text-muted-foreground">{organizationRoleHelp[role]}</p>
  </section>;
}

export function OrganizationTeam({ id, role, members, invitations }: Pick<Awaited<ReturnType<typeof readOrganization>>, "role" | "members" | "invitations"> & { id: string }) {
  if (role === "member") return null;
  const manageable = members.filter((member) => member.role !== "owner" && (role === "owner" || member.role === "member"));
  return (
    <>
      <section aria-labelledby="invite-member" className="max-w-md space-y-3 border-t pt-5">
        <h2 id="invite-member" className="text-section-title font-title">Invite a member</h2>
        <MutationForm action={createInvitation.bind(null, id)} label="Create invitation">
          <AccountField label="Recipient email" name="email" type="email" maxLength={254} />
          <AccountSelect label="Invitation role" name="role" options={role === "owner" ? ["member", "admin"] : ["member"]} />
        </MutationForm>
      </section>
      <section aria-labelledby="members" className="space-y-3 border-t pt-5">
        <h2 id="members" className="text-section-title font-title">Manage members</h2>
        {manageable.length ? (
          <ul className="divide-y">
            {manageable.map((member) => (
              <li key={member.id} className="space-y-2 py-3">
                <h3 className="wrap-anywhere text-label font-semibold">{member.name} <span className="text-muted-foreground">· {organizationRoleLabels[member.role]}</span></h3>
                <div className="flex flex-wrap gap-2">
                  {role === "owner" && (
                    <MutationForm action={changeMembership.bind(null, id, member.id, member.role === "member" ? "admin" : "member")}
                      label={member.role === "member" ? "Make administrator" : "Make member"} />
                  )}
                  <MutationForm action={changeMembership.bind(null, id, member.id, "revoke")} label="Revoke membership" />
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="text-label text-muted-foreground">There are no memberships to manage.</p>}
      </section>
      <section aria-labelledby="pending-invitations" className="space-y-3 border-t pt-5">
        <h2 id="pending-invitations" className="text-section-title font-title">Pending invitations</h2>
        {invitations.length ? (
          <ul className="divide-y">
            {invitations.map((invitation) => (
              <li key={invitation.id} className="space-y-2 py-3">
                <h3 className="wrap-anywhere text-label font-semibold">{invitation.recipient_email} <span className="text-muted-foreground">· {organizationRoleLabels[invitation.role]}</span></h3>
                <MutationForm action={removeInvitation.bind(null, id, invitation.id)} label="Revoke invitation" />
              </li>
            ))}
          </ul>
        ) : <p className="text-label text-muted-foreground">There are no pending invitations.</p>}
      </section>
    </>
  );
}
