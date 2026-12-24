using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton<JsonStore>();
var keyDirectory = Path.Combine(builder.Environment.ContentRootPath, "App_Data", "keys");
Directory.CreateDirectory(keyDirectory);
builder.Services.AddDataProtection()
    .PersistKeysToFileSystem(new DirectoryInfo(keyDirectory))
    .SetApplicationName("AhmedabadPgConnect");
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.Cookie.Name = "ahmedabad_pg_connect_auth";
        options.Cookie.HttpOnly = true;
        options.Cookie.SameSite = SameSiteMode.Lax;
        options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
        options.LoginPath = "/admin.html";
        options.Events.OnRedirectToLogin = context =>
        {
            if (context.Request.Path.StartsWithSegments("/api"))
            {
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                return Task.CompletedTask;
            }

            context.Response.Redirect(context.RedirectUri);
            return Task.CompletedTask;
        };
    });
builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("SuperAdmin", policy => policy.RequireRole("SuperAdmin"));
    options.AddPolicy("Owner", policy => policy.RequireRole("Owner"));
});

var app = builder.Build();
var store = app.Services.GetRequiredService<JsonStore>();

app.UseExceptionHandler(errorApp => errorApp.Run(async context =>
{
    context.Response.StatusCode = StatusCodes.Status500InternalServerError;
    context.Response.ContentType = "application/json";
    await context.Response.WriteAsJsonAsync(new { error = "An unexpected server error occurred." });
}));
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/owner", () => Results.Redirect("/owner.html"));
app.MapGet("/admin", () => Results.Redirect("/admin.html"));

app.MapGet("/api/settings/public", (IConfiguration configuration) =>
{
    var business = configuration.GetSection("Business");
    return Results.Ok(new
    {
        name = business["Name"] ?? "Ahmedabad PG Connect",
        phone = business["Phone"] ?? "",
        whatsapp = business["WhatsApp"] ?? "",
        email = business["Email"] ?? "",
        instagram = business["Instagram"] ?? "",
        googleMapsBrowserApiKey = configuration["GoogleMaps:BrowserApiKey"] ?? ""
    });
});

app.MapGet("/api/listings", (HttpRequest request) =>
{
    var search = request.Query["search"].ToString().Trim();
    var gender = request.Query["gender"].ToString().Trim();
    var sharing = request.Query["sharing"].ToString().Trim();
    var food = request.Query["food"].ToString().Trim();
    var maxRent = decimal.TryParse(request.Query["maxRent"], out var parsedRent) ? parsedRent : (decimal?)null;
    var radius = decimal.TryParse(request.Query["radius"], out var parsedRadius) ? parsedRadius : (decimal?)null;
    var lat = double.TryParse(request.Query["lat"], out var parsedLat) ? parsedLat : (double?)null;
    var lng = double.TryParse(request.Query["lng"], out var parsedLng) ? parsedLng : (double?)null;

    var results = store.GetListings()
        .Where(x => x.IsPublished && x.IsActive && x.AvailableBeds > 0)
        .Select(x => ListingResult.From(x, lat, lng))
        .Where(x => string.IsNullOrWhiteSpace(search)
            || x.Name.Contains(search, StringComparison.OrdinalIgnoreCase)
            || x.Area.Contains(search, StringComparison.OrdinalIgnoreCase)
            || x.Address.Contains(search, StringComparison.OrdinalIgnoreCase))
        .Where(x => string.IsNullOrWhiteSpace(gender) || gender.Equals("Any", StringComparison.OrdinalIgnoreCase) || x.Gender.Equals(gender, StringComparison.OrdinalIgnoreCase))
        .Where(x => string.IsNullOrWhiteSpace(sharing) || sharing.Equals("Any", StringComparison.OrdinalIgnoreCase) || x.Sharing.Contains(sharing, StringComparison.OrdinalIgnoreCase))
        .Where(x => string.IsNullOrWhiteSpace(food) || food.Equals("Any", StringComparison.OrdinalIgnoreCase) || (food.Equals("Yes", StringComparison.OrdinalIgnoreCase) && x.FoodAvailable))
        .Where(x => !maxRent.HasValue || x.MonthlyRent <= maxRent.Value)
        .Where(x => !radius.HasValue || !x.DistanceKm.HasValue || x.DistanceKm <= (double)radius.Value)
        .OrderBy(x => x.DistanceKm ?? double.MaxValue)
        .ThenBy(x => x.MonthlyRent)
        .ToList();

    return Results.Ok(results);
});

