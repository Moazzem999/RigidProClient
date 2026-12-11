using Microsoft.AspNetCore.Mvc;

namespace RigidProClient.Controllers;

public class SettingsController : Controller
{
    private readonly IConfiguration _configuration;
    private readonly ILogger<SettingsController> _logger;

    public SettingsController(IConfiguration configuration, ILogger<SettingsController> logger)
    {
        _configuration = configuration;
        _logger = logger;
    }

    private IActionResult AuthorizedSettingsView(string pageName)
    {
        var token = Request.Cookies["rigidpro_token"] ?? Request.Cookies["token"];
        if (string.IsNullOrWhiteSpace(token))
        {
            _logger.LogWarning("Unauthorized attempt to access Settings {PageName} without authentication. Redirecting to Login.", pageName);
            return RedirectToAction("Login", "Account");
        }

        ViewBag.ApiBaseUrl = _configuration["ApiBaseUrl"] ?? "https://localhost:7148";
        ViewBag.UserDisplayName = System.Net.WebUtility.UrlDecode(Request.Cookies["userDisplayName"] ?? "");
        ViewBag.UserDisplayEmail = System.Net.WebUtility.UrlDecode(Request.Cookies["userDisplayEmail"] ?? "");

        return View();
    }

    [HttpGet]
    public IActionResult Roles() => AuthorizedSettingsView(nameof(Roles));

    [HttpGet]
    public IActionResult UserRoleMappings() => AuthorizedSettingsView(nameof(UserRoleMappings));

    [HttpGet]
    public IActionResult SecurityManus() => AuthorizedSettingsView(nameof(SecurityManus));

    [HttpGet]
    public IActionResult RolePermissions() => AuthorizedSettingsView(nameof(RolePermissions));

    [HttpGet]
    public IActionResult Companies() => AuthorizedSettingsView(nameof(Companies));

    [HttpGet]
    public IActionResult Users() => AuthorizedSettingsView(nameof(Users));

    [HttpGet]
    public IActionResult Supports()
    {
        var token = Request.Cookies["rigidpro_token"] ?? Request.Cookies["token"];
        if (string.IsNullOrWhiteSpace(token))
        {
            _logger.LogWarning("Unauthorized attempt to access Settings Supports without authentication. Redirecting to Login.");
            return RedirectToAction("Login", "Account");
        }

        if (!RigidProClient.Filters.MenuPermissionFilter.IsSuperAdmin(Request, token))
        {
            _logger.LogWarning("Non-SuperAdmin attempt to access Settings Supports. Redirecting to Dashboard.");
            return RedirectToAction("Index", "Dashboard");
        }

        return AuthorizedSettingsView(nameof(Supports));
    }
}
