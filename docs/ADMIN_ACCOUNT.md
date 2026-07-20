# Administrator account

The first Super Admin was bootstrapped directly in the connected Supabase project before this application was created.

- Sign in at `/login` with that existing email/password account.
- The account must have an active row in `profiles`, an organization, a Super Admin role, role permissions, and (unless its role grants organization-wide access) warehouse assignments.
- No administrator password or email is stored in this repository.
- Subsequent invitations use the server-only service role for Auth and the remote `admin_assign_user` RPC for atomic profile, role, and warehouse assignment.
- Never paste a service-role key into a browser-visible environment variable or commit it to source control.
