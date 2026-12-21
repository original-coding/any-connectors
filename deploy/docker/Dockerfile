FROM ubuntu:22.04

ENV NODE_ENV=production
ENV ANY_CONNECTORS_HOST=127.0.0.1

WORKDIR /opt/any-connectors

COPY runtime/node/bin/node /usr/local/bin/node
COPY runtime/node/LICENSE /usr/local/share/doc/any-connectors/NODE-LICENSE
COPY runtime/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY app/ /opt/any-connectors/

RUN chmod 0755 /usr/local/bin/node \
 && mkdir -p /var/lib/any-connectors

EXPOSE 4310

CMD ["node", "src/server.js"]
