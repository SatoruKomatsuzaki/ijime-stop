<#
.SYNOPSIS
  Deploy iijime (SafeNote Sentry) Backend & Frontend to Google Cloud Run.

.EXAMPLE
  .\deploy_gcp.ps1 -ProjectId "gen-lang-client-0681022550"
  .\deploy_gcp.ps1 -ProjectId "gen-lang-client-0681022550" -Region "asia-northeast1" -GcsBucket "my-iijime-vault-bucket"
#>
param(
    [Parameter(Mandatory = $false)]
    [string]$ProjectId = "gen-lang-client-0681022550",

    [Parameter(Mandatory = $false)]
    [string]$Region = "asia-northeast1",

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

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host " iijime (SafeNote Sentry) - GCP Cloud Run Deployment" -ForegroundColor Cyan
Write-Host " Project : $ProjectId"
Write-Host " Region  : $Region"
Write-Host "=====================================================" -ForegroundColor Cyan

# 1. Configure active project & enable required APIs
gcloud config set project $ProjectId
gcloud services enable `
    run.googleapis.com `
    cloudbuild.googleapis.com `
    artifactregistry.googleapis.com

# 2. Ensure Artifact Registry repository exists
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

# 3. Build & Deploy Backend
Write-Host "[2/5] Building Backend container image via Cloud Build..." -ForegroundColor Yellow
gcloud builds submit ./backend --tag $BackendImage

Write-Host "[3/5] Deploying Backend to Cloud Run ($BackendService)..." -ForegroundColor Yellow
if ($GcsBucket -ne "") {
    # Gen2 execution environment with Cloud Storage FUSE persistent mount at /data
    gcloud run deploy $BackendService `
        --image $BackendImage `
        --region $Region `
        --platform managed `
        --execution-environment gen2 `
        --port 8001 `
        --allow-unauthenticated `
        --add-volume "name=vault-data,type=cloud-storage,bucket=$GcsBucket" `
        --add-volume-mount "volume=vault-data,mount-path=/data" `
        --set-env-vars "IIJIME_DATA_DIR=/data"
} else {
    gcloud run deploy $BackendService `
        --image $BackendImage `
        --region $Region `
        --platform managed `
        --port 8001 `
        --allow-unauthenticated `
        --set-env-vars "IIJIME_DATA_DIR=/data"
}

$BackendUrl = (gcloud run services describe $BackendService --region $Region --format="value(status.url)").Trim()
Write-Host " -> Backend URL: $BackendUrl" -ForegroundColor Green

# 4. Build & Deploy Frontend with Backend URL baked into NEXT_PUBLIC_API_URL
Write-Host "[4/5] Building Frontend container image with NEXT_PUBLIC_API_URL=$BackendUrl..." -ForegroundColor Yellow
gcloud builds submit ./frontend `
    --config ./frontend/cloudbuild.yaml `
    --substitutions="_IMAGE_URI=$FrontendImage,_NEXT_PUBLIC_API_URL=$BackendUrl"

Write-Host "Deploying Frontend to Cloud Run ($FrontendService)..." -ForegroundColor Yellow
gcloud run deploy $FrontendService `
    --image $FrontendImage `
    --region $Region `
    --platform managed `
    --port 3001 `
    --allow-unauthenticated `
    --set-env-vars "NEXT_PUBLIC_API_URL=$BackendUrl"

$FrontendUrl = (gcloud run services describe $FrontendService --region $Region --format="value(status.url)").Trim()

# 5. Update Backend CORS_ORIGINS to explicitly allow the Cloud Run Frontend URL
Write-Host "[5/5] Updating Backend CORS_ORIGINS with Frontend URL ($FrontendUrl)..." -ForegroundColor Yellow
gcloud run services update $BackendService `
    --region $Region `
    --update-env-vars "CORS_ORIGINS=$FrontendUrl"

Write-Host ""
Write-Host "=====================================================" -ForegroundColor Green
Write-Host " Deployment Completed Successfully!" -ForegroundColor Green
Write-Host " Frontend URL : $FrontendUrl"
Write-Host " Backend URL  : $BackendUrl"
Write-Host "=====================================================" -ForegroundColor Green
