# Ahmedabad PG Connect

Live, free-tier-first PG accommodation marketplace for Ahmedabad.

## Live URLs

- Public student portal: https://solankidinesh1.github.io/ahmedabad-pg-connect/
- PG owner portal: https://solankidinesh1.github.io/ahmedabad-pg-connect/owner.html
- Super Admin portal: https://solankidinesh1.github.io/ahmedabad-pg-connect/admin.html
- Source repository: https://github.com/solankidinesh1/ahmedabad-pg-connect

## Current architecture

- Frontend hosting: GitHub Pages from the [main` branch
- Frontend: HTML5, CSS3, Bootstrap-compatible responsive styles and vanilla JavaScript
- Authentication and database: Supabase Auth and PostgreSQL on the free tier
- Browser client configuration: [supabase-config.js` with the public anon key only
- Public data rule: only admin-approved, active and published PG listings are shown
- Enquiries: saved to Supabase with a generated public enquiry code and consent flag
- Owner access: Supabase Auth plus owner profile role and row-level policies
- Admin access: Supabase Auth plus the [admin` role and admin-only row-level policies

## Portals

### Student portal

- Search active partner PG listings by area, budget, gender, sharing and food availability
- Use browser location for distance sorting when permission is granted
- View approved listing details and contact Ahmedabad PG Connect first
- Submit an enquiry without creating a student account

### PG owner portal

- Register and sign in with Supabase Auth
- Submit PG listings for admin review
- View the owner’s listings and shared lead inbox
- Owner phone numbers are not exposed on public listing cards

### Super Admin portal

- Review owner registrations
- Approve or unpublish PG listings
- View enquiries and update lead status
- Update the public business phone, WhatsApp, email and Instagram settings

## One-time Supabase setup

1. Create a Supabase project on the free plan.
2. Run the checked schema in the Supabase SQL Editor.
3. Confirm the seed row exists in [business_settings`.
4. In Supabase Authentication, create the founder account. Do not share the password in chat.
5. Find that account’s user ID and run this non-destructive role assignment in the SQL Editor:

```sql
update public.profiles
set role = 'admin', approval_status = 'approved'
where id = 'YOUR_AUTH_USER_UUID';
```

6. Open the Admin portal and sign in with that account.

Owner registration is available from the Owner portal. New owners and listings remain subject to admin review.

## Optional integrations

- Google Maps interactive tiles require a restricted browser API key and are not enabled in the current free deployment.
- WhatsApp currently uses click-to-chat with the configured business number. Official WhatsApp Business automation requires approved Meta credentials.
- Email/SMS notification automation is not claimed as live until provider credentials and a delivery test are configured.

## Security notes

- Never put a Supabase service-role key in this public repository or browser code.
- Keep all sensitive owner and student information behind Supabase row-level security.
- Use HTTPS and configure a custom domain only after DNS ownership is confirmed.
- Do not publish unverified listings, copied property images or invented reviews.

## Publishing changes

Edit files in GitHub, commit to [main`, and GitHub Pages will rebuild the site. No local SQL Server or IIS installation is required for this online deployment.
