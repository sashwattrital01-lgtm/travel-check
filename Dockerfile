FROM node:24-bookworm-slim AS web
WORKDIR /client
COPY web/package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM python:3.11-slim
COPY --from=ghcr.io/astral-sh/uv:0.13.7 /uv /usr/local/bin/uv
WORKDIR /app
ENV PATH="/app/.venv/bin:$PATH" PYTHONDONTWRITEBYTECODE=1
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-cache --no-install-project && useradd --uid 10001 --create-home analyst
COPY api.py replay.py reports.py ./
COPY artifacts/ ./artifacts/
COPY --from=web /client/dist/ ./web/dist/
USER analyst
RUN python -c "from api import engine; print(engine.meta['version'])"
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=5s --retries=5 CMD ["python","-c","from urllib.request import urlopen;urlopen('http://127.0.0.1:8000/health',timeout=3)"]
CMD ["uvicorn","api:app","--host","0.0.0.0","--port","8000"]
