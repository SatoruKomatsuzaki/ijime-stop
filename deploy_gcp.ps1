<#
.SYNOPSIS
  Deploy momy & Backend & Frontend to Google Cloud Run with Google OAuth + JWT isolation.

.EXAMPLE
  .\deploy_gcp.ps1 -ProjectId "gen-lang-client-0681022550" -GoogleClientId "xxxx.apps.googleusercontent.com" -JwtSecretKey "your-strong-random-secret"
#>
param(
    [Parameter(Mandatory = $false)]
    [string]$ProjectId = "gen-lang-client-0681022550",

    [Parameter(Mandatory = $false)]
    [string]$Region = "asia-northeast1",

    [Parameter(Mandatory = $false)]
    [string]$GoogleClientId = $env:GOOGLE_CLIENT_ID,

    [Parameter(Mandatory = $false)]
    [string]$JwtSecretKey = $env:JWT_SECRET_KEY,

    [Parameter(Mandatory = $false)]
    [string]$DataEncryptionKey = $env:DATA_ENCRYPTION_KEY,

    [Parameter(Mandatory = $false)]
    [string]$GeminiApiKey = $env:GEMINI_API_KEY,

    [Parameter(Mandatory = $false)]
    [string]$Environment = "production",

    [Parameter(Mandatory = $false)]
    [string]$RepoName = "iijime-repo",

    [Parameter(Mandatory = $false)]
    [string]$BackendService = "iijime-backend",

    [Parameter(Mandatory = $false)]
    [string]$FrontendService = "iijime-frontend",

    [Parameter(Mandatory = $false)]
    [string]$GcsBucket = ""
)

$ErrorActionPreference = "Stop"

if (-not $JwtSecretKey) {
    # Generate a cryptographically random 32-byte hex secret if not provided
    $bytes = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $JwtSecretKey = ($bytes | ForEach-Object { $_.ToString("x2") }) -join ""
    Write-Host "Generated random JWT_SECRET_KEY for Cloud Run deployment." -ForegroundColor Yellow
}

if (-not $DataEncryptionKey) {
    $encBytes = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($encBytes)
    $DataEncryptionKey = [Convert]::ToBase64String($encBytes).Replace("+", "-").Replace("/", "_")
    Write-Host "Generated random DATA_ENCRYPTION_KEY for Cloud Run deployment." -ForegroundColor Yellow
}

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host " momy & - GCP Cloud Run Deployment" -ForegroundColor Cyan
Write-Host " Project     : $ProjectId"
Write-Host " Region      : $Region"
Write-Host " Environment : $Environment"
Write-Host "=====================================================" -ForegroundColor Cyan

gcloud config set project $ProjectId
gcloud services enable `
    run.googleapis.com `
    cloudbuild.googleapis.com `
    artifactregistry.googleapis.com

$repoExists = gcloud artifacts repositories list --location=$Region --filter="name:$RepoName" --format="value(name)" 2>$null
if (-not $repoExists) {
    Write-Host "[1/5] Creating Artifact Registry repository '$RepoName'..." -ForegroundColor Yellow
    gcloud artifacts repositories create $RepoName `
        --repository-format=docker `
        --location=$Region `
        --description="iijime SafeNote Sentry container images"
}

$ArBase = "$Region-docker.pkg.dev/$ProjectId/$RepoName"
$BackendImage = "$ArBase/backend:latest"
$FrontendImage = "$ArBase/frontend:latest"

Write-Host "[2/5] Building Backend container image via Cloud Build..." -ForegroundColor Yellow
gcloud builds submit ./backend --tag $BackendImage

$BackendEnvVars = "APP_ENV=$Environment,ENVIRONMENT=$Environment,IIJIME_DATA_DIR=/data,GOOGLE_CLIENT_ID=$GoogleClientId,JWT_SECRET_KEY=$JwtSecretKey,DATA_ENCRYPTION_KEY=$DataEncryptionKey,GEMINI_API_KEY=$GeminiApiKey"

Write-Host "[3/5] Deploying Backend to Cloud Run ($BackendService)..." -ForegroundColor Yellow
if ($GcsBucket -ne "") {
    gcloud run deploy $BackendService `
        --image $BackendImage `
        --region $Region `
        --platform managed `
        --execution-environment gen2 `
        --max-instances 1 `
        --port 8001 `
        --allow-unauthenticated `
        --add-volume "name=vault-data,type=cloud-storage,bucket=$GcsBucket" `
        --add-volume-mount "volume=vault-data,mount-path=/data" `
        --set-env-vars $BackendEnvVars
} else {
    gcloud run deploy $BackendService `
        --image $BackendImage `
        --region $Region `
        --platform managed `
        --port 8001 `
        --allow-unauthenticated `
        --set-env-vars $BackendEnvVars
}

$BackendUrl = (gcloud run services describe $BackendService --region $Region --format="value(status.url)").Trim()
Write-Host " -> Backend URL: $BackendUrl" -ForegroundColor Green

Write-Host "[4/5] Building Frontend container image..." -ForegroundColor Yellow
gcloud builds submit ./frontend `
    --config ./frontend/cloudbuild.yaml `
    --substitutions="_IMAGE_URI=$FrontendImage,_NEXT_PUBLIC_API_URL=$BackendUrl,_NEXT_PUBLIC_GOOGLE_CLIENT_ID=$GoogleClientId"

Write-Host "Deploying Frontend to Cloud Run ($FrontendService)..." -ForegroundColor Yellow
gcloud run deploy $FrontendService `
    --image $FrontendImage `
    --region $Region `
    --platform managed `
    --port 3001 `
    --allow-unauthenticated `
    --set-env-vars "NEXT_PUBLIC_API_URL=$BackendUrl,NEXT_PUBLIC_GOOGLE_CLIENT_ID=$GoogleClientId"

$FrontendUrl = (gcloud run services describe $FrontendService --region $Region --format="value(status.url)").Trim()

Write-Host "[5/5] Updating Backend CORS_ORIGINS with Frontend URL ($FrontendUrl)..." -ForegroundColor Yellow
gcloud run services update $BackendService `
    --region $Region `
    --update-env-vars "CORS_ORIGINS=$FrontendUrl"

Write-Host ""
Write-Host "=====================================================" -ForegroundColor Green
Write-Host " Deployment Completed Successfully!" -ForegroundColor Green
Write-Host " Frontend URL : $FrontendUrl"
Write-Host " Backend URL  : $BackendUrl"
Write-Host " NOTE: Add $FrontendUrl to Authorized JavaScript origins in Google Cloud Console OAuth 2.0 Client!" -ForegroundColor Yellow
Write-Host "=====================================================" -ForegroundColor Green
