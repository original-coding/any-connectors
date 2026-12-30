FROM ubuntu:22.04

ENV NODE_ENV=production
ENV ANY_CONNECTORS_HOST=127.0.0.1
ENV ANY_CONNECTORS_PORT=4330

WORKDIR /opt/any-connectors

COPY runtime/node/bin/node /usr/local/bin/node
COPY runtime/node/LICENSE /usr/local/share/doc/any-connectors/NODE-LICENSE
COPY runtime/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY app/ /opt/any-connectors/

# The data directory is the mounted volume; the app creates it when running without a mount.

EXPOSE 4330

CMD ["node", "src/server.js"]
