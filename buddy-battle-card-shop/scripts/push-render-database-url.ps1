param(
  [Parameter(Mandatory = $true)]
  [string]$ServiceId,
  [string]$EnvFile = (Join-Path $PSScriptRoot ".." ".env")
)

$apiKey = $env:RENDER_API_KEY
if (-not $apiKey) {
  Write-Error "Set RENDER_API_KEY (Render Dashboard → Account Settings → API Keys), then re-run."
  exit 1
}

if (-not (Test-Path $EnvFile)) {
  Write-Error "Missing $EnvFile — create it with DATABASE_URL=... from Neon (pooled)."
  exit 1
}

$dbUrl = $null
Get-Content $EnvFile | ForEach-Object {
  if ($_ -match '^\s*DATABASE_URL\s*=\s*(.+)\s*$') { $dbUrl = $Matches[1].Trim() }
}
if (-not $dbUrl) {
  Write-Error "DATABASE_URL not found in $EnvFile"
  exit 1
}

$body = @{ envVars = @(@{ key = "DATABASE_URL"; value = $dbUrl }, @{ key = "NODE_ENV"; value = "production" }) } | ConvertTo-Json -Depth 5
$headers = @{ Authorization = "Bearer $apiKey"; "Content-Type" = "application/json" }

Write-Host "Updating environment on service $ServiceId ..."
Invoke-RestMethod -Method Put -Uri "https://api.render.com/v1/services/$ServiceId/env-vars" -Headers $headers -Body $body | Out-Null
Write-Host "Done. Trigger a deploy in Render (or wait for auto-deploy) if sign-in still fails."