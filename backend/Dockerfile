# DAIRA v2 API — PocketBase (pinned) + Daira migrations and hooks.
FROM alpine:3.20

ARG PB_VERSION=0.40.6
# sha256 of pocketbase_${PB_VERSION}_linux_amd64.zip from the official release checksums.txt
ARG PB_SHA256=0e1f609158ed945f809f8a02ae012aa0427129c66ebb63c1aee76f2c0309373f

RUN apk add --no-cache ca-certificates unzip wget tzdata \
 && wget -q "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_amd64.zip" -O /tmp/pb.zip \
 && echo "${PB_SHA256}  /tmp/pb.zip" | sha256sum -c - \
 && unzip -q /tmp/pb.zip -d /pb && rm /tmp/pb.zip \
 && chmod +x /pb/pocketbase

COPY pb_migrations /pb/pb_migrations
COPY pb_hooks /pb/pb_hooks
COPY docker-entrypoint.sh /pb/docker-entrypoint.sh
RUN chmod +x /pb/docker-entrypoint.sh

EXPOSE 8080
CMD ["/pb/docker-entrypoint.sh"]
