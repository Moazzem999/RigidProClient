using Microsoft.AspNetCore.Mvc;

namespace RigidProClient.Controllers;

public class AttendanceController : Controller
{
    private readonly IConfiguration _configuration;
    private readonly ILogger<AttendanceController> _logger;

    public AttendanceController(IConfiguration configuration, ILogger<AttendanceController> logger)
    {
        _configuration = configuration;
        _logger = logger;
    }

    private IActionResult AuthorizedAttendanceView(string pageName)
    {
        var token = Request.Cookies["rigidpro_token"] ?? Request.Cookies["token"];
        if (string.IsNullOrWhiteSpace(token))
        {
            _logger.LogWarning("Unauthorized attempt to access Attendance {PageName} without authentication. Redirecting to Login.", pageName);
            return RedirectToAction("Login", "Account");
        }

        ViewBag.ApiBaseUrl = _configuration["ApiBaseUrl"] ?? "https://localhost:7148";
        ViewBag.UserDisplayName = System.Net.WebUtility.UrlDecode(Request.Cookies["userDisplayName"] ?? "");
        ViewBag.UserDisplayEmail = System.Net.WebUtility.UrlDecode(Request.Cookies["userDisplayEmail"] ?? "");

        return View();
    }

    [HttpGet]
    public IActionResult Index()
    {
        return RedirectToAction(nameof(Daily));
    }

    [HttpGet]
    public IActionResult Daily() => AuthorizedAttendanceView(nameof(Daily));

    [HttpGet]
    public IActionResult Shifts() => AuthorizedAttendanceView(nameof(Shifts));

    [HttpGet]
    public IActionResult Import() => AuthorizedAttendanceView(nameof(Import));

    [HttpGet]
    public IActionResult History() => AuthorizedAttendanceView(nameof(History));
}
