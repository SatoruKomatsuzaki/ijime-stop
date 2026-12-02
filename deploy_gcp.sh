#!/usr/bin/env bash
# ==============================================================================
# Deploy momy & Backend & Frontend to Google Cloud Run
# Usage:
#   GOOGLE_CLIENT_ID="xxx.apps.googleusercontent.com" JWT_SECRET_KEY="secret" \
#   ./deploy_gcp.sh [PROJECT_ID] [REGION] [OPTIONAL_GCS_BUCKET]
# ==============================================================================
set -euo pipefail

PROJECT_ID="${1:-gen-lang-client-0681022550}"
REGION="${2:-asia-northeast1}"
GCS_BUCKET="${3:-}"

ENVIRONMENT="${ENVIRONMENT:-production}"
GOOGLE_CLIENT_ID="${GOOGLE_CLIENT_ID:-}"
GEMINI_API_KEY="${GEMINI_API_KEY:-}"
JWT_SECRET_KEY="${JWT_SECRET_KEY:-$(openssl rand -hex 32)}"
DATA_ENCRYPTION_KEY="${DATA_ENCRYPTION_KEY:-$(openssl rand -base64 32 | tr '+/' '-_')}"

REPO_NAME="iijime-repo"
BACKEND_SERVICE="iijime-backend"
FRONTEND_SERVICE="iijime-frontend"

echo "====================================================="
echo " momy & - GCP Cloud Run Deployment"
echo " Project     : ${PROJECT_ID}"
echo " Region      : ${REGION}"
echo " Environment : ${ENVIRONMENT}"
echo "====================================================="

gcloud config set project "${PROJECT_ID}"
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com

if ! gcloud artifacts repositories describe "${REPO_NAME}" --location="${REGION}" >/dev/null 2>&1; then
  echo "[1/5] Creating Artifact Registry repository '${REPO_NAME}'..."
  gcloud artifacts repositories create "${REPO_NAME}" \
    --repository-format=docker \
    --location="${REGION}" \
    --description="iijime SafeNote Sentry container images"
fi

AR_BASE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}"
BACKEND_IMAGE="${AR_BASE}/backend:latest"
FRONTEND_IMAGE="${AR_BASE}/frontend:latest"

echo "[2/5] Building Backend container image via Cloud Build..."
gcloud builds submit ./backend --tag "${BACKEND_IMAGE}"

BACKEND_ENV_VARS="APP_ENV=${ENVIRONMENT},ENVIRONMENT=${ENVIRONMENT},IIJIME_DATA_DIR=/data,GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID},JWT_SECRET_KEY=${JWT_SECRET_KEY},DATA_ENCRYPTION_KEY=${DATA_ENCRYPTION_KEY},GEMINI_API_KEY=${GEMINI_API_KEY}"

echo "[3/5] Deploying Backend to Cloud Run (${BACKEND_SERVICE})..."
if [[ -n "${GCS_BUCKET}" ]]; then
  gcloud run deploy "${BACKEND_SERVICE}" \
    --image "${BACKEND_IMAGE}" \
    --region "${REGION}" \
    --platform managed \
    --execution-environment gen2 \
    --max-instances 1 \
    --port 8001 \
    --allow-unauthenticated \
    --add-volume "name=vault-data,type=cloud-storage,bucket=${GCS_BUCKET}" \
    --add-volume-mount "volume=vault-data,mount-path=/data" \
    --set-env-vars "${BACKEND_ENV_VARS}"
else
  gcloud run deploy "${BACKEND_SERVICE}" \
    --image "${BACKEND_IMAGE}" \
    --region "${REGION}" \
    --platform managed \
    --port 8001 \
    --allow-unauthenticated \
    --set-env-vars "${BACKEND_ENV_VARS}"
fi

BACKEND_URL="$(gcloud run services describe "${BACKEND_SERVICE}" --region "${REGION}" --format='value(status.url)')"
echo " -> Backend URL: ${BACKEND_URL}"

echo "[4/5] Building Frontend container image..."
gcloud builds submit ./frontend \
  --config ./frontend/cloudbuild.yaml \
  --substitutions="_IMAGE_URI=${FRONTEND_IMAGE},_NEXT_PUBLIC_API_URL=${BACKEND_URL},_NEXT_PUBLIC_GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID}"

echo "Deploying Frontend to Cloud Run (${FRONTEND_SERVICE})..."
gcloud run deploy "${FRONTEND_SERVICE}" \
  --image "${FRONTEND_IMAGE}" \
  --region "${REGION}" \
  --platform managed \
  --port 3001 \
  --allow-unauthenticated \
  --set-env-vars "NEXT_PUBLIC_API_URL=${BACKEND_URL},NEXT_PUBLIC_GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID}"

FRONTEND_URL="$(gcloud run services describe "${FRONTEND_SERVICE}" --region "${REGION}" --format='value(status.url)')"

echo "[5/5] Updating Backend CORS_ORIGINS with Frontend URL (${FRONTEND_URL})..."
gcloud run services update "${BACKEND_SERVICE}" \
  --region "${REGION}" \
  --update-env-vars "CORS_ORIGINS=${FRONTEND_URL}"

echo ""
echo "====================================================="
echo " Deployment Completed Successfully!"
echo " Frontend URL : ${FRONTEND_URL}"
echo " Backend URL  : ${BACKEND_URL}"
echo " NOTE: Add ${FRONTEND_URL} to Authorized JavaScript origins in Google Cloud Console OAuth 2.0 Client!"
echo "====================================================="
