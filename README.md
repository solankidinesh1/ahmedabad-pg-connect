# Ahmedabad PG Connect

Runnable first MVP for Ahmedabad PG Connect.

## Current capabilities

- Public, mobile-first student portal
- Search by area, gender, budget, sharing and food availability
- Distance filtering after browser location permission
- PG detail modal and enquiry form
- Enquiry persistence in `src/AhmedabadPgConnect.Web/App_Data/data.json`
- Owner registration and cookie-authenticated owner portal
- Owner PG listing submission for admin review
- Super Admin login, enquiry pipeline, listing approval and owner queue
- Configurable business contact details through `appsettings.json`
- Google Maps marker hook when `GoogleMaps:BrowserApiKey` is configured

## Run locally

The current machine has the .NET 9 SDK, so the MVP targets `net9.0` for immediate execution. Upgrade the target to `net10.0` after installing the .NET 10 SDK before production deployment.

```powershell
dotnet run --project .\src\AhmedabadPgConnect.Web\AhmedabadPgConnect.Web.csproj --urls http://localhost:5075
```

Open:

- Student portal: http://localhost:5075/
- Owner portal: http://localhost:5075/owner.html
- Admin portal: http://localhost:5075/admin.html

The development admin key is the value of `Admin:Key` in `appsettings.json`. Change it before sharing the site or deploying it.

## Configuration

Update `src/AhmedabadPgConnect.Web/appsettings.json` for local development, or use environment variables in production:

```text
Admin__Key
GoogleMaps__BrowserApiKey
Business__Name
Business__Phone
Business__WhatsApp
Business__Email
Business__Instagram
```

Never commit production admin keys, API keys or messaging credentials.

## Production upgrade required

This MVP intentionally uses a JSON data store so it runs immediately without a local SQL Server installation. Before production use, replace `JsonStore` with an EF Core SQL Server repository and add:

- SQL Server migrations
- ASP.NET Identity database persistence
- Owner document storage
- SignalR or production notification provider
- Official WhatsApp Business Platform credentials
- SMTP credentials
- Google Maps billing and restricted browser/server keys
- IIS HTTPS deployment
- Automated backups and monitoring
- Security and penetration testing

The Google Maps hook never creates PG listings from Google Places. Public search is based only on records stored in the application data store.
