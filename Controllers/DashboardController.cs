using Microsoft.AspNetCore.Mvc;

namespace RigidProClient.Controllers;

public class DashboardController : Controller
{
    private readonly IConfiguration _configuration;
    private readonly ILogger<DashboardController> _logger;

    public DashboardController(IConfiguration configuration, ILogger<DashboardController> logger)
    {
        _configuration = configuration;
        _logger = logger;
    }

    [HttpGet]
    public IActionResult Index()
    {
        // Server-side authentication check: ensure valid token cookie is present
        var token = Request.Cookies["rigidpro_token"] ?? Request.Cookies["token"];
        if (string.IsNullOrWhiteSpace(token))
        {
            _logger.LogWarning("Unauthorized attempt to access Dashboard without authentication. Redirecting to Login.");
            return RedirectToAction("Login", "Account");
        }

        ViewBag.ApiBaseUrl = _configuration["ApiBaseUrl"] ?? "https://localhost:7148";
        ViewBag.UserDisplayName = System.Net.WebUtility.UrlDecode(Request.Cookies["userDisplayName"] ?? "");
        ViewBag.UserDisplayEmail = System.Net.WebUtility.UrlDecode(Request.Cookies["userDisplayEmail"] ?? "");
        ViewBag.IsSuperAdmin = RigidProClient.Filters.MenuPermissionFilter.IsSuperAdmin(Request, token);

        return View();
    }
}
