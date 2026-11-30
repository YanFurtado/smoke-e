# syntax=docker/dockerfile:1
# Publicação no EasyPanel (Fonte: GitHub · Construção: Dockerfile · Caminho do Dockerfile: Dockerfile).
# O domínio do serviço aponta para a porta 80. HTTPS fica por conta do proxy do EasyPanel.
# O site é um único index.html; o nginx.conf e o .dockerignore estão na raiz do repositório, junto deste arquivo.

# ---------- 1) Gera o index.html a partir de src/ + assets/web (build.py usa só a biblioteca padrão) ----------
FROM python:3.12-alpine AS build
WORKDIR /app

COPY smokehouse-ecommerce/build.py ./
COPY smokehouse-ecommerce/src ./src
COPY smokehouse-ecommerce/assets/web ./assets/web
RUN python3 build.py

# ---------- 2) Serve o arquivo pronto com nginx ----------
FROM nginx:1.27-alpine AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/index.html /usr/share/nginx/html/index.html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q --spider http://127.0.0.1/healthz || exit 1

CMD ["nginx", "-g", "daemon off;"]
