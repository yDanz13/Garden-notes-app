$root = $PSScriptRoot
if (-not $root) { $root = "C:\Users\Daniel\Desktop\Garden" }

$listener = New-Object System.Net.HttpListener
$ports = @(8080, 8090)
foreach ($p in $ports) {
    try { $listener.Prefixes.Add("http://localhost:$p/") } catch {}
}

try {
    $listener.Start()
    Write-Host "Garden running on http://localhost:8080 and http://localhost:8090"
} catch {
    Write-Host "Fallback to single port: $_"
    $listener = New-Object System.Net.HttpListener
    $listener.Prefixes.Add("http://localhost:8090/")
    $listener.Start()
}

$mimeTypes = @{
    ".html" = "text/html; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".js"   = "application/javascript; charset=utf-8"
    ".json" = "application/json; charset=utf-8"
    ".svg"  = "image/svg+xml"
    ".png"  = "image/png"
    ".ico"  = "image/x-icon"
}

try {
    while ($listener.IsListening) {
        $context = $null
        try { $context = $listener.GetContext() } catch { break }
        try {
            $urlPath = $context.Request.Url.LocalPath.TrimStart('/')
            if ([string]::IsNullOrEmpty($urlPath) -or $urlPath -eq "/") { $urlPath = "index.html" }
            $urlPath = $urlPath.Replace('/', [System.IO.Path]::DirectorySeparatorChar)
            $localPath = Join-Path $root $urlPath
            $response = $context.Response

            # Disable cache headers for HTML, CSS, JS
            $response.Headers.Add("Cache-Control", "no-cache, no-store, must-revalidate")
            $response.Headers.Add("Pragma", "no-cache")
            $response.Headers.Add("Expires", "0")

            if (Test-Path $localPath -PathType Leaf) {
                $ext = [System.IO.Path]::GetExtension($localPath).ToLower()
                $mime = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { "application/octet-stream" }
                $bytes = [System.IO.File]::ReadAllBytes($localPath)
                $response.ContentType = $mime
                $response.ContentLength64 = $bytes.Length
                $response.StatusCode = 200
                $response.OutputStream.Write($bytes, 0, $bytes.Length)
            } else {
                $msg = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
                $response.StatusCode = 404
                $response.ContentType = "text/plain"
                $response.ContentLength64 = $msg.Length
                $response.OutputStream.Write($msg, 0, $msg.Length)
            }
            $response.Close()
        } catch {
            try { $context.Response.Close() } catch {}
        }
    }
} finally { try { $listener.Stop() } catch {} }
