#!/usr/bin/env bash
# ==============================================================================
# Deploy iijime (SafeNote Sentry) Backend & Frontend to Google Cloud Run
# Usage:
#   ./deploy_gcp.sh [PROJECT_ID] [REGION] [OPTIONAL_GCS_BUCKET]
# Example:
#   ./deploy_gcp.sh gen-lang-client-0681022550 asia-northeast1
# ==============================================================================
set -euo pipefail

PROJECT_ID="${1:-gen-lang-client-0681022550}"
REGION="${2:-asia-northeast1}"
GCS_BUCKET="${3:-}"

REPO_NAME="iijime-repo"
BACKEND_SERVICE="iijime-backend"
FRONTEND_SERVICE="iijime-frontend"

echo "====================================================="
echo " iijime (SafeNote Sentry) - GCP Cloud Run Deployment"
echo " Project : ${PROJECT_ID}"
echo " Region  : ${REGION}"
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

echo "[3/5] Deploying Backend to Cloud Run (${BACKEND_SERVICE})..."
if [[ -n "${GCS_BUCKET}" ]]; then
  gcloud run deploy "${BACKEND_SERVICE}" \
    --image "${BACKEND_IMAGE}" \
    --region "${REGION}" \
    --platform managed \
    --execution-environment gen2 \
    --port 8001 \
    --allow-unauthenticated \
    --add-volume "name=vault-data,type=cloud-storage,bucket=${GCS_BUCKET}" \
    --add-volume-mount "volume=vault-data,mount-path=/data" \
    --set-env-vars "IIJIME_DATA_DIR=/data"
else
  gcloud run deploy "${BACKEND_SERVICE}" \
    --image "${BACKEND_IMAGE}" \
    --region "${REGION}" \
    --platform managed \
    --port 8001 \
    --allow-unauthenticated \
    --set-env-vars "IIJIME_DATA_DIR=/data"
fi

BACKEND_URL="$(gcloud run services describe "${BACKEND_SERVICE}" --region "${REGION}" --format='value(status.url)')"
echo " -> Backend URL: ${BACKEND_URL}"

echo "[4/5] Building Frontend container image with NEXT_PUBLIC_API_URL=${BACKEND_URL}..."
gcloud builds submit ./frontend \
  --config ./frontend/cloudbuild.yaml \
  --substitutions="_IMAGE_URI=${FRONTEND_IMAGE},_NEXT_PUBLIC_API_URL=${BACKEND_URL}"

echo "Deploying Frontend to Cloud Run (${FRONTEND_SERVICE})..."
gcloud run deploy "${FRONTEND_SERVICE}" \
  --image "${FRONTEND_IMAGE}" \
  --region "${REGION}" \
  --platform managed \
  --port 3001 \
  --allow-unauthenticated \
  --set-env-vars "NEXT_PUBLIC_API_URL=${BACKEND_URL}"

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
echo "====================================================="