app.MapGet("/api/listings/{id:long}", (long id) =>
{
    var listing = store.GetListings().FirstOrDefault(x => x.Id == id && x.IsPublished && x.IsActive);
    return listing is null ? Results.NotFound() : Results.Ok(listing);
});

app.MapPost("/api/enquiries", (EnquiryRequest request) =>
{
    if (string.IsNullOrWhiteSpace(request.StudentName) || string.IsNullOrWhiteSpace(request.Mobile))
        return Results.BadRequest(new { error = "Name and mobile number are required." });

    if (!request.Consent)
        return Results.BadRequest(new { error = "Consent is required before submitting an enquiry." });

    var enquiry = store.AddEnquiry(request);
    return Results.Ok(new { enquiryId = enquiry.PublicCode, message = "Your enquiry has been received." });
});

app.MapPost("/api/contact", (ContactRequest request) =>
{
    if (string.IsNullOrWhiteSpace(request.Name) || string.IsNullOrWhiteSpace(request.Mobile) || string.IsNullOrWhiteSpace(request.Message))
        return Results.BadRequest(new { error = "Name, mobile and message are required." });

    store.AddContactMessage(request);
    return Results.Ok(new { message = "Thank you. We will contact you shortly." });
});

app.MapPost("/api/auth/admin", async (HttpContext context, IConfiguration configuration, AdminLoginRequest request) =>
{
    var expected = configuration["Admin:Key"] ?? "change-this-admin-key";
    if (string.IsNullOrWhiteSpace(request.Key) || !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(request.Key), Encoding.UTF8.GetBytes(expected)))
        return Results.Unauthorized();

    await SignIn(context, "admin", "SuperAdmin");
    return Results.Ok(new { message = "Admin login successful." });
});

app.MapPost("/api/auth/logout", async (HttpContext context) =>
{
    await context.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
    return Results.Ok(new { message = "Logged out." });
});

app.MapPost("/api/auth/owner/register", (OwnerRegisterRequest request) =>
{
    if (string.IsNullOrWhiteSpace(request.Name) || string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Password))
        return Results.BadRequest(new { error = "Name, email and password are required." });

    if (store.GetOwners().Any(x => x.Email.Equals(request.Email.Trim(), StringComparison.OrdinalIgnoreCase)))
        return Results.Conflict(new { error = "An owner account with this email already exists." });

    var owner = store.AddOwner(request);
    return Results.Ok(new { ownerId = owner.Id, message = "Registration submitted. Your account will be reviewed by admin." });
});

app.MapPost("/api/auth/owner/login", async (HttpContext context, OwnerLoginRequest request) =>
{
    var owner = store.GetOwners().FirstOrDefault(x => x.Email.Equals(request.Email.Trim(), StringComparison.OrdinalIgnoreCase));
    if (owner is null || !PasswordService.Verify(request.Password, owner.PasswordHash))
        return Results.Unauthorized();

    await SignIn(context, owner.Id.ToString(), "Owner");
    return Results.Ok(new { ownerId = owner.Id, ownerName = owner.Name, approvalStatus = owner.ApprovalStatus });
});

