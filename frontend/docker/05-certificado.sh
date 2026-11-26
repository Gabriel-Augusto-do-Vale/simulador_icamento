#!/bin/sh
# Gera um certificado autoassinado na primeira execução, se nenhum certificado foi fornecido.
# Em produção, coloque o certificado real em ./certs/servidor.crt e ./certs/servidor.key.
set -eu
DIR=/etc/nginx/certs
if [ ! -s "$DIR/servidor.crt" ] || [ ! -s "$DIR/servidor.key" ]; then
    mkdir -p "$DIR"
    CN="${TLS_HOSTNAME:-localhost}"
    openssl req -x509 -nodes -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -days 825 \
        -subj "/CN=$CN" -addext "subjectAltName=DNS:$CN,DNS:localhost,IP:127.0.0.1" \
        -keyout "$DIR/servidor.key" -out "$DIR/servidor.crt" 2>/dev/null
    chmod 600 "$DIR/servidor.key"
    echo "certificado autoassinado gerado para $CN"
fi
