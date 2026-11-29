FROM python:3.11-slim-bookworm@sha256:ef56ae98435cc40d8a27020b0b32a9941515acd5840f0fba34858bb34dd362d1 AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1

# Model weights, downloaded once per change of models.lock. The service itself never goes to the network.
FROM base AS models
RUN pip install "huggingface_hub>=1,<3"
COPY models.lock fetch_models.py ./
# FETCH_REFERENCE=--reference also bakes in the fp32 reference weights used for measurements.
ARG FETCH_REFERENCE=""
RUN python fetch_models.py models.lock /models $FETCH_REFERENCE && rm -rf /models/*/*/.cache /models/*/*/*/.cache

FROM base
WORKDIR /srv
COPY --from=models /models /models
COPY pyproject.toml ./
COPY app ./app
COPY corpus ./corpus
RUN pip install . && useradd --system --uid 10001 knowledge
COPY models.lock ./
# onnxruntime's Linux builds report to Microsoft unless this is set before the library is loaded.
ENV HF_HUB_OFFLINE=1 ORT_DISABLE_TELEMETRY=1
USER knowledge
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2)"]
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