var ownerGroup = app.MapGroup("/api/owner").RequireAuthorization("Owner");
ownerGroup.MapGet("/me", (ClaimsPrincipal user) =>
{
    var owner = store.GetOwners().FirstOrDefault(x => x.Id.ToString() == user.FindFirstValue(ClaimTypes.NameIdentifier));
    return owner is null ? Results.NotFound() : Results.Ok(new { owner.Id, owner.Name, owner.Email, owner.ApprovalStatus });
});
ownerGroup.MapGet("/listings", (ClaimsPrincipal user) =>
{
    var ownerId = user.FindFirstValue(ClaimTypes.NameIdentifier);
    return Results.Ok(store.GetListings().Where(x => x.OwnerId.ToString() == ownerId));
});
ownerGroup.MapGet("/enquiries", (ClaimsPrincipal user) =>
{
    var ownerId = Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);
    return Results.Ok(store.GetEnquiriesForOwner(ownerId));
});
ownerGroup.MapPost("/listings", (ClaimsPrincipal user, ListingRequest request) =>
{
    var ownerId = Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);
    if (string.IsNullOrWhiteSpace(request.Name) || string.IsNullOrWhiteSpace(request.Area) || request.MonthlyRent <= 0)
        return Results.BadRequest(new { error = "Name, area and monthly rent are required." });

    var listing = store.AddListing(ownerId, request);
    return Results.Ok(listing);
});
ownerGroup.MapPost("/listings/{id:long}/availability", (ClaimsPrincipal user, long id, AvailabilityRequest request) =>
{
    var ownerId = Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);
    var listing = store.UpdateAvailability(id, ownerId, request.AvailableBeds, request.MonthlyRent);
    return listing is null ? Results.NotFound() : Results.Ok(listing);
});

var adminGroup = app.MapGroup("/api/admin").RequireAuthorization("SuperAdmin");
adminGroup.MapGet("/summary", () => Results.Ok(store.GetSummary()));
adminGroup.MapGet("/enquiries", () => Results.Ok(store.GetEnquiries()));
adminGroup.MapGet("/owners", () => Results.Ok(store.GetOwners().Select(x => new { x.Id, x.Name, x.Email, x.Mobile, x.ApprovalStatus, x.CreatedAt }))); 
adminGroup.MapGet("/listings", () => Results.Ok(store.GetListings()));
adminGroup.MapPost("/listings/{id:long}/approval", (long id, ApprovalRequest request) =>
{
    var listing = store.SetListingApproval(id, request.Approved, request.Reason);
    return listing is null ? Results.NotFound() : Results.Ok(listing);
});
adminGroup.MapPost("/enquiries/{id:long}/status", (long id, StatusRequest request) =>
{
    var enquiry = store.SetEnquiryStatus(id, request.Status);
    return enquiry is null ? Results.NotFound() : Results.Ok(enquiry);
});
adminGroup.MapGet("/settings", (IConfiguration configuration) => Results.Ok(new
{
    businessName = configuration["Business:Name"],
    phone = configuration["Business:Phone"],
    whatsapp = configuration["Business:WhatsApp"],
    email = configuration["Business:Email"],
    instagram = configuration["Business:Instagram"],
    googleMapsBrowserApiKey = configuration["GoogleMaps:BrowserApiKey"]
}));

app.Run();

static async Task SignIn(HttpContext context, string userId, string role)
{
    var claims = new[]
    {
        new Claim(ClaimTypes.NameIdentifier, userId),
        new Claim(ClaimTypes.Name, userId),
        new Claim(ClaimTypes.Role, role)
    };
    var identity = new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme);
    await context.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity), new AuthenticationProperties
    {
        IsPersistent = true,
        ExpiresUtc = DateTimeOffset.UtcNow.AddHours(12)
    });
}

public sealed record AdminLoginRequest(string Key);
public sealed record OwnerRegisterRequest(string Name, string Email, string Mobile, string Password, string BusinessName);
public sealed record OwnerLoginRequest(string Email, string Password);
public sealed record ApprovalRequest(bool Approved, string? Reason);
public sealed record StatusRequest(string Status);
public sealed record AvailabilityRequest(int AvailableBeds, decimal MonthlyRent);
public sealed record ContactRequest(string Name, string Mobile, string? Email, string Message, bool Consent);
public sealed record ListingRequest(
    string Name,
    string Area,
    string Address,
    string Gender,
    string Sharing,
    decimal MonthlyRent,
    decimal SecurityDeposit,
    int AvailableBeds,
    bool FoodAvailable,
    bool AcAvailable,
    double Latitude,
    double Longitude,
    string Description,
    string Amenities);
public sealed record EnquiryRequest(
    string StudentName,
    string Mobile,
    string? WhatsApp,
    string? Email,
    string? PreferredArea,
    string Gender,
    string Occupation,
    decimal? Budget,
    string Sharing,
    bool FoodRequired,
    bool AcRequired,
    DateTime? MoveInDate,
    long? ListingId,
    string? AdditionalRequirements,
    bool Consent);

