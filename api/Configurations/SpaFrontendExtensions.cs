using Microsoft.Extensions.FileProviders;

namespace api.Configurations;

public static class SpaFrontendExtensions
{
    private const string IndexFileName = "index.html";

    private sealed record CachedIndexHtml(DateTimeOffset LastModified, string Html);

    public static void MapSpaFallbackIndexHtml(this WebApplication app, string? basePath)
    {
        var assetPrefix = NormalizeAssetPrefix(basePath);
        CachedIndexHtml? cached = null;

        app.MapFallback(
                (HttpContext context, IWebHostEnvironment environment) =>
                {
                    var html = TryGetRenderedIndexHtml(
                        environment.WebRootFileProvider,
                        assetPrefix,
                        ref cached
                    );
                    if (html is null)
                    {
                        return Results.NotFound();
                    }

                    context.Response.Headers.CacheControl = "no-cache";
                    return Results.Content(html, "text/html; charset=utf-8");
                }
            )
            .AllowAnonymous();
    }

    public static string NormalizeAssetPrefix(string? basePath)
    {
        var trimmed = (basePath ?? string.Empty).Trim().Trim('/');
        return string.IsNullOrEmpty(trimmed) ? "/" : $"/{trimmed}/";
    }

    public static string RewriteIndexHtmlAssetPaths(string html, string assetPrefix)
    {
        return html.Replace("href=\"./", $"href=\"{assetPrefix}", StringComparison.Ordinal)
            .Replace("src=\"./", $"src=\"{assetPrefix}", StringComparison.Ordinal);
    }

    private static string? TryGetRenderedIndexHtml(
        IFileProvider webRoot,
        string assetPrefix,
        ref CachedIndexHtml? cached
    )
    {
        var fileInfo = webRoot.GetFileInfo(IndexFileName);
        if (!fileInfo.Exists)
        {
            return null;
        }

        var current = Volatile.Read(ref cached);
        if (current is not null && current.LastModified == fileInfo.LastModified)
        {
            return current.Html;
        }

        using var stream = fileInfo.CreateReadStream();
        using var reader = new StreamReader(stream);
        var rendered = RewriteIndexHtmlAssetPaths(reader.ReadToEnd(), assetPrefix);
        Volatile.Write(ref cached, new CachedIndexHtml(fileInfo.LastModified, rendered));
        return rendered;
    }
}