public sealed class Owner
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public string Mobile { get; set; } = "";
    public string BusinessName { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public string ApprovalStatus { get; set; } = "Pending";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public sealed class PgListing
{
    public long Id { get; set; }
    public Guid OwnerId { get; set; }
    public string Name { get; set; } = "";
    public string Area { get; set; } = "";
    public string Address { get; set; } = "";
    public string Gender { get; set; } = "";
    public string Sharing { get; set; } = "";
    public decimal MonthlyRent { get; set; }
    public decimal SecurityDeposit { get; set; }
    public int AvailableBeds { get; set; }
    public bool FoodAvailable { get; set; }
    public bool AcAvailable { get; set; }
    public double Latitude { get; set; }
    public double Longitude { get; set; }
    public string Description { get; set; } = "";
    public string Amenities { get; set; } = "";
    public string ApprovalStatus { get; set; } = "Pending";
    public bool IsPublished { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsFeatured { get; set; }
    public DateTime LastAvailabilityUpdateAt { get; set; } = DateTime.UtcNow;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public sealed class Enquiry
{
    public long Id { get; set; }
    public string PublicCode { get; set; } = "";
    public string StudentName { get; set; } = "";
    public string Mobile { get; set; } = "";
    public string WhatsApp { get; set; } = "";
    public string Email { get; set; } = "";
    public string PreferredArea { get; set; } = "";
    public string Gender { get; set; } = "";
    public string Occupation { get; set; } = "";
    public decimal? Budget { get; set; }
    public string Sharing { get; set; } = "";
    public bool FoodRequired { get; set; }
    public bool AcRequired { get; set; }
    public DateTime? MoveInDate { get; set; }
    public long? ListingId { get; set; }
    public string AdditionalRequirements { get; set; } = "";
    public string Status { get; set; } = "New";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? NextFollowUpAt { get; set; }
    public Guid? AssignedOwnerId { get; set; }
}

public sealed class ContactMessage
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
    public string Mobile { get; set; } = "";
    public string Email { get; set; } = "";
    public string Message { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public sealed class AppState
{
    public List<Owner> Owners { get; set; } = [];
    public List<PgListing> Listings { get; set; } = [];
    public List<Enquiry> Enquiries { get; set; } = [];
    public List<ContactMessage> ContactMessages { get; set; } = [];
}

public sealed class JsonStore
{
    private readonly object gate = new();
    private readonly string filePath;
    private readonly JsonSerializerOptions options = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private AppState state;

    public JsonStore(IHostEnvironment environment)
    {
        var directory = Path.Combine(environment.ContentRootPath, "App_Data");
        Directory.CreateDirectory(directory);
        filePath = Path.Combine(directory, "data.json");
        state = Load();
        if (state.Listings.Count == 0)
        {
            state.Listings = SeedListings();
            Save();
        }
    }

    public List<PgListing> GetListings()
    {
        lock (gate) return state.Listings.Select(Clone).ToList();
    }

    public List<Owner> GetOwners()
    {
        lock (gate) return state.Owners.Select(Clone).ToList();
    }

    public List<Enquiry> GetEnquiries()
    {
        lock (gate) return state.Enquiries.Select(Clone).OrderByDescending(x => x.CreatedAt).ToList();
    }

    public List<object> GetEnquiriesForOwner(Guid ownerId)
    {
        lock (gate)
        {
            return state.Enquiries.Where(x => x.AssignedOwnerId == ownerId).Select(x => (object)new
            {
                x.Id,
                x.PublicCode,
                x.StudentName,
                x.PreferredArea,
                x.Budget,
                x.Sharing,
                x.Status,
                x.CreatedAt
            }).ToList();
        }
    }

    public Owner AddOwner(OwnerRegisterRequest request)
    {
        lock (gate)
        {
            var owner = new Owner
            {
                Id = Guid.NewGuid(),
                Name = request.Name.Trim(),
                Email = request.Email.Trim().ToLowerInvariant(),
                Mobile = request.Mobile.Trim(),
                BusinessName = request.BusinessName.Trim(),
                PasswordHash = PasswordService.Hash(request.Password)
            };
            state.Owners.Add(owner);
            Save();
            return Clone(owner);
        }
    }

    public PgListing AddListing(Guid ownerId, ListingRequest request)
    {
        lock (gate)
        {
            var listing = new PgListing
            {
                Id = state.Listings.Count == 0 ? 1 : state.Listings.Max(x => x.Id) + 1,
                OwnerId = ownerId,
                Name = request.Name.Trim(),
                Area = request.Area.Trim(),
                Address = request.Address.Trim(),
                Gender = request.Gender.Trim(),
                Sharing = request.Sharing.Trim(),
                MonthlyRent = request.MonthlyRent,
                SecurityDeposit = request.SecurityDeposit,
                AvailableBeds = request.AvailableBeds,
                FoodAvailable = request.FoodAvailable,
                AcAvailable = request.AcAvailable,
                Latitude = request.Latitude,
                Longitude = request.Longitude,
                Description = request.Description?.Trim() ?? "",
                Amenities = request.Amenities?.Trim() ?? ""
            };
            state.Listings.Add(listing);
            Save();
            return Clone(listing);
        }
    }

    public Enquiry AddEnquiry(EnquiryRequest request)
    {
        lock (gate)
        {
            var enquiry = new Enquiry
            {
                Id = state.Enquiries.Count == 0 ? 1 : state.Enquiries.Max(x => x.Id) + 1,
                PublicCode = $"PG-{DateTime.UtcNow:yyyy}-{state.Enquiries.Count + 1:0000}",
                StudentName = request.StudentName.Trim(),
                Mobile = request.Mobile.Trim(),
                WhatsApp = request.WhatsApp?.Trim() ?? "",
                Email = request.Email?.Trim() ?? "",
                PreferredArea = request.PreferredArea?.Trim() ?? "",
                Gender = request.Gender,
                Occupation = request.Occupation,
                Budget = request.Budget,
                Sharing = request.Sharing,
                FoodRequired = request.FoodRequired,
                AcRequired = request.AcRequired,
                MoveInDate = request.MoveInDate,
                ListingId = request.ListingId,
                AdditionalRequirements = request.AdditionalRequirements?.Trim() ?? ""
            };

            var duplicate = state.Enquiries.Any(x => x.Mobile == enquiry.Mobile && x.CreatedAt >= DateTime.UtcNow.AddHours(-24));
            if (duplicate)
                enquiry.Status = "DuplicateReview";

            state.Enquiries.Add(enquiry);
            Save();
            return Clone(enquiry);
        }
    }

    public void AddContactMessage(ContactRequest request)
    {
        lock (gate)
        {
            state.ContactMessages.Add(new ContactMessage
            {
                Id = state.ContactMessages.Count == 0 ? 1 : state.ContactMessages.Max(x => x.Id) + 1,
                Name = request.Name.Trim(),
                Mobile = request.Mobile.Trim(),
                Email = request.Email?.Trim() ?? "",
                Message = request.Message.Trim()
            });
            Save();
        }
    }

    public PgListing? SetListingApproval(long id, bool approved, string? reason)
    {
        lock (gate)
        {
            var listing = state.Listings.FirstOrDefault(x => x.Id == id);
            if (listing is null) return null;
            listing.ApprovalStatus = approved ? "Approved" : "Rejected";
            listing.IsPublished = approved;
            if (!approved && !string.IsNullOrWhiteSpace(reason)) listing.Description += $"\nAdmin note: {reason}";
            Save();
            return Clone(listing);
        }
    }

    public Enquiry? SetEnquiryStatus(long id, string status)
    {
        lock (gate)
        {
            var enquiry = state.Enquiries.FirstOrDefault(x => x.Id == id);
            if (enquiry is null) return null;
            enquiry.Status = status.Trim();
            Save();
            return Clone(enquiry);
        }
    }

    public PgListing? UpdateAvailability(long id, Guid ownerId, int availableBeds, decimal monthlyRent)
    {
        lock (gate)
        {
            var listing = state.Listings.FirstOrDefault(x => x.Id == id && x.OwnerId == ownerId);
            if (listing is null) return null;
            listing.AvailableBeds = Math.Max(0, availableBeds);
            listing.MonthlyRent = monthlyRent > 0 ? monthlyRent : listing.MonthlyRent;
            listing.LastAvailabilityUpdateAt = DateTime.UtcNow;
            Save();
            return Clone(listing);
        }
    }

    public object GetSummary()
    {
        lock (gate)
        {
            return new
            {
                owners = state.Owners.Count,
                pendingOwners = state.Owners.Count(x => x.ApprovalStatus == "Pending"),
                listings = state.Listings.Count,
                activeListings = state.Listings.Count(x => x.IsPublished && x.IsActive),
                pendingListings = state.Listings.Count(x => x.ApprovalStatus == "Pending"),
                enquiries = state.Enquiries.Count,
                todayEnquiries = state.Enquiries.Count(x => x.CreatedAt.Date == DateTime.UtcNow.Date),
                newEnquiries = state.Enquiries.Count(x => x.Status == "New")
            };
        }
    }

    private AppState Load()
    {
        try
        {
            if (File.Exists(filePath))
            {
                var json = File.ReadAllText(filePath);
                return JsonSerializer.Deserialize<AppState>(json, options) ?? new AppState();
            }
        }
        catch
        {
            // A fresh state is safer than blocking startup on a corrupted demo file.
        }

        return new AppState();
    }

    private void Save()
    {
        var tempPath = filePath + ".tmp";
        File.WriteAllText(tempPath, JsonSerializer.Serialize(state, options));
        File.Move(tempPath, filePath, true);
    }

    private static List<PgListing> SeedListings() =>
    [
        new() { Id = 1, Name = "Campus View Boys PG", Area = "Navrangpura", Address = "Near Gujarat University, Navrangpura, Ahmedabad", Gender = "Boys", Sharing = "Single / Double", MonthlyRent = 8500, SecurityDeposit = 8500, AvailableBeds = 4, FoodAvailable = true, AcAvailable = false, Latitude = 23.0365, Longitude = 72.5577, Description = "Student-friendly accommodation near university and coaching areas.", Amenities = "Wi-Fi, Food, Washing machine, Common area", ApprovalStatus = "Approved", IsPublished = true, IsFeatured = true },
        new() { Id = 2, Name = "Lakeview Girls Residence", Area = "Vastrapur", Address = "Near Vastrapur Lake, Ahmedabad", Gender = "Girls", Sharing = "Double / Triple", MonthlyRent = 7500, SecurityDeposit = 7500, AvailableBeds = 6, FoodAvailable = true, AcAvailable = false, Latitude = 23.0396, Longitude = 72.5293, Description = "Comfortable girls PG with food and easy access to retail and transport.", Amenities = "Food, Wi-Fi, Housekeeping, CCTV", ApprovalStatus = "Approved", IsPublished = true, IsFeatured = true },
        new() { Id = 3, Name = "SG Highway Working Stay", Area = "Thaltej", Address = "Near SG Highway, Thaltej, Ahmedabad", Gender = "Any", Sharing = "Single / Double", MonthlyRent = 12500, SecurityDeposit = 12500, AvailableBeds = 3, FoodAvailable = false, AcAvailable = true, Latitude = 23.0490, Longitude = 72.5110, Description = "AC rooms for working professionals with flexible viewing times.", Amenities = "AC, Wi-Fi, Parking, Power backup", ApprovalStatus = "Approved", IsPublished = true, IsFeatured = false },
        new() { Id = 4, Name = "Prahlad Nagar Comfort PG", Area = "Prahlad Nagar", Address = "Prahlad Nagar, Ahmedabad", Gender = "Boys", Sharing = "Double / Triple", MonthlyRent = 7000, SecurityDeposit = 7000, AvailableBeds = 8, FoodAvailable = true, AcAvailable = false, Latitude = 23.0127, Longitude = 72.5102, Description = "Budget-friendly boys PG close to offices and daily conveniences.", Amenities = "Food, Wi-Fi, Laundry", ApprovalStatus = "Approved", IsPublished = true, IsFeatured = false },
        new() { Id = 5, Name = "Bopal Green Homes PG", Area = "Bopal", Address = "South Bopal, Ahmedabad", Gender = "Girls", Sharing = "Double", MonthlyRent = 9000, SecurityDeposit = 9000, AvailableBeds = 2, FoodAvailable = true, AcAvailable = true, Latitude = 22.9902, Longitude = 72.4822, Description = "AC girls accommodation in a residential neighbourhood.", Amenities = "AC, Food, Wi-Fi, Security", ApprovalStatus = "Approved", IsPublished = true, IsFeatured = false },
        new() { Id = 6, Name = "Gota Metro Shared Living", Area = "Gota", Address = "Gota, Ahmedabad", Gender = "Any", Sharing = "Triple", MonthlyRent = 6000, SecurityDeposit = 6000, AvailableBeds = 5, FoodAvailable = false, AcAvailable = false, Latitude = 23.0954, Longitude = 72.5417, Description = "Affordable shared rooms with convenient access to north Ahmedabad.", Amenities = "Wi-Fi, Parking, Common kitchen", ApprovalStatus = "Approved", IsPublished = true, IsFeatured = false }
    ];

    private static PgListing Clone(PgListing item) => JsonSerializer.Deserialize<PgListing>(JsonSerializer.Serialize(item))!;
    private static Owner Clone(Owner item) => JsonSerializer.Deserialize<Owner>(JsonSerializer.Serialize(item))!;
    private static Enquiry Clone(Enquiry item) => JsonSerializer.Deserialize<Enquiry>(JsonSerializer.Serialize(item))!;
}

public static class PasswordService
{
    public static string Hash(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        var derived = Rfc2898DeriveBytes.Pbkdf2(password, salt, 120_000, HashAlgorithmName.SHA256, 32);
        return $"v1.{Convert.ToBase64String(salt)}.{Convert.ToBase64String(derived)}";
    }

    public static bool Verify(string password, string stored)
    {
        try
        {
            var parts = stored.Split('.');
            if (parts.Length != 3) return false;
            var salt = Convert.FromBase64String(parts[1]);
            var expected = Convert.FromBase64String(parts[2]);
            var actual = Rfc2898DeriveBytes.Pbkdf2(password, salt, 120_000, HashAlgorithmName.SHA256, expected.Length);
            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
        catch
        {
            return false;
        }
    }
}

public sealed class ListingResult
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
    public string Area { get; set; } = "";
    public string Address { get; set; } = "";
    public string Gender { get; set; } = "";
    public string Sharing { get; set; } = "";
    public decimal MonthlyRent { get; set; }
    public decimal SecurityDeposit { get; set; }
    public int AvailableBeds { get; set; }
    public bool FoodAvailable { get; set; }
    public bool AcAvailable { get; set; }
    public double Latitude { get; set; }
    public double Longitude { get; set; }
    public double? DistanceKm { get; set; }
    public string Description { get; set; } = "";
    public string Amenities { get; set; } = "";
    public bool IsFeatured { get; set; }
    public DateTime LastAvailabilityUpdateAt { get; set; }

    public static ListingResult From(PgListing listing, double? lat, double? lng)
    {
        return new ListingResult
        {
            Id = listing.Id,
            Name = listing.Name,
            Area = listing.Area,
            Address = listing.Address,
            Gender = listing.Gender,
            Sharing = listing.Sharing,
            MonthlyRent = listing.MonthlyRent,
            SecurityDeposit = listing.SecurityDeposit,
            AvailableBeds = listing.AvailableBeds,
            FoodAvailable = listing.FoodAvailable,
            AcAvailable = listing.AcAvailable,
            Latitude = listing.Latitude,
            Longitude = listing.Longitude,
            DistanceKm = lat.HasValue && lng.HasValue ? DistanceKmBetween(lat.Value, lng.Value, listing.Latitude, listing.Longitude) : null,
            Description = listing.Description,
            Amenities = listing.Amenities,
            IsFeatured = listing.IsFeatured,
            LastAvailabilityUpdateAt = listing.LastAvailabilityUpdateAt
        };
    }

    private static double DistanceKmBetween(double lat1, double lon1, double lat2, double lon2)
    {
        const double radius = 6371;
        var dLat = DegreesToRadians(lat2 - lat1);
        var dLon = DegreesToRadians(lon2 - lon1);
        var a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) + Math.Cos(DegreesToRadians(lat1)) * Math.Cos(DegreesToRadians(lat2)) * Math.Sin(dLon / 2) * Math.Sin(dLon / 2);
        return radius * 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
    }

    private static double DegreesToRadians(double value) => value * Math.PI / 180;
}
